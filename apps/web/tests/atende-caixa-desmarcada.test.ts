import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import * as atende from '@/lib/equipe/atende'

/**
 * Da 64ª simulação (02/12; princípio 3, "o que a tela mostra é o que vale").
 *
 * A caixa desmarcada: quem tinha a marca numa unidade DESATIVADA seguia
 * "atendendo" nela (`provides_services` ligado) e voltava à unidade ao
 * reativá-la. Também com a lista aberta e tudo desmarcado (A1), e com só a
 * desativada marcada, que a tela mostra como caixa desmarcada (A2).
 * Decisão do Claude, 02/12 (64ª): se o que a tela deixa marcado nas unidades
 * ativas que quem edita alcança dá vazio, a pessoa deixa de atender, e saem
 * também as marcas das desativadas, no alcance de quem edita (H7). A edição
 * que mantém ao menos uma ativa marcada guarda as das desativadas. A regra
 * mora só em `atendeQueGrava`: sem campo à parte da caixa.
 *
 * "Atende em todas as unidades dela" (Q10, o Heitor, 14/11) × "escolheu à mão"
 * (AG-62): a tela manda o modo (`atendeTodas`), e a action o grava em
 * `users.atende_em_todas` (decisão do Claude, 02/12, 64ª).
 */
const WEB = path.resolve(__dirname, '..')
const fonte = (p: string) => readFileSync(path.join(WEB, p), 'utf8')
const ativas = ['A', 'B']
const form = (campos: Record<string, string>) => { const d = new FormData(); for (const [k, v] of Object.entries(campos)) d.set(k, v); return d }

describe('atendeQueGrava: nada marcado nas ativas = deixa de atender', () => {
  it('quem é da rede e não deixa nenhuma ativa marcada: sai também a marca da desativada', () => {
    expect(atende.atendeQueGrava({ pedido: [], antes: ['A', 'Z'], ativas, unidadeDeQuemEdita: null })).toEqual([])
    // A2: só a desativada marcada, e a tela mostra a caixa desmarcada.
    expect(atende.atendeQueGrava({ pedido: [], antes: ['Z'], ativas, unidadeDeQuemEdita: null })).toEqual([])
  })
  it('com ao menos uma ativa marcada, a marca da desativada fica', () => {
    expect(atende.atendeQueGrava({ pedido: ['A'], antes: ['A', 'Z'], ativas, unidadeDeQuemEdita: null })).toEqual(['A', 'Z'])
  })
  it('quem tem unidades desmarca só nas DELA: a marca fora delas fica (H7)', () => {
    expect(atende.atendeQueGrava({ pedido: [], antes: ['A', 'B'], ativas, unidadeDeQuemEdita: ['A'] })).toEqual(['B'])
    // A desativada fora do alcance de quem edita também fica.
    expect(atende.atendeQueGrava({ pedido: [], antes: ['A', 'Z'], ativas, unidadeDeQuemEdita: ['A'] })).toEqual(['Z'])
  })
})

