import 'server-only'
import { revalidatePath, revalidateTag } from 'next/cache'
import type { TenantContext, RepasseDoMembro } from '@estetica-os/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { aplicarRepasse } from '@/lib/equipe/repasse'
import { cargoEhAdminDaRede, recusaDeMexerNaAdmin } from '@/lib/equipe/admin-da-rede'
import { membroDesativado } from '@/lib/events/cadastro'
import { falaDaRede } from '@/lib/unidades/uma-so'

type Admin = ReturnType<typeof createAdminClient>

/**
 * Desativar (ou rebaixar) a ÚLTIMA Admin da rede ativa deixa a rede sem
 * ninguém de cargo de sistema — e só uma Admin dá esse cargo (revisão do
 * Heitor, 2026-10-29). Quem desativa é outra pessoa (ninguém se desativa).
 */
export const ULTIMA_ADMIN = 'Essa é a única Admin da rede ativa: a rede ficaria sem ninguém com acesso total.'

export async function ehAUltimaAdminAtiva(
  admin: Admin,
  tenantId: string,
  membro: { id: string; is_active: boolean; role_id: string | null },
): Promise<boolean> {
  if (!membro.is_active || !membro.role_id) return false
  if (!(await cargoEhAdminDaRede(admin, tenantId, membro.role_id))) return false
  const outras = await ler(admin.from('users').select('id')
    .eq('tenant_id', tenantId).eq('role_id', membro.role_id).eq('is_active', true).neq('id', membro.id)
    .limit(1), 'contar as admins da rede')
  return (outras ?? []).length === 0
}

/**
 * Desativa um membro DA REDE, já conferido por quem chama (a permissão, o
 * alcance, o suporte, "ninguém se desativa"). O Desativar da Equipe e a
 * escolha do que fica no plano menor passam por aqui (R122-3, o Heitor, 17/12:
 * "A tela da escolha pede o repasse de cada um, como o Desativar de hoje").
 *
 * Nada se apaga: tira o ACESSO (R111-7, "com cuidado de não apagar nada alem
 * dos acessos"). O "Atende" fica (R122-5).
 */
export async function desativarMembro(
  admin: Admin, ctx: TenantContext,
  membro: { id: string; name: string; auth_id: string | null; is_active: boolean; role_id: string | null },
  repasse: RepasseDoMembro, redirectPath: string,
): Promise<{ error: string } | undefined> {
  const tenantId = ctx.tenantId!
  if (await ehAUltimaAdminAtiva(admin, tenantId, membro)) {
    return { error: await falaDaRede(tenantId, ULTIMA_ADMIN) }
  }
  // Só outra Admin da rede desativa uma Admin (revisão do Heitor, 2026-10-29).
  const recusa = await recusaDeMexerNaAdmin(admin, ctx, membro)
  if (recusa) return { error: recusa }

  // O repasse escolhido na janela (H6), ANTES de desativar: cada item é
  // conferido de novo; o que falhar volta à tela e a pessoa segue ativa até
  // o repasse escolhido valer (a janela recarrega o que sobrou).
  if (repasse.agendamentos.length || repasse.cancelar.length || repasse.oportunidades.length) {
    const falhas = await aplicarRepasse(admin, ctx, { id: membro.id, nome: membro.name }, repasse)
    if (falhas.length) {
      revalidatePath(redirectPath)
      return { error: `A pessoa continua ativa: ${falhas.join(' ')} O resto do repasse já foi feito.` }
    }
  }

  {
    const { error } = await admin.from('users').update({ is_active: false }).eq('id', membro.id).eq('tenant_id', tenantId)
    // A trava do banco, para a corrida que a conferência acima não vê.
    if (error?.message?.includes('ultima_admin')) return { error: await falaDaRede(tenantId, ULTIMA_ADMIN) }
    if (error) await gravar(Promise.resolve({ data: null, error }), 'desativar o membro')
  }
  let aviso: string | null = null

  // Desativar TIRA o acesso — até 2026-09-27 era só uma coluna que nada lia.
  // O bloqueio no Auth impede renovar o token e entrar de novo; expirar o
  // cache faz o contexto (`buildContext`) ver o `is_active` já na próxima
  // requisição, e é ele que barra o token que ainda está na mão.
  if (membro.auth_id) {
    // Resposta do Auth, não do PostgREST: o erro é tratado aqui, e alto.
    // O resto segue (o contexto já barra pelo is_active), e a tela diz.
    const { error: erroBloqueio } = await admin.auth.admin.updateUserById(membro.auth_id, { ban_duration: '876000h' })
    if (erroBloqueio) aviso = `Desativado, mas não consegui bloquear o login: ${erroBloqueio.message}. Tente desativar de novo.`
    revalidateTag(`user:${membro.auth_id}`, { expire: 0 })
  }

  // Quem sai da equipe leva junto a autorização de suporte que tinha dado (e
  // a sessão de suporte em curso na conta dele cai).
  const vigente = await ler(admin.from('support_grants').select('id')
    .eq('target_user_id', membro.id).eq('tenant_id', tenantId).is('revoked_at', null).maybeSingle(), 'buscar a autorização de suporte')
  if (vigente) {
    const sessoes = await gravar(admin.rpc('suporte_revogar_autorizacao', {
      p_grant: vigente.id, p_tenant: tenantId, p_por_user: ctx.internalUserId, p_por_staff: null, p_motivo: 'membro desativado',
    }), 'revogar a autorização de suporte') as string[] | null
    for (const s of sessoes ?? []) revalidateTag(`suporte-sessao:${s}`, { expire: 0 })
  }

  // O retrato leva o cargo e a abrangência que a pessoa tinha — é o que uma
  // automação de "revogar o que ela ainda alcança" precisa saber, e depois de
  // desativada essa informação vira arqueologia.
  await membroDesativado(membro.id, ctx)

  revalidatePath(redirectPath)
  revalidateTag(`professionals:${tenantId}`, { expire: 0 })
  if (aviso) return { error: aviso }
}
