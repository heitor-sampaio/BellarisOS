import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * O código do link de sair da lista: o login, assinado. Não vence (o e-mail
 * antigo também tem de deixar sair) e não leva nome nem e-mail.
 */
const assinar = (corpo: string) =>
  createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`sair-dos-emails-do-teste:${corpo}`).digest('base64url')

export function tokenDeSaida(authId: string): string {
  const corpo = Buffer.from(authId).toString('base64url')
  return `${corpo}.${assinar(corpo)}`
}

/** O login do código, ou nulo se foi mexido. */
export function lerTokenDeSaida(token: string | null | undefined): string | null {
  const [corpo, assinatura] = (token ?? '').split('.')
  if (!corpo || !assinatura) return null
  const certa = Buffer.from(assinar(corpo)), veio = Buffer.from(assinatura)
  if (certa.length !== veio.length || !timingSafeEqual(certa, veio)) return null
  return Buffer.from(corpo, 'base64url').toString()
}
