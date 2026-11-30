/**
 * O que o /verificar e o PDF dizem da assinatura, pelo canal. O papel não é
 * assinatura eletrônica: a cliente assinou à caneta e a equipe registrou no
 * sistema — nem "assinado eletronicamente", nem a nota da Lei 14.063 (51ª
 * simulação; decisão do Claude, 30/11, pelo princípio 3).
 */
const CANAL: Record<string, string> = {
  CLINICA: 'presencialmente, na tela', PAPEL: 'presencialmente, no papel', PORTAL: 'pelo portal do cliente', LINK: 'por link enviado ao cliente',
}
const NOTA_ELETRONICA = 'Documento assinado eletronicamente (assinatura eletrônica simples, Lei nº 14.063/2020), com validade entre as partes nos '
  + 'termos do art. 10, § 2º, da Medida Provisória nº 2.200-2/2001. A integridade e a autenticidade podem ser conferidas pelo '
  + 'código de verificação no endereço acima.'
const NOTA_PAPEL = 'Documento assinado no papel, presencialmente; a assinatura foi registrada no sistema pela equipe. A integridade '
  + 'deste arquivo e o registro da assinatura podem ser conferidos pelo código de verificação no endereço acima.'

export function frasesDaAssinatura(canal: string | null) {
  if (canal === 'PAPEL') {
    return {
      verificar: (quando: string) => `Assinado no papel, presencialmente, em ${quando} — assinatura registrada no sistema.`,
      rodape: 'Assinatura no papel registrada',
      nota: NOTA_PAPEL,
    }
  }
  return {
    verificar: (quando: string) => `Assinado eletronicamente em ${quando}${canal && CANAL[canal] ? `, ${CANAL[canal]}` : ''}.`,
    rodape: 'Assinado eletronicamente',
    nota: NOTA_ELETRONICA,
  }
}
