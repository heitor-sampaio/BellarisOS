import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R78 (o Heitor, 02/12): "O ideal é que sempre salve automaticamente a qualquer
 * mudança, em ambos os casos, assim evita que a profisisonal perca um plano só
 * pq nao clicou em salvar." E (02/12): "sim, o cartão da avaliação também grava
 * sozinho".
 *
 * Os achados da revisão da gravação automática (decisões do Claude, 02/12, R78):
 * 1. a gravação que termina depois de o Planejamento sair da tela não reabre o plano;
 * 2. a sessão sem procedimento não segura o resto do plano que já existe (só o
 *    plano novo espera o primeiro procedimento), e o "voltar" espera a gravação;
 * 3. a gravação automática não emite documentos nem revalida a ficha: isso é do
 *    ponto final (sair do editor, aceitar, "Cliente vai pensar");
 * 4. reabrir o plano espera a gravação pendente dele;
 * 5. o id do plano novo nasce no navegador (a resposta perdida não cria um
 *    segundo plano), e a primeira gravação confere a sessão, o desconto e os
 *    procedimentos ANTES de criar o plano.
 */

const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8').replace(/\r\n/g, '\n')
const corpoDe = (texto: string, inicio: string) => {
  const i = texto.indexOf(inicio)
  expect(i, inicio).toBeGreaterThanOrEqual(0)
  return texto.slice(i, texto.indexOf('\n}\n', i) + 2)
}
const trechoDe = (texto: string, inicio: string, fim: string) => {
  const i = texto.indexOf(inicio)
  expect(i, inicio).toBeGreaterThanOrEqual(0)
  return texto.slice(i, texto.indexOf(fim, i + inicio.length))
}

describe('2. a sessão sem procedimento não segura o resto', () => {
  const com = (n: number) => ({ procedures: Array.from({ length: n }, (_, i) => ({ procedureId: `p${i}` })) })

  it('no plano que existe, grava sem as sessões vazias e diz o que falta', async () => {
    const { sessoesParaGravar } = await import('@/lib/plano-de-tratamento/gravacao-automatica')
    const r = sessoesParaGravar([com(1), com(0), com(2)], true)
    expect(r).toEqual({ sessoes: [com(1), com(2)], aviso: 'A sessão 2 está sem procedimento: inclua um ou tire a sessão.' })
    // Todas vazias: o plano que existe fica sem sessões (o que está na tela).
    expect(sessoesParaGravar([com(0)], true)).toEqual({ sessoes: [], aviso: 'A sessão 1 está sem procedimento: inclua um ou tire a sessão.' })
  })

  it('o plano novo espera o primeiro procedimento; com um, nasce sem as vazias', async () => {
    const { sessoesParaGravar } = await import('@/lib/plano-de-tratamento/gravacao-automatica')
    expect(sessoesParaGravar([com(0)], false)).toEqual({ espera: 'A sessão 1 está sem procedimento: inclua um ou tire a sessão.' })
    expect(sessoesParaGravar([com(1), com(0)], false))
      .toEqual({ sessoes: [com(1)], aviso: 'A sessão 2 está sem procedimento: inclua um ou tire a sessão.' })
    // Sem sessão nenhuma (só a observação), nada a esperar.
    expect(sessoesParaGravar([], false)).toEqual({ sessoes: [], aviso: null })
  })

  describe('a fila', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('gravou o resto: a tela diz o que falta, sem "Salvo", e nada fica pendente', async () => {
      const { criarGravacaoAutomatica } = await import('@/lib/plano-de-tratamento/gravacao-automatica')
      const gravar = vi.fn(async () => ({ ok: true as const, aviso: 'A sessão 2 está sem procedimento: inclua um ou tire a sessão.' }))
      const estados: string[] = []
      const g = criarGravacaoAutomatica({ gravar, aoMudar: e => estados.push(e.tipo), esperaMs: 500 })
      g.mudou(); await vi.advanceTimersByTimeAsync(500)
      expect(gravar).toHaveBeenCalledTimes(1)
      expect(g.estado()).toEqual({ tipo: 'espera', mensagem: 'A sessão 2 está sem procedimento: inclua um ou tire a sessão.' })
      expect(estados).not.toContain('salvo')
      expect(g.pendente()).toBe(false)
      // O aceite lê o que falta, sem gravar de novo o que já gravou.
      expect((await g.agora()).tipo).toBe('espera')
      expect(gravar).toHaveBeenCalledTimes(1)
    })
  })

  it('o editor grava pelo sessoesParaGravar (não espera por qualquer sessão vazia)', () => {
    const e = fonte('components/branch/treatment-plan-editor.tsx')
    expect(e).toContain('sessoesParaGravar(')
    expect(e).not.toMatch(/const falta = recusaDaSessaoVazia\(s\)\s*\n\s*if \(falta\) return \{ espera: falta \}/)
  })

  it('o "voltar" espera a gravação e, com a recusa, fica no plano com a mensagem', () => {
    const v = trechoDe(fonte('components/branch/planejamento-tratamento.tsx'), 'async function voltarALista()', '\n  }\n')
    const espera = v.indexOf('await editorRef.current?.gravarAgora()')
    expect(espera).toBeGreaterThan(0)
    const fecha = v.indexOf('setAberto(null)')
    expect(fecha).toBeGreaterThan(espera)
    const recusa = v.indexOf("fim?.tipo === 'erro'")
    expect(recusa).toBeGreaterThan(espera)
    expect(recusa).toBeLessThan(fecha)
  })
})

