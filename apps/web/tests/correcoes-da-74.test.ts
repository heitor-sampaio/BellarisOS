import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gravacoesDaUnidade, linhasDoCsvDaAuditoria } from '@/lib/auditoria/frase'
import type { RegistroDaAuditoria } from '@/lib/auditoria/tipos'
import { horaQueFoiAgendada } from '@/lib/clients/historico-do-agendamento'
import { gatilhosQueViraramModelo, recusaDoTipoDaCampanha } from '@/lib/notifications/tipo-da-campanha'
import { contaDePontosNoPacote } from '@/lib/lgpd/fidelidade-no-pacote'
import { mudouOCep, CEP_NAO_ENCONTRADO } from '@/lib/cep'

/**
 * As correções da 74ª simulação (2026-12-08).
 */
const raiz = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8')

let id = 5000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-08T20:06:24.000Z', branch_id: null, client_id: null, tabela: 'tags', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Dalvina', ator_tipo: 'membro',
  incompleto: false, ...x,
} as RegistroDaAuditoria)
const nomes = {
  clientes: { c1: 'A04 Pequiá' }, membros: {}, unidades: { bg: 'Barra do Garças', ar: 'Aragarças' },
  produtos: { p1: 'Máscara' },
}

describe('D1 da 74ª: a aba Vendas não depende do schema private', () => {
  it('a metrics_vendas leva a regra do nome do plano escrita nela, sem private.nome_do_plano', () => {
    const sql = ler('../../supabase/migrations/20270121100001_vendas_o_nome_do_plano_sem_o_schema_private.sql')
    const para = sql.split("array[$t$'PLANO', rec.em, private.nome_do_plano(tp.id, tp.name),$t$],")[1] ?? ''
    expect(para).toMatch(/public\.treatment_plan_sessions/)
    expect(para).not.toMatch(/private\./)
  })
})

describe('D2 da 74ª: a transferência é da unidade de onde o produto saiu (AD-23)', () => {
  const transferencia = () => [
    r({ tabela: 'stock_movements', branch_id: 'ar', depois: { type: 'TRANSFER_IN', quantity: 10, product_id: 'p1' } }),
    r({ tabela: 'stock_movements', branch_id: 'bg', depois: { type: 'TRANSFER_OUT', quantity: -10, product_id: 'p1' } }),
    r({ tabela: 'product_batches', branch_id: 'ar', depois: { quantity: 1 } }),
    r({ tabela: 'product_batches', branch_id: 'bg', operacao: 'editou', colunas: ['quantity'], antes: { quantity: 3 }, depois: { quantity: 2 } }),
  ]
  it('o filtro da origem traz a gravação inteira; o do destino, nada', () => {
    expect(gravacoesDaUnidade(transferencia(), nomes, 'bg')).toHaveLength(4)
    expect(gravacoesDaUnidade(transferencia(), nomes, 'ar')).toHaveLength(0)
  })
})

