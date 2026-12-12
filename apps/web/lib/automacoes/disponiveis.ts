import { CAMPOS_DO_EVENTO, CAMPOS_DO_FATO, DADOS_DO_NO, NODES } from '@estetica-os/types'
import type {
  GrafoDeAutomacao, NoDoGrafo, TipoDeNo, NomeDeEvento, ConfigGatilhoEvento,
} from '@estetica-os/types'
import { chaveDoPasso, nomeDoPasso } from './passos'
import { dataHoraNoFuso } from '@/lib/datetime'
import { ROTULO_DO_STATUS } from '@/lib/agenda/rotulo-do-status'
import { situacaoDoFato } from './situacao-do-fato'

/**
 * O que existe para escolher NESTE ponto do fluxo.
 *
 * Era a peça que faltava: o motor sempre soube ler qualquer caminho do contexto
 * (`lerCaminho`, em `condicoes.ts`), mas a tela oferecia uma lista fixa de 22
 * campos e nenhum deles vinha do evento que dispara. Quem quisesse perguntar
 * pelo texto da mensagem recebida não tinha como — o dado estava no contexto e
 * era inalcançável.
 *
 * Três fontes, nesta ordem de utilidade:
 *
 *  1. **o payload do gatilho**, que muda conforme o evento escolhido;
 *  2. **as entidades** que o motor hidrata sob demanda (cliente, agendamento…);
 *  3. **o que os passos anteriores deixaram** — e só os ANTERIORES: um node do
 *     outro ramo do IF pode não ter rodado, e oferecê-lo seria prometer um
 *     valor que nunca chega.
 *
 * Tudo puro e sem banco, para o teste pegar o que a tela esconde.
 */

export interface ItemDeVariavel {
  caminho: string
  rotulo:  string
  /** Valor visto no último fato real — só dica de tela, nunca é gravado. */
  exemplo?: string
}

export interface GrupoDeVariaveis {
  grupo: string
  /** O que o seletor mostra no lugar do nome do grupo, quando há o que avisar (D15 da 25ª). */
  rotulo?: string
  itens: ItemDeVariavel[]
}

/** Um campo visto num fato real, vindo de `amostraDoEvento`. */
export interface CampoVisto {
  caminho: string
  exemplo: string
}

/**
 * As entidades que o motor hidrata sob demanda (`contexto.ts`).
 *
 * Lista curada, não "todas as colunas do banco": quem monta o fluxo escolhe de
 * perguntas que fazem sentido no dia a dia da clínica. O que falta aqui, o
 * payload do gatilho costuma cobrir — e, no limite, o campo escrito à mão.
 */
export const CAMPOS_DAS_ENTIDADES: GrupoDeVariaveis[] = [
  { grupo: 'Cliente', itens: [
    { caminho: 'cliente.nome',      rotulo: 'Nome' },
    { caminho: 'cliente.telefone',  rotulo: 'Telefone' },
    { caminho: 'cliente.email',     rotulo: 'E-mail' },
    { caminho: 'cliente.tags',      rotulo: 'Tags' },
    { caminho: 'cliente.genero',    rotulo: 'Gênero' },
    { caminho: 'cliente.aniversarioHoje', rotulo: 'Faz aniversário hoje' },
    { caminho: 'cliente.ativo',     rotulo: 'Está ativo' },
  ] },
  { grupo: 'Agendamento', itens: [
    { caminho: 'agendamento.status',       rotulo: 'Situação' },
    { caminho: 'agendamento.valor',        rotulo: 'Valor' },
    { caminho: 'agendamento.procedimento', rotulo: 'Procedimento' },
    { caminho: 'agendamento.profissional', rotulo: 'Profissional' },
    { caminho: 'agendamento.data',         rotulo: 'Data e hora' },
  ] },
  { grupo: 'Oportunidade', itens: [
    // D15 da 25ª: o nome e o telefone da OPORTUNIDADE — os da cliente ficam vazios sem ficha.
    { caminho: 'lead.nome',     rotulo: 'Nome' },
    { caminho: 'lead.telefone', rotulo: 'Telefone' },
    { caminho: 'lead.etapa',  rotulo: 'Etapa do funil' },
    { caminho: 'lead.origem', rotulo: 'Origem' },
    { caminho: 'lead.valor',  rotulo: 'Valor' },
    // A tag é da PESSOA (o Heitor, 18/11): as da ficha da oportunidade, ou do contato.
    { caminho: 'lead.tags',   rotulo: 'Tags da pessoa' },
  ] },
  { grupo: 'Conversa', itens: [
    { caminho: 'conversa.canal',  rotulo: 'Canal' },
    { caminho: 'conversa.status', rotulo: 'Situação' },
  ] },
]

