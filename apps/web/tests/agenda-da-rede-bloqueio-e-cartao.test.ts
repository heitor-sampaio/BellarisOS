import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unidadesDoBloqueio } from '@/lib/agenda/bloqueio'
import { linhasDosRotulos } from '@/lib/agenda/desenho'

const fonte = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

// D6 da 55ª (AG-08; Decisão C1 do relatório: o bloqueio da pessoa vale em todas
// as unidades dela): na agenda da rede, o bloqueio de dia inteiro da Dra.
// Benvinda, feito em Altamira, aparecia só na coluna de Altamira, e valia
// também em Santarém (o servidor recusava o agendamento lá).
describe('o bloqueio da pessoa na agenda da rede: em cada coluna em que ela atende', () => {
  const quemAtende = { altamira: ['benvinda', 'jacirema'], santarem: ['benvinda'] }
  const daBenvinda = { branchId: 'altamira', professionalId: 'benvinda', roomId: null }

  it('nas duas unidades em que ela atende', () => {
    expect(unidadesDoBloqueio(daBenvinda, quemAtende, ['altamira', 'santarem'])).toEqual(['altamira', 'santarem'])
  })
  it('com a agenda recortada numa unidade, só na dela; a unidade em que foi feito, só se está na tela', () => {
    expect(unidadesDoBloqueio(daBenvinda, quemAtende, ['santarem'])).toEqual(['santarem'])
    expect(unidadesDoBloqueio({ ...daBenvinda, professionalId: 'jacirema' }, quemAtende, ['santarem'])).toEqual([])
  })
  it('o da sala fica na unidade da sala', () => {
    expect(unidadesDoBloqueio({ branchId: 'altamira', professionalId: null, roomId: 'sala-1' }, quemAtende, ['altamira', 'santarem'])).toEqual(['altamira'])
  })
  it('a página lê os bloqueios de quem atende nas unidades da tela, e a grade os desenha por unidadesDoBloqueio', () => {
    const pagina = fonte('app/admin/agenda/page.tsx')
    expect(pagina).toMatch(/bloqueiosDoPeriodo\(ctx\.tenantId!, \{[^}]*profissionais:/)
    expect(pagina).toMatch(/unidadesDoBloqueio\(/)
    expect(fonte('components/admin/admin-agenda-view.tsx')).toMatch(/bloqueios\.filter\(bl => bl\.unidades\.includes\(b\.id\)\)/)
  })
})

// A5 da 55ª (princípio 7; design.md): o feriado bloqueado da pessoa e da sala,
// os dois do dia inteiro, punham os dois rótulos no mesmo lugar, um sobre o outro.
describe('os rótulos dos bloqueios que começam juntos não se sobrepõem', () => {
  it('o segundo desce uma linha; o que começa longe fica na dele', () => {
    expect(linhasDosRotulos([0, 0], 20)).toEqual([0, 1])
    expect(linhasDosRotulos([0, 100], 20)).toEqual([0, 0])
    expect(linhasDosRotulos([0, 0, 0], 20)).toEqual([0, 1, 2])
    expect(linhasDosRotulos([0, 10], 20), 'a 10 px ainda encosta').toEqual([0, 1])
    expect(linhasDosRotulos([0, 25], 20), 'o de 25 px abaixo já não encosta').toEqual([0, 0])
  })
  it('a grade da rede passa a linha ao rótulo', () => {
    expect(fonte('components/admin/admin-agenda-view.tsx')).toMatch(/<BlocoDoBloqueio[^>]*linhaDoRotulo=\{/)
    expect(fonte('components/shared/bloqueio-da-agenda.tsx')).toMatch(/top: top \+ 2 \+ linhaDoRotulo \* ALTURA_DO_ROTULO/)
  })
})

// A4 da 55ª (AG-24; princípio 7): o cartão de 30 min da agenda da rede mostrava
// só o procedimento — a cliente e quem atende ficavam abaixo, cortados. Como o
// cartão da agenda da unidade: no curto, duas linhas, a cliente e "procedimento
// · quem atende".
describe('o cartão da agenda da rede diz a cliente e quem atende no espaço que houver', () => {
  it('o curto junta o procedimento e quem atende numa linha, abaixo da cliente', () => {
    const f = fonte('components/admin/admin-agenda-view.tsx')
    expect(f).toMatch(/const compacto = h < 56/)
    expect(f).toMatch(/data-cliente-do-cartao/)
    expect(f).toMatch(/compacto[\s\S]{0,200}data-procedimento-do-cartao[\s\S]{0,400}a\.procedures\?\.name \?\? '—'\} · \{quemDoCartao\}/)
  })
})
