import { flattenFields, type AnamnesisRow, type InjectableMapValue } from '@/lib/anamnesis'

/**
 * O planejador de injetáveis da ficha do procedimento (pedido do Heitor,
 * 2026-10-29). O campo deixou de ser um mapa SOLTO: no atendimento ele abre o
 * planejamento da cliente (`injectable_maps`), e a resposta guarda o id do
 * planejamento usado e um RETRATO dos pontos de quando a ficha é salva ou o
 * atendimento finalizado — o prontuário mostra o que foi planejado naquele
 * dia, mesmo que o planejamento mude depois.
 *
 * O retrato sai do planejamento GRAVADO, lido no servidor (com a rede, a
 * unidade e a cliente do atendimento conferidas): o navegador
 * diz qual planejamento, nunca os pontos. A resposta antiga (o mapa solto,
 * sem `planejamento`) fica como está.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SEM_NOME = 'Planejamento sem nome'
export const RECUSA_DO_PLANEJAMENTO = 'Planejamento de injetáveis não encontrado para esta cliente.'

/** O planejamento como o servidor o leu, para retratar. */
export interface PlanejamentoParaRetrato {
  id:     string
  name:   string | null
  view:   string | null
  points: unknown
}

/** A resposta pede um planejamento? `undefined`: não pede (mapa solto ou vazio); `null`: pede, com id inválido. */
function pedido(valor: unknown): string | null | undefined {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return undefined
  const p = (valor as { planejamento?: unknown }).planejamento
  if (p === undefined || p === null) return undefined
  const id = typeof p === 'object' ? (p as { id?: unknown }).id : undefined
  return typeof id === 'string' && UUID.test(id) ? id : null
}

function camposDoPlanejador(rows: AnamnesisRow[]): string[] {
  return flattenFields({ rows }).filter(f => f.type === 'injectable_map').map(f => f.id)
}

/** Os ids de planejamento que as respostas usam — só nos campos do planejador. */
export function planejamentosDaFicha(rows: AnamnesisRow[], answers: Record<string, unknown>): string[] {
  const ids = new Set<string>()
  for (const campo of camposDoPlanejador(rows)) {
    const id = pedido(answers?.[campo])
    if (id) ids.add(id)
  }
  return [...ids]
}

/**
 * As respostas com o retrato de cada planejamento usado. `mapas` são os que
 * QUEM AGE pode retratar para ESTA cliente; fora deles (outra cliente, outra
 * rede, id inválido), recusa — nada de gravar um planejamento de mentira.
 */
export function comRetratos(
  rows: AnamnesisRow[],
  answers: Record<string, unknown>,
  mapas: Map<string, PlanejamentoParaRetrato>,
  agora: string,
): { answers: Record<string, unknown> } | { error: string } {
  const saida: Record<string, unknown> = { ...answers }
  for (const campo of camposDoPlanejador(rows)) {
    const id = pedido(answers?.[campo])
    if (id === undefined) continue
    const mapa = id ? mapas.get(id) : undefined
    if (!mapa) return { error: RECUSA_DO_PLANEJAMENTO }
    const retrato: InjectableMapValue = {
      view:         (mapa.view as InjectableMapValue['view'] | null) ?? 'rosto_f',
      // A marca do atendimento em que o ponto foi aplicado (`atendimento`,
      // PT-13) é controle do planejamento: o retrato guarda os pontos como a
      // tela os mostra.
      points:       Array.isArray(mapa.points)
        ? (mapa.points as (InjectableMapValue['points'][number] & { atendimento?: string })[])
            .map(p => { const r = { ...p }; delete r.atendimento; return r })
        : [],
      confirmedAt:  null,
      planejamento: { id: mapa.id, nome: mapa.name?.trim() || SEM_NOME },
      retratoEm:    agora,
    }
    saida[campo] = retrato
  }
  return { answers: saida }
}

/**
 * O planejamento escolhido SEM nenhum ponto (atend-12, revisão do Heitor de
 * 2026-11-02: "se o planejamento escolhido não tiver nenhum ponto, avisar e
 * confirmar se deseja continuar"). Escolher o planejamento cumpre o campo,
 * mesmo vazio; mas um mapa vazio não registra a aplicação — então o
 * "Finalizar" e o gerar plano pedem a confirmação, e o SERVIDOR só segue com
 * ela explícita. Lê as respostas JÁ RETRATADAS (os pontos do planejamento
 * gravado, não os do navegador). Devolve a pergunta, ou nulo.
 */
export function perguntaDoPlanejamentoVazio(rows: AnamnesisRow[], answers: Record<string, unknown>): string | null {
  for (const campo of camposDoPlanejador(rows)) {
    const v = answers?.[campo] as { planejamento?: { nome?: unknown } | null; points?: unknown } | undefined
    if (!v || typeof v !== 'object' || !v.planejamento) continue
    if (Array.isArray(v.points) && v.points.length > 0) continue
    return textoDoPlanejamentoVazio(typeof v.planejamento.nome === 'string' ? v.planejamento.nome : null)
  }
  return null
}

/** A pergunta do planejamento sem ponto (PT-17), a mesma no servidor e na janela do Finalizar (A8 da 67ª). */
export function textoDoPlanejamentoVazio(nome: string | null | undefined): string {
  return `O planejamento "${nome?.trim() || SEM_NOME}" não tem nenhum ponto. Continuar?`
}

/**
 * O campo do planejador SEM planejamento e sem ponto — vazio, ou o mapa solto
 * vazio que a tela grava quando ninguém abriu um planejamento.
 */
function campoSemPlanejamento(valor: unknown): boolean {
  if (valor === undefined || valor === null || valor === '') return true
  if (typeof valor !== 'object' || Array.isArray(valor)) return false
  if (pedido(valor) !== undefined) return false
  const pontos = (valor as { points?: unknown }).points
  return !Array.isArray(pontos) || pontos.length === 0
}

/** A ficha tem um campo do planejador ainda sem planejamento (e sem ponto)? */
export function temPlanejadorSemPlanejamento(rows: AnamnesisRow[], answers: Record<string, unknown>): boolean {
  return camposDoPlanejador(rows).some(campo => campoSemPlanejamento(answers?.[campo]))
}

/**
 * D6 da 7ª simulação (2026-11-05): a Rita registrou a aplicação por
 * Planejamento → Injetáveis, e o campo do planejador da ficha ficou vazio — o
 * prontuário dizia "Nenhum ponto marcado" com a aplicação gravada. O campo
 * sem planejamento (e sem ponto) ganha o planejamento que tem a aplicação
 * DESTE atendimento: é o registro clínico do que foi feito aqui. O campo com
 * planejamento escolhido, ou com o mapa solto de antes com pontos, fica.
 */
export function comOPlanejamentoAplicado(
  rows: AnamnesisRow[], answers: Record<string, unknown>, mapId: string | null,
): Record<string, unknown> {
  if (!mapId || !UUID.test(mapId)) return answers
  const saida: Record<string, unknown> = { ...answers }
  for (const campo of camposDoPlanejador(rows)) {
    if (campoSemPlanejamento(answers?.[campo])) saida[campo] = { view: 'rosto_f', points: [], planejamento: { id: mapId, nome: '' } }
  }
  return saida
}