/**
 * Os nodes que rodam ANTES deste, caminhando para trás pelas ligações.
 *
 * `visitados` não é otimização: um grafo pode estar em anel enquanto a pessoa
 * monta, e sem a marca a busca não terminaria — travando a tela no meio da
 * edição, que é o pior momento possível.
 *
 * A ordem é a do grafo, não a da busca: é assim que a pessoa vê os cards no
 * quadro, e listar "de trás para frente" faria a lista mudar de ordem a cada
 * ligação nova.
 */
export function antecessoresDe(grafo: GrafoDeAutomacao, noId: string): NoDoGrafo[] {
  const porId = new Map(grafo.nos.map(n => [n.id, n]))
  const achados = new Set<string>()
  const fila = [noId]

  while (fila.length) {
    const atual = fila.shift()!
    for (const l of grafo.ligacoes) {
      if (l.para !== atual || achados.has(l.de)) continue
      achados.add(l.de)
      fila.push(l.de)
    }
  }

  return grafo.nos.filter(n => achados.has(n.id) && porId.has(n.id))
}

/**
 * O evento configurado no gatilho que alimenta este ponto do fluxo.
 *
 * Procura primeiro subindo o fluxo; **não achando, vale o gatilho do grafo**,
 * mesmo que o node ainda esteja solto. É de propósito: um fluxo tem um gatilho
 * só (o validador recusa dois), então quando este node for alcançado terá sido
 * por ele — não há ambiguidade. E, no editor, o node é configurado antes de ser
 * ligado: exigir a ligação faria a lista de campos aparecer vazia justamente na
 * hora em que a pessoa está montando.
 *
 * O mesmo NÃO vale para o resultado dos passos: ali o ramo importa, e um node
 * do outro lado do IF pode nunca rodar.
 */
export function eventoDoGatilhoDe(grafo: GrafoDeAutomacao, noId: string): NomeDeEvento | null {
  const candidatos = [
    ...antecessoresDe(grafo, noId),
    ...grafo.nos.filter(n => n.id === noId),
    ...grafo.nos,
  ]
  for (const no of candidatos) {
    if (no.tipo !== NODES.GATILHO_EVENTO) continue
    const evento = (no.config as Partial<ConfigGatilhoEvento>)?.evento
    if (evento) return evento as NomeDeEvento
  }
  return null
}

interface Opcoes {
  /** Campos vistos no último fato real daquele evento (`amostraDoEvento`). */
  vistos?: CampoVisto[]
}

/**
 * O gatilho de oportunidade ou de conversa chega, no caso comum, de quem ainda
 * não tem ficha: os campos da cliente ficam vazios, e o grupo diz isso (D15 da 25ª).
 */
const SEM_FICHA_NO_CASO_COMUM = /^(lead|conversa)\./
const CLIENTE_SEM_FICHA = 'Cliente (vazio se a pessoa ainda não tem ficha)'

/** Id visto no payload (`clienteId`, `branch_id`): não é pergunta que o fluxo faz (A25 da 25ª). */
const EH_ID = (caminho: string) => /(^|[._])id$|[a-z]Id$|_id$/.test(caminho)

/**
 * A situação como a cliente a lê (A2 da 63ª; ED-08, princípios 3 e 7): o
 * código gravado ("COMPLETED") vira o nome da tela, o da agenda ("Concluído")
 * e, no fato de plano, o do plano ("Fechado" — `situacaoDoFato`). É o MESMO
 * texto no exemplo do editor e na mensagem (`interpolarTexto`): o exemplo é o
 * que a mensagem imprime. Só o caminho puro; a condição e a expressão
 * comparam o código, como sempre. `null` quando o caminho não é de situação.
 */
export function situacaoComoSeLe(caminho: string, valor: unknown, nomeDoEvento?: string | null): string | null {
  if (typeof valor !== 'string') return null
  if (caminho === 'evento.dados.status') return situacaoDoFato(nomeDoEvento ?? '', valor)
  if (caminho === 'agendamento.status') return (ROTULO_DO_STATUS as Record<string, string>)[valor] ?? valor
  return null
}

/**
 * O exemplo ao lado do campo: a situação pelo nome, e o id sem o uuid (A2 da
 * 63ª: "Id do cliente — 6f1c…" não diz nada a quem monta o fluxo).
 */
function exemploNaTela(caminho: string, exemplo: string | undefined, evento: string | null): string | undefined {
  if (exemplo === undefined || EH_ID(caminho)) return undefined
  return situacaoComoSeLe(caminho, exemplo, evento) ?? exemplo
}

/**
 * A lista do "Inserir variável…" (A2 da 63ª): a mesma do "Se", sem os ids —
 * ninguém lê um id num texto. No "Se" eles ficam ("Id do cliente está vazio" é
 * pergunta de verdade, A25 da 25ª).
 */
