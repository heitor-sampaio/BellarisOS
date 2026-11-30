import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EMPTY_CORE, type MetricsCore } from '@/lib/metrics/queries'
import * as visaoGeral from '@/lib/metrics/visao-geral'

/**
 * D2 da 50ª simulação (FV-02; CLAUDE.md §11, a aba Financeiro só com o
 * Financeiro em Ver; o Heitor, 23/11: "financeiro é uma coisa, vendas é
 * outra. financeiro ve entrada/saida/lucro, tudo"): quem tem os Relatórios sem
 * o Financeiro recebia no payload de /admin/reports o caixa (revenueCash
 * 2.210), as despesas (200) e as comissões (530). A seção zerava só o `core` e
 * o `corePrev`; o núcleo do "Status dos agendamentos" (`agendaDoPeriodo`, um
 * `getCoreDosModulos` inteiro) ia intacto para a tela. O que a pessoa não vê
 * nem sai do servidor — em TODO núcleo que a seção manda.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const nucleo: MetricsCore = {
  ...EMPTY_CORE,
  revenueCash: 2210, revenuePending: 300, expensesCash: 200, serviceRevenue: 2210,
  appointmentsCompleted: 14, appointmentsTotal: 15, appointmentsCancelled: 1,
  commissionsOpen: 530, commissionsPaid: 151, newClients: 14, appointmentsCharged: 14,
}

type Tirar = (n: MetricsCore, o: { veCaixa: boolean; verComissoes: boolean }) => MetricsCore
const tirar = () => (visaoGeral as Record<string, unknown>).semODinheiroQueNaoVe as Tirar | undefined

describe('o núcleo sem o dinheiro que a pessoa não vê', () => {
  it('é uma função só, em lib/metrics/visao-geral', () => {
    expect(tirar(), 'semODinheiroQueNaoVe em lib/metrics/visao-geral').toBeTypeOf('function')
  })

  it('sem o Financeiro: sem o caixa, o a receber, as despesas e as comissões; a agenda fica', () => {
    const n = tirar()!(nucleo, { veCaixa: false, verComissoes: false })
    expect(n).toMatchObject({ revenueCash: 0, revenuePending: 0, expensesCash: 0, commissionsOpen: 0, commissionsPaid: 0 })
    expect(n).toMatchObject({ appointmentsCompleted: 14, appointmentsTotal: 15, appointmentsCancelled: 1, newClients: 14 })
    // Não mexe no núcleo que recebeu (o mesmo objeto pode servir a outra conta).
    expect(nucleo.revenueCash).toBe(2210)
  })

  it('com o Financeiro, tudo', () => {
    expect(tirar()!(nucleo, { veCaixa: true, verComissoes: true })).toEqual(nucleo)
  })

  it('a seção passa POR ELA todo núcleo que manda à tela — também o do "Status dos agendamentos"', () => {
    const s = fonte('components/admin/reports-bi-section.tsx').replace(/\r/g, '')
    for (const prop of ['core', 'corePrev', 'agendaDoPeriodo']) {
      const linha = s.match(new RegExp(`\\n\\s+${prop}=\\{([^}]+)\\}`))?.[1] ?? ''
      expect(linha, `${prop}= vai à tela sem o dinheiro`).toMatch(/semODinheiroQueNaoVe\(|^(core|corePrev|agendaDoPeriodo)DaTela$/)
    }
    expect(s).toMatch(/semODinheiroQueNaoVe\(agendaDoPeriodo/)
  })
})