describe('1. sair da tela não reabre o plano', () => {
  it('o Planejamento zera a chave do editor ao sair da tela', () => {
    const p = fonte('components/branch/planejamento-tratamento.tsx')
    expect(p).toMatch(/useEffect\(\(\) => \{\s*montado\.current = true\s*return \(\) => \{ montado\.current = false; chaveAtual\.current = '' \}\s*\}, \[\]\)/)
    const g = trechoDe(p, 'async function gravarDoEditor(', 'async function enviarParaRecepcao')
    expect(g).toMatch(/if \(montado\.current && chaveAtual\.current === chave\)/)
  })
})

describe('3. os documentos saem no ponto final, não a cada gravação', () => {
  const acoes = () => fonte('actions/treatment-plans.ts')

  it('a gravação automática do editor não emite nem revalida', () => {
    const a = acoes()
    const editor = corpoDe(a, 'export async function gravarPlanoDoEditor(')
    expect(editor).toMatch(/salvarPlanoDoClienteInterno\([^)]*\{ emitir: false \}\)/)
    const interno = corpoDe(a, 'async function salvarPlanoDoClienteInterno(')
    const emite = interno.indexOf('emitirDocumentosDoPlano(')
    expect(interno.lastIndexOf('if (opcoes.emitir)', emite)).toBeGreaterThan(0)
    // A da avaliação também (o cartão da avaliação grava sozinho, 02/12).
    const avaliacao = corpoDe(a, 'export async function gravarPlanoDaAvaliacao(')
    expect(avaliacao).toMatch(/saveTreatmentPlanInterno\([^)]*\{ emitir: false \}\)/)
    const save = corpoDe(a, 'async function saveTreatmentPlanInterno(')
    expect(save.lastIndexOf('if (opcoes.emitir)', save.indexOf('emitirDocumentosDoPlano('))).toBeGreaterThan(0)
  })

  it('o plano novo do editor nasce sem emitir (a gravação automática)', () => {
    const novo = corpoDe(acoes(), 'export async function salvarPlanoNovo(')
    expect(novo).not.toContain('salvarPlanoDoCliente(')
    expect(novo).toContain('{ emitir: false }')
  })

  it('sair do editor emite e revalida, com a trava de quem monta', () => {
    const fim = corpoDe(acoes(), 'export async function encerrarEdicaoDoPlano(')
    expect(fim).toContain("assertPermission(ctx, 'atendimento', 'VIEW')")
    expect(fim).toContain('planoDoTenant(')
    expect(fim).toContain('montaPlano(')
    expect(fim).toContain('emitirDocumentosDoPlano(')
    expect(fim).toContain('revalidatePath(')
  })

  it('o "Cliente vai pensar" emite (o aceite já emite pelo banco)', () => {
    expect(corpoDe(acoes(), 'export async function proposeTreatmentPlan(')).toContain('emitirDocumentosDoPlano(')
  })

  it('o Planejamento e a avaliação chamam o encerrar ao sair do editor', () => {
    const p = fonte('components/branch/planejamento-tratamento.tsx')
    expect(p).toContain('gravarPlanoDoEditor(')
    expect(p).toContain('encerrarEdicaoDoPlano(')
    expect(p).toMatch(/aoSair=\{/)
    const e = fonte('components/branch/treatment-plan-editor.tsx')
    expect(e).toMatch(/aoSair\?: +\(fim: Promise<EstadoDaGravacao>\) => void/)
    expect(e).toMatch(/const fim = f\.agora\(\)\s*\n\s*aoSairRef\.current\?\.\(fim\)/)
  })
})

