import { horaNoFuso, dayKeyTZ } from '@/lib/datetime'
import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'

/**
 * A hora de uma unidade dita na tela de OUTRA (26ª simulação; F62 e princípio
 * 3). Puro: roda no servidor e no navegador.
 *
 * O agendamento de Cuiabá às 18:55 aparecia às 19:55 na agenda e no dashboard
 * do Setor Bueno, e às 18:55 na agenda de Cuiabá — a mesma consulta com duas
 * horas, sem dizer o relógio. Decisão do Claude (26ª, princípio 3): a hora de
 * um registro sai no relógio da unidade DELE (a que a agenda dela mostra) e,
 * quando não é o relógio da tela, diz qual é: "18:55 (horário de Cuiabá)". A
 * grade continua no relógio do portal — o cartão fica no instante certo, ao
 * lado do que ela tem aqui.
 */

/** O nome do relógio da unidade, quando não é o da tela; senão, nulo. */
export function relogioSeOutro(fusoDele: string | null | undefined, fusoDaTela: string | null | undefined): string | null {
  return fusoValido(fusoDele) === fusoValido(fusoDaTela) ? null : nomeDoFuso(fusoDele)
}

/** "HH:mm" no relógio da unidade do registro, e o relógio quando não é o da tela. */
export function horaNaUnidadeDele(
  instante: Date | string, fusoDele: string | null | undefined, fusoDaTela: string | null | undefined,
): { hora: string; relogio: string | null } {
  return { hora: horaNoFuso(instante, fusoValido(fusoDele)), relogio: relogioSeOutro(fusoDele, fusoDaTela) }
}

/** "18:55 (horário de Cuiabá)", ou só "18:55" no relógio da tela. */
export function comORelogio({ hora, relogio }: { hora: string; relogio: string | null }): string {
  return relogio ? `${hora} (${relogio})` : hora
}

/**
 * A hora do agendamento no relógio da unidade NOVA, quando ela muda de unidade
 * e a hora na parede muda (A6 da 57ª e a revisão dela; AG-40: o instante fica;
 * FU-02 e princípio 3): as 15:00 de Porto Velho são "16:00" em Morrinhos. A
 * mesma hora na parede (o mesmo fuso, ou Manaus e Porto Velho, os dois em
 * UTC−4) é nulo: nada muda na tela. Quando o DIA muda, a hora vai com ele, na
 * data curta ("00:30 de qui., 03/12": 23:30 de Manaus em Brasília).
 *
 * Com `dizORelogio`, a hora diz o relógio da unidade NOVA quando ele não é o
 * da tela, que é o da unidade de origem (A3 da 66ª e a revisão dela; FU-04 e a
 * regra de `relogioSeOutro`): "07:00 (horário de Rio Branco)" de Crateús para
 * Brasiléia, "12:00 (horário de Brasília)" de Brasiléia para Crateús, como
 * `comORelogio`. É o que a janela, a pergunta e o toast do "Mudar de unidade"
 * mostram.
 */
export function horaNaUnidadeNova(
  inicio: Date | string, fusoAtual: string | null | undefined, fusoNovo: string | null | undefined,
  opcoes?: { dizORelogio?: boolean },
): string | null {
  const atual = fusoValido(fusoAtual)
  const novo = fusoValido(fusoNovo)
  const mesmoDia = dayKeyTZ(inicio, atual) === dayKeyTZ(inicio, novo)
  const hora = horaNoFuso(inicio, novo)
  if (mesmoDia && hora === horaNoFuso(inicio, atual)) return null
  const outro = opcoes?.dizORelogio ? relogioSeOutro(novo, atual) : null
  const relogio = outro ? ` (${outro})` : ''
  if (mesmoDia) return `${hora}${relogio}`
  const dia = new Date(inicio).toLocaleDateString('pt-BR', { timeZone: novo, weekday: 'short', day: '2-digit', month: '2-digit' })
  return `${hora} de ${dia}${relogio}`
}

/**
 * "Horário de Cuiabá" fora de Brasília; no de Brasília, nulo — a regra da
 * `NotaDoFuso` (o caso comum não ganha texto, princípio 7).
 */
export function relogioForaDeBrasilia(fuso: string | null | undefined): string | null {
  if (fusoValido(fuso) === FUSO_PADRAO) return null
  const nome = nomeDoFuso(fuso)
  return nome.charAt(0).toUpperCase() + nome.slice(1)
}

/**
 * Em que relógio vale o horário próprio de quem atende (A11 da 26ª; princípio
 * 3). O horário é um só e vale "na parede" de cada unidade em que ela atende
 * (`intervalosDoDia` cruza os minutos do dia da unidade com os dela): 09:00 em
 * Cuiabá é 09:00 do horário de Cuiabá. Todas em Brasília (ou nenhuma), nada a
 * dizer; um relógio só, ele; vários, o de cada unidade.
 */
export function textoDoRelogioDoHorario(unidades: readonly { nome: string; fuso: string | null | undefined }[]): string | null {
  const fusos = new Set(unidades.map(u => fusoValido(u.fuso)))
  if (fusos.size === 0 || (fusos.size === 1 && fusos.has(FUSO_PADRAO))) return null
  if (fusos.size === 1) return `No ${nomeDoFuso([...fusos][0])}.`
  return `Vale no relógio de cada unidade: ${unidades.map(u => `${u.nome} no ${nomeDoFuso(u.fuso)}`).join(', ')}.`
}
