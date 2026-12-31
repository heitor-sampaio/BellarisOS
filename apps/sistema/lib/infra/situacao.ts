import type { Saude } from '@/lib/inicio/saude'
import { nomeDoServico, SERVICOS, TAREFAS } from './servicos'

export interface Medida { ok: boolean; ms: number; erro?: string }
export interface Rodada { em: string; avisa: boolean; medidas: Record<string, Medida> }
export interface TarefaDoBanco { job: string; desde: string; ultima_em: string | null; ok: boolean | null; ms: number | null; ultimo_ok_em: string | null }

export const LENTO_MS = 3000
const SEM_CONFERENCIA_MIN = 15

const minutos = (de: string, agora: Date) => Math.max(0, Math.floor((agora.getTime() - Date.parse(de)) / 60_000))

export function haQuantoTempo(de: string, agora: Date): string {
  const m = minutos(de, agora)
  if (m < 1) return 'agora'
  if (m < 60) return `${m} min`
  if (m < 1440) return `${Math.floor(m / 60)} h`
  const dias = Math.floor(m / 1440)
  return `${dias} ${dias === 1 ? 'dia' : 'dias'}`
}

/** `caiu`: há queda aberta (duas falhas seguidas). A primeira falha é só instável. */
export function situacaoDoServico(m: Medida | undefined, caiu: boolean): Saude {
  if (!m) return { texto: 'sem conferir', tom: 'neutro' }
  if (!m.ok) return caiu ? { texto: 'fora do ar', tom: 'perigo' } : { texto: 'instável', tom: 'aviso' }
  return m.ms > LENTO_MS ? { texto: 'lento', tom: 'aviso' } : { texto: 'funcionando', tom: 'bom' }
}

/** A última conferência ainda vale? Parada, o resultado dela não diz nada de agora. */
export const conferenciaParada = (r: Pick<Rodada, 'em'>, agora: Date) => minutos(r.em, agora) > SEM_CONFERENCIA_MIN

/** A infra numa linha (o topo da aba e o Início): o pior manda. `abertas`: os serviços com queda aberta. */
export function saudeDaInfra(r: Rodada | null, abertas: string[], agora: Date): Saude {
  if (!r) return { texto: 'ainda não conferida', tom: 'neutro' }
  if (conferenciaParada(r, agora)) return { texto: `sem conferência há ${haQuantoTempo(r.em, agora)}`, tom: 'perigo' }
  const conferidos = SERVICOS.filter(s => r.medidas[s.chave]).map(s => ({ chave: s.chave, ...situacaoDoServico(r.medidas[s.chave], abertas.includes(s.chave)) }))
  for (const [texto, varios] of [['fora do ar', 'fora do ar'], ['instável', 'instáveis'], ['lento', 'lentos']] as const) {
    const com = conferidos.filter(s => s.texto === texto)
    if (com.length > 1) return { texto: `${com.length} serviços ${varios}`, tom: com[0]!.tom }
    if (com[0]) return { texto: com[0].chave === 'tarefas' ? 'Tarefas agendadas atrasadas' : `${nomeDoServico(com[0].chave)} ${texto}`, tom: com[0].tom }
  }
  return { texto: 'tudo funcionando', tom: 'bom' }
}

/** Desde quando a tarefa não dá certo, se passou do limite dela. A que nunca rodou conta de quando entrou na lista. */
export function atrasoDaTarefa(t: TarefaDoBanco, limite: number, agora: Date): string | null {
  const de = t.ultimo_ok_em ?? t.desde
  return minutos(de, agora) > limite ? de : null
}

export function conferirTarefas(linhas: TarefaDoBanco[], agora: Date): Medida {
  const atrasadas = TAREFAS.flatMap(t => {
    const linha = linhas.find(l => l.job === t.chave)
    const de = linha && atrasoDaTarefa(linha, t.limite, agora)
    return de ? [`${t.nome} há ${haQuantoTempo(de, agora)}`] : []
  })
  if (!atrasadas.length) return { ok: true, ms: 0 }
  return { ok: false, ms: 0, erro: `${new Intl.ListFormat('pt-BR').format(atrasadas)} sem rodar certo` }
}
