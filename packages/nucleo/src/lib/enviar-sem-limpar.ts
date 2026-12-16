import { startTransition, type FormEvent } from 'react'

/**
 * O envio de um formulário que NÃO se limpa sozinho.
 *
 * O React 19 reinicia o formulário depois de toda `<form action={fn}>`, também
 * quando a action devolve `{ error }`: o campo solto volta ao valor do começo e
 * o `<select>`, no DOM, à primeira opção, mesmo controlado. A pessoa corrigia o
 * que a recusa apontou e o envio seguinte gravava o resto errado, sem aviso: o
 * cargo do "Criar membro" virava Admin, e a evolução digitada no "Finalizar
 * atendimento" não chegava ao prontuário (Conferência 2, etapa 3, 15/12/2026).
 *
 * Uso: `<form action={action} onSubmit={enviarSemLimpar(action)}>`. O `action`
 * fica para o envio feito antes de a página hidratar; com o `preventDefault`, o
 * React não o chama de novo nem reinicia o formulário. `podeEnviar` devolve
 * false para barrar o envio na tela.
 */
export function enviarSemLimpar(enviar: (dados: FormData) => void, podeEnviar?: () => boolean) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (podeEnviar && !podeEnviar()) return
    const dados = new FormData(e.currentTarget)
    // O botão que enviou vai junto, como no envio nativo ("Continuar sem pontos").
    const botao = (e.nativeEvent as SubmitEvent).submitter
    if (botao instanceof HTMLButtonElement && botao.name) dados.append(botao.name, botao.value)
    startTransition(() => enviar(dados))
  }
}
