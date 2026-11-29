import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D5 da 48ª simulação (crm-inbox:OP-30, "o pacote menos o cancelado";
 * princípio 3). No Estúdio Bergamota, a A05 comprou o pacote de R$ 480,00 no
 * débito; ele foi cancelado e estornado, e o card ganho voltou a "R$ 480,00
 * estimado" — o valor da oportunidade, como se ela nunca tivesse comprado. O
 * sinal do quadro (`crm_sinais_do_quadro`) tirava o pacote cancelado da conta,
 * e `valorDoCard` só dizia "vendido" com o valor acima de zero. Houve compra:
 * o card diz o vendido que ficou ("R$ 0,00 vendido"). A compra cancelada
 * inteira não sugere "Comprou X… Mover para Fechado" (o `compra` vem nulo) e
 * não esconde uma compra de verdade mais antiga.
 */

const MONO = join(__dirname, '..', '..', '..')
const pasta = join(MONO, 'supabase', 'migrations')
const migrations = readdirSync(pasta).filter(n => n.endsWith('.sql')).sort()
  .map(n => ({ nome: n, sql: readFileSync(join(pasta, n), 'utf8') }))

function ultimaDefinicao(funcao: string): string {
  const re = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${funcao.replace('.', '\\.')}\\s*\\(`, 'i')
  let achada = ''
  for (const m of migrations) {
    const i = m.sql.search(re)
    if (i < 0) continue
    const resto = m.sql.slice(i)
    const abre = /\$[a-z_]*\$/i.exec(resto)!
    const fecha = resto.indexOf(abre[0], abre.index + abre[0].length)
    achada = resto.slice(0, fecha + abre[0].length)
  }
  return achada
}

describe('D5: o card da compra cancelada diz o vendido que ficou [OP-30, 3]', () => {
  it('o vendido de R$ 0,00 é vendido, não cai no estimado', async () => {
    const { valorDoCard } = await import('@/lib/crm/valor-do-card')
    expect(valorDoCard({ compra_valor: 0, value: 480, lead_procedures: [] })).toEqual({ valor: 0, tipo: 'vendido', rotulo: 'vendido' })
    // Sem compra, o estimado segue valendo.
    expect(valorDoCard({ compra_valor: null, value: 480, lead_procedures: [] })).toEqual({ valor: 480, tipo: 'estimado', rotulo: 'estimado' })
  })

  it('a compra cancelada inteira não sugere o ganho, e o card ganho segue dizendo o vendido', async () => {
    const { compraNoCard } = await import('@/lib/crm/sinais-do-card')
    const cancelada = { proximoAgendamento: null, compraEm: '2026-11-29T11:00:00Z', compra: null, compraValor: 0 }
    const lead = { created_at: '2026-11-29T10:00:00Z' }
    expect(compraNoCard(lead, cancelada, 'WON')).toEqual({ compra: null, compraValor: 0 })
    expect(compraNoCard(lead, cancelada, 'OPEN')).toEqual({ compra: null, compraValor: 0 })
  })

  it('o sinal do quadro conta o pacote, o pré-pago e o plano cancelados (o que ficou), e prefere a compra que ficou', () => {
    const def = ultimaDefinicao('public.crm_sinais_do_quadro')
    expect(def).not.toBe('')
    // O pacote cancelado entra (era `cp.cancelado_em is null`), com o preço menos o cancelado.
    expect(def).not.toMatch(/cp\.cancelado_em is null/)
    expect(def).toMatch(/coalesce\(cp\.price, 0\) - coalesce\(cp\.valor_cancelado, 0\)/)
    // O pré-pago menos as unidades canceladas, e o plano cancelado que foi pago.
    expect(def).toMatch(/procedure_sale_units/)
    expect(def).toMatch(/tp\.cancelado_em is not null/)
    // A cancelada inteira não vira "Comprou X" e perde para a compra que ficou.
    expect(def).toMatch(/order by k\.client_id, \(k\.o_que is null\), k\.em desc/)
    // O que já valia (CRM-02, C-1).
    expect(def).toMatch(/not\s+cp\.de_fora/)
    expect(def).not.toMatch(/aceito_em/)
  })
})
