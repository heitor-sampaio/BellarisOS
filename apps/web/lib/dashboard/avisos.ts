/**
 * Os avisos do topo do dashboard da rede (D8 da 48ª simulação; princípio 3):
 * o "Tudo em ordem" só aparece quando a tela não mostra aviso nenhum. Dizia
 * "Tudo em ordem" ao lado do aviso vermelho da parcela vencida, porque olhava
 * só os planos pendentes e o estoque baixo.
 */
export interface AvisosDoDashboard {
  planosPendentes:  number
  estoqueBaixo:     number
  lotesVencendo:    number
  parcelasVencidas: number
  abertosDeAntes:   number
  semChegada:       number
}

export function haAvisosNoDashboard(a: AvisosDoDashboard): boolean {
  return a.planosPendentes > 0 || a.estoqueBaixo > 0 || a.lotesVencendo > 0
    || a.parcelasVencidas > 0 || a.abertosDeAntes > 0 || a.semChegada > 0
}