describe('D3 da 74ª: a hora agendada diz o relógio quando a tela ou o evento estão noutro (FU-04)', () => {
  it('nasceu em Aragarças (Brasília), mudou para Barra do Garças (Cuiabá)', () => {
    expect(horaQueFoiAgendada('2026-12-09T13:00:00Z', 'America/Sao_Paulo', ['America/Cuiaba', 'America/Cuiaba']))
      .toBe('09/12/2026 às 10:00 (horário de Brasília)')
  })
  it('no mesmo relógio, sem nota', () => {
    expect(horaQueFoiAgendada('2026-12-09T13:00:00Z', 'America/Sao_Paulo', ['America/Sao_Paulo', null])).toBe('09/12/2026 às 10:00')
  })
  it('as duas fichas usam a régua', () => {
    for (const f of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      expect(ler(f), f).toMatch(/horaQueFoiAgendada\(agendadoPara, fusoDoAgendamento\.get\(unidadeDaEpoca\.get\(a\.id\) \?\? ''\),\s*\[fusoDaTela,/)
    }
  })
})

describe('D4 da 74ª: a Nova campanha não cita os pontos com a fidelidade desligada (PG-02)', () => {
  it('a lista do passo 1 segue a fidelidade', () => {
    expect(gatilhosQueViraramModelo(false).map(g => g.rotulo)).not.toContain('Pontos de fidelidade')
    expect(gatilhosQueViraramModelo(true).map(g => g.rotulo)).toContain('Pontos de fidelidade')
    expect(ler('components/admin/notification-campaign-form.tsx')).toMatch(/gatilhosQueViraramModelo\(fidelidadeLigada\)/)
  })
  it('a recusa não lista os pontos', () => {
    expect(recusaDoTipoDaCampanha({ type: 'AUTOMATED' })).not.toMatch(/pontos/i)
  })
})

describe('D5 da 74ª: a conta de pontos vazia de uma rede sem fidelidade não vai ao pacote da LGPD', () => {
  it('desligado e sem lançamento: fora; com lançamento ou ligado: vai', () => {
    expect(contaDePontosNoPacote({ loyalty_transactions: [] }, false)).toBeNull()
    expect(contaDePontosNoPacote({ loyalty_transactions: [{ points: 10 }] }, false)).not.toBeNull()
    expect(contaDePontosNoPacote({ loyalty_transactions: [] }, true)).not.toBeNull()
    expect(ler('lib/lgpd/export.ts')).toMatch(/contaDePontosNoPacote\(unwrap\('a fidelidade', loyaltyRes\), \(await configDaRede\(/)
  })
})

describe('D6 da 74ª: a assinatura pelo link é da cliente no CSV (AD-22)', () => {
  it('a linha de document_signatures diz a cliente, pelo link', () => {
    const sis = { ator_user_id: null, ator_nome: 'O sistema', ator_tipo: 'sistema' as const }
    const linhas = linhasDoCsvDaAuditoria([
      r({ ...sis, tabela: 'issued_documents', operacao: 'editou', client_id: 'c1', branch_id: 'bg', colunas: ['signed_at', 'status'], depois: { signed_at: '2026-12-08T20:37:06Z', status: 'ASSINADO' } }),
      r({ ...sis, tabela: 'document_signatures', operacao: 'criou' }),
      r({ ...sis, tabela: 'document_sign_links', operacao: 'editou', client_id: 'c1', branch_id: 'bg', colunas: ['used_at'] }),
    ], nomes)
    expect(linhas.map(l => l.quem)).toEqual(['A04 Pequiá, pelo link', 'A04 Pequiá, pelo link', 'A04 Pequiá, pelo link'])
  })
})

describe('D8 da 74ª: o CEP não encontrado avisa e o aviso fica (UN-08)', () => {
  it('o aviso só sai quando o CEP muda', () => {
    expect(mudouOCep('69150-000', '69150000')).toBe(false)
    expect(mudouOCep('69150-001', '69150000')).toBe(true)
    for (const f of ['components/setup/setup-wizard.tsx', 'components/admin/branch-form.tsx', 'components/admin/branch-edit-form.tsx']) {
      expect(ler(f), f).toMatch(/if \(mudouOCep\(v, cepBuscado\)\) setCepError\(null\)/)
    }
  })
  it('a ficha da cliente também avisa', () => {
    const c = ler('components/shared/campos-de-endereco.tsx')
    expect(c).toMatch(/setNaoAchou\(!achado\)/)
    expect(c).toMatch(/CEP_NAO_ENCONTRADO/)
    expect(CEP_NAO_ENCONTRADO).toMatch(/cidade e a UF/)
  })
})

describe('os atritos da 74ª', () => {
  it('a prévia da importação dá o placar sem explicar como lê-lo (princípio 7)', () => {
    const c = ler('components/branch/importador-de-contatos.tsx')
    expect(c).not.toMatch(/só o impossível recusa/)
    expect(c).not.toMatch(/o campo ilegível fica de fora/)
    expect(c).not.toMatch(/de fora e \{comErro === 1 \? 'vai' : 'vão'\} para o relatório/)
  })

  it('a janela da LGPD em preparo se atualiza sozinha (LG-10)', () => {
    const c = ler('components/branch/exportar-lgpd-da-ficha.tsx')
    expect(c).toMatch(/if \(!emPreparo\) return\s*\n\s*const t = setInterval\(/)
  })

  it('o painel de quem só tem os Relatórios mostra o atalho', () => {
    const v = ler('components/admin/admin-dashboard-view.tsx')
    expect(v).toMatch(/const hasAnyWidget = veDinheiro \|\| recorteProprio \|\| MODULOS_COM_QUADRO_NA_REDE\.some/)
    expect(v).not.toMatch(/MODULOS_COM_QUADRO_NA_REDE: readonly AppModule\[\] = \[[^\]]*'reports'/)
    expect(ler('app/[slug]/dashboard/page.tsx')).toMatch(/reports:\s*`\/\$\{slug\}\/reports`/)
  })

  it('a entrada no sistema não aparece no filtro de unidade (AD-25)', () => {
    const entrada = [r({ tabela: 'clients', operacao: 'entrou', client_id: 'c1', ator_tipo: 'cliente', ator_cliente_id: 'c1' } as Partial<RegistroDaAuditoria>)]
    expect(gravacoesDaUnidade(entrada, nomes, 'bg')).toHaveLength(0)
    const ficha = [r({ tabela: 'clients', operacao: 'editou', client_id: 'c1', colunas: ['phone'] })]
    expect(gravacoesDaUnidade(ficha, nomes, 'bg')).toHaveLength(1)
    expect(ler('lib/auditoria/leitura.ts')).toMatch(/and\(branch_id\.is\.null,tabela\.eq\.clients,operacao\.neq\.entrou\)/)
  })
})
