import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LIMITES_PADRAO } from '@estetica-os/types'

/**
 * O teto da automação conta só as vezes em que ela de fato falou com a cliente
 * (o Heitor, 17/12, fora da lista, R121: "Conta só as vezes em que a automação
 * de fato falou com a cliente"; EV-07).
 *
 * Na Conferência 2 (11/12, rede AU3) três execuções seguidas pararam com "já
 * falou 3× (teto: 3)", e no dia só UMA tinha falado com a cliente (e o aviso
 * dela ficou guardado no sino). A conta somava toda execução `ok`/`esperando`
 * com a cliente no contexto: o "Não mandou", as paradas pelo próprio teto e a
 * que só esperava.
 *
 * Agora conta o passo "Mandar mensagem" que mandou (`resumo.enviada = true`),
 * hoje, de uma execução real (não o ensaio) desta automação e desta cliente.
 * Não contam: o "Não mandou", a parada pelo teto, o envio que falhou, o aviso
 * guardado no sino (AX-04: `enviada: false`), a que espera sem ter mandado e o
 * ensaio. Uma execução que mandou duas mensagens é um contato só, e a execução
 * de agora não se conta.
 */

type Linha = { run_id: string; automation_runs: { contexto: { cliente?: { id?: string } } | null } }

const filtros: Array<[string, unknown[]]> = []
let linhas: Linha[] = []

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const q: Record<string, unknown> = {}
    for (const m of ['from', 'select', 'eq', 'gte', 'in', 'neq']) {
      q[m] = (...args: unknown[]) => { filtros.push([m, args]); return q }
    }
    q.then = (ok: (r: { data: Linha[]; error: null }) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok)
    return q
  },
}))

const run = (id: string, cliente: string | null): Linha => ({
  run_id: id, automation_runs: { contexto: cliente ? { cliente: { id: cliente } } : null },
})

beforeEach(() => { filtros.length = 0; linhas = [] })

describe('o teto conta só as vezes em que a automação falou com a cliente', () => {
  it('lê os passos "Mandar mensagem" que mandaram, hoje, das execuções reais desta automação', async () => {
    const { falouHojeCom } = await import('@/lib/automacoes/limites')
    await falouHojeCom('auto-1', 'cli-1', 'America/Sao_Paulo')
    const tem = (m: string, ...args: unknown[]) => filtros.some(([mm, a]) => mm === m && JSON.stringify(a) === JSON.stringify(args))
    expect(tem('from', 'automation_run_steps')).toBe(true)
    expect(tem('eq', 'tipo', 'acao.mensagem')).toBe(true)
    expect(tem('eq', 'status', 'ok')).toBe(true)
    expect(tem('eq', 'resumo->>enviada', 'true')).toBe(true)
    expect(tem('eq', 'automation_runs.automation_id', 'auto-1')).toBe(true)
    expect(tem('eq', 'automation_runs.simulacao', false)).toBe(true)
    expect(filtros.some(([m, a]) => m === 'gte' && a[0] === 'created_at')).toBe(true)
  })

  it('conta uma vez por execução, só desta cliente, e não a execução de agora', async () => {
    const { falouHojeCom } = await import('@/lib/automacoes/limites')
    linhas = [
      run('r1', 'cli-1'), run('r1', 'cli-1'), // a mesma execução, duas mensagens: um contato
      run('r2', 'cli-1'),
      run('r3', 'cli-2'),                     // outra cliente
      run('r4', 'cli-1'),                     // a execução de agora
    ]
    expect(await falouHojeCom('auto-1', 'cli-1', 'America/Sao_Paulo', 'r4')).toBe(2)
    expect(await falouHojeCom('auto-1', 'cli-1', 'America/Sao_Paulo')).toBe(3)
  })

  it('a frase do teto diz quantas vezes falou de fato', async () => {
    const { podeFalarCom } = await import('@/lib/automacoes/limites')
    linhas = [run('r1', 'cli-1')]
    const limites = { ...LIMITES_PADRAO, silencioDe: null, silencioAte: null, tetoPorClienteDia: 1 }
    const v = await podeFalarCom('auto-1', 'cli-1', limites, new Date(), 'America/Sao_Paulo', 'r9')
    expect(v.liberado).toBe(false)
    expect(v.motivo).toBe('Esta automação já falou 1× com este cliente hoje (teto: 1).')
    linhas = []
    const livre = await podeFalarCom('auto-1', 'cli-1', limites, new Date(), 'America/Sao_Paulo', 'r9')
    expect(livre.liberado).toBe(true)
  })
})
