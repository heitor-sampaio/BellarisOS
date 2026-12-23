import type { CanalDaCampanha } from './tipos'

/**
 * Por onde a campanha sai (o Heitor, 23/12: "podemos manter a selecao dos dois
 * canais mesmo"). A de antes, sem canal reconhecido, é aviso no celular.
 */
export function canaisDaCampanha(channels: readonly string[] | null | undefined): { celular: boolean; whatsapp: boolean } {
  const whatsapp = !!channels?.includes('whatsapp')
  return { whatsapp, celular: !whatsapp || !!channels?.some(c => c !== 'whatsapp') }
}

/** Os que o navegador mandou, só os que existem. Vazio = nenhum marcado. */
export function canaisEscolhidos(channels: unknown): CanalDaCampanha[] {
  const lista = Array.isArray(channels) ? channels : []
  return (['in_app', 'whatsapp'] as const).filter(c => lista.includes(c))
}

export function nomeDosCanais(channels: readonly string[] | null | undefined): string {
  const { celular, whatsapp } = canaisDaCampanha(channels)
  return [celular && 'Aviso no celular', whatsapp && 'WhatsApp'].filter(Boolean).join(' e ')
}
