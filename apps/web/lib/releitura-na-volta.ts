/**
 * A página que relê os dados quando a pessoa VOLTA a ela (D3 da 69ª;
 * princípio 3). Um cadastro aberto guarda as listas da hora em que abriu: o
 * termo criado noutra aba ou janela não aparecia até a página ser recarregada.
 *
 * `saiu()` marca que a pessoa foi a outro lugar (a aba escondida, a janela sem
 * foco, o link que abre outra aba); `voltou()` relê uma vez, e só se ela saiu.
 * Quem usa liga os eventos (visibilidade, foco, o primeiro clique).
 */
export function voltaQueReleia(reler: () => void): { saiu: () => void; voltou: () => void } {
  let fora = false
  return {
    saiu:   () => { fora = true },
    voltou: () => {
      if (!fora) return
      fora = false
      reler()
    },
  }
}
