/**
 * O nome do pacote com a palavra "pacote" na frente, sem repeti-la quando o nome
 * já começa por ela (crm-inbox:OP-29, princípio 7 — A4 da 53ª, "Comprou Pacote
 * Pacote 3 limpezas"). Sem diferença de maiúscula; "Pacotão" não é a palavra.
 * A mesma régua de `private.nome_de_pacote` no banco. `palavra` é a do lugar:
 * "Pacote 3 peelings" no título, "do pacote 3 peelings" no meio da frase.
 * Pura: roda no navegador.
 */
export function nomeDePacote(nome: string, palavra = 'Pacote'): string {
  return /^\s*pacote(\s|$)/i.test(nome) ? nome : `${palavra} ${nome}`
}
