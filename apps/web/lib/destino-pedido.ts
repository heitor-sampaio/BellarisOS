import { caminhoInterno } from '@/lib/origem'

/**
 * A tela pedida no `?para=` do login (o botão dos e-mails do teste): vale para
 * quem cairia no portal da rede, e só para uma tela dele ou o `/setup`. Senão,
 * o destino de sempre.
 */
export function destinoPedido(para: unknown, padrao: string): string {
  if (!padrao.startsWith('/admin/')) return padrao
  const pedido = typeof para === 'string' ? caminhoInterno(para, '') : ''
  if (!pedido) return padrao
  const { pathname, search } = new URL(pedido, 'http://caminho.invalid')
  return /^\/(admin\/.+|setup)$/.test(pathname) ? pathname + search : padrao
}
