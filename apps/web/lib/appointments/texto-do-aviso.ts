import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'

/**
 * O texto do aviso "Horário marcado" à cliente (A28 da 6ª simulação,
 * 2026-11-04): com a clínica de mais de uma unidade, ele diz ONDE — a cliente
 * de duas unidades não sabia para qual ir. Com uma unidade só, como antes.
 *
 * Puro (roda também no navegador).
 */
export function textoDoHorarioMarcado(procedimento: string, quando: string, unidade: string | null): string {
  return unidade ? `${procedimento} em ${quando}, na unidade ${unidade}.` : `${procedimento} em ${quando}.`
}

/**
 * Os outros avisos à cliente (A48 da 9ª simulação, 2026-11-07): "Seu Avaliação
 * foi concluído" errava o gênero (o nome do procedimento é da clínica, e o
 * texto não decide por ele) — os textos ficam neutros, com o procedimento
 * depois de dois-pontos. E, como o "Horário marcado", o remarcado e o
 * cancelado dizem a unidade quando a clínica tem mais de uma.
 */
const naUnidade = (unidade: string | null) => (unidade ? `, na unidade ${unidade}` : '')

/**
 * A descrição do toast "Horário marcado" do agendar do app (A15 da 37ª, AG-51):
 * quem atende e quando — e, com mais de uma unidade ativa, onde.
 */
export function descricaoDoHorarioMarcado(quemAtende: string | null, quando: string, unidade: string | null): string {
  return `${quemAtende ? `Com ${quemAtende}, ` : ''}${quando}${naUnidade(unidade)}.`
}

/**
 * O "quando" dos avisos À CLIENTE (A2 da 65ª; FU-02, "o texto do lembrete",
 * e FU-04): "03/12 às 08:00" no relógio da unidade do agendamento e, fora de
 * Brasília, o nome dele junto da hora ("03/12 às 08:00 (horário de Manaus)").
 * O texto é gravado no servidor e lido no sino do app, que não sabe o relógio.
 * Decisão do Claude, 03/12 (65ª).
 */
export function quandoNoAviso(iso: string, fuso?: string): string {
  let quando = ''
  try { quando = formatarNoFuso(iso, "dd/MM 'às' HH:mm", fuso) } catch { return '' }
  return fuso && fusoValido(fuso) !== FUSO_PADRAO ? `${quando} (${nomeDoFuso(fuso)})` : quando
}

export function textoDoRemarcado(procedimento: string, quando: string, unidade: string | null): string {
  return `Novo horário: ${procedimento} em ${quando}${naUnidade(unidade)}.`
}

/**
 * R42 (o Heitor, 28/11: "O texto não repete o título (a proposta)"): o título
 * do aviso já diz "Agendamento cancelado" e "Pagamento confirmado", e o texto
 * não os repete — como o da equipe (A13 da 41ª).
 */
export function textoDoCancelado(procedimento: string, quando: string, unidade: string | null, motivo: string | null): string {
  return `${procedimento} de ${quando}${naUnidade(unidade)}.${motivo?.trim() ? ` Motivo: ${motivo.trim()}.` : ''}`
}

/**
 * O cancelamento no sino da EQUIPE (A13 da 41ª, princípio 7): o título já diz
 * "Agendamento cancelado", e o texto não o repete — quem, o quê e quando, como
 * o "Novo agendamento", com o motivo.
 */
/**
 * O título do aviso da agenda à EQUIPE com a unidade (atrito da 83ª simulação; princípio 3; o padrão da A2 da 80ª):
 * numa rede de duas unidades, "Agendamento cancelado" não dizia onde. `unidade` vem de `unidadeParaOAviso` (nula
 * na rede de uma unidade só).
 */
export function tituloComAUnidade(titulo: string, unidade: string | null): string {
  return `${titulo}${unidade ? ` em ${unidade}` : ''}`
}

export function textoDoCanceladoParaAEquipe(cliente: string, procedimento: string, quando: string, motivo: string | null): string {
  return `${cliente} — ${procedimento} de ${quando}.${motivo?.trim() ? ` Motivo: ${motivo.trim()}.` : ''}`
}

export function textoDoConcluido(procedimento: string): string {
  return `Atendimento concluído: ${procedimento}. Confirme e avalie pelo app.`
}

export function textoDoPagamento(procedimento: string): string {
  return `${procedimento}.`
}
