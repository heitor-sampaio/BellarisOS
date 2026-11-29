/**
 * O nome da sala no cartão do agendamento JÁ marcado. A sala desativada depois
 * continua sendo a do agendamento (princípio 3: o que a tela mostra é o que
 * vale), e não some: fica com a marca "(desativada)". Para agendar, ela não se
 * oferece mais (decisão do Claude, 28/11).
 * Puro: roda no navegador.
 */
export function nomeDaSalaNoCartao(sala: { name: string; is_active?: boolean | null } | null | undefined): string | null {
  if (!sala?.name) return null
  return sala.is_active === false ? `${sala.name} (desativada)` : sala.name
}
