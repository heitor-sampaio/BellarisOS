import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as historico from '@/lib/clients/historico-do-agendamento'

/**
 * D4 da 47ª simulação (FU-02: "Todo dia e toda hora de uma unidade saem no fuso
 * dela" — também na ficha): a "Linha do tempo" (aba Histórico) escrevia cada
 * evento no relógio do PORTAL de quem olhava. A sessão concluída em Naviraí às
 * 03:59 (UTC−4) saía 04:59 para quem olhava da rede e 03:59 para quem olhava
 * de Naviraí; o evento de Marechal saía 03:27 para quem estava em Naviraí. O
 * evento de um agendamento sai no relógio da unidade DELE (a unidade já estava
 * à mão: é a que o evento diz). Decisão do Claude, 29/11, pela FU-02.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('a linha do tempo da ficha, no relógio da unidade do evento', () => {
  it('cada evento de agendamento leva o fuso da unidade dele; o resto fica como veio', () => {
    const comOFuso = (historico as Record<string, unknown>).comOFusoDoAgendamento as
      (<E extends { agendamentoId?: string | null; fuso?: string | null }>(eventos: E[], fusoDe: ReadonlyMap<string, string>) => E[]) | undefined
    expect(typeof comOFuso, 'comOFusoDoAgendamento existe').toBe('function')
    const fusos = new Map([['ag-navirai', 'America/Campo_Grande'], ['ag-marechal', 'America/Sao_Paulo']])
    const eventos: { id: string; agendamentoId: string | null; fuso?: string | null }[] = [
      { id: '1', agendamentoId: 'ag-navirai' },
      { id: '2', agendamentoId: 'ag-marechal' },
      { id: '3', agendamentoId: null },
      { id: '4', agendamentoId: 'ag-de-outra-ficha' },
    ]
    const r = comOFuso!(eventos, fusos)
    expect(r.map(e => e.fuso ?? null)).toEqual(['America/Campo_Grande', 'America/Sao_Paulo', null, null])
  })
  it('a linha formata a hora pelo fuso do evento (o da tela só sem ele)', () => {
    const ficha = fonte('components/branch/client-profile.tsx')
    expect(ficha).toMatch(/fmtHistoryDate\(ev\.date, ev\.fuso \?\? fuso\)/)
    expect(ficha).not.toMatch(/fmtHistoryDate\(ev\.date, fuso\)/)
  })
  it('as duas fichas (a da unidade e a da rede) põem o fuso nos eventos', () => {
    for (const p of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      expect(fonte(p), p).toMatch(/comOFusoDoAgendamento\(/)
    }
  })
})
