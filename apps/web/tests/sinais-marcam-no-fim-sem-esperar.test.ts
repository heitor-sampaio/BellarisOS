import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D5 da 56ª (achado ao montar a rede de demonstração na produção): duas
 * pessoas da MESMA rede concluindo ou recebendo ao mesmo tempo levavam
 * "deadlock detected" (40P01). Os logs da produção de 01/12 mostram a trava
 * nos gatilhos de sinal: `private.marcar_sinal` (o `estoque`, na baixa do lote
 * do `concluir_atendimento`), `on_automacoes_mudaram` e `on_comissoes_mudaram`
 * (no `confirmar_pagamento_do_atendimento`), e a numeração da comanda
 * esperando quem segurava um sinal.
 *
 * A causa: cada sinal é UMA linha por rede (e tópico), e o gatilho a marcava
 * com um upsert NO MEIO da transação — a linha ficava presa até o commit. A
 * transação A segurava o sinal e queria um lote (ou a comanda) da B; a B
 * segurava o lote e queria o sinal da A.
 *
 * A correção (decisão do Claude, 01/12, 56ª): o sinal se marca no FIM da
 * transação (gatilho de restrição adiado) e SEM ESPERAR: se outra transação
 * está com a linha, ela está no próprio fim e vai marcar o mesmo sinal — o da
 * rede não se perde, e ninguém espera ninguém pelo sinal.
 */
const DIR = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const ARQ = '20270104300001_sinais_marcam_no_fim_sem_esperar.sql'
const bruto = existsSync(join(DIR, ARQ)) ? readFileSync(join(DIR, ARQ), 'utf8') : ''
const sql = bruto.replace(/--[^\n]*/g, '')
const depois = readdirSync(DIR).filter(f => f.endsWith('.sql') && f > ARQ).sort()

/** O trecho de uma função criada na migration, do `create or replace` ao `$$;`. */
function corpo(nome: string): string {
  const i = sql.indexOf(`create or replace function ${nome}(`)
  if (i < 0) return ''
  return sql.slice(i, sql.indexOf('$$;', i) + 3)
}

/** A chamada de `pg_temp.trocar_no_corpo` de uma função. */
function troca(fn: string): string {
  const i = sql.indexOf(`'${fn}'::regprocedure`)
  if (i < 0) return ''
  return sql.slice(i, sql.indexOf('\n);', i))
}

const GATILHOS_DE_SINAL = [
  'private.marcar_sinal()',
  'private.sinal_da_linha_do_tempo()',
  'public.on_crm_quadro_mudou()',
  'public.on_comissoes_mudaram()',
  'public.on_automacoes_mudaram()',
  'public.on_prontuario_mudou()',
]

