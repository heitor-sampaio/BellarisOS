import 'server-only'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { headers } from 'next/headers'
import { createClient as clienteAvulso } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { origemPublicaDe } from '@/lib/origem'

/**
 * O e-mail do cadastro, que se confirma ao ASSINAR um plano (o Heitor,
 * 2026-12-23: "pode deixar entrar direto … a gente pede para confirmar o email
 * quando for assinar um plano").
 *
 * O login do cadastro nasce liberado no Auth (sem isso ele não entra) e com a
 * marca `app_metadata.email_a_confirmar`: é ela, e não o `email_confirmed_at`,
 * que diz que ninguém provou o e-mail ainda. A marca sai quando a pessoa abre
 * o link (`/auth/email`) ou entra por um link de senha (`/auth/confirm`).
 *
 * O link leva um token assinado aqui, dentro do endereço de volta do e-mail do
 * Auth. Quem o abre recebeu o e-mail, em qualquer aparelho, mesmo que o link
 * do Auth já tenha sido gasto pelo antivírus do provedor.
 */
export const MARCA = 'email_a_confirmar'
const VALE_POR = 7 * 86_400_000

type Admin = ReturnType<typeof createAdminClient>

/** O texto exato numa busca que ignora maiúsculas (o e-mail antigo pode estar como foi digitado). */
export const paraIlike = (texto: string) => texto.replace(/[\\%_]/g, '\\$&')

/** Deixa o login entrar, com a marca de que o e-mail falta. Só depois de a rede existir. */
export async function liberarEntrada(admin: Admin, authId: string): Promise<boolean> {
  const { error } = await admin.auth.admin.updateUserById(authId, { email_confirm: true, app_metadata: { [MARCA]: true } })
  if (error) console.error('[cadastro] liberar a entrada:', error.message)
  return !error
}

/**
 * Quem se cadastrou antes de 23/12 e não abriu o e-mail. Só se chama depois de
 * o Auth responder `email_not_confirmed`, que ele só diz com a senha certa.
 */
export async function liberarQuemFicouNoMeio(email: string): Promise<boolean> {
  const admin = createAdminClient()
  const alvo = email.trim().toLowerCase()
  const { data } = await admin.from('users').select('auth_id')
    .ilike('email', paraIlike(alvo)).limit(2)
  for (const { auth_id } of (data ?? []) as { auth_id: string | null }[]) {
    if (!auth_id) continue
    const { data: r } = await admin.auth.admin.getUserById(auth_id)
    if (r?.user?.email?.toLowerCase() === alvo && !r.user.email_confirmed_at) return liberarEntrada(admin, auth_id)
  }
  return false
}

/** O e-mail que este login ainda não provou, ou nulo. Lança se não der para ler: a trava não abre por erro. */
export async function emailQueFalta(authId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().auth.admin.getUserById(authId)
  if (error || !data?.user) throw new Error('Não deu para conferir o e-mail.')
  return data.user.app_metadata?.[MARCA] === true ? data.user.email ?? '' : null
}

/** O e-mail está provado: tira a marca. */
export async function tirarAMarca(user: { id: string; app_metadata?: Record<string, unknown> | null }): Promise<void> {
  if (user.app_metadata?.[MARCA] !== true) return
  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: { [MARCA]: null } })
  if (error) throw new Error(`Não deu para confirmar o e-mail: ${error.message}`)
}

function assinar(corpo: string): string {
  return createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`${MARCA}:${corpo}`).digest('base64url')
}

export function tokenDoEmail(authId: string, email: string, agora = new Date()): string {
  const corpo = Buffer.from(JSON.stringify([authId, email.toLowerCase(), agora.getTime() + VALE_POR])).toString('base64url')
  return `${corpo}.${assinar(corpo)}`
}

/** O login que o token confirma, ou nulo (mexido, vencido, ou o e-mail já é outro). */
export async function confirmarPeloToken(token: string, agora = new Date()): Promise<string | null> {
  const [corpo, assinatura] = token.split('.')
  if (!corpo || !assinatura) return null
  const certa = Buffer.from(assinar(corpo)), veio = Buffer.from(assinatura)
  if (certa.length !== veio.length || !timingSafeEqual(certa, veio)) return null
  const [authId, email, ate] = JSON.parse(Buffer.from(corpo, 'base64url').toString()) as [string, string, number]
  if (agora.getTime() > ate) return null
  const { data } = await createAdminClient().auth.admin.getUserById(authId)
  if (data?.user?.email?.toLowerCase() !== email) return null
  await tirarAMarca(data.user)
  return authId
}

/** Manda o e-mail com o link. O modelo é o "Magic Link" do Auth (`supabase/templates/confirmar-email.html`). */
export async function mandarOLink(authId: string, email: string): Promise<{ error?: string }> {
  // Avulso, sem cookie: o verificador do PKCE não serve a ninguém aqui.
  const auth = clienteAvulso(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: 'pkce', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth
  const volta = `${origemPublicaDe(await headers())}/auth/email?t=${tokenDoEmail(authId, email)}`
  const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: volta } })
  if (!error) return {}
  console.error('[confirmar-email]', error.code, error.message)
  return { error: error.status === 429 ? 'Espere um minuto para mandar outro link.' : 'Não deu para mandar o e-mail agora. Tente de novo em instantes.' }
}

/** O resumo do endereço de internet de quem pede; nunca o endereço. */
export async function resumoDoEndereco(): Promise<string | null> {
  const ip = (await headers()).get('x-real-ip')?.trim()
  return ip ? createHash('sha256').update(`${process.env.SUPABASE_SERVICE_ROLE_KEY}:${ip}`).digest('hex') : null
}

/** Dez cadastros por hora do mesmo endereço de internet. Sem o endereço (fora da borda), não limita. */
export async function muitosCadastrosDaqui(): Promise<boolean> {
  const origem = await resumoDoEndereco()
  if (!origem) return false
  const { data, error } = await createAdminClient().rpc('cadastro_tentar', { p_origem: origem })
  // Falhou a conta das tentativas: o cadastro segue, para não perder quem está entrando.
  if (error) { console.error('[cadastro] limite:', error.message); return false }
  return data === false
}
