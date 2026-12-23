import { nomeParaSaudar } from '@/lib/saudacao'

/** "Oi, {{first_name}}" → "Oi, Ivone" (sem o tratamento: "Dona Ivone" é Ivone, D19). */
export function aplicarNome(texto: string, nome: string): string {
  const primeiro = nomeParaSaudar(nome) || nome
  // Como função: um "$&" no nome não vira padrão de substituição.
  return texto.replace(/\{\{first_name\}\}/g, () => primeiro)
}
