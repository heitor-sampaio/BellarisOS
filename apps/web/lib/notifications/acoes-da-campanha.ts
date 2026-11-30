/**
 * Quando a campanha se arquiva (CP-09: "A campanha se ativa, se pausa e se
 * arquiva"; A12 da 52ª, princípio 7): em toda situação menos a já
 * arquivada — a Concluída também (ficava na lista para sempre). A lista e o
 * detalhe decidem por aqui; a action (`archiveCampaign`) aceita qualquer uma.
 */
export function campanhaSeArquiva(status: string): boolean {
  return status !== 'ARCHIVED'
}