export function variaveisDoTexto(grupos: GrupoDeVariaveis[]): GrupoDeVariaveis[] {
  return grupos
    .map(g => ({ ...g, itens: g.itens.filter(i => !EH_ID(i.caminho)) }))
    .filter(g => g.itens.length > 0)
}

export function variaveisDisponiveis(
  grafo: GrafoDeAutomacao,
  noId:  string,
  opcoes: Opcoes = {},
): GrupoDeVariaveis[] {
  const grupos: GrupoDeVariaveis[] = []

  const evento = eventoDoGatilhoDe(grafo, noId)
  const declarados = evento ? (CAMPOS_DO_EVENTO[evento] ?? []) : []
  const vistos = opcoes.vistos ?? []

  // O catálogo primeiro, com o rótulo em português; o que só apareceu no fato
  // real entra depois, com o próprio caminho por nome. Os dois juntos são a
  // resposta ao "todas as informações do evento": um garante o previsível, o
  // outro pega o que nenhum catálogo previu.
  const doGatilho: ItemDeVariavel[] = declarados.map(c => ({
    caminho: c.caminho,
    rotulo:  c.rotulo,
    exemplo: exemploNaTela(c.caminho, vistos.find(v => v.caminho === c.caminho)?.exemplo, evento),
  }))

  const jaTem = new Set(doGatilho.map(i => i.caminho))
  for (const v of vistos) {
    if (jaTem.has(v.caminho) || EH_ID(v.caminho)) continue
    doGatilho.push({ caminho: v.caminho, rotulo: ultimaParte(v.caminho), exemplo: exemploNaTela(v.caminho, v.exemplo, evento) })
  }

  if (doGatilho.length) {
    grupos.push({ grupo: 'O que chegou no gatilho', itens: doGatilho })
  }

  const semFicha = !!evento && SEM_FICHA_NO_CASO_COMUM.test(evento)
  grupos.push(...CAMPOS_DAS_ENTIDADES.map(g =>
    semFicha && g.grupo === 'Cliente' ? { ...g, rotulo: CLIENTE_SEM_FICHA } : g))
  grupos.push({ grupo: 'O fato', itens: CAMPOS_DO_FATO.map(c => ({ caminho: c.caminho, rotulo: c.rotulo })) })

  for (const anterior of antecessoresDe(grafo, noId)) {
    const dados = DADOS_DO_NO[anterior.tipo as TipoDeNo] ?? []
    if (!dados.length) continue
    const chave = chaveDoPasso(anterior, grafo)
    grupos.push({
      grupo: `Passo: ${nomeDoPasso(anterior, grafo)}`,
      itens: dados.map(d => ({
        caminho: `passos.${chave}.${d.campo}`,
        rotulo:  d.rotulo,
      })),
    })
  }

  return grupos
}

function ultimaParte(caminho: string): string {
  return caminho.split('.').at(-1) ?? caminho
}

/**
 * Achata o `dados` de um fato real em caminhos escolhíveis.
 *
 * Desce até três níveis porque payload com objeto aninhado existe e o caminho
 * precisa chegar na folha; mais que isso seria listar estrutura em vez de dado.
 * Lista vira o caminho da própria lista — perguntar pelo terceiro item de um
 * array não é o tipo de regra que esta tela monta.
 */
export function achatarDados(
  dados: unknown,
  prefixo = 'evento.dados',
  nivel = 0,
  /** O fuso da rede: a data e hora da dica sai nele (A25 da 25ª). */
  fuso?: string,
): CampoVisto[] {
  if (nivel > 2 || !dados || typeof dados !== 'object' || Array.isArray(dados)) return []

  const saida: CampoVisto[] = []
  for (const [chave, valor] of Object.entries(dados as Record<string, unknown>)) {
    const caminho = `${prefixo}.${chave}`
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      saida.push(...achatarDados(valor, caminho, nivel + 1, fuso))
      continue
    }
    saida.push({ caminho, exemplo: comoExemplo(valor, fuso) })
  }
  return saida
}

/** O valor como dica de tela: curto, e sem despejar o payload inteiro. */
const MAX_EXEMPLO = 80

function comoExemplo(valor: unknown, fuso?: string): string {
  if (valor === null || valor === undefined) return '—'
  // A25 da 25ª: o instante em ISO ("2026-11-18T17:30:00.000Z") vira a data e hora da rede.
  const instante = typeof valor === 'string' && fuso ? dataHoraNoFuso(valor, fuso) : null
  if (instante) return instante
  const texto = Array.isArray(valor) ? valor.join(', ') : String(valor)
  return texto.length > MAX_EXEMPLO ? `${texto.slice(0, MAX_EXEMPLO)}…` : texto
}

/**
 * "do agendamento", "da cliente": o que desambigua um rótulo de entidade
 * (A14 — o seletor tinha Situação ×3, Procedimento ×2, Valor ×2, Tags ×2).
 */
