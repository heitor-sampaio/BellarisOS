/**
 * As etapas de desfecho do funil aberto: a de ganho e a de perda (A18/A19 da
 * 7ª simulação). São do FUNIL, não da permissão (D8 da 51ª, princípio 3): sem
 * o CRM em Gerenciar o card dizia "(este funil não tem etapa de ganho)" num
 * funil que a tinha. Mover para elas é que pede o CRM em Gerenciar — quem
 * chama só oferece o botão e o menu a quem move.
 */
export function desfechosDoFunil<T extends { outcome?: string | null }>(etapas: T[]): { ganho: T | null; perdido: T | null } {
  return {
    ganho:   etapas.find(s => s.outcome === 'WON') ?? null,
    perdido: etapas.find(s => s.outcome === 'LOST') ?? null,
  }
}
