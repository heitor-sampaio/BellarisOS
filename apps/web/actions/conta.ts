'use server'
import { after } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createClient as clienteAvulso } from '@supabase/supabase-js'
import { getTenantContext } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { emSessaoDeSuporte } from '@/lib/suporte/sessao'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { membroDesativado } from '@/lib/events/cadastro'
import {
  avisarRedesDaClienteQueExcluiu, avisarEquipeDoMembroQueExcluiu,
  type FichaDaConta, type MembroDaConta,
} from '@/lib/conta/avisos-da-exclusao'

/** Para onde vai quem excluiu a conta: a página pública diz o que aconteceu. */
const DEPOIS_DE_EXCLUIR = '/excluir-conta?feito=1'

const RECUSA_DO_SUPORTE = 'No modo suporte não dá para excluir a conta de ninguém. Isto é feito pela própria pessoa.'
const RECUSA_DA_ULTIMA_ADMIN = 'Você é a única Admin da rede ativa: a rede ficaria sem ninguém com acesso total. Para encerrar a rede, fale com o BellarisOS pela Ajuda.'

/**
 * Excluir a própria conta (o Heitor, 2026-12-03). O login apagado é o DA
 * SESSÃO: nenhum id chega do navegador.
 *
 * - R85, a cliente: o login some e cada rede recebe no sino o pedido de
 *   eliminação; as fichas ficam (prontuário e financeiro têm guarda).
 * - R86, a equipe: o login some, a pessoa fica desativada com o nome no que
 *   fez, quem tem a Equipe em Gerenciar é avisado e repassa o que ficou. A
 *   última Admin ativa da rede não exclui.
 *
 * A senha se confere de novo, com limite por conta (`conta_exclusao_tentar`,
 * 5 em 15 minutos), num cliente avulso que não toca nos cookies da sessão. A
 * gravação é uma transação no banco (`conta_excluir`).
 */
export async function excluirMinhaConta(senhaBruta: unknown): Promise<{ error: string } | { redirectTo: string }> {
  const ctx = await getTenantContext()
  if (bloqueioDoSuporte(ctx, 'excluir conta') || await emSessaoDeSuporte()) return { error: RECUSA_DO_SUPORTE }

  const senha = typeof senhaBruta === 'string' ? senhaBruta : ''
  if (!senha.trim() || senha.length > 200) return { error: 'Digite a sua senha para confirmar.' }

  const admin = createAdminClient()
  const { data: liberada, error: eLimite } = await admin.rpc('conta_exclusao_tentar', { p_auth_id: ctx.userId })
  if (eLimite) return { error: 'Não deu para conferir agora. Tente de novo.' }
  if (liberada !== true) return { error: 'Muitas tentativas. Espere 15 minutos e tente de novo.' }

  const { data: quem } = await admin.auth.admin.getUserById(ctx.userId)
  const email = quem?.user?.email
  if (!email) return { error: 'Não deu para conferir agora. Tente de novo.' }
  const conferir = clienteAvulso(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error: eSenha } = await conferir.auth.signInWithPassword({ email, password: senha })
  if (eSenha) return { error: 'Senha incorreta.' }
  await conferir.auth.signOut({ scope: 'local' }).catch(() => {})

  const { data, error } = await admin.rpc('conta_excluir', { p_auth_id: ctx.userId })
  if (error) {
    if (error.message.includes('ultima_admin')) return { error: RECUSA_DA_ULTIMA_ADMIN }
    if (error.message.includes('suporte_ativo')) return { error: RECUSA_DO_SUPORTE }
    if (error.message.includes('sem_vinculo')) return { error: 'Esta conta não tem acesso a nenhuma rede.' }
    console.error('[excluirMinhaConta]', error.message)
    return { error: 'Não deu para excluir a conta agora. Tente de novo.' }
  }

  const { membro, fichas } = (data ?? {}) as { membro: MembroDaConta | null; fichas: FichaDaConta[] | null }
  revalidateTag(`user:${ctx.userId}`, { expire: 0 })
  revalidateTag(`fichas-do-login:${ctx.userId}`, { expire: 0 })
  if (membro) revalidateTag(`professionals:${membro.tenant_id}`, { expire: 0 })

  after(async () => {
    if (fichas?.length) await avisarRedesDaClienteQueExcluiu(fichas)
    if (membro) {
      await avisarEquipeDoMembroQueExcluiu(membro)
      await membroDesativado(membro.id, ctx).catch(e => console.error('[excluirMinhaConta] evento', e))
    }
  })

  // O login já não existe: a sessão deste navegador sai junto (os cookies).
  await (await createClient()).auth.signOut({ scope: 'local' }).catch(() => {})
  return { redirectTo: DEPOIS_DE_EXCLUIR }
}
