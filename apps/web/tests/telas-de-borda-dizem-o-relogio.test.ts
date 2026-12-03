import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * A1 a A4 da 65ª simulação (indicadores FU-04: "Quando a unidade não está no
 * horário de Brasília, a tela diz qual é o relógio"; "Vale em toda tela que
 * mostra hora"; FU-02: o horário de funcionamento, o portal da cliente, o CRM,
 * o texto do lembrete). Na rede de Manaus, quatro telas de borda mostravam a
 * hora sem o relógio, ao lado de telas que já o diziam:
 * - A1: o cartão da unidade no Início do app ("Seg a dom, 00:00–24:00") e a
 *   linha "<quem atende> atende: …" do passo da data;
 * - A2: o aviso de remarcado e de cancelado no sino do app ("Drenagem
 *   linfática de 03/12 às 08:00"). Decisão do Claude (65ª, FU-02 "o texto do
 *   lembrete"): o texto diz a hora no relógio da unidade e, fora de Brasília,
 *   o nome do relógio junto da hora;
 * - A3: "Horários livres" no agendar pelo card do CRM e o "Agendado 03/12
 *   03:30" do card;
 * - A4: o "Próximos agendamentos · sex, 04/12 às 10:00" da busca do topo.
 * Decisão do Claude, 03/12 (65ª), pela FU-04.
 */

const WEB = join(__dirname, '..')
const fonte = (f: string) => readFileSync(join(WEB, f), 'utf8')
const texto = (html: string) => html.replace(/<[^>]+>/g, '')
const MANAUS = 'America/Manaus'

async function noFuso(elemento: ReactElement, fuso: string | null): Promise<string> {
  const { FusoProvider } = await import('@/components/shared/fuso')
  return texto(renderToStaticMarkup(fuso ? createElement(FusoProvider, { fuso } as Parameters<typeof FusoProvider>[0], elemento) : elemento))
}

describe('A1 da 65ª: o app da cliente diz o relógio do horário de funcionamento', () => {
  async function cartao() {
    const { CartaoDaUnidade } = await import('@/components/client-portal/cartao-da-unidade')
    return createElement(CartaoDaUnidade, {
      unidade: { nome: 'Vitória Régia Centro', endereco: null, telefone: null, whatsapp: null, ligar: null, horario: ['Seg a dom, 00:00–24:00'] },
    })
  }
  it('o cartão da unidade no Início: "Horário de Manaus" junto do horário', async () => {
    const t = await noFuso(await cartao(), MANAUS)
    expect(t).toContain('Seg a dom, 00:00–24:00')
    expect(t).toContain('Horário de Manaus')
  })
  it('em Brasília, o cartão não diz nada a mais', async () => {
    expect(await noFuso(await cartao(), null)).not.toContain('Horário de')
  })
  it('o passo da data: a linha "<quem atende> atende: …" leva a nota, como os horários', () => {
    const w = fonte('components/client-portal/new-appointment-wizard.tsx')
    expect(w).toMatch(/\{prof\.name\} atende: \{prof\.horario\.join\(' · '\)\}\s*<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
  })
})

describe('A2 da 65ª: o aviso de remarcado e de cancelado diz o relógio da unidade', () => {
  it('fora de Brasília, o nome do relógio junto da hora; em Brasília, nada', async () => {
    const { quandoNoAviso } = await import('@/lib/appointments/texto-do-aviso') as unknown as {
      quandoNoAviso: (iso: string, fuso?: string) => string
    }
    expect(quandoNoAviso, 'quandoNoAviso').toBeTypeOf('function')
    // 08:00 de Manaus = 12:00Z.
    expect(quandoNoAviso('2026-12-03T12:00:00Z', MANAUS)).toBe('03/12 às 08:00 (horário de Manaus)')
    expect(quandoNoAviso('2026-12-03T12:00:00Z')).toBe('03/12 às 09:00')
  })
  it('os textos à cliente saem com ele', async () => {
    const { quandoNoAviso, textoDoRemarcado, textoDoCancelado } = await import('@/lib/appointments/texto-do-aviso') as unknown as {
      quandoNoAviso: (iso: string, fuso?: string) => string
      textoDoRemarcado: (p: string, q: string, u: string | null) => string
      textoDoCancelado: (p: string, q: string, u: string | null, m: string | null) => string
    }
    const quando = quandoNoAviso('2026-12-03T12:00:00Z', MANAUS)
    expect(textoDoRemarcado('Drenagem linfática', quando, null)).toBe('Novo horário: Drenagem linfática em 03/12 às 08:00 (horário de Manaus).')
    expect(textoDoCancelado('Drenagem linfática', quando, null, null)).toBe('Drenagem linfática de 03/12 às 08:00 (horário de Manaus).')
  })
  it('o sino da cliente usa o quando com o relógio (marcado, remarcado, cancelado)', () => {
    const a = fonte('lib/appointments/avisos.ts')
    expect(a).toMatch(/body: textoDoHorarioMarcado\(c\.procedureName, quandoNoAviso\(c\.scheduledAt, c\.fuso\)/)
    expect(a).toMatch(/body: textoDoCancelado\(c\.procedureName, quandoNoAviso\(c\.scheduledAt, c\.fuso\)/)
    expect(a).toMatch(/body: textoDoRemarcado\(c\.procedureName, quandoNoAviso\(c\.scheduledAt, c\.fuso\)/)
  })
})

describe('A3 da 65ª: o agendar pelo card e o card do CRM dizem o relógio', () => {
  it('"Horários livres" diz o relógio da UNIDADE escolhida, e a hora escolhida vale nele', () => {
    const p = fonte('components/admin/inbox-lead-panel.tsx')
    const modal = p.slice(p.indexOf('export function ScheduleModal'))
    expect(modal).toMatch(/const fusoDaUnidade = data\?\.fuso \?\? fuso/)
    expect(modal).toMatch(/`Horários livres · \$\{slots\.length\}` : 'Horário'\}<span style=\{\{ textTransform: 'none', letterSpacing: 0 \}\}><NotaDoFuso fuso=\{fusoDaUnidade\} prefixo=" · " \/><\/span>/)
    // A conversão (o relógio da unidade) tem teste de comportamento em
    // tests/relogio-da-unidade-do-agendamento-no-crm-e-na-busca.test.ts.
    expect(modal).not.toMatch(/instanteNoFuso\(date, slot, fuso\)/)
  })
  it('getCrmSchedulingData devolve o fuso da unidade', () => {
    const s = fonte('actions/crm-scheduling.ts')
    expect(s).toMatch(/export interface CrmSchedulingData \{[^}]*fuso:\s+string/)
    const ler = s.slice(s.indexOf('export async function getCrmSchedulingData'), s.indexOf('async function contatoDaConversa'))
    expect(ler).toMatch(/fusoDaUnidade\(ctx\.tenantId!?, branchId\)/)
    expect(ler).toMatch(/\n\s+fuso,\r?\n\s+\}/)
  })
  it('o card: "Agendado 03/12 03:30 · Horário de Manaus"', () => {
    const b = fonte('components/branch/crm-board.tsx')
    expect(b).toMatch(/Agendado \{quandoNoCard\(lead\.proximo_agendamento, lead\.proximo_agendamento_fuso \?\? null, fuso\)\}\{noRelogioDaTela\(lead\.proximo_agendamento_fuso, fuso\) && <NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>\}/)
  })
})

describe('A4 da 65ª: a busca do topo diz o relógio do próximo agendamento', () => {
  const linha = {
    tipo: 'agendamento', id: 'a1', titulo: 'Francilene', subtitulo: 'Drenagem',
    // 10:00 de Manaus de sex, 04/12 = 14:00Z.
    extra: { quando: '2026-12-04T14:00:00Z', profissional: 'Dra. Socorro', unidade: 'Centro' },
  }
  it('fora de Brasília: "sex, 04/12 às 10:00 (horário de Manaus)"', async () => {
    const { resultadoDaLinha } = await import('@/lib/busca/formatar')
    expect(resultadoDaLinha(linha, MANAUS)?.subtitulo).toBe('sex, 04/12 às 10:00 (horário de Manaus) · Drenagem · Dra. Socorro · Centro')
  })
  it('em Brasília, como era', async () => {
    const { resultadoDaLinha } = await import('@/lib/busca/formatar')
    expect(resultadoDaLinha(linha)?.subtitulo).toBe('sex, 04/12 às 11:00 · Drenagem · Dra. Socorro · Centro')
  })
})