describe('4. reabrir espera a gravação pendente do plano', () => {
  it('esperarGravacaoDoPlano espera a gravação registrada, e a recusa não trava', async () => {
    const { registrarGravacaoDoPlano, esperarGravacaoDoPlano } = await import('@/lib/plano-de-tratamento/gravacao-automatica')
    let soltar: () => void = () => {}
    registrarGravacaoDoPlano('a', new Promise<void>(r => { soltar = r }))
    let esperou = false
    const espera = esperarGravacaoDoPlano('a').then(() => { esperou = true })
    await Promise.resolve(); await Promise.resolve()
    expect(esperou).toBe(false)
    soltar(); await espera
    expect(esperou).toBe(true)
    registrarGravacaoDoPlano('b', Promise.reject(new Error('caiu')))
    await expect(esperarGravacaoDoPlano('b')).resolves.toBeUndefined()
    await expect(esperarGravacaoDoPlano('nenhum')).resolves.toBeUndefined()
  })

  it('o Planejamento lê o plano só depois da gravação pendente dele', () => {
    const p = fonte('components/branch/planejamento-tratamento.tsx')
    const abrir = trechoDe(p, 'async function abrirPlano(', '\n  }\n')
    expect(abrir.indexOf('await esperarGravacaoDoPlano(planId)')).toBeGreaterThan(0)
    expect(abrir.indexOf('await esperarGravacaoDoPlano(planId)')).toBeLessThan(abrir.indexOf('getPlanoParaEditar('))
    expect(p).toMatch(/esperarGravacaoDoPlano\(idPedido\)\.then\(\(\) => getPlanoParaEditar\(idPedido\)\)/)
  })
})

describe('5. o plano novo não nasce duas vezes, nem nasce para ser apagado', () => {
  it('o id do plano novo nasce no navegador e vai à primeira gravação', () => {
    const p = fonte('components/branch/planejamento-tratamento.tsx')
    expect(trechoDe(p, 'function novoPlano()', '\n  }\n')).toContain('crypto.randomUUID()')
    expect(trechoDe(p, 'async function gravarDoEditor(', 'async function enviarParaRecepcao'))
      .toMatch(/salvarPlanoNovo\(clientId, branchId, appointmentId \?\? null, sessions, notes, desconto, id\)/)
  })

  it('o servidor cria com o id pedido; o que já existe da rede e da cliente se grava, o de outra rede se recusa', () => {
    const a = fonte('actions/treatment-plans.ts')
    const novo = corpoDe(a, 'export async function salvarPlanoNovo(')
    expect(novo).toMatch(/rede !== ctx\.tenantId \|\| \(existente\.client_id \?\? null\) !== \(clientId \|\| null\)\) return \{ error: 'Plano não encontrado\.' \}/)
    expect(corpoDe(a, 'async function criarPlano(')).toMatch(/\.\.\.\(id \? \{ id \} : \{\}\)/)
  })

  it('a sessão vazia, o desconto e os procedimentos se conferem ANTES de criar o plano', () => {
    const novo = corpoDe(fonte('actions/treatment-plans.ts'), 'export async function salvarPlanoNovo(')
    const cria = novo.indexOf('await criarPlano(')
    expect(cria).toBeGreaterThan(0)
    for (const confere of ['recusaDaSessaoVazia(sessions)', 'colunasDoCombinado(', 'recusaDosProcedimentosDoPlano(']) {
      const i = novo.indexOf(confere)
      expect(i, confere).toBeGreaterThan(0)
      expect(i, confere).toBeLessThan(cria)
    }
  })
})

describe('a avaliação também grava sozinha (o Heitor, 02/12: "sim, o cartão da avaliação também grava sozinho")', () => {
  const tela = () => fonte('components/branch/appointment-session.tsx')

  it('o editor da avaliação grava pela fila e encerra ao sair', () => {
    const ramo = trechoDe(tela(), '// Plano ainda não gerado → formulário unificado', '{/* O que foi USADO hoje.')
    expect(ramo).toMatch(/onSalvarPorPlano=\{montaPlanoNaUnidade \? gravarDaAvaliacao : undefined\}/)
    expect(ramo).toMatch(/aoSair=\{aoSairDaAvaliacao\}/)
    expect(tela()).toContain('gravarPlanoDaAvaliacao(')
    expect(tela()).toContain('encerrarEdicaoDoPlano(')
  })

  it('gerar o plano (aceitar ou "a cliente vai pensar") espera a gravação antes', () => {
    const g = trechoDe(tela(), 'async function gerarPlano(', '\n  }\n')
    const espera = g.indexOf('await evalEditorRef.current?.gravarAgora()')
    expect(espera).toBeGreaterThan(0)
    expect(espera).toBeLessThan(g.indexOf('await generateEvaluationPlan('))
  })

  it('"Salvar rascunho" sai do editor', () => {
    expect(fonte('components/branch/treatment-plan-editor.tsx')).not.toContain('Salvar rascunho')
  })
})
