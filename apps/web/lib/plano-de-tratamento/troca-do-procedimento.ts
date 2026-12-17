/**
 * Trocar o procedimento de uma sessão do plano já preenchida avisa antes (o
 * Heitor, 17/12, fora da lista: "Corrigir"): o anterior era substituído calado,
 * com o valor e os insumos dele. A linha vazia não pergunta nada.
 */
export function trocaPedeConfirmacao(atual: string, novo: string): boolean {
  return !!atual && atual !== novo
}

/** O que a janela da troca diz: o que sai, o que entra e o que muda junto. */
export function textoDaTroca(de: string, para: string): string {
  return `Sai ${de}, entra ${para}. O valor e os insumos passam a ser os de ${para}.`
}
