import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TenantContext } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'

/**
 * FU-02 dos Indicadores (o Heitor, 2026-11-11: "Não, deixa a clinica configurar
 * o seu fuso"): "Todo dia e toda hora de uma unidade saem no fuso dela: … as
 * telas (ficha, atendimento, Financeiro …)". E a FN-15: a "Data do pagamento"
 * do lançamento manual é "hoje por padrão, nunca no futuro".
 *
 * D1 da 59ª: o atendimento das 22:00 de 01/12 em Rio Branco (03:00 de 02/12 em
 * UTC, 00:00 em Brasília) aparecia no Prontuário da ficha com 02/12 — o dia de
 * Brasília. O mesmo nos anexos ("Atendimento de …").
 * D2 da 59ª: o "Novo lançamento" nascia com a "Data do pagamento" no dia de
 * Brasília (02/12) às 22:30 de Rio Branco, e o próprio Lançar a recusava como
 * futura (o servidor, `pagoNoDia`, já confere no fuso da unidade).
 */

vi.mock('@/actions/financial', () => ({ createTransactionAdvanced: async () => ({}) }))
vi.mock('@/components/shared/use-maximo-de-vezes', () => ({ useOpcoesDeVezes: () => [1] }))
vi.mock('@/components/shared/campo-da-bandeira', () => ({ CampoDaBandeira: () => null, useFaltaAMaquininha: () => null }))
vi.mock('@/components/shared/aviso-da-taxa', () => ({ AvisoDaTaxa: () => null }))
vi.mock('@/components/shared/resumo-das-vezes', () => ({ DicaDasVezes: () => null }))

const RIO_BRANCO = 'America/Rio_Branco'
// 22:00 de 01/12 em Rio Branco (UTC−5) = 00:00 de 02/12 em Brasília.
const AS_22_DE_RIO_BRANCO = '2026-12-02T03:00:00Z'

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

function ctx(): TenantContext {
  return {
    userId: 'auth-1', internalUserId: 'user-1', userName: 'Iracema', roleLabel: 'Cargo',
    tenantId: 'tenant-1', branchId: null, unidades: null, role: 'BRANCH_ADMIN', roleId: 'role-1', clientId: null,
    permissions: { ...NO_PERMISSIONS, medical_records: 'MANAGE' }, reportTabs: [], providesServices: false,
    isNetworkAdmin: false, isClient: false,
  } as TenantContext
}

afterEach(() => { vi.useRealTimers() })

describe('o dia do atendimento no Prontuário e nos anexos, no fuso da unidade dele', () => {
  it('o registro do atendimento das 22:00 de Rio Branco diz 01/12', async () => {
    const { buildRecordForms } = await import('@/lib/record-forms')
    const [r] = buildRecordForms(
      [{ appointment_id: 'a1', notes: 'Evolução', intercurrences: null, form_data: null, created_at: '2026-12-02T03:40:00Z' }],
      new Map([['a1', 'Limpeza']]),
      new Map([['a1', AS_22_DE_RIO_BRANCO]]),
      new Set(['a1']),
      new Map([['a1', RIO_BRANCO]]),
    )
    expect(r!.diaDoAtendimento).toBe('01/12/2026')
  })

  it('o atendimento em andamento das 22:00 de Rio Branco diz 01/12', async () => {
    const { registrosEmAndamento } = await import('@/lib/prontuario/em-andamento')
    const [r] = registrosEmAndamento([
      { id: 'a1', branchId: 'b1', scheduledAt: AS_22_DE_RIO_BRANCO, procedureName: 'Limpeza', fichaAtual: null, registro: null, fuso: RIO_BRANCO },
    ], ctx())
    expect(r!.diaDoAtendimento).toBe('01/12/2026')
  })

  it('o anexo do atendimento das 22:00 de Rio Branco diz "Atendimento de 01/12/2026"', async () => {
    const { atendimentoDoAnexo } = await import('@/lib/clientes/anexos')
    const a = atendimentoDoAnexo(
      { id: 'a1', scheduled_at: AS_22_DE_RIO_BRANCO, branch_id: 'b1', procedures: { name: 'Limpeza' } },
      { b1: RIO_BRANCO },
    )
    expect(a?.rotulo).toBe('Atendimento de 01/12/2026 · Limpeza')
  })

  it('as duas fichas da cliente levam o fuso da unidade de cada atendimento ao Prontuário e aos anexos', () => {
    for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const p = fonte(pagina)
      expect(p, pagina).toMatch(/lerOsEmAndamento\(admin, ctx, id, apptNameById, fusos\)/)
      expect(p, pagina).toMatch(/buildRecordForms\([\s\S]{0,400}fusoDoAtendimento\)/)
      expect(p, pagina).toMatch(/atendimentoDoAnexo\(d\.atendimento, fusos\)/)
    }
    // Os anexos leem a unidade do atendimento: a ficha da unidade pelo cache, a da rede direto.
    for (const leitura of ['lib/cached-queries.ts', 'app/admin/clients/[id]/page.tsx']) {
      expect(fonte(leitura), leitura).toMatch(/client_documents_appointment_id_fkey\(id, scheduled_at, branch_id, procedures\(name\)\)/)
    }
  })
})

describe('a "Data do pagamento" do Novo lançamento nasce no hoje da unidade', () => {
  async function dataDoPagamento(props: Record<string, unknown>, fusoDaTela: string): Promise<{ valor: string; max: string }> {
    const { FinancialTransactionModal } = await import('@/components/branch/financial-transaction-modal')
    const { FusoProvider } = await import('@/components/shared/fuso')
    // A tela no relógio do portal (o FusoProvider do layout).
    const Tela = () => FusoProvider({ fuso: fusoDaTela, children: createElement(FinancialTransactionModal, props) })
    const html = renderToStaticMarkup(createElement(Tela))
    const input = html.match(/<input[^>]*id="lanc-pago-em"[^>]*>/)?.[0] ?? ''
    return { valor: input.match(/value="([^"]*)"/)?.[1] ?? '', max: input.match(/max="([^"]*)"/)?.[1] ?? '' }
  }

  it('no portal da unidade de Rio Branco, às 22:30 de 01/12, nasce com 01/12 (e o máximo é 01/12)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-02T03:30:00Z'))
    const r = await dataDoPagamento({ branchId: 'b1', slug: 'eirunepe' }, RIO_BRANCO)
    expect(r).toEqual({ valor: '2026-12-01', max: '2026-12-01' })
  })

  it('no portal da rede, com uma unidade só, o hoje é o da unidade (não o do relógio da tela)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-02T03:30:00Z'))
    const r = await dataDoPagamento({ branches: [{ id: 'b1', name: 'Eirunepé', slug: 'eirunepe', fuso: RIO_BRANCO }] }, 'America/Sao_Paulo')
    expect(r).toEqual({ valor: '2026-12-01', max: '2026-12-01' })
  })

  it('a página do Financeiro da rede leva o fuso de cada unidade ao Novo lançamento', () => {
    const p = fonte('app/admin/financeiro/page.tsx')
    expect(p).toMatch(/fuso: fusosDasUnidadesDaRede\[b\.id\]/)
  })
})
