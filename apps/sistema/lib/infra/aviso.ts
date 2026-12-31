import { createHash } from 'node:crypto'
import { nomeDoServico } from './servicos'
import { haQuantoTempo } from './situacao'

export interface Queda { id: string; servico: string; desde: string; ate: string | null; erro: string | null; avisada_em: string | null }
/** Um serviço no e-mail: quem desenha é o script (`htmlDoAviso`, `scripts/infra.mjs`). */
export interface ItemDoAviso { nome: string; selo: string; tom: 'perigo' | 'aviso' | 'bom'; linhas: string[] }
export interface Aviso {
  chave: string; assunto: string; texto: string; marcar: { id: string; tipo: 'caiu' | 'voltou' }[]
  titulo: string; link: string; itens: ItemDoAviso[]
}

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

function tituloDe(q: Queda): string {
  if (q.servico === 'conferencia') return 'A conferência ficou parada'
  if (q.servico === 'tarefas') return q.ate ? 'As tarefas agendadas voltaram ao horário' : 'Há tarefas agendadas atrasadas'
  return `${nomeDoServico(q.servico)} ${q.ate ? 'voltou' : 'está fora do ar'}`
}

function itemDe(q: Queda): ItemDoAviso {
  const nome = nomeDoServico(q.servico)
  const desde = `${diaDe(q.desde)} às ${horaDe(q.desde)}`
  const motivo = q.erro ? [`Motivo: ${q.erro}`] : []
  const tarefas = q.servico === 'tarefas'
  if (!q.ate) return { nome, selo: tarefas ? 'atrasadas' : 'fora do ar', tom: 'perigo', linhas: [`Desde ${desde}`, ...motivo] }
  if (q.servico === 'conferencia') {
    return { nome, selo: 'ficou parada', tom: 'aviso', linhas: [`De ${desde} até ${diaDe(q.ate)} às ${horaDe(q.ate)}`, 'Nesse período nada foi conferido'] }
  }
  const quanto = haQuantoTempo(q.desde, new Date(q.ate))
  return { nome, selo: tarefas ? 'em dia' : 'voltou', tom: 'bom', linhas: [`Voltou às ${horaDe(q.ate)} de ${diaDe(q.ate)}`, `Ficou ${quanto} ${tarefas ? 'com atraso' : 'fora do ar'}`, ...motivo] }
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
    titulo: quedas.length === 1 ? tituloDe(quedas[0]!) : cairam.length === quedas.length ? `${cairam.length} serviços fora do ar` : contagem,
    link: `${url}/infra`,
    itens: [...cairam, ...voltaram].map(itemDe),
  }
}
