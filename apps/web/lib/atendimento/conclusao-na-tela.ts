import { erroParaTela, ehActionDeOutroDeploy } from '@/lib/erro-na-tela'

/**
 * D8 da 68ª: o primeiro "Confirmar conclusão" caiu em "Algo deu errado", e o
 * segundo concluiu. O `finishSession` devolve `{ error }` de tudo o que
 * acontece dentro dele; o que chegava à tela de erro era a CHAMADA que falha
 * antes de ele responder (a conexão que cai, a action de antes de um deploy),
 * que o `useActionState` lança no desenho. Aqui ela vira a recusa na janela,
 * com o que fazer.
 */
export const CONCLUSAO_NAO_RESPONDEU = 'Não deu para concluir agora. Confira a internet e tente de novo.'

export function conclusaoSemLancar<P, F, R extends { error?: string }>(
  acao: (anterior: P, dados: F) => Promise<R>,
  aoResponder?: (resposta: R) => void,
): (anterior: P, dados: F) => Promise<R> {
  return async (anterior, dados) => {
    let resposta: R
    try {
      resposta = await acao(anterior, dados)
    } catch (e) {
      const doServidor = !!e && typeof e === 'object' && 'digest' in e
      // A resposta de recusa cabe em toda resposta da conclusão (`error` é dela).
      return { error: ehActionDeOutroDeploy(e) || doServidor ? erroParaTela(e, CONCLUSAO_NAO_RESPONDEU) : CONCLUSAO_NAO_RESPONDEU } as R
    }
    aoResponder?.(resposta)
    return resposta
  }
}
