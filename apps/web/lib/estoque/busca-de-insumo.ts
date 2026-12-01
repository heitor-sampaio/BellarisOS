/**
 * A busca do "Adicionar insumo" do atendimento (`InsumoCard`). A lista de
 * insumos tem uma linha por produto (a dose se ajusta na linha), então o que
 * já está nela não se oferece de novo.
 *
 * Item 5 da montagem da Aurora (01/12; princípio 3): sem achado, a tela dizia
 * "Nenhum insumo com “Máscara”. O que falta se cadastra em Estoque." com a
 * máscara já na lista. `jaNaLista` são os nomes que casam com o texto e estão
 * na lista, para a tela dizer isso no lugar.
 */
export function buscaDeInsumo<P extends { id: string; name: string }>(
  disponiveis: P[], naLista: ReadonlySet<string>, texto: string,
): { achados: P[]; jaNaLista: string[] } {
  const q = texto.toLowerCase()
  const casam = disponiveis.filter(p => p.name.toLowerCase().includes(q))
  return {
    achados:   casam.filter(p => !naLista.has(p.id)),
    jaNaLista: q.trim() ? casam.filter(p => naLista.has(p.id)).map(p => p.name) : [],
  }
}
