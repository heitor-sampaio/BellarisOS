/**
 * O "Atende" por unidade (decisão 2 do Heitor sobre a 8ª simulação,
 * 2026-11-06: "o atende vira um checklist com todas as unidades, as que
 * estiverem marcadas ficam disponiveis"). Puro: a tela e o servidor dividem.
 */

/** "A, B e C" — a lista de nomes da Equipe ("Atende em A e B"). */
export function listaDeUnidades(nomes: string[]): string {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

/**
 * As unidades na linha da Equipe (A28 da 18ª simulação): a principal — a do
 * login, a que o "pin" do cadastro escolhe — com "(principal)"; sozinha, só o
 * nome. "Derby (principal) e Casa Forte".
 */
export function unidadesDaLinhaDaEquipe(principal: string, outras: string[]): string {
  return outras.length ? listaDeUnidades([`${principal} (principal)`, ...outras]) : principal
}

/**
 * A lista que veio do checklist (`_atendeEm=1` + `atendeEm`, ids separados por
 * vírgula), ou null quando o formulário é o de antes (só `providesServices`).
 */
export function atendeDoFormulario(dados: FormData): string[] | null {
  if (dados.get('_atendeEm') !== '1') return null
  return String(dados.get('atendeEm') ?? '').split(',').map(s => s.trim()).filter(Boolean)
}

/**
 * O modo do "Atende" (`users.atende_em_todas`): "atende em todas as unidades
 * dela" (a caixa; as de quem tem "A rede inteira" incluem as que vierem — Q10,
 * o Heitor, 14/11, "Concord.") ou a lista escolhida à mão (AG-62: fica como
 * escolheu). O formulário manda `atendeTodas` ('1' ou '0'); sem o campo (o
 * "Marcar no Atende" do Desativar), o modo não muda. Decisão do Claude, 02/12 (64ª).
 */
export function atendeTodasDoFormulario(dados: FormData): boolean | null {
  const v = dados.get('atendeTodas')
  return v === '1' ? true : v === '0' ? false : null
}

/**
 * O modo que a tela manda: "todas" com a caixa (ligada na tela, ou "Atender em
 * todas as unidades dela", ou já gravado assim), e nunca com a lista aberta
 * ("Escolher em quais unidades atende") nem sem nada marcado. Puro.
 */
export function todasDoAtende(o: { modoTodas: boolean; listaAVista: boolean; efetivo: readonly string[] }): boolean {
  return o.modoTodas && !o.listaAVista && o.efetivo.length > 0
}

/**
 * Com "todas as unidades dela" (`atendeTodas=1`), o servidor monta a lista: as
 * unidades ATIVAS da pessoa (a rede inteira: as ativas da rede). Não confia na
 * lista do formulário: a unidade criada com a janela aberta entra, e o modo não
 * cai calado (2ª revisão da 64ª, decisão do Claude, 02/12). O alcance de quem
 * edita vem depois, em `atendeQueGrava`. Nada marcado não vira "todas". Puro.
 */
export function pedidoNoModo(o: { pedido: string[]; todas: boolean | null; unidadesDaPessoa: readonly string[] | null; ativas: readonly string[] }): string[] {
  if (o.todas !== true || o.pedido.length === 0) return o.pedido
  return (o.unidadesDaPessoa ?? o.ativas).filter(u => o.ativas.includes(u))
}

/**
 * Como a ficha da Equipe abre o "Atende" (2ª revisão da 64ª, princípio 3): só
 * as unidades ATIVAS contam (a marca numa desativada não aparece nem liga a
 * caixa), e o modo fica à vista. Quem está em "todas as unidades dela" abre na
 * caixa; quem escolheu à mão, com mais de uma unidade ativa, abre na lista
 * ("Escolher em quais unidades atende"). Sem `ativas`, todas contam. Puro.
 */
export function inicioDoAtende(o: { gravado: readonly string[]; todas: boolean; unidadesDela: readonly string[]; ativas?: readonly string[] }): {
  marcadas: string[]; aberto: boolean; modoTodas: boolean
} {
  const ativa = (u: string) => !o.ativas || o.ativas.includes(u)
  const marcadas = o.gravado.filter(ativa)
  const dela = o.unidadesDela.filter(ativa)
  return { marcadas, aberto: marcadas.length > 0 && !o.todas && dela.length > 1, modoTodas: o.todas && marcadas.length > 0 }
}

/**
 * O que grava: só unidades ATIVAS da rede (a marca numa unidade desativada,
 * que a tela não mostra, fica como estava enquanto alguma ativa segue marcada;
 * sem nenhuma, a pessoa deixa de atender e ela sai — 64ª); e quem tem unidade
 * fixa muda só as DELA — as outras marcas ficam como estavam (H7: "gerente
 * de uma unidade só mexe no que é da unidade").
 */
export function atendeQueGrava(args: {
  pedido: string[]; antes: string[]; ativas: string[]
  /** As unidades de quem edita (EQ1a: podem ser várias); null = a rede inteira. */
  unidadeDeQuemEdita: string | string[] | null
  /**
   * As unidades que a PESSOA terá (null = a rede inteira). A marca numa
   * unidade desativada fora delas sai: a tela não a mostra, e o "Atende" só
   * vale nas unidades da pessoa (o Heitor, 2026-11-23). Sem isto, fica.
   */
  unidadesDaPessoa?: string[] | null
}): string[] {
  const ativas = new Set(args.ativas)
  const pedido = args.pedido.filter(u => ativas.has(u))
  const daPessoa = (u: string) => !args.unidadesDaPessoa || args.unidadesDaPessoa.includes(u)
  // Nada marcado nas ativas que quem edita alcança = a pessoa deixa de atender
  // ali, e a marca das desativadas (no mesmo alcance) sai junto (princípio 3: a
  // tela mostra que ela não atende; decisão do Claude, 02/12, 64ª). Com ao
  // menos uma ativa marcada, essas marcas ficam.
  const inativasDoAlcance = (alcance: (u: string) => boolean) =>
    args.antes.filter(u => !ativas.has(u) && daPessoa(u) && alcance(u))
  if (args.unidadeDeQuemEdita === null) {
    return [...new Set([...(pedido.length ? inativasDoAlcance(() => true) : []), ...pedido])].sort()
  }
  const minhas = new Set(typeof args.unidadeDeQuemEdita === 'string' ? [args.unidadeDeQuemEdita] : args.unidadeDeQuemEdita)
  const fora = args.antes.filter(u => !minhas.has(u))
  const nasMinhas = pedido.filter(u => minhas.has(u))
  return [...new Set([...fora, ...nasMinhas, ...(nasMinhas.length ? inativasDoAlcance(u => minhas.has(u)) : [])])].sort()
}

/**
 * O "Atende" só vale nas unidades DA PESSOA (o Heitor, 2026-11-23: "uma
 * pessoa só pode atender nas unidades que faz parte, isso é obvio"). Devolve
 * as marcas FORA delas — vazio quando cabe. `unidades` nulo = "A rede
 * inteira": qualquer unidade da rede cabe.
 */
export function atendeForaDasUnidades(atende: readonly string[], unidades: readonly string[] | null): string[] {
  if (unidades === null) return []
  return atende.filter(u => !unidades.includes(u))
}

/**
 * "Mudar a equipe de unidade" (a janela de desativar a unidade, H6): a pessoa
 * sai da unidade `origem` e entra na `destino`. O "Atende" só vale nas
 * unidades dela (o Heitor, 2026-11-23), então a marca na `origem` vai para a
 * `destino` — o que ela fazia na que sai, faz na nova (decisão do Claude,
 * catálogo de 24/11, princípio 3; o resto do "Atende" fica como ela escolheu).
 * Nulo quando a `origem` não está no "Atende": nada a regravar.
 */
export function atendeAoMudarDeUnidade(atende: readonly string[], origem: string, destino: string): string[] | null {
  if (!atende.includes(origem)) return null
  return [...new Set([...atende.filter(u => u !== origem), destino])].sort()
}

/** A recusa de quem marca o "Atende" fora das unidades da pessoa. */
export const ATENDE_SO_NAS_UNIDADES_DA_PESSOA = 'O “Atende” só vale nas unidades da pessoa.'

/**
 * Como marcar o "Atende" — com os nomes que a ficha da Equipe MOSTRA: a caixa “Atende clientes” e, com mais de uma
 * unidade, o “Escolher em quais unidades atende” (o “Atende clientes em” é o título da lista que só aparece depois
 * dele, e quem seguia o aviso procurava um nome que não via). A frase é a da Equipe (o Heitor, 25/11: "ok").
 */
export const O_ATENDE_NA_FICHA = 'o “Atende clientes” (com mais de uma unidade, em “Escolher em quais unidades atende”)'

/**
 * O selo "Atende" da linha da Equipe (A24 da 20ª simulação; princípio 3): o
 * membro desativado seguia com "Atende em Tulipa Nazaré e Tulipa Umarizal". O
 * "Atende" fica guardado (reativar devolve), mas quem está desativado não
 * atende: sem selo.
 */
export function seloDoAtende(m: { ativo: boolean; atende: boolean; onde: readonly string[]; variasUnidades: boolean }): string | null {
  if (!m.ativo || !m.atende) return null
  return m.variasUnidades && m.onde.length ? `Atende em ${listaDeUnidades([...m.onde])}` : 'Atende'
}

/**
 * O que o "Atende" do cadastro envia (D9 da 32ª, 2026-11-26). A regra é a do
 * Heitor (8ª simulação: "o atende vira um checklist com todas as unidades, as
 * que estiverem marcadas ficam disponiveis"): vale onde está MARCADO. Por isso
 * a caixa fechada só acompanha as "Unidades" da pessoa (`acompanha`) quando
 * isso foi pedido na tela — a caixa ligada agora, no cadastro novo ou na
 * edição, ou "Atender em todas as unidades dela". Na edição de quem já atende,
 * a lista que ela tinha fica: a unidade acrescentada aparece desmarcada, com a
 * lista à vista (`listaAVista`), e a tirada sai (o Heitor, 23/11: "uma pessoa
 * só pode atender nas unidades que faz parte"). Decisão do Claude, 26/11. Puro.
 */
export function estadoDoAtende(o: {
  ligado: boolean
  /** A lista aberta por quem edita ("Escolher em quais unidades atende"). */
  aberto: boolean
  /** Segue as "Unidades" da pessoa (pedido na tela). */
  acompanha: boolean
  marcadas: readonly string[]
  unidadesDela: readonly string[]
  /**
   * As unidades ativas da rede: a desativada entre as da pessoa não conta (2ª
   * revisão da 64ª; como para quem tem "A rede inteira"). Sem isto, todas contam.
   */
  ativas?: readonly string[]
}): { efetivo: string[]; listaAVista: boolean; caixa: boolean } {
  const unidadesDela = o.ativas ? o.unidadesDela.filter(u => o.ativas!.includes(u)) : o.unidadesDela
  const nasDela = o.marcadas.filter(u => unidadesDela.includes(u))
  const com = (efetivo: string[], listaAVista: boolean) => ({ efetivo, listaAVista, caixa: efetivo.length > 0 })
  if (o.aberto) return com(nasDela, true)
  if (!o.ligado) return com([], false)
  if (o.acompanha) return com([...unidadesDela], false)
  // A lista dela não cobre todas as unidades dela: a tela a mostra, para quem
  // edita ver (e marcar) a unidade nova. A caixa marcada sem unidade nenhuma
  // dela no que se envia aparece desmarcada (princípio 3).
  const falta = unidadesDela.some(u => !nasDela.includes(u))
  return com(nasDela, falta && unidadesDela.length > 1 && nasDela.length > 0)
}
