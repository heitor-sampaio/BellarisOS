'use server'

import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@/lib/db'
import { lerClaims, marcaDaPlataforma } from '@/lib/plataforma/contexto'
import { sessaoDeSuporteAtual } from '@/lib/suporte/requisicao'
import { emailQueFalta, mandarOLink, paraIlike } from '@/lib/cadastro/email-a-confirmar'

/**
 * Manda o link que confirma o e-mail de quem está na sessão, na hora de
 * assinar (o Heitor, 2026-12-23). O login é o DA SESSÃO, pelos claims: a rede
 * suspensa também assina, e o contexto a mandaria de volta.
 *
 * O e-mail digitado errado no cadastro se corrige aqui, e só enquanto não foi
 * provado (decisão do Claude): sem isso a pessoa nunca conseguiria assinar.
 */
export async function mandarLinkDoEmail(emailBruto: unknown): Promise<{ ok: true } | { error: string }> {
  const lido = z.string().trim().toLowerCase().email().max(200).safeParse(emailBruto)
  if (!lido.success) return { error: 'E-mail inválido.' }
  const email = lido.data
  const claims = await lerClaims()
  if (!claims || marcaDaPlataforma(claims)) return { error: 'Sem acesso.' }
  if (await sessaoDeSuporteAtual()) return { error: 'No modo suporte não dá para confirmar o e-mail. Isto é feito pela própria pessoa.' }
  try {
    const atual = await emailQueFalta(claims.sub)
    if (atual === null) return { ok: true }
    if (email !== atual.toLowerCase()) {
      const admin = createAdminClient()
      const { error } = await admin.auth.admin.updateUserById(claims.sub, { email, email_confirm: true })
      if (error) return { error: error.code === 'email_exists' ? 'Este e-mail já está cadastrado.' : 'Não deu para trocar o e-mail agora. Tente de novo.' }
      const membro = await gravar(admin.from('users').update({ email }).eq('auth_id', claims.sub).select('tenant_id').single(),
        'trocar o e-mail') as unknown as { tenant_id: string }
      // O cadastro usa o e-mail como nome até a pessoa pôr o dela.
      await gravar(admin.from('users').update({ name: email }).eq('auth_id', claims.sub).ilike('name', paraIlike(atual)), 'trocar o nome')
      // O contato da rede é o mesmo do cadastro, se ninguém o mudou.
      await gravar(admin.from('tenants').update({ email }).eq('id', membro.tenant_id).ilike('email', paraIlike(atual)), 'trocar o e-mail da rede')
      revalidateTag(`user:${claims.sub}`, { expire: 0 })
    }
    const r = await mandarOLink(claims.sub, email)
    return r.error ? { error: r.error } : { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}
