import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R61 (o Heitor, 30/11: "Mostra, como os Relatórios (a proposta)"; D4 da 50ª,
 * TM-03): o dashboard (da rede e da unidade) mostra o Ticket médio também a quem
 * não tem o Financeiro, como os Relatórios desde 23/11 ("ticket médio é
 * parametro/metrica, não é algo/operação financeira"). O resto do dinheiro
 * (faturamento, custo, lucro, os rankings de valor) segue só com o Financeiro.
 * Na vista pessoal, o ticket continua o DELA.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('o dashboard da rede', () => {
  const pagina = fonte('app/admin/dashboard/page.tsx')
  const tela = fonte('components/admin/admin-dashboard-view.tsx')
  it('passa o ticket à tela sem a régua do dinheiro', () => {
    expect(pagina).toMatch(/ticketMedio=\{ticketMedio\}/)
    expect(pagina).toMatch(/clientesQuePagaram=\{clientesQuePagaram\}/)
    expect(pagina).not.toMatch(/ticketMedio=\{veDinheiro \?/)
  })
  it('a tela desenha o cartão do ticket em toda fileira de cartões', () => {
    const i = tela.indexOf('label="Ticket médio"')
    const antes = tela.slice(tela.lastIndexOf('<KpiCard', i) - 40, tela.lastIndexOf('<KpiCard', i))
    expect(antes).not.toMatch(/veCartoesDeDinheiro &&/)
  })
  it('o ranking de unidades (com a receita) segue só com o dinheiro', () => {
    expect(pagina).toMatch(/branchStats=\{veDinheiro \? branchStats : \[\]\}/)
    expect(pagina).toMatch(/totalRevenue=\{veDinheiro \? totalRevenue : 0\}/)
  })
})

describe('o dashboard da unidade', () => {
  const pagina = fonte('app/[slug]/dashboard/page.tsx')
  it('lê o ticket para toda fileira de cartões, não só para quem vê o dinheiro', () => {
    expect(pagina).toMatch(/\(mostraDinheiro \|\| mostraAgenda\)\s*\?\s*getTicketMedio\(doDinheiro\)/)
  })
  it('o cartão do ticket não pede o dinheiro', () => {
    const i = pagina.indexOf('{/* Ticket médio */}')
    expect(i).toBeGreaterThan(0)
    expect(pagina.slice(i, i + 80)).not.toMatch(/mostraDinheiro &&/)
  })
})
