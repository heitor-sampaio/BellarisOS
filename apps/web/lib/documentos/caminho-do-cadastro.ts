/**
 * D2 da 66ª simulação (documentos:DD-02): na ficha (aba Documentos), o
 * documento em "faltam dados" dá o caminho como a janela do agendamento.
 * "Completar o cadastro" (a aba Dados) a quem tem os Clientes em Gerenciar;
 * a quem não edita, a frase de quem completa
 * (`textoDeQuemCompletaOCadastro`, montada no servidor).
 */
export interface CaminhoDoCadastro {
  clienteId:     string
  /** Os Clientes em Gerenciar: o link para a aba Dados. */
  podeCompletar: boolean
  /** Sem os Clientes em Gerenciar: "Quem tem os Clientes em Gerenciar completa o cadastro (…)." */
  quemCompleta:  string | null
}

export function comOCaminhoDoCadastro<T extends object>(itens: readonly T[], caminho: CaminhoDoCadastro): (T & { cadastro: CaminhoDoCadastro })[] {
  const c: CaminhoDoCadastro = { ...caminho, quemCompleta: caminho.podeCompletar ? null : caminho.quemCompleta }
  return itens.map(i => ({ ...i, cadastro: c }))
}
