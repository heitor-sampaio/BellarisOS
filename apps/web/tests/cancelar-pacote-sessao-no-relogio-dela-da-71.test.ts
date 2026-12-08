import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * D2 da 71ª simulação (2026-12-08; indicadores FU-02 e FU-04,
 * vendas-financeiro PA-12, princípio 3).
 *
 * No portal de Vila Rica (horário de Cuiabá), a janela "Cancelar o pacote"
 * listava a sessão 2 da C02, agendada em Santana do Araguaia às 10:00
 * (horário de Brasília), como "terça, 08/12 às 09:00", sem dizer o relógio:
 * a hora saía no relógio do portal. O pacote é da rede e a sessão fica na
 * unidade dela: a hora sai no relógio dessa unidade e, quando não é o da tela,
 * diz qual é.
 */
const WEB = path.resolve(__dirname, '..')
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(WEB, ...p), 'utf8')
const sp = (s: string) => s.replace(/[  ]/g, ' ')

describe('D2: a sessão agendada no relógio da unidade dela', () => {
  const sessao = { id: 's2', quando: '2026-12-08T13:00:00.000Z', preco: 130, procedimento: 'Limpeza', profissional: 'Dra. Sueli' }

  it('em Santana vista do portal de Vila Rica: "terça, 08/12 às 10:00 (horário de Brasília)"', async () => {
    const { quandoDaSessaoAgendada } = await import('@/lib/pacotes/cancelamento')
    expect(sp(quandoDaSessaoAgendada({ ...sessao, fuso: 'America/Sao_Paulo' }, 'America/Cuiaba'))).toBe('terça, 08/12 às 10:00 (horário de Brasília)')
  })

  it('no relógio da tela, sem nota', async () => {
    const { quandoDaSessaoAgendada } = await import('@/lib/pacotes/cancelamento')
    expect(sp(quandoDaSessaoAgendada({ ...sessao, fuso: 'America/Cuiaba' }, 'America/Cuiaba'))).toBe('terça, 08/12 às 09:00')
  })

  it('sem o fuso da sessão lido, o da tela (a prévia de antes)', async () => {
    const { quandoDaSessaoAgendada } = await import('@/lib/pacotes/cancelamento')
    expect(sp(quandoDaSessaoAgendada({ ...sessao, fuso: null }, 'America/Cuiaba'))).toBe('terça, 08/12 às 09:00')
  })

  it('as duas prévias (pacote e plano) leem o fuso da unidade de cada sessão, e a janela o usa', () => {
    expect(fonte('actions', 'pacotes.ts')).toMatch(/comOFusoDasSessoes\(/)
    expect(fonte('actions', 'treatment-plans.ts')).toMatch(/comOFusoDasSessoes\(/)
    const janela = fonte('components', 'shared', 'cancelar-pacote.tsx')
    expect(janela).toMatch(/quandoDaSessaoAgendada\(a, fuso\)/)
    expect(janela).not.toMatch(/formatarNoFuso\(a\.quando/)
  })
})