describe('o modo "atende em todas as unidades dela"', () => {
  it('o formulário diz o modo; sem o campo, nada muda', () => {
    expect(atende.atendeTodasDoFormulario(form({ atendeTodas: '1' }))).toBe(true)
    expect(atende.atendeTodasDoFormulario(form({ atendeTodas: '0' }))).toBe(false)
    expect(atende.atendeTodasDoFormulario(form({})), 'o "Marcar no Atende" do Desativar não manda').toBeNull()
  })
  it('a tela manda "todas" com a caixa, e não com a lista aberta nem sem nada marcado', () => {
    expect(atende.todasDoAtende({ modoTodas: true, listaAVista: false, efetivo: ['A', 'B'] })).toBe(true)
    expect(atende.todasDoAtende({ modoTodas: true, listaAVista: true, efetivo: ['A', 'B'] }), '"Escolher" desliga').toBe(false)
    expect(atende.todasDoAtende({ modoTodas: true, listaAVista: false, efetivo: [] }), 'desmarcada desliga').toBe(false)
    expect(atende.todasDoAtende({ modoTodas: false, listaAVista: false, efetivo: ['A', 'B'] }), 'escolhida à mão fica').toBe(false)
  })
  it('o hook parte do modo gravado e das unidades ATIVAS, e manda o campo', () => {
    const f = fonte('components/shared/unidades-do-membro.tsx')
    expect(f).toMatch(/export function useAtendeDoMembro\(gravado: string\[\], unidadesDela: string\[\], inicialTodas = false, ativas\?: readonly string\[\]\)/)
    expect(f).toMatch(/inicioDoAtende\(\{ gravado, todas: inicialTodas, unidadesDela, ativas \}\)/)
    expect(f).toMatch(/estadoDoAtende\(\{[^}]*ativas \}\)/)
    expect(f).toMatch(/todasDoAtende\(/)
    expect(f).toMatch(/<input type="hidden" name="atendeTodas" value=\{estado\.todas \? '1' : '0'\} \/>/)
    expect(fonte('components/admin/team-member-edit.tsx'))
      .toMatch(/useAtendeDoMembro\(member\.atendeEm \?\? \[\], unidadesDela, member\.atendeEmTodas \?\? false, todasAsAtivas\.map\(b => b\.id\)\)/)
  })
  it('as telas da Equipe leem a coluna e a passam à edição', () => {
    for (const p of ['app/admin/team/page.tsx', 'app/[slug]/team/page.tsx']) {
      const f = fonte(p)
      expect(f, p).toMatch(/atende_em, atende_em_todas/)
      expect(f, p).toMatch(/atendeEmTodas: /)
    }
  })
  it('com "todas", o servidor monta a lista: as unidades ATIVAS da pessoa (não confia na do formulário)', () => {
    expect(atende.pedidoNoModo({ pedido: ['A'], todas: true, unidadesDaPessoa: null, ativas: ['A', 'B'] })).toEqual(['A', 'B'])
    expect(atende.pedidoNoModo({ pedido: ['B'], todas: true, unidadesDaPessoa: ['B', 'Z'], ativas: ['A', 'B'] }), 'a desativada fica de fora').toEqual(['B'])
    expect(atende.pedidoNoModo({ pedido: ['A'], todas: false, unidadesDaPessoa: null, ativas: ['A', 'B'] }), 'à mão: a do formulário').toEqual(['A'])
    expect(atende.pedidoNoModo({ pedido: ['A'], todas: null, unidadesDaPessoa: null, ativas: ['A', 'B'] }), 'sem o campo: a do formulário').toEqual(['A'])
    expect(atende.pedidoNoModo({ pedido: [], todas: true, unidadesDaPessoa: null, ativas: ['A', 'B'] }), 'nada marcado não vira "todas"').toEqual([])
    const acao = fonte('actions/team.ts')
    expect(acao.match(/atendeQueGrava\(\{\s*pedido: pedidoNoModo\(/g) ?? [], 'criar e editar').toHaveLength(2)
  })
  it('criar e editar gravam a coluna', () => {
    const acao = fonte('actions/team.ts')
    const criar = acao.slice(acao.indexOf('export async function createTeamMember'), acao.indexOf('export async function updateTeamMember'))
    const editar = acao.slice(acao.indexOf('export async function updateTeamMember'))
    expect(criar).toMatch(/atende_em_todas: /)
    expect(editar).toMatch(/atende_em_todas: /)
    expect(editar, 'só quem alcança todas as unidades dela muda o modo (H7)').toMatch(/alcancaOMembro\(unidadesDoContexto\(ctx\), \{ branch_id: effectiveBranchId, outras_unidades: unidades\?\.slice\(1\) \?\? \[\] \}, true\)/)
  })
})

describe('a tela com uma unidade desativada entre as da pessoa (2ª revisão da 64ª)', () => {
  // A, B ativas; Z desativada.
  const ativasDaRede = ['A', 'B']
  /** O que a ficha mostra e manda ao abrir, como o hook monta. */
  function aoAbrir(o: { gravado: string[]; todas: boolean; unidadesDela: string[] }) {
    const i = atende.inicioDoAtende({ ...o, ativas: ativasDaRede })
    const e = atende.estadoDoAtende({
      ligado: i.marcadas.length > 0, aberto: i.aberto, acompanha: i.marcadas.length === 0,
      marcadas: i.marcadas, unidadesDela: o.unidadesDela, ativas: ativasDaRede,
    })
    return { ...e, todas: atende.todasDoAtende({ modoTodas: i.modoTodas, listaAVista: e.listaAVista, efetivo: e.efetivo }) }
  }

  it('defeito 1: a pessoa de unidades [B, Z] em "todas" abre na caixa e manda "todas"', () => {
    const e = atende.estadoDoAtende({ ligado: true, aberto: false, acompanha: false, marcadas: ['B'], unidadesDela: ['B', 'Z'], ativas: ativasDaRede })
    expect(e).toEqual({ efetivo: ['B'], listaAVista: false, caixa: true })
    expect(atende.todasDoAtende({ modoTodas: true, listaAVista: e.listaAVista, efetivo: e.efetivo })).toBe(true)
    expect(aoAbrir({ gravado: ['B'], todas: true, unidadesDela: ['B', 'Z'] })).toEqual({ efetivo: ['B'], listaAVista: false, caixa: true, todas: true })
  })

  it('defeito 2: marcada só na desativada, a caixa aparece desmarcada e nada se manda', () => {
    const e = atende.estadoDoAtende({ ligado: true, aberto: false, acompanha: false, marcadas: ['Z'], unidadesDela: ['A', 'Z'], ativas: ativasDaRede })
    expect(e).toEqual({ efetivo: [], listaAVista: false, caixa: false })
    expect(aoAbrir({ gravado: ['Z'], todas: false, unidadesDela: ['A', 'Z'] })).toEqual({ efetivo: [], listaAVista: false, caixa: false, todas: false })
    expect(aoAbrir({ gravado: ['Z'], todas: false, unidadesDela: ['Z'] })).toEqual({ efetivo: [], listaAVista: false, caixa: false, todas: false })
    // E o servidor grava o que a tela mostra: nada nas ativas, nada fica.
    expect(atende.atendeQueGrava({ pedido: [], antes: ['Z'], ativas: ativasDaRede, unidadeDeQuemEdita: null, unidadesDaPessoa: ['A', 'Z'] })).toEqual([])
  })

  it('risco 3: o modo está à vista; escolhida à mão (mais de uma unidade) abre na lista, "todas" abre na caixa', () => {
    expect(atende.inicioDoAtende({ gravado: ['A', 'B'], todas: false, unidadesDela: ['A', 'B'], ativas: ativasDaRede }).aberto, 'à mão, igual às ativas').toBe(true)
    expect(atende.inicioDoAtende({ gravado: ['A', 'B'], todas: true, unidadesDela: ['A', 'B'], ativas: ativasDaRede }).aberto).toBe(false)
    expect(atende.inicioDoAtende({ gravado: [], todas: false, unidadesDela: ['A', 'B'], ativas: ativasDaRede }).aberto, 'quem não atende: a caixa').toBe(false)
    expect(atende.inicioDoAtende({ gravado: ['B'], todas: false, unidadesDela: ['B', 'Z'], ativas: ativasDaRede }).aberto, 'uma ativa só: a caixa').toBe(false)
    expect(aoAbrir({ gravado: ['A', 'B'], todas: false, unidadesDela: ['A', 'B'] })).toMatchObject({ listaAVista: true, todas: false })
    expect(aoAbrir({ gravado: ['A', 'B'], todas: true, unidadesDela: ['A', 'B'] })).toMatchObject({ listaAVista: false, todas: true })
  })
})
