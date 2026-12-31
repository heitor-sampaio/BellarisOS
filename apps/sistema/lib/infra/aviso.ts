import { createHash } from 'node:crypto'
import { nomeDoServico } from './servicos'
import { haQuantoTempo } from './situacao'

export interface Queda { id: string; servico: string; desde: string; ate: string | null; erro: string | null; avisada_em: string | null }
export interface Aviso { chave: string; assunto: string; texto: string; marcar: { id: string; tipo: 'caiu' | 'voltou' }[] }

const parte = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(new Date(iso))
export const diaDe = (iso: string) => parte(iso, { day: '2-digit', month: '2-digit' })
export const horaDe = (iso: string) => parte(iso, { hour: '2-digit', minute: '2-digit' })

function frase(q: Queda): string {
  const nome = nomeDoServico(q.servico)
  const porque = q.erro ? ` (${q.erro})` : ''
  const desde = `${diaDe(q.desde)} às ${horaDe(q.desde)}`
  if (!q.ate) return q.servico === 'tarefas' ? `Há tarefas agendadas atrasadas desde ${desde}${porque}.` : `${nome} está fora do ar desde ${desde}${porque}.`
  if (q.servico === 'conferencia') return `A conferência ficou parada de ${desde} até ${diaDe(q.ate)} às ${horaDe(q.ate)}. Nesse período nada foi conferido.`
  if (q.servico === 'tarefas') return `As tarefas agendadas voltaram a rodar no horário às ${horaDe(q.ate)} de ${diaDe(q.ate)}.`
  return `${nome} voltou às ${horaDe(q.ate)} de ${diaDe(q.ate)}, depois de ${haQuantoTempo(q.desde, new Date(q.ate))} fora do ar.`
}

/** O e-mail com o que caiu e o que voltou. A chave é a do conjunto: repetir a rodada não repete o e-mail. */
export function montarAviso(quedas: Queda[], url: string): Aviso | null {
  if (!quedas.length) return null
  const marcar = quedas.map(q => ({ id: q.id, tipo: q.ate ? 'voltou' as const : 'caiu' as const }))
  const cairam = quedas.filter(q => !q.ate)
  const voltaram = quedas.filter(q => q.ate)
  const contagem = [
    cairam.length ? `${cairam.length} ${cairam.length === 1 ? 'caiu' : 'caíram'}` : '',
    voltaram.length ? `${voltaram.length} ${voltaram.length === 1 ? 'voltou' : 'voltaram'}` : '',
  ].filter(Boolean).join(', ')
  return {
    chave: `infra-${createHash('sha256').update(marcar.map(m => `${m.id}:${m.tipo}`).sort().join()).digest('hex').slice(0, 32)}`,
    assunto: quedas.length > 1 ? `Infra: ${contagem}` : `${cairam.length ? 'Caiu' : 'Voltou'}: ${nomeDoServico(quedas[0]!.servico)}`,
    texto: `${[...cairam, ...voltaram].map(frase).join('\n')}\n\n${url}/infra`,
    marcar,
  }
}
