import { semAcento } from '@/lib/texto'

/**
 * Letras a partir das quais o COMEÇO de um nome conta. Com três, nome curto
 * de gente ("Ana") começava um apelido de tela ("anamnese") e perdia a oferta
 * de cadastro; com quatro, "agend" e "estoq" seguem barrados. O nome inteiro
 * conta com qualquer tamanho ("PDV"). Decisão do Claude, 17/12.
 */
export const LETRAS_DO_COMECO = 4

const normalizar = (texto: string) => semAcento(texto).trim().replace(/\s+/g, ' ')

/**
 * O termo é um dos nomes, ou o começo de um deles, sem acento e sem caixa:
 * "agend" começa "Agenda", "cadastro" é um nome. É a regra de o termo não
 * virar "Cadastrar … como cliente" (o Heitor, 17/12, fora da lista da
 * Conferência 2: "Corrigir").
 */
export function comecaUmNome(termo: string, nomes: readonly string[]): boolean {
  const t = normalizar(termo)
  if (!t) return false
  return nomes.some(n => {
    const nome = normalizar(n)
    return nome === t || (t.length >= LETRAS_DO_COMECO && nome.startsWith(t))
  })
}
