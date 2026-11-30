/**
 * O aviso ao sino de quem atendeu quando a cliente confirma o atendimento pelo
 * app (A14 da 52ª; R1 e princípio 7): era "O cliente confirmou o Limpeza de
 * pele." — sem o nome, no masculino e com o artigo errado (o nome do
 * procedimento não diz o gênero dele). Diz quem, como os outros avisos da
 * agenda ("Rita Souza fez check-in para Limpeza de pele."), sem artigo no
 * procedimento; a nota, se ela deu.
 */
export function textoDaConfirmacaoDoAtendimento(
  cliente: string | null | undefined,
  procedimento: string | null | undefined,
  nota: number | null | undefined,
): string {
  const quem = cliente?.trim() || 'A cliente'
  const doQue = procedimento?.trim() ? ` de ${procedimento.trim()}` : ''
  const estrelas = nota ? ` (${nota}★)` : ''
  return `${quem} confirmou o atendimento${doQue}${estrelas}.`
}
