import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fusoComum } from '@/lib/unidades/fuso'
import { rotuloDoAnterior, anteriorComORelogio } from '@/lib/metrics/period'

/**
 * D1 da 65ª simulação (indicadores PI-01, FU-03, FU-04; princípio 3).
 *
 * A [sim] Rede Grumixama tem Noronha (UTC−2) e Vitória de Santo Antão (o
 * relógio de Brasília). No Financeiro da rede com `?unidade=grumixama-noronha`
 * a comparação dizia "sem dados anteriores (01/11 a 03/11 até 03:25)", com a
 * hora de BRASÍLIA e sem "Horário de Fernando de Noronha": a página montava a
 * janela no fuso das unidades da rede inteira (dois relógios, o de Brasília), e
 * o `?unidade=` só filtrava no navegador. No recorte de uma unidade, o relógio
 * é o dela (FU-03: "o fuso comum das unidades na tela"), como no dashboard da
 * rede. Era o pedaço que faltou na D3 da janela da 64ª
 * (`financeiro-da-rede-unidade-filtrada-compara`, sem unidade em outro relógio).
 */
const FUSOS: Record<string, string> = { noronha: 'America/Noronha', vitoria: 'America/Sao_Paulo' }
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDoRecorte: async (_t: string, ids?: readonly string[] | null) => fusoComum((ids ?? Object.keys(FUSOS)).map(id => FUSOS[id])),
}))

const UNIDADES = [
  { id: 'noronha', slug: 'grumixama-noronha' },
  { id: 'vitoria', slug: 'grumixama-vitoria' },
]
// 03/12/2026 às 06:25 UTC: 03:25 em Brasília, 04:25 em Noronha.
const AGORA = new Date('2026-12-03T06:25:00.000Z')

/** O que o cartão diz entre parênteses: o rótulo da página com o relógio da tela (a mesma conta da view). */
async function comparacao(pedida?: string) {
  const { periodoDoFinanceiroDaRede } = await import('@/lib/metrics/periodo-do-financeiro-da-rede')
  const { fuso, periodo, unidadeDoRecorte } = await periodoDoFinanceiroDaRede({
    tenantId: 't1', unidades: UNIDADES, pedida, period: 'month', agora: AGORA,
  })
  return { unidadeDoRecorte, fuso, texto: anteriorComORelogio(rotuloDoAnterior(periodo, fuso, AGORA), fuso) }
}

describe('D1: o Financeiro da rede recortado numa unidade compara no relógio dela', () => {
  it('Noronha pelo endereço: "até 04:25 · Horário de Fernando de Noronha"', async () => {
    const r = await comparacao('grumixama-noronha')
    expect(r.unidadeDoRecorte).toBe('noronha')
    expect(r.texto).toBe('01/11 a 03/11 até 04:25 · Horário de Fernando de Noronha')
  })

  it('Noronha pelo id também', async () => {
    expect((await comparacao('noronha')).texto).toBe('01/11 a 03/11 até 04:25 · Horário de Fernando de Noronha')
  })

  it('a janela do recorte começa na virada do mês de Noronha', async () => {
    const { periodoDoFinanceiroDaRede } = await import('@/lib/metrics/periodo-do-financeiro-da-rede')
    const { periodo } = await periodoDoFinanceiroDaRede({ tenantId: 't1', unidades: UNIDADES, pedida: 'grumixama-noronha', period: 'month', agora: AGORA })
    expect(periodo.from.toISOString()).toBe('2026-12-01T02:00:00.000Z')
    expect(periodo.prevFrom.toISOString()).toBe('2026-11-01T02:00:00.000Z')
  })

  it('Vitória (Brasília): a hora de Brasília, sem nota', async () => {
    expect((await comparacao('grumixama-vitoria')).texto).toBe('01/11 a 03/11 até 03:25')
  })

  it('a rede inteira, com dois relógios: o de Brasília, sem nota (FU-03)', async () => {
    const r = await comparacao()
    expect(r.unidadeDoRecorte).toBeNull()
    expect(r.texto).toBe('01/11 a 03/11 até 03:25')
  })

  it('endereço que não é da rede: a rede inteira', async () => {
    const r = await comparacao('outra-unidade')
    expect(r.unidadeDoRecorte).toBeNull()
    expect(r.fuso).toBe('America/Sao_Paulo')
  })

  it('a página monta o período pelo recorte da URL e o leva à tela', () => {
    const p = fs.readFileSync(path.resolve(__dirname, '..', 'app', 'admin', 'financeiro', 'page.tsx'), 'utf8')
    expect(p).toMatch(/await periodoDoFinanceiroDaRede\(\{[\s\S]{0,200}pedida: sp\.unidade/)
    expect(p).not.toMatch(/resolvePeriod\(/)
    expect(p).toMatch(/unidadeInicial=\{unidadeDoRecorte \?\? ""\}/)
  })
})