const DA_ENTIDADE: Record<string, string> = {
  Cliente:      'da cliente',
  Agendamento:  'do agendamento',
  Oportunidade: 'da oportunidade',
  Conversa:     'da conversa',
}

function sufixoDoGrupo(grupo: string): string {
  if (DA_ENTIDADE[grupo]) return DA_ENTIDADE[grupo]!
  if (grupo === 'O que chegou no gatilho') return '(do gatilho)'
  if (grupo === 'O fato') return '(do fato)'
  if (grupo.startsWith('Passo: ')) return `(${grupo.slice(7)})`
  return `(${grupo})`
}

/**
 * O rótulo de cada caminho, sem repetição na lista: o rótulo que aparece mais
 * de uma vez leva de onde vem ("Situação do agendamento", "Procedimento (do
 * gatilho)"). Sem isto, a pessoa escolhia entre três "Situação" iguais.
 */
export function rotulosUnicos(grupos: GrupoDeVariaveis[]): Map<string, string> {
  const vezes = new Map<string, number>()
  for (const g of grupos) for (const i of g.itens) vezes.set(i.rotulo, (vezes.get(i.rotulo) ?? 0) + 1)
  const saida = new Map<string, string>()
  const usados = new Set<string>()
  for (const g of grupos) {
    for (const i of g.itens) {
      let rotulo = (vezes.get(i.rotulo) ?? 0) > 1 ? `${i.rotulo} ${sufixoDoGrupo(g.grupo)}` : i.rotulo
      if (usados.has(rotulo)) rotulo = `${rotulo} · ${i.caminho}`
      usados.add(rotulo)
      saida.set(i.caminho, rotulo)
    }
  }
  return saida
}

/**
 * O caminho em português, para o card do quadro (A14: o card do "Se" dizia
 * "evento.dados.procedimentoNome é Botox"). O campo do evento leva o rótulo do
 * catálogo; o de entidade, o nome dela; a expressão escrita à mão passa como
 * está — reescrevê-la seria mostrar outra coisa.
 */
export function rotuloDoCaminho(caminho: string, grafo?: GrafoDeAutomacao): string {
  const doPasso = rotuloDoCampoDePasso(caminho, grafo)
  if (doPasso) return doPasso
  for (const campos of Object.values(CAMPOS_DO_EVENTO)) {
    const achado = campos.find(c => c.caminho === caminho)
    if (achado) return achado.rotulo
  }
  for (const g of CAMPOS_DAS_ENTIDADES) {
    const achado = g.itens.find(i => i.caminho === caminho)
    if (achado) return `${achado.rotulo} ${DA_ENTIDADE[g.grupo] ?? ''}`.trim()
  }
  const doFato = CAMPOS_DO_FATO.find(c => c.caminho === caminho)
  if (doFato) return doFato.rotulo
  return caminho
}

/**
 * O que um passo anterior deixou, pelo nome, como o seletor diz: "Quantas pessoas avisou (Avisar a equipe)" (ED-08,
 * princípio 7 — a Conferência 2, 11/12, viu "passos.avisar_a_equipe.avisados" no card e no aviso do "Se"). Com o fluxo,
 * o nome é o do passo; sem ele, a chave em palavras. Nulo se o caminho não é de passo ou o dado não existe.
 */
function rotuloDoCampoDePasso(caminho: string, grafo?: GrafoDeAutomacao): string | null {
  const m = /^passos\.([^.]+)\.([^.]+)$/.exec(caminho)
  if (!m) return null
  const [, chave, campo] = m as unknown as [string, string, string]
  const no = grafo?.nos.find(n => chaveDoPasso(n, grafo) === chave)
  const dados = no ? (DADOS_DO_NO[no.tipo as TipoDeNo] ?? []) : Object.values(DADOS_DO_NO).flat()
  const dado = dados.find(d => d.campo === campo)
  if (!dado) return null
  const passo = no ? nomeDoPasso(no, grafo!) : chave.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
  return `${dado.rotulo} (${passo})`
}

/**
 * Os campos que guardam o NOME de um procedimento: neles o valor da regra é
 * escolhido numa lista dos procedimentos da clínica (A14 — era texto livre, e
 * "botox" não casava com "Botox").
 */
export const CAMPOS_DE_PROCEDIMENTO = new Set(['evento.dados.procedimentoNome', 'agendamento.procedimento'])
/**
 * Os campos de etapa (A27 da 32ª): com "é" / "não é", o valor sai da lista
 * das etapas da rede (era texto livre, o nome exato). O valor gravado é o
 * nome da etapa, o que o motor compara.
 */
export const CAMPOS_DE_ETAPA = new Set(['evento.dados.etapaNome', 'evento.dados.deEtapaNome', 'lead.etapa'])
