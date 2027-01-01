/** O que as Conversas do Sistema escrevem na tela. Puro: serve ao servidor, ao navegador e aos testes. */
const FUSO = 'America/Sao_Paulo'
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...o })
const HORA = f({ hour: '2-digit', minute: '2-digit' })
const CURTO = f({ day: '2-digit', month: '2-digit', year: '2-digit' })
const LONGO = f({ day: 'numeric', month: 'long', year: 'numeric' })

export const hora = (iso: string) => HORA.format(new Date(iso))

/** "Hoje", "Ontem" ou nulo (Brasília não muda de hora: a véspera são 24 h). */
function diaPerto(iso: string, agora: Date): 'Hoje' | 'Ontem' | null {
  const dia = CURTO.format(new Date(iso))
  return dia === CURTO.format(agora) ? 'Hoje' : dia === CURTO.format(new Date(agora.getTime() - 86_400_000)) ? 'Ontem' : null
}

export function horaDaLista(iso: string, agora: Date): string {
  const perto = diaPerto(iso, agora)
  return perto === 'Hoje' ? hora(iso) : perto ?? CURTO.format(new Date(iso))
}

/** As mensagens, já em ordem, separadas pelo dia de Brasília. */
export function emDias<T extends { em: string }>(mensagens: T[], agora: Date): { titulo: string; mensagens: T[] }[] {
  const dias: { titulo: string; mensagens: T[] }[] = []
  for (const m of mensagens) {
    const titulo = diaPerto(m.em, agora) ?? LONGO.format(new Date(m.em))
    if (dias.at(-1)?.titulo === titulo) dias.at(-1)!.mensagens.push(m)
    else dias.push({ titulo, mensagens: [m] })
  }
  return dias
}

export const NOME_DO_TIPO: Record<string, string> = {
  image: 'Foto', audio: 'Áudio', video: 'Vídeo', document: 'Documento', figurinha: 'Figurinha',
}

export function resumoDaUltima(u: { texto: string | null; tipo: string | null; saiu: boolean | null }): string {
  const texto = u.texto || NOME_DO_TIPO[u.tipo ?? ''] || ''
  return texto && u.saiu ? `Você: ${texto}` : texto
}

export type Situacao = 'recebida' | 'enviando' | 'enviada' | 'entregue' | 'lida' | 'falhou'
/** Passou disto sem resposta, o envio se perdeu (o servidor caiu no meio): a tela oferece tentar de novo. */
export const ENVIO_PERDIDO_MS = 2 * 60_000

export const situacaoNaTela = (s: Situacao, em: string, agora: Date): Situacao =>
  s === 'enviando' && agora.getTime() - new Date(em).getTime() > ENVIO_PERDIDO_MS ? 'falhou' : s

/** O motivo da falha, para quem está na tela: o detalhe técnico vai para o log. */
export function erroDoEnvio(e: unknown): string {
  const t = e instanceof Error ? e.message : ''
  if (/not on whatsapp/i.test(t)) return 'Este número não tem WhatsApp.'
  if (/disconnected|not connected|logged out/i.test(t)) return 'O WhatsApp está desconectado.'
  return /^uazapi \S+ 4\d\d/.test(t) ? 'O WhatsApp recusou a mensagem.' : 'O WhatsApp não respondeu.'
}
