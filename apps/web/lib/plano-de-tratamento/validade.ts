import type { FalaDaRede } from '@/lib/clientes/fala-da-rede'

/**
 * A validade da proposta (`tenants.plano_validade_dias`, contada da criação do
 * plano): o cartão do app diz "Válido até" ou "Proposta vencida". É SÓ
 * INFORMAÇÃO, também no aceite pelo app (decisão do Claude pelo princípio 2,
 * auditoria das regras, 2026-11-18: o bloco do plano aprovado diz "a validade
 * da proposta (só informação)", e o checkout na unidade já não recusava; o app
 * recusava o vencido). O app avisa e aceita. Puro.
 */
export function validoAteDaProposta(criadoEm: string, validadeDias: number): Date {
  return new Date(new Date(criadoEm).getTime() + validadeDias * 86_400_000)
}

/**
 * D3 da 52ª (decisão do Claude, 30/11; PL-23, princípio 3): a proposta guarda a
 * validade de quando foi proposta (`treatment_plans.validade_dias`, gravada no
 * banco quando o plano vira PROPOSTO). A configuração da rede vale das próximas
 * propostas em diante; o plano sem os dias gravados segue a da rede. Puro.
 */
export function diasDaValidadeDoPlano(doPlano: number | string | null | undefined, daRede: number): number {
  const n = Number(doPlano)
  return doPlano != null && Number.isFinite(n) && n > 0 ? n : daRede
}

export function propostaVencida(criadoEm: string, validadeDias: number, agora = Date.now()): boolean {
  return validoAteDaProposta(criadoEm, validadeDias).getTime() < agora
}

/**
 * O aviso do plano vencido no app: avisa, não recusa (princípio 2). Com o
 * NOME da rede (CA1): "… Na dúvida, fale com Estética Bella antes de aceitar."
 */
export function avisoDaPropostaVencida(dia: string, fala: Pick<FalaDaRede, 'faleCom'>): string {
  return `Proposta vencida em ${dia}: os valores podem ter mudado. Na dúvida, ${fala.faleCom} antes de aceitar.`
}

/**
 * PL-23 (D16 da 31ª): a tela do plano da EQUIPE também mostra a validade da
 * proposta, só como informação — o app da cliente a mostrava, a equipe não.
 * O dia no fuso da unidade do plano. Puro.
 */
export function textoDaValidadeNaEquipe(criadoEm: string, validadeDias: number, fuso: string, agora = Date.now()): string {
  const dia = validoAteDaProposta(criadoEm, validadeDias).toLocaleDateString('pt-BR', { timeZone: fuso })
  return propostaVencida(criadoEm, validadeDias, agora)
    ? `Proposta vencida em ${dia}: os valores podem ter mudado. A validade é só informação — o plano ainda se aceita.`
    : `Proposta válida até ${dia} (a validade da rede é só informação).`
}
