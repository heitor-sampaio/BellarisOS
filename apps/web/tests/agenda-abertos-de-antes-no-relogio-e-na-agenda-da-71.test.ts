import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * D1 e A1 da 71ª simulação (2026-12-08), o aviso dos agendamentos de dias
 * anteriores (atendimento AG-25; indicadores FU-02 e FU-04; CLAUDE.md §14).
 *
 * - D1: em Plácido de Castro (horário de Rio Branco) o aviso dizia
 *   "07/12 15:15 Dulcineia" para o agendamento das 13:15 da grade; em Vila Rica
 *   (horário de Cuiabá), 16:30 e 22:00 para 15:30 e 21:00. A hora saía no
 *   relógio de Brasília, sem dizer qual. Sai no relógio da unidade do
 *   agendamento e, quando não é o da tela, diz qual é (`relogioSeOutro`).
 * - A1: cada linha levava à tela do atendimento, que abre "Você não tem acesso
 *   a esta área" para quem tem a Agenda e não o Atendimento. Para essa pessoa
 *   a linha abre o agendamento na agenda, no dia dele (`?agendamento=`, o
 *   caminho da busca, D5 da 29ª), onde ela marca a falta, remarca ou cancela.
 */
const WEB = path.resolve(__dirname, '..')
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(WEB, ...p), 'utf8')
const sp = (s: string) => s.replace(/[  ]/g, ' ')

const RIO_BRANCO = 'America/Rio_Branco'
const CUIABA = 'America/Cuiaba'
const BRASILIA = 'America/Sao_Paulo'
const item = (x: Partial<{ id: string; scheduledAt: string; fuso: string; branchId: string }> = {}) => ({
  id: 'ag1', scheduledAt: '2026-12-07T18:15:00.000Z', fuso: RIO_BRANCO, branchId: 'b1', ...x,
})

describe('D1: a hora do aviso sai no relógio da unidade do agendamento', () => {
  it('na tela da unidade de Rio Branco: "07/12 13:15", sem repetir o relógio que a tela já diz', async () => {
    const { quandoDoAbertoDeAntes } = await import('@/lib/agenda/abertos-de-antes-na-tela')
    expect(sp(quandoDoAbertoDeAntes(item(), RIO_BRANCO))).toBe('07/12 13:15')
  })

  it('no painel da rede (régua de Brasília): "07/12 13:15 (horário de Rio Branco)"', async () => {
    const { quandoDoAbertoDeAntes } = await import('@/lib/agenda/abertos-de-antes-na-tela')
    expect(sp(quandoDoAbertoDeAntes(item(), BRASILIA))).toBe('07/12 13:15 (horário de Rio Branco)')
  })

  it('Vila Rica: as 21:00 de Cuiabá não viram 22:00', async () => {
    const { quandoDoAbertoDeAntes } = await import('@/lib/agenda/abertos-de-antes-na-tela')
    expect(sp(quandoDoAbertoDeAntes(item({ scheduledAt: '2026-12-08T01:00:00.000Z', fuso: CUIABA }), CUIABA))).toBe('07/12 21:00')
  })

  it('a métrica lê o fuso e a unidade de cada agendamento', () => {
    const m = fonte('lib', 'metrics', 'abertos-de-antes.ts')
    expect(m).toMatch(/branches!inner\(tenant_id, name, fuso\)/)
    expect(m).toMatch(/fuso:/)
    expect(m).toMatch(/branchId:/)
  })

  it('as três telas passam o relógio delas ao aviso', () => {
    expect(fonte('app', '[slug]', 'agenda', 'page.tsx')).toMatch(/<AbertosDeAntes[^>]*relogioDaTela=\{fusoDaTela\}/)
    expect(fonte('app', '[slug]', 'dashboard', 'page.tsx')).toMatch(/<AbertosDeAntes[^>]*relogioDaTela=\{fuso\}/)
    // O painel da rede não diz relógio: a régua é a de Brasília (o padrão).
    const c = fonte('components', 'branch', 'abertos-de-antes.tsx')
    expect(c).toMatch(/quandoDoAbertoDeAntes\(/)
    expect(c).not.toMatch(/partsInTZ\(new Date\(iso\)\)/)
  })
})

describe('A1: quem tem a Agenda sem o Atendimento abre o agendamento na agenda', () => {
  it('sem o Atendimento: a agenda no dia do agendamento (no relógio da unidade), com ele aberto', async () => {
    const { destinoDoAbertoDeAntes } = await import('@/lib/agenda/abertos-de-antes-na-tela')
    const ag = item({ scheduledAt: '2026-12-08T03:30:00.000Z', fuso: RIO_BRANCO })
    // 22:30 de 07/12 em Rio Branco (00:30 de 08/12 em Brasília): o dia é 07/12.
    expect(destinoDoAbertoDeAntes('/guajiru/agenda', ag, { abreNaAgenda: true, naRede: false }))
      .toBe('/guajiru/agenda?date=2026-12-07&agendamento=ag1')
  })

  it('no portal da rede, com a unidade do agendamento', async () => {
    const { destinoDoAbertoDeAntes } = await import('@/lib/agenda/abertos-de-antes-na-tela')
    expect(destinoDoAbertoDeAntes('/admin/agenda', item(), { abreNaAgenda: true, naRede: true }))
      .toBe('/admin/agenda?date=2026-12-07&unidade=b1&agendamento=ag1')
  })

  it('com o Atendimento, a tela do atendimento, como sempre', async () => {
    const { destinoDoAbertoDeAntes } = await import('@/lib/agenda/abertos-de-antes-na-tela')
    expect(destinoDoAbertoDeAntes('/guajiru/agenda', item(), { abreNaAgenda: false, naRede: false })).toBe('/guajiru/agenda/ag1')
  })

  it('as três telas decidem pelo Atendimento em Ver', () => {
    for (const p of [['app', '[slug]', 'agenda', 'page.tsx'], ['app', '[slug]', 'dashboard', 'page.tsx'], ['app', 'admin', 'dashboard', 'page.tsx']]) {
      expect(fonte(...p), p.join('/')).toMatch(/<AbertosDeAntes[^>]*abreNaAgenda=\{!can\(ctx, 'atendimento', 'VIEW'\)\}/)
    }
    expect(fonte('components', 'branch', 'abertos-de-antes.tsx')).toMatch(/destinoDoAbertoDeAntes\(/)
  })
})