describe('o sinal da rede não trava duas gravações da mesma rede', () => {
  it('a migration existe e termina recarregando o PostgREST', () => {
    expect(sql, `supabase/migrations/${ARQ}`).not.toBe('')
    expect(bruto.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })

  it('o sinal da rede se marca sem esperar a linha que outra transação segura', () => {
    const daRede = corpo('private.sinal_da_rede_sem_esperar')
    const doTopico = corpo('private.sinal_do_topico_sem_esperar')
    for (const [nome, f] of [['da rede', daRede], ['do tópico', doTopico]] as const) {
      expect(f, `a função ${nome}`).not.toBe('')
      expect(f, nome).toMatch(/security definer/)
      expect(f, nome).toMatch(/set search_path = ''/)
      expect(f, `${nome}: tranca a linha sem esperar`).toMatch(/for update skip locked/)
      expect(f, `${nome}: nenhum upsert que espera a linha`).not.toMatch(/do update/)
      expect(f, `${nome}: a linha nova não espera`).toMatch(/do nothing/)
      expect(f, `${nome}: a rede apagada não ganha sinal`).toMatch(/not exists \(select 1 from public\.tenants t where t\.id = p_tenant\)/)
    }
    expect(daRede).toMatch(/'comissoes_sinais', 'crm_quadro_sinais', 'automacoes_sinais', 'prontuario_sinais', 'financeiro_sinais'/)
    for (const assinatura of ['private.sinal_da_rede_sem_esperar(text, uuid)', 'private.sinal_do_topico_sem_esperar(uuid, text, text)']) {
      expect(sql).toContain(`revoke all on function ${assinatura} from public, anon, authenticated;`)
      expect(sql).toContain(`grant execute on function ${assinatura} to service_role;`)
    }
  })

  it('nenhum gatilho de sinal marca com o upsert que segura a linha', () => {
    expect(sql).toContain('create or replace function pg_temp.trocar_no_corpo')
    const rede: Record<string, string> = {
      'public.on_crm_quadro_mudou()': 'crm_quadro_sinais',
      'public.on_comissoes_mudaram()': 'comissoes_sinais',
      'public.on_automacoes_mudaram()': 'automacoes_sinais',
      'public.on_prontuario_mudou()': 'prontuario_sinais',
    }
    for (const [fn, tabela] of Object.entries(rede)) {
      const t = troca(fn)
      expect(t, fn).toContain(`insert into public.${tabela} (tenant_id, mudou_em) values (v_tenant, now())`)
      expect(t, fn).toContain('do update set mudou_em = excluded.mudou_em')
      expect(t, fn).toContain(`perform private.sinal_da_rede_sem_esperar('${tabela}', v_tenant);`)
      expect(t, fn).toMatch(/array\[1\]\s*$/)
    }
    const m = troca('private.marcar_sinal()')
    expect(m).toContain('insert into public.sinais (tenant_id, topico, chave, mudou_em) values (v_tenant, v_topico, v_chave, now())')
    expect(m).toContain('perform private.sinal_do_topico_sem_esperar(v_tenant, v_topico, v_chave);')
    const l = troca('private.sinal_da_linha_do_tempo()')
    expect(l).toContain('insert into public.sinais (tenant_id, topico, chave, mudou_em)')
    expect(l).toContain("perform private.sinal_do_topico_sem_esperar(x.tenant_id, 'conversa', x.chave)")
    expect(l).toMatch(/array\[1, 1\]\s*$/)
  })

  it('o sinal do dinheiro se marca linha a linha, pela mesma função', () => {
    const f = corpo('private.on_financeiro_mudou_linha')
    expect(f).not.toBe('')
    expect(f).toMatch(/perform private\.sinal_da_rede_sem_esperar\('financeiro_sinais', v_tenant\)/)
    expect(f).not.toMatch(/insert into public\.financeiro_sinais/)
    for (const g of ['trg_sinal_financeiro_ins', 'trg_sinal_financeiro_upd', 'trg_sinal_financeiro_del']) {
      expect(sql).toContain(`drop trigger if exists ${g} on public.financial_transactions;`)
    }
    expect(sql).toMatch(/create constraint trigger trg_sinal_financeiro\s+after insert or update or delete on public\.financial_transactions\s+deferrable initially deferred\s+for each row execute function private\.on_financeiro_mudou_linha\(\);/)
  })

  it('todo gatilho de sinal passa a marcar no fim da transação (adiado)', () => {
    for (const fn of GATILHOS_DE_SINAL) expect(sql, fn).toContain(`'${fn}'::regprocedure`)
    expect(sql).toMatch(/'CREATE TRIGGER ', 'CREATE CONSTRAINT TRIGGER '/)
    expect(sql).toMatch(/' FOR EACH ROW ', ' DEFERRABLE INITIALLY DEFERRED FOR EACH ROW '/)
    // A conferência: nenhum gatilho dessas funções fica marcando na hora.
    expect(sql).toMatch(/tgconstraint = 0[\s\S]*raise exception/)
  })

  it('a publicação do Realtime e as políticas dos sinais não mudam', () => {
    expect(sql).not.toMatch(/alter publication/i)
    expect(sql).not.toMatch(/(create|drop|alter) policy/i)
  })

  it('nenhuma migration depois desta cria gatilho de sinal que marca na hora', () => {
    const funcoes = /execute (?:function|procedure) (?:private\.marcar_sinal|private\.sinal_da_linha_do_tempo|(?:public\.)?on_crm_quadro_mudou|(?:public\.)?on_comissoes_mudaram|(?:public\.)?on_automacoes_mudaram|(?:public\.)?on_prontuario_mudou|private\.on_financeiro_mudou)/i
    for (const f of depois) {
      const texto = readFileSync(join(DIR, f), 'utf8').replace(/--[^\n]*/g, '')
      for (const g of texto.match(/create\s+(?:or\s+replace\s+)?trigger\b[^;]*;/gi) ?? []) {
        expect(funcoes.test(g), `${f}: gatilho de sinal que marca na hora — é "create constraint trigger … deferrable initially deferred" e marca por private.sinal_*_sem_esperar`).toBe(false)
      }
    }
  })
})

/**
 * O resto do D5: o cadeado da numeração da comanda (um por rede,
 * `pg_advisory_xact_lock(hashtext('comanda:' || rede))`, no gatilho que numera
 * a comanda nova) era pego no MEIO da transação. A venda de produto baixava os
 * lotes e DEPOIS lançava o pagamento (que abre a comanda); a conclusão do
 * atendimento abria a comanda e DEPOIS baixava os insumos. Com o mesmo produto
 * nas duas, ao mesmo tempo: uma segurava a comanda e esperava o lote, a outra
 * segurava o lote e esperava a comanda.
 *
 * A correção (decisão do Claude, 01/12, 56ª): as funções que abrem comanda e
 * mexem em lote pegam o cadeado da comanda NO COMEÇO, antes de qualquer lote
 * (o mesmo hash; o cadeado é da transação e pegá-lo de novo não espera).
 */
const ARQ_COMANDA = '20270104300002_comanda_trava_antes_dos_lotes.sql'
const brutoComanda = existsSync(join(DIR, ARQ_COMANDA)) ? readFileSync(join(DIR, ARQ_COMANDA), 'utf8') : ''
const sqlComanda = brutoComanda.replace(/--[^\n]*/g, '')

describe('a comanda e o lote se pegam sempre na mesma ordem', () => {
  it('a migration existe e termina recarregando o PostgREST', () => {
    expect(sqlComanda, `supabase/migrations/${ARQ_COMANDA}`).not.toBe('')
    expect(brutoComanda.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })

  it('a trava da comanda é o mesmo cadeado do gatilho que numera a comanda', () => {
    const numera = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()
      .filter(f => readFileSync(join(DIR, f), 'utf8').includes('function private.comanda_numero()'))
    expect(numera.length, 'a migration do gatilho que numera a comanda').toBeGreaterThan(0)
    expect(readFileSync(join(DIR, numera.at(-1)!), 'utf8')).toContain("pg_advisory_xact_lock(hashtext('comanda:' || new.tenant_id::text))")
    const i = sqlComanda.indexOf('create or replace function private.comanda_numero_trava(p_tenant uuid)')
    expect(i, 'a função da trava').toBeGreaterThan(-1)
    const f = sqlComanda.slice(i, sqlComanda.indexOf('$$;', i))
    expect(f).toContain("pg_advisory_xact_lock(hashtext('comanda:' || p_tenant::text))")
    expect(f).toMatch(/security definer/)
    expect(f).toMatch(/set search_path = ''/)
    expect(sqlComanda).toContain('revoke all on function private.comanda_numero_trava(uuid) from public, anon, authenticated;')
    expect(sqlComanda).toContain('grant execute on function private.comanda_numero_trava(uuid) to service_role;')
  })

  it('quem abre comanda e mexe em lote pega a comanda logo no começo', () => {
    expect(sqlComanda).toContain('create or replace function pg_temp.trocar_no_corpo')
    const funcoes = [
      'public.concluir_atendimento(uuid, uuid, uuid, text, jsonb)',
      'public.produto_vender_itens(uuid, uuid, uuid, uuid, uuid, jsonb, numeric, jsonb)',
      'public.produto_vender(uuid, uuid, uuid, uuid, uuid, integer, numeric, jsonb)',
      'public.produto_devolver_itens(uuid, uuid, uuid, text, text, jsonb, boolean, text, numeric, boolean, text, jsonb)',
    ]
    for (const fn of funcoes) {
      const i = sqlComanda.indexOf(`'${fn}'::regprocedure`)
      expect(i, fn).toBeGreaterThan(-1)
      const chamada = sqlComanda.slice(i, sqlComanda.indexOf('\n);', i))
      const [de, para] = [...chamada.matchAll(/\$t\$([\s\S]*?)\$t\$/g)].map(m => m[1]!)
      expect(de, `${fn}: o trecho é o começo do corpo`).toMatch(/^begin\n/)
      expect(para, `${fn}: a trava é a primeira coisa`).toMatch(/^begin\n  (if not coalesce\(p_simular, false\) then\n    )?perform private\.comanda_numero_trava\(p_tenant\);\n/)
      expect(para!.endsWith(de!.replace(/^begin\n/, '')), `${fn}: o resto fica igual`).toBe(true)
      expect(chamada, fn).toMatch(/array\[1\]\s*$/)
    }
  })
})
