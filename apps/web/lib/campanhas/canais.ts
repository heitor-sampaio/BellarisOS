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

export const NOME_DO_CANAL = { celular: 'Aviso no celular', whatsapp: 'WhatsApp' } as const
export interface ContaDoCanal { canal: keyof typeof NOME_DO_CANAL; enviadas: number; lidas: number }

/**
 * As enviadas de cada canal, nunca somadas (o Heitor, 23/12: "separa o enviada
 * por canais"). O canal tirado da campanha depois de enviar ainda mostra o que mandou.
 */
export function contasPorCanal(channels: readonly string[] | null | undefined, celular: { enviadas: number; lidas: number }, whatsapp: { enviadas: number; lidas: number } | undefined): ContaDoCanal[] {
  const c = canaisDaCampanha(channels), w = whatsapp ?? { enviadas: 0, lidas: 0 }
  return [
    ...(c.celular || celular.enviadas ? [{ canal: 'celular' as const, ...celular }] : []),
    ...(c.whatsapp || w.enviadas ? [{ canal: 'whatsapp' as const, ...w }] : []),
  ]
}
export const taxaDeLeitura = (c: { enviadas: number; lidas: number }): string => c.enviadas > 0 ? `${Math.round(c.lidas / c.enviadas * 100)}%` : '—'

export function nomeDosCanais(channels: readonly string[] | null | undefined): string {
  const { celular, whatsapp } = canaisDaCampanha(channels)
  return [celular && NOME_DO_CANAL.celular, whatsapp && NOME_DO_CANAL.whatsapp].filter(Boolean).join(' e ')
}
