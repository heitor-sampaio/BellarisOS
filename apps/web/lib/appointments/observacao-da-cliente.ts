/**
 * A observação que a cliente manda ao agendar pelo app (AG-47; o Heitor,
 * 17/12, fora da lista: "Corrigir" — o agendar não tinha o campo). Opcional:
 * o vazio vira nulo. Grava em `appointments.client_notes`, onde a equipe lê a
 * "Solicitação da cliente" na tela do atendimento. Puro: a tela e a action
 * leem daqui.
 */
export const OBSERVACAO_DA_CLIENTE_MAX = 500

export function observacaoDaCliente(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim()
  return t ? t.slice(0, OBSERVACAO_DA_CLIENTE_MAX) : null
}
