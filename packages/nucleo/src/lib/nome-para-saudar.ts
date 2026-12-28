/**
 * O tratamento que vem antes do nome no cadastro ("Dona Ivone Becker", "Sr.
 * João"). Na saudação à CLIENTE ele não é nome: o link da ficha dizia "Olá,
 * Dona!" (D19 da simulação de 2026-10-29). A palavra inteira, com ou sem
 * ponto — "Donato" e "Drauzio" são nomes.
 */
const TRATAMENTOS = /^(dona|dom|seu|sr|sra|srta|senhor|senhora|dr|dra|doutor|doutora|prof|profa|professor|professora)\.?$/i

/** O primeiro nome para saudar a CLIENTE ("Olá, Ivone!"), sem o tratamento; vazio se não houver nome. */
export function nomeParaSaudar(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(p => p && !/^\(.*\)?$/.test(p))
  return partes.find(p => !TRATAMENTOS.test(p)) ?? ''
}
