import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R78 (o Heitor, 02/12): "O ideal é que sempre salve automaticamente a qualquer
 * mudança, em ambos os casos, assim evita que a profisisonal perca um plano só
 * pq nao clicou em salvar."
 *
 * Na ficha, no atendimento e na página do plano (Tratamentos), o editor do plano
 * grava sozinho a cada mudança: espera curta entre teclas, uma gravação por vez,
 * a última vence, e o erro dito na tela. O plano novo nasce na PRIMEIRA mudança
 * (abrir o editor não grava nada). Saem o "Salvar plano" e o rascunho da aba
 * ("Continuar o plano não salvo"/"Descartar").
 */

const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

describe('a gravação automática do plano', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  async function criar(gravar: () => Promise<import('@/lib/plano-de-tratamento/gravacao-automatica').ResultadoDaGravacao>) {
    const { criarGravacaoAutomatica } = await import('@/lib/plano-de-tratamento/gravacao-automatica')
    const estados: string[] = []
    const g = criarGravacaoAutomatica({ gravar, aoMudar: e => estados.push(e.tipo), esperaMs: 500 })
    return { g, estados }
  }

  it('espera as teclas pararem: várias mudanças seguidas são uma gravação', async () => {
    const gravar = vi.fn(async () => ({ ok: true as const }))
    const { g, estados } = await criar(gravar)
    g.mudou(); await vi.advanceTimersByTimeAsync(200)
    g.mudou(); await vi.advanceTimersByTimeAsync(200)
    g.mudou()
    expect(gravar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(500)
    expect(gravar).toHaveBeenCalledTimes(1)
    expect(estados).toEqual(['salvando', 'salvo'])
  })

  it('uma gravação por vez, e a última mudança vence', async () => {
    let soltar: () => void = () => {}
    let emCurso = 0
    let maximo = 0
    const gravar = vi.fn(() => {
      emCurso++; maximo = Math.max(maximo, emCurso)
      return new Promise<{ ok: true }>(r => { soltar = () => { emCurso--; r({ ok: true }) } })
    })
    const { g } = await criar(gravar)
    g.mudou(); await vi.advanceTimersByTimeAsync(500)
    expect(gravar).toHaveBeenCalledTimes(1)
    // Mudou de novo com a primeira ainda gravando: não sai uma segunda junto.
    g.mudou(); await vi.advanceTimersByTimeAsync(500)
    expect(gravar).toHaveBeenCalledTimes(1)
    soltar(); await vi.advanceTimersByTimeAsync(0)
    // A primeira terminou: a mudança que chegou no meio grava em seguida.
    expect(gravar).toHaveBeenCalledTimes(2)
    soltar(); await vi.advanceTimersByTimeAsync(0)
    expect(maximo).toBe(1)
    expect(g.estado().tipo).toBe('salvo')
    expect(g.pendente()).toBe(false)
  })

  it('a recusa fica na tela e nunca vira "Salvo"; a próxima mudança tenta de novo', async () => {
    const gravar = vi.fn(async () => ({ erro: 'Este plano já foi fechado e não pode mais ser alterado.' }))
    const { g, estados } = await criar(gravar)
    g.mudou(); await vi.advanceTimersByTimeAsync(500)
    expect(g.estado()).toEqual({ tipo: 'erro', mensagem: 'Este plano já foi fechado e não pode mais ser alterado.' })
    expect(estados).not.toContain('salvo')
    expect(g.pendente()).toBe(true)
    gravar.mockResolvedValueOnce({ ok: true } as never)
    g.mudou(); await vi.advanceTimersByTimeAsync(500)
    expect(gravar).toHaveBeenCalledTimes(2)
    expect(g.estado().tipo).toBe('salvo')
  })

  it('a sessão ainda sem procedimento espera (não é erro nem "Salvo")', async () => {
    const gravar = vi.fn(async () => ({ espera: 'A sessão 1 está sem procedimento: inclua um ou tire a sessão.' }))
    const { g } = await criar(gravar)
    g.mudou(); await vi.advanceTimersByTimeAsync(500)
    expect(g.estado()).toEqual({ tipo: 'espera', mensagem: 'A sessão 1 está sem procedimento: inclua um ou tire a sessão.' })
    expect(g.pendente()).toBe(true)
  })

  it('"agora" grava na hora o que espera (o aceite usa o que está na tela)', async () => {
    const gravar = vi.fn(async () => ({ ok: true as const }))
    const { g } = await criar(gravar)
    g.mudou()
    const fim = await g.agora()
    expect(gravar).toHaveBeenCalledTimes(1)
    expect(fim.tipo).toBe('salvo')
    // E a espera que ficou para trás não grava de novo.
    await vi.advanceTimersByTimeAsync(1000)
    expect(gravar).toHaveBeenCalledTimes(1)
  })

  it('sem mudança, nada se grava', async () => {
    const gravar = vi.fn(async () => ({ ok: true as const }))
    const { g } = await criar(gravar)
    expect((await g.agora()).tipo).toBe('parado')
    expect(gravar).not.toHaveBeenCalled()
  })
})

describe('o editor e o Planejamento gravam sozinhos', () => {
  const editor = () => fonte('components/branch/treatment-plan-editor.tsx')
  const planejamento = () => fonte('components/branch/planejamento-tratamento.tsx')

  it('o "Salvar plano" sai; o retorno é o estado da gravação', () => {
    expect(editor()).not.toContain('Salvar plano')
    expect(editor()).toContain('criarGravacaoAutomatica(')
    expect(editor()).toContain('data-gravacao-do-plano')
    expect(editor()).toContain("'Salvo'")
  })

  it('o rascunho da aba sai: o plano não fica mais "não salvo"', () => {
    expect(planejamento()).not.toContain('Continuar o plano não salvo')
    expect(planejamento()).not.toContain('PlanoNaoSalvo')
    expect(planejamento()).not.toContain('data-plano-nao-salvo')
    expect(planejamento()).not.toContain('O plano é criado ao salvar')
    expect(fonte('lib/atendimento/rascunho.ts')).not.toContain('PlanoNaoSalvo')
  })

  it('o plano novo nasce na primeira gravação (salvarPlanoNovo), e o aceite grava o que está na tela antes', () => {
    const p = planejamento()
    expect(p).toContain('salvarPlanoNovo(')
    expect(p).toContain('gravarAgora()')
    expect(p).not.toContain('salvarPlanoDoCliente(aberto.id, editorRef.current.getSessions()')
  })
})
