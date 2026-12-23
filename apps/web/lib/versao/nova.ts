/**
 * Há versão nova? A desta página contra a que o servidor responde agora. Sem
 * saber uma das duas (o `next dev`, a rede caiu), não avisa; a que a pessoa
 * fechou só dá lugar à próxima publicação.
 */
export function versaoNova(minha: string | null, doServidor: string | null, fechada: string | null): boolean {
  return !!minha && !!doServidor && doServidor !== minha && doServidor !== fechada
}
