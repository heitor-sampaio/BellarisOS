import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { lerMaquininha } from '@/lib/financeiro/maquininhas'

/**
 * O aviso da taxa diz a taxa que vai valer (MQ-10; princípio 3) também a quem
 * dá a baixa no Financeiro sem o PDV (FN-06: "Dar baixa no Financeiro … é de
 * quem tem o PDV ou o Financeiro em Gerenciar"). D3 da 44ª: no "Receber" do
 * Financeiro, quem tinha o Financeiro em Gerenciar (sem o PDV) lia "Não há
 * taxa da maquininha cadastrada para o crédito à vista", e o lançamento saía
 * com os 3% da maquininha (R$ 9,60 em R$ 320). A leitura das maquininhas
 * (`maquininhasParaAVenda`) só mandava as taxas a quem tem o PDV
 * (`podeReceber`): a lista chegava sem nenhuma taxa, e o aviso dizia 0%.
 *
 * O formato é o real: a linha do banco (`lerMaquininha`), a leitura da action
 * e o `AvisoDaTaxa` com o que ela devolve.
 */

let ctx: Record<string, unknown> = {}
let linhas: Record<string, unknown>[] = []
let leitura: unknown = null

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/db', () => ({ gravar: async () => ({}), mensagemDoErro: (e: unknown) => String(e) }))
vi.mock('@/lib/equipe/quem-desfaz', () => ({ adminsAtivasDaRede: async () => ['Lurdete'] }))
vi.mock('@/lib/configuracao-da-rede', () => ({
  mexeNaConfigDaRede: (c: { isNetworkAdmin?: boolean }) => c.isNetworkAdmin === true,
  recusaDaConfigDaRede: () => null,
}))
vi.mock('@/lib/financeiro/vezes-da-rede', () => ({ maquininhasDaRede: async () => linhas.map(lerMaquininha) }))
vi.mock('@/lib/auth', () => {
  const can = (c: { permissions: Record<string, string> }, m: string, n: string) =>
    c.permissions[m] === 'MANAGE' || (n === 'VIEW' && c.permissions[m] === 'VIEW')
  return {
    can,
    getTenantContext: async () => ctx,
    assertPermission: () => {},
    assertRecurso: () => {},
    podeReceber: (c: { permissions: Record<string, string> }) => can(c, 'cashier', 'MANAGE'),
  }
})
vi.mock('@/components/shared/use-maquininhas', () => ({ useMaquininhas: () => leitura }))

const STONE = {
  id: '11111111-1111-4111-8111-111111111111', nome: 'Stone', ordem: 0, max_vezes: null, prazo_dias: 30,
  taxas: { 'DEBIT_CARD:1': 1.5, 'CREDIT_CARD:1': 3, 'CREDIT_CARD:2': 4 }, cobra_por_bandeira: false, por_bandeira: {}, arquivada_em: null,
}
const COM_A_BANDEIRA = { ...STONE, cobra_por_bandeira: true, por_bandeira: { VISA: { taxas: { 'CREDIT_CARD:2': 4.5 } } } }
const CIELO = { ...STONE, id: '22222222-2222-4222-8222-222222222222', nome: 'Cielo', ordem: 1, taxas: { 'CREDIT_CARD:1': 2.5 } }

const SO_O_FINANCEIRO = { tenantId: 't1', isClient: false, isNetworkAdmin: false, permissions: { financial: 'MANAGE' } }

async function lerComo(c: Record<string, unknown>) {
  ctx = c
  const { maquininhasParaAVenda } = await import('@/actions/maquininhas')
  leitura = await maquininhasParaAVenda()
  return leitura as Awaited<ReturnType<typeof maquininhasParaAVenda>>
}

async function aviso(props: { vezes: number; bandeira?: string; maquininha?: string | null; total?: number }) {
  const { AvisoDaTaxa } = await import('@/components/shared/aviso-da-taxa')
  return renderToStaticMarkup(createElement(AvisoDaTaxa, props))
}

beforeEach(() => { linhas = [STONE]; leitura = null })

describe('o aviso da taxa a quem dá a baixa com o Financeiro em Gerenciar (sem o PDV)', () => {
  it('a leitura das maquininhas manda as taxas a quem dá a baixa', async () => {
    const r = await lerComo(SO_O_FINANCEIRO)
    expect(r.lista[0]?.taxas['CREDIT_CARD:1'], 'a taxa do crédito à vista').toBe(3)
    expect(r.mostra, 'ela vê o Financeiro: a taxa e o líquido').toBe(true)
  })

  it('crédito 1x, uma maquininha, sem escolher e sem a bandeira: 3% (R$ 9,60) — a taxa que vai valer', async () => {
    await lerComo(SO_O_FINANCEIRO)
    const html = await aviso({ vezes: 1, bandeira: '', maquininha: '', total: 320 })
    expect(html).not.toContain('Não há taxa')
    expect(html).toContain('3%')
    expect(html).toContain('9,60')
  })

  it('com a bandeira (a maquininha não cobra diferente nela): a mesma taxa', async () => {
    await lerComo(SO_O_FINANCEIRO)
    const html = await aviso({ vezes: 1, bandeira: 'VISA', maquininha: STONE.id, total: 320 })
    expect(html).not.toContain('Não há taxa')
    expect(html).toContain('3%')
  })

  it('a maquininha que cobra por bandeira, sem a do 1x na bandeira: vale a da maquininha (MQ-10)', async () => {
    linhas = [COM_A_BANDEIRA]
    await lerComo(SO_O_FINANCEIRO)
    for (const bandeira of ['', 'VISA']) {
      const html = await aviso({ vezes: 1, bandeira, maquininha: '', total: 320 })
      expect(html, `bandeira "${bandeira}"`).not.toContain('Não há taxa')
      expect(html, `bandeira "${bandeira}"`).toContain('3%')
    }
  })

  it('com duas maquininhas e nenhuma escolhida, nada se afirma (A16 da 26ª); escolhida, a taxa dela', async () => {
    linhas = [STONE, CIELO]
    await lerComo(SO_O_FINANCEIRO)
    expect(await aviso({ vezes: 1, maquininha: '', total: 320 })).toBe('')
    const html = await aviso({ vezes: 1, maquininha: CIELO.id, total: 320 })
    expect(html).toContain('2,5%')
    expect(html).not.toContain('Não há taxa')
  })

  it('sem o PDV e sem o Financeiro em Gerenciar, nada de taxa (quem não recebe nem dá baixa)', async () => {
    const r = await lerComo({ ...SO_O_FINANCEIRO, permissions: { financial: 'VIEW' } })
    expect(r.lista[0]?.taxas).toEqual({})
  })
})
