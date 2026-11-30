/**
 * D12 (= A5) da 51ª: o motivo do "Iniciar" desligado na janela da agenda — os documentos que BLOQUEIAM o início e
 * ainda não foram assinados (nem dispensados), como a tela do atendimento diz (A7 da 45ª). A trava continua sendo o
 * banco (`trg_documentos_bloqueiam_inicio`); isto é para o botão não ficar ativo para quem não vai conseguir.
 * Puro: a janela e o teste usam o mesmo.
 */
export function faltaAssinarNaJanela(docs: readonly { titulo: string; bloqueia: boolean; assinado: boolean }[] | null): string | null {
  const faltam = (docs ?? []).filter(d => d.bloqueia && !d.assinado)
  return faltam.length ? `Falta assinar: ${faltam.map(d => d.titulo).join(', ')}` : null
}
