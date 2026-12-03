import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * D1 da 64ª simulação (02/12): reativar Colinas pôs Colinas no "Atende" da
 * Dra. Telma ("A rede inteira", escolheu à mão Paraíso e Guaraí). O gatilho
 * `atende_na_unidade_nova` lia "atende em todas" pelas unidades ATIVAS na
 * hora: com Colinas desativada, a lista escolhida cobria todas as ativas. O
 * mesmo engano punha a unidade NOVA (Palmas) no "Atende" dela (A3 da revisão),
 * e quem marcou a caixa com Colinas desativada não ganhava Colinas de volta
 * (A4).
 *
 * As regras: a caixa vale em todas as unidades DELA, e as de quem tem "A rede
 * inteira" incluem as que vierem (Q10 e AG-62, o Heitor, 14/11, "Concord.");
 * quem escolheu à mão fica como escolheu (AG-62). Os dados não separavam os
 * dois casos. Decisão do Claude, 02/12 (64ª): a intenção fica gravada em
 * `users.atende_em_todas`, e o gatilho lê a coluna, não as unidades ativas.
 */
const MIGRATIONS = path.resolve(__dirname, '..', '..', '..', 'supabase', 'migrations')

/** A última migration que (re)cria o gatilho: é a que vale no banco. */
function ultimaQueCriaOGatilho(): { arquivo: string; sql: string } {
  const arquivos = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
  let achada: { arquivo: string; sql: string } | null = null
  for (const arquivo of arquivos) {
    const sql = readFileSync(path.join(MIGRATIONS, arquivo), 'utf8')
    if (/create\s+trigger\s+trg_atende_na_unidade_nova/i.test(sql)) achada = { arquivo, sql }
  }
  if (!achada) throw new Error('nenhuma migration cria trg_atende_na_unidade_nova')
  return achada
}

/** O corpo da função `private.atende_na_unidade_nova` naquela migration. */
function corpoDaFuncao(sql: string): string {
  const i = sql.search(/create or replace function private\.atende_na_unidade_nova\(\)/i)
  if (i < 0) return ''
  const fim = sql.indexOf('$function$;', i)
  return sql.slice(i, fim < 0 ? undefined : fim)
}

describe('D1 (64ª): o "Atende" na unidade nova e na reativada lê a intenção gravada', () => {
  it('a coluna da intenção existe, com o padrão "escolheu à mão"', () => {
    const { sql } = ultimaQueCriaOGatilho()
    expect(sql).toMatch(/add column if not exists atende_em_todas boolean not null default false/i)
  })

  it('o gatilho dispara ao criar e ao reativar (is_active de falso para verdadeiro)', () => {
    const { arquivo, sql } = ultimaQueCriaOGatilho()
    const criacao = /create\s+trigger\s+trg_atende_na_unidade_nova\s+([\s\S]*?)for each row/i.exec(sql)?.[1] ?? ''
    expect(criacao, arquivo).toMatch(/after\s+insert\s+or\s+update\s+of\s+is_active\s+on\s+public\.branches/i)
    const f = corpoDaFuncao(sql)
    expect(f, 'só a unidade que passa a ficar ativa').toMatch(/if tg_op = 'UPDATE' and old\.is_active then return new; end if;/)
  })

  it('entra quem está em "atende em todas": a rede inteira, ou a unidade é uma das dela', () => {
    const f = corpoDaFuncao(ultimaQueCriaOGatilho().sql)
    expect(f).toMatch(/u\.atende_em_todas/)
    expect(f).toMatch(/u\.branch_id is null or u\.branch_id = new\.id or new\.id = any\(coalesce\(u\.outras_unidades, '\{\}'\)\)/)
    // O engano: ler "atende em todas" pelas unidades ativas na hora.
    expect(f, 'sem a conta das unidades ativas').not.toMatch(/b\.is_active/)
  })

  it('o backfill liga a intenção de quem hoje atende em todas as ativas que alcança, sem gravar na Auditoria', () => {
    const { sql } = ultimaQueCriaOGatilho()
    expect(sql).toMatch(/set atende_em_todas = true/)
    expect(sql).toMatch(/disable trigger auditoria_upd/)
    expect(sql).toMatch(/enable trigger auditoria_upd/)
  })

  it('a lista vazia desliga a intenção, e o "Atende" ligado sem lista a liga (atende_em_sincronizar)', () => {
    const { sql } = ultimaQueCriaOGatilho()
    expect(sql).toMatch(/private\.atende_em_sincronizar\(\)/)
    expect(sql).toMatch(/if cardinality\(new\.atende_em\) = 0 then\s+new\.atende_em_todas := false;/)
    expect(sql).toMatch(/new\.atende_em_todas := true;/)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })

  it('a lista sem uma unidade ativa dela desliga a intenção, menos na gravação do próprio gatilho de branches (risco 5)', () => {
    const { sql } = ultimaQueCriaOGatilho()
    const faltaUmaAtiva = /elsif exists \(\s*select 1 from branches b\s+where b\.tenant_id = new\.tenant_id and b\.is_active\s+and \(new\.branch_id is null or b\.id = new\.branch_id or b\.id = any\(coalesce\(new\.outras_unidades, '\{\}'\)\)\)\s+and not \(b\.id = any\(new\.atende_em\)\)\)/
    expect(sql).toMatch(faltaUmaAtiva)
    // Várias unidades na mesma instrução: a primeira linha regrava o membro com
    // a segunda já ativa e fora da lista. O gatilho marca a gravação dele.
    expect(corpoDaFuncao(sql)).toMatch(/set_config\('bellaris\.atende_pela_unidade', '1', true\)/)
    expect(corpoDaFuncao(sql)).toMatch(/set_config\('bellaris\.atende_pela_unidade', '', true\)/)
    expect(sql).toMatch(/elsif coalesce\(current_setting\('bellaris\.atende_pela_unidade', true\), ''\) = '1' then/)
  })

  it('a lista gravada fora da Equipe (sem o cabeçalho e sem o modo) que cobre as ativas dela fica em "todas"', () => {
    const { sql } = ultimaQueCriaOGatilho()
    expect(sql).toMatch(/elsif tg_op = 'UPDATE' and new\.atende_em is distinct from old\.atende_em\s+and new\.atende_em_todas is not distinct from old\.atende_em_todas\s+and coalesce\(nullif\(current_setting\('request\.headers', true\), ''\)::jsonb ->> 'x-bellaris-atende-escolhido', ''\) <> '1' then\s+new\.atende_em_todas := true;/)
  })
})
