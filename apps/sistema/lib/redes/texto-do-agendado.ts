/**
 * O aviso do sino quando a mudança agendada SÓ nos adicionais passa a valer
 * (o plano é o mesmo): "Sua assinatura mudou: <o que mudou>.". Compara os
 * adicionais de antes com os de depois; nada mudou (a redução não coube e
 * saiu do agendado), nenhum aviso.
 */
type Adicionais = Record<string, { quantidade?: number } | null | undefined> | null | undefined

const quantidade = (a: Adicionais, chave: string) => Math.max(0, Number(a?.[chave]?.quantidade ?? 0) || 0)

export function oQueMudouNosAdicionais(antes: Adicionais, depois: Adicionais): string | null {
  const partes: string[] = []
  const zapAntes = quantidade(antes, 'whatsapp')
  const zap = quantidade(depois, 'whatsapp')
  if (zap !== zapAntes) {
    partes.push(zap === 0 ? 'sem conexão de WhatsApp adicional'
      : zap === 1 ? '1 conexão de WhatsApp adicional' : `${zap} conexões de WhatsApp adicionais`)
  }
  const copilotAntes = quantidade(antes, 'copilot') > 0
  const copilot = quantidade(depois, 'copilot') > 0
  if (copilot !== copilotAntes) partes.push(copilot ? 'com o Copilot avulso' : 'sem o Copilot avulso')
  return partes.length ? `Sua assinatura mudou: ${partes.join(', ')}.` : null
}
