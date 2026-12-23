import type { ConfigDoWhatsapp } from './tipos'

/** Os valores que já vêm preenchidos; a rede muda todos (decisão do Claude, 23/12, aprovada: "resto ok"). */
export function padroesDoWhatsapp(oficial: boolean): Pick<ConfigDoWhatsapp, 'intervaloMin' | 'intervaloMax' | 'horaInicio' | 'horaFim' | 'maxPorDia'> {
  return { ...(oficial ? { intervaloMin: 5, intervaloMax: 5 } : { intervaloMin: 30, intervaloMax: 60 }),
    horaInicio: '09:00', horaFim: '20:00', maxPorDia: oficial ? null : 200 }
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * O que falta ou é impossível na configuração (princípio 2: o improvável só
 * avisa, e o aviso é da tela). Recebe o que veio do navegador: não supõe nada.
 */
export function recusaDaConfig(c: ConfigDoWhatsapp | null | undefined, oficial: boolean): string | null {
  if (!c || typeof c !== 'object') return 'Configure o WhatsApp da campanha.'
  if (typeof c.numeroId !== 'string' || !c.numeroId) return 'Escolha o número.'
  const m = c.mensagem
  if (m?.tipo === 'modelo') {
    if (!m.modelo?.templateId) return 'Escolha o template.'
  } else if (m?.tipo === 'texto') {
    if (typeof m.texto !== 'string' || (!m.texto.trim() && !m.imagem)) return 'Escreva a mensagem.'
    if (oficial && m.foraDaJanela && !m.foraDaJanela.templateId) return 'Escolha o template para quem está fora da janela.'
  } else return 'Escreva a mensagem.'
  if (!Number.isInteger(c.intervaloMin) || !Number.isInteger(c.intervaloMax)) return 'O intervalo é em segundos inteiros.'
  if (c.intervaloMin < 1) return 'O intervalo começa em 1 segundo.'
  if (c.intervaloMax < c.intervaloMin) return 'O segundo intervalo não pode ser menor que o primeiro.'
  if (!HORA.test(c.horaInicio) || !HORA.test(c.horaFim)) return 'Horário inválido.'
  if (c.horaInicio >= c.horaFim) return 'O horário de início precisa ser antes do fim.'
  if (c.maxPorDia !== null && (!Number.isInteger(c.maxPorDia) || c.maxPorDia < 1)) return 'O máximo por dia começa em 1.'
  if (c.quemRecebe !== 'nao_saiu' && c.quemRecebe !== 'aceitou') return 'Escolha quem recebe.'
  return null
}
