import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O cartão "Responda a sua ficha de saúde" do Início do app (15ª A33 = 16ª
 * A11; FI-09) dava "Agendamento não encontrado." (D6 da 48ª, C13: o
 * atendimento do dia). O Início oferecia a ficha pelo agendamento do CARTÃO
 * (`nextAppt`: o em andamento ou o primeiro dos "Próximos", que inclui o "Na
 * clínica" e o "Em atendimento" — `STATUS_DO_PROXIMO`), e a action
 * `abrirMinhaFichaDeSaude` só abre pelo agendado ou confirmado com o horário
 * por vir. A cliente marcada "Na clínica" antes da hora via o cartão, e o
 * clique recusava. A escolha agora é UMA: o Início, a página da ficha e a
 * action usam o mesmo agendamento (decisão do Claude, 29/11, pelo princípio 3).
 */
const raiz = join(__dirname, '..')
const fonte = (arq: string) => readFileSync(join(raiz, arq), 'utf8')

const agora = new Date('2026-11-29T12:00:00.000Z')
const daqui = (min: number) => new Date(agora.getTime() + min * 60_000).toISOString()

describe('D6 da 48ª: o cartão da ficha de saúde só aparece pelo agendamento que a action abre', () => {
  it('o caso: a cliente "Na clínica" antes da hora — o cartão do Início a escolhia, e a action recusa', async () => {
    const { separarAgendaDoPortal } = await import('@/lib/clientes/agenda-do-portal')
    const { abreAFichaPeloAgendamento } = await import('@/lib/pre-atendimento/oferta-no-app')
    const jaChegou = { id: 'ag-hoje', status: 'ARRIVED', scheduled_at: daqui(20), duration_min: 60 }
    // O cartão do Início (o "Próximo agendamento") é este…
    expect(separarAgendaDoPortal([jaChegou], agora).proximos[0]?.id).toBe('ag-hoje')
    // …e a ficha não se abre por ele.
    expect(abreAFichaPeloAgendamento(jaChegou, agora)).toBe(false)
  })

  it('abre pelo agendado ou confirmado com o horário por vir; não pelo passado nem pelo que já está na clínica', async () => {
    const { abreAFichaPeloAgendamento } = await import('@/lib/pre-atendimento/oferta-no-app')
    expect(abreAFichaPeloAgendamento({ status: 'SCHEDULED', scheduled_at: daqui(60) }, agora)).toBe(true)
    expect(abreAFichaPeloAgendamento({ status: 'CONFIRMED', scheduled_at: daqui(60) }, agora)).toBe(true)
    expect(abreAFichaPeloAgendamento({ status: 'SCHEDULED', scheduled_at: daqui(-5) }, agora)).toBe(false)
    expect(abreAFichaPeloAgendamento({ status: 'IN_PROGRESS', scheduled_at: daqui(30) }, agora)).toBe(false)
    expect(abreAFichaPeloAgendamento({ status: 'CANCELLED', scheduled_at: daqui(30) }, agora)).toBe(false)
    expect(abreAFichaPeloAgendamento(null, agora)).toBe(false)
  })

  it('a action confere pela mesma regra', () => {
    const a = fonte('actions/pre-atendimento-cliente.ts')
    const corpo = a.slice(a.indexOf('export async function abrirMinhaFichaDeSaude'))
    expect(corpo).toMatch(/abreAFichaPeloAgendamento\(ag\)/)
  })

  it('o Início e a página da ficha escolhem o agendamento pela mesma busca, que lê os mesmos status', () => {
    const ficha = fonte('lib/pre-atendimento/ficha.ts')
    const busca = ficha.slice(ficha.indexOf('export async function agendamentoDaFichaDeSaude'))
    expect(busca).toMatch(/\.in\('status', \[\.\.\.STATUS_QUE_ABREM_A_FICHA\]\)/)
    const oferta = ficha.slice(ficha.indexOf('export async function ofertaDaFichaDaCliente'))
    expect(oferta).toMatch(/agendamentoDaFichaDeSaude\(admin, clientId\)/)

    const home = fonte('app/[slug]/cliente/home/page.tsx')
    expect(home).toMatch(/agendamentoDaFichaDeSaude\(admin, ctx\.clientId!\)/)
    // O agendamento do cartão (o em andamento, o "Na clínica") não decide mais a oferta.
    expect(home).not.toMatch(/proximoAgendamentoId: proximoFuturo/)
  })
})
