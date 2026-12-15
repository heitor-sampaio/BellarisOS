/**
 * Se o Auth do Supabase pede a confirmação do e-mail antes de entrar.
 *
 * O cadastro cria o login pela administração (`registerAction`), que não segue
 * a configuração do Auth sozinha como o `signUp` público seguia: é o cadastro
 * que decide se o login nasce confirmado (e a sessão abre na hora) ou se o
 * e-mail de confirmação sai. Lê das configurações públicas do Auth
 * (`/auth/v1/settings`): é a mesma chave da tela do Supabase, sem uma segunda
 * configuração no sistema para divergir dela.
 *
 * Sem resposta do Auth, lança: o cadastro não cria nada sem saber.
 */
export async function confirmacaoDeEmailLigada(): Promise<boolean> {
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
    cache: 'no-store',
  })
  if (!r.ok) throw new Error(`as configurações do Auth responderam ${r.status}`)
  const { mailer_autoconfirm } = await r.json() as { mailer_autoconfirm?: boolean }
  return mailer_autoconfirm !== true
}
