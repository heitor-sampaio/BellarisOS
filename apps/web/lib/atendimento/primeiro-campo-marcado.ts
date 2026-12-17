/**
 * O campo obrigatório em branco que as fichas do atendimento marcam (a ficha
 * de saúde e a ficha de atendimento: `data-campo` com `data-invalido`, de
 * `AnamnesisFormRenderer`). As dores (`data-campo="dores"`) só são pedidas
 * para gerar o plano: ficam de fora.
 */
export const SELETOR_DO_CAMPO_MARCADO = '[data-campo][data-invalido="true"]:not([data-campo="dores"])'

/**
 * Leva a página ao primeiro campo marcado, na ordem da página, e põe o foco
 * nele. É o que o "Responder agora" da janela do que falta faz ao fechar (o
 * Heitor, 17/12, fora da lista da Conferência 2: "Corrigir"): a rolagem que o
 * formulário pede ao marcar acontece com a janela aberta, e a página ficava
 * num ponto em que os campos não aparecem.
 */
export function irAoPrimeiroCampoMarcado(raiz: ParentNode = document): boolean {
  const campo = raiz.querySelector<HTMLElement>(SELETOR_DO_CAMPO_MARCADO)
  if (!campo) return false
  campo.scrollIntoView({ block: 'center' })
  campo.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true })
  return true
}
