import type { RecursosDoPlano } from './recursos'

/**
 * O Copilot no teste grátis (o Heitor, 27/12/2026: "o teste gratis é pra
 * liberar o copilot tb"). Ele custa por uso, então o teste tem um teto, no
 * teste INTEIRO e não por mês ("pode liberar o copilot com esse limite", aos 5
 * milhões de tokens): o teste que vira o mês não ganha outro.
 */
export const COTA_DO_COPILOT_NO_TESTE = 5_000_000

/** O teto do teste; a cota menor de um plano já ligado à rede continua valendo (decisão do Claude). */
export function cotaDoCopilotNoTeste(doPlano: number | null): number {
  return doPlano === null ? COTA_DO_COPILOT_NO_TESTE : Math.min(doPlano, COTA_DO_COPILOT_NO_TESTE)
}

/** O que a rede usa: em teste com um plano que não inclui o Copilot, ele entra. Sem plano (null), já é tudo. */
export function comOCopilotDoTeste(recursos: RecursosDoPlano | null, planStatus: string | null): RecursosDoPlano | null {
  if (planStatus !== 'trial' || !recursos || recursos.funcionalidades.includes('copilot')) return recursos
  return { ...recursos, funcionalidades: [...recursos.funcionalidades, 'copilot'] }
}
