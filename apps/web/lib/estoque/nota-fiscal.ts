/**
 * A nota fiscal da entrada na tela (A1 da 60ª simulação; princípios 3 e 7): a
 * pessoa digita a nota como quer — "1001", "NF 1001", "NF-1002" —, e a tela
 * dizia "NF NF 1001". O "NF" só entra quando a nota não começa com ele (sem
 * diferenciar maiúscula, com ou sem ponto ou espaço; "NFe", "NF-e", "NFC-e" e
 * "NFS-e" também contam). Decisão do Claude, 02/12.
 */
const JA_TEM_O_PREFIXO = /^n\s*\.?\s*f\s*\.?(\s*[cs]?\s*-?\s*e)?(?![a-zà-ú])/i

export function textoDaNotaFiscal(nota: string | null | undefined): string | null {
  const n = (nota ?? '').trim()
  if (!n) return null
  return JA_TEM_O_PREFIXO.test(n) ? n : `NF ${n}`
}
