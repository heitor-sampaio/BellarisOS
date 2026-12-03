import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * A6 da 65ª simulação (atendimento AG-40: "escolhe a unidade (das que
 * alcança)"; princípio 7; CLAUDE.md §14, "Botão que a pessoa não pode usar").
 * A Josélia (só Vitória, numa rede de duas unidades) abria um agendamento e
 * via "Mudar de unidade"; ao clicar, a janela só dizia "Não há outra unidade
 * ao seu alcance para onde mudar.". O botão olhava se a REDE tinha uma
 * unidade (`useUmaUnidade`), não o alcance de quem abre.
 *
 * Agora o botão só aparece quando há outra unidade ATIVA ao alcance dela,
 * pela mesma lista que a janela oferece (`unidadesAtivasAoAlcance`, a régua
 * de `opcoesParaMudarDeUnidade`), nos dois portais.
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')

vi.mock('@/lib/cached-queries', () => ({
  getCachedNetworkBranches: async () => [
    { id: 'noronha', name: 'Grumixama Noronha', slug: 'grumixama-noronha' },
    { id: 'vitoria', name: 'Grumixama Vitória', slug: 'grumixama-vitoria' },
  ],
}))

describe('para onde o agendamento pode mudar', () => {
  const haParaOndeMudar = async () => {
    const m = await import('@/lib/agenda/mudar-de-unidade') as Record<string, unknown>
    const f = m.haParaOndeMudar as ((aoAlcance: readonly string[], atual: string | null | undefined) => boolean) | undefined
    expect(typeof f, 'haParaOndeMudar em lib/agenda/mudar-de-unidade').toBe('function')
    return f!
  }

  it('só Vitória ao alcance, o agendamento em Vitória: não há para onde mudar', async () => {
    const f = await haParaOndeMudar()
    expect(f(['vitoria'], 'vitoria')).toBe(false)
    expect(f([], 'vitoria')).toBe(false)
  })

  it('as duas ao alcance: há para onde mudar', async () => {
    const f = await haParaOndeMudar()
    expect(f(['noronha', 'vitoria'], 'vitoria')).toBe(true)
  })

  it('o agendamento numa unidade desativada, com uma ativa ao alcance: há para onde mudar', async () => {
    const f = await haParaOndeMudar()
    expect(f(['vitoria'], 'desativada')).toBe(true)
  })
})

describe('as unidades ativas ao alcance de quem abre', () => {
  const aoAlcance = async (ctx: { tenantId: string; branchId: string | null; unidades: string[] | null }) => {
    const m = await import('@/lib/unidades/ao-alcance') as Record<string, unknown>
    const f = m.unidadesAtivasAoAlcance as ((c: typeof ctx) => Promise<{ id: string; name: string }[]>) | undefined
    expect(typeof f, 'unidadesAtivasAoAlcance em lib/unidades/ao-alcance').toBe('function')
    return (await f!(ctx)).map(u => u.id)
  }

  it('quem tem só Vitória: só Vitória', async () => {
    expect(await aoAlcance({ tenantId: 't', branchId: 'vitoria', unidades: ['vitoria'] })).toEqual(['vitoria'])
  })

  it('"A rede inteira": as ativas da rede', async () => {
    expect(await aoAlcance({ tenantId: 't', branchId: null, unidades: null })).toEqual(['noronha', 'vitoria'])
  })
})

describe('a janela, a action e os dois portais dividem a régua', () => {
  it('o botão decide pelo alcance e pela unidade do agendamento, não pela rede de uma unidade', () => {
    const j = fonte('components', 'branch', 'janela-do-agendamento-acoes.tsx')
    const corpo = j.slice(j.indexOf('export function MudarDeUnidade'))
    expect(corpo).not.toMatch(/useUmaUnidade\(\)/)
    expect(corpo).toMatch(/useUnidadesAoAlcance\(\)/)
    expect(corpo).toMatch(/if \(!haParaOndeMudar\(aoAlcance, unidadeDoAgendamento\)\) return null/)
    const folha = fonte('components', 'branch', 'appointment-sheet.tsx')
    expect(folha).toMatch(/<MudarDeUnidade appointmentId=\{appointment\.id\} unidadeDoAgendamento=\{appointment\.branchId \?\? null\}/)
  })

  it('as duas agendas dizem a unidade do agendamento à janela', () => {
    expect(fonte('components', 'branch', 'agenda-calendar.tsx')).toMatch(/appointment=\{\{ \.\.\.selectedEvent, branchId \}\}/)
    expect(fonte('components', 'admin', 'admin-agenda-view.tsx')).toMatch(/branchId: +selecionado\.branch_id,/)
  })

  it('a action oferece as mesmas unidades', () => {
    const a = fonte('actions', 'appointments.ts')
    const corpo = a.slice(a.indexOf('export async function opcoesParaMudarDeUnidade'), a.indexOf('const EntradaDaMudancaDeUnidade'))
    expect(corpo).toMatch(/\(await unidadesAtivasAoAlcance\(ctx\)\)\.filter\(u => u\.id !== a\.branch_id\)/)
  })

  it('os layouts dos dois portais passam o alcance à tela', () => {
    for (const layout of [fonte('app', '[slug]', 'layout.tsx'), fonte('app', 'admin', 'layout.tsx')]) {
      expect(layout).toMatch(/<UnidadesAoAlcanceProvider ids=\{aoAlcance\}>/)
      expect(layout).toMatch(/\(await unidadesAtivasAoAlcance\(ctx\)\)\.map\(u => u\.id\)/)
    }
  })
})
