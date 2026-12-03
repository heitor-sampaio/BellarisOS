import { caminhoInterno } from '@/lib/origem'

/**
 * O push da EQUIPE no app Android (o portal num Capacitor), ligado pela
 * topbar. Recebe o plugin por parâmetro: no teste é um falso, na tela é o
 * `@capacitor/push-notifications`.
 *
 * - O listener do token vem ANTES do `register()`: depois, o token que chega
 *   nesse meio-tempo se perdia e o aparelho não ficava registrado.
 * - Tocar no aviso abre a tela dele (`data.url`), como o `sw.js` faz no
 *   navegador. Só caminho deste app (`caminhoInterno`).
 */
interface Ouvinte { remove(): Promise<void> }

export interface PluginDePush {
  requestPermissions(): Promise<{ receive: string }>
  register(): Promise<void>
  addListener(evento: 'registration', cb: (t: { value: string }) => void): Promise<Ouvinte>
  addListener(evento: 'pushNotificationActionPerformed', cb: (a: { notification?: { data?: unknown } }) => void): Promise<Ouvinte>
}

/** O caminho que o toque no aviso abre: `url` (equipe) ou `link` (cliente). */
export function destinoDoToque(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const d = data as { url?: unknown; link?: unknown }
  const pedido = typeof d.url === 'string' ? d.url : typeof d.link === 'string' ? d.link : null
  const destino = caminhoInterno(pedido, '')
  return destino || null
}

export async function ligarPushDaEquipe(o: {
  push: PluginDePush
  salvarToken: (token: string) => unknown
  abrir: (caminho: string) => void
}): Promise<() => Promise<void>> {
  const { receive } = await o.push.requestPermissions()
  if (receive !== 'granted') return async () => {}

  const ouvintes = [
    await o.push.addListener('registration', ({ value }) => { void o.salvarToken(value) }),
    await o.push.addListener('pushNotificationActionPerformed', (acao) => {
      const destino = destinoDoToque(acao.notification?.data)
      if (destino) o.abrir(destino)
    }),
  ]
  await o.push.register()
  return async () => { await Promise.all(ouvintes.map(l => l.remove())) }
}
