import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * FU-05 (Indicadores) e a Decisão D2 da 54ª (decisão do Claude, 01/12, pela FU-04): o
 * pacote da LGPD é da rede e usa o fuso da rede, e o "gerado em" diz qual é o relógio
 * quando não é o de Brasília ("horário de Porto Velho"). A Puçá, de Porto Velho, lia a
 * hora certa sem saber de que relógio.
 */
describe('o "gerado em" do pacote da LGPD diz o relógio', () => {
  const agora = new Date('2026-12-01T14:05:00.000Z')

  it('fora de Brasília: "gerado em 01/12/2026 10:05 (horário de Porto Velho)"', async () => {
    const { geradoEmDoPacote } = await import('@/lib/lgpd/gerado-em')
    expect(geradoEmDoPacote(agora, 'America/Porto_Velho')).toMatch(/^gerado em 01\/12\/2026,? 10:05 \(horário de Porto Velho\)$/)
  })

  it('no de Brasília, só a hora', async () => {
    const { geradoEmDoPacote } = await import('@/lib/lgpd/gerado-em')
    expect(geradoEmDoPacote(agora, 'America/Sao_Paulo')).toMatch(/^gerado em 01\/12\/2026,? 11:05$/)
  })

  it('o PDF do pacote usa a frase', () => {
    const fonte = readFileSync(path.join(__dirname, '..', 'lib', 'lgpd', 'export.ts'), 'utf8')
    expect(fonte).toMatch(/subtitle: `\$\{client\.name\} · \$\{geradoEmDoPacote\(new Date\(\), fuso\)\}`/)
  })
})
