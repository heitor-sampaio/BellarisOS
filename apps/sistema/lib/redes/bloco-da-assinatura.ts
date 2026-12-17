import { resumirRecursos, type RecursosDoPlano } from '@estetica-os/nucleo/lib/planos/recursos'
import { recursosEfetivos, type AdicionaisContratados } from '@estetica-os/nucleo/lib/planos/adicionais'
import { centavosDe } from '@estetica-os/nucleo/lib/redes/valor'

/**
 * "O que pode usar", no bloco da assinatura da rede: o EFETIVO, o retrato do
 * plano com o contratado (o WhatsApp extra soma ao limite de números, o
 * Copilot avulso entra). Era o retrato cru, e o limite de números não somava
 * as conexões contratadas (o Heitor, 17/12, fora da lista). Puro.
 */
export function oQuePodeUsar(assinatura: { recursos: RecursosDoPlano | null; adicionais: AdicionaisContratados } | null): string {
  return resumirRecursos(assinatura ? recursosEfetivos(assinatura.recursos, assinatura.adicionais) : null)
}

/**
 * A recusa do valor mensal do "Mudar plano", ou null. Em branco, diz o que
 * falta (era "Valor inválido." também para o campo vazio; o Heitor, 17/12,
 * fora da lista).
 */
export function recusaDoValorMensal(valor: string): string | null {
  if (!valor.trim()) return 'Diga o valor mensal.'
  return centavosDe(valor) == null ? 'Valor inválido.' : null
}
