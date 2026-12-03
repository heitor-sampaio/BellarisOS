/**
 * O e-mail do membro que excluiu a própria conta (R86, o Heitor, 2026-12-03:
 * excluir "apaga o login (o e-mail e a senha)"). `users.email` é NOT NULL, e a
 * função `conta_excluir` grava no lugar um marcador sem dado pessoal, único
 * pelo id. Isso libera `users_tenant_id_email_key`: a rede pode cadastrar a
 * pessoa de novo, como membro novo. O formato aqui é o mesmo da migration
 * `20270116500001`.
 */
export function emailDeContaExcluida(userId: string): string {
  return `conta-excluida-${userId}@excluida.invalid`
}

const MARCADOR = /^conta-excluida-[0-9a-f-]+@excluida\.invalid$/i

/** O e-mail que a tela mostra: nenhum para quem excluiu a conta. */
export function emailParaMostrar(m: { email?: string | null; conta_excluida_em?: string | null }): string | null {
  if (m.conta_excluida_em || !m.email || MARCADOR.test(m.email)) return null
  return m.email
}
