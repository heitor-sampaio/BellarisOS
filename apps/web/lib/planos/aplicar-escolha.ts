import 'server-only'
import { revalidateTag } from 'next/cache'
import type { EscolhaDoPlano, ExcedenteDoPlano, TenantContext } from '@estetica-os/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { tagDaRede } from '@estetica-os/nucleo/lib/redes/cache'
import { registrarAutomatico } from '@estetica-os/nucleo/lib/redes/assinatura'
import { desativarMembro } from '@/lib/equipe/desativar'
import { desativarUnidade } from '@/lib/unidades/desativar-unidade'
import { desligarNumero } from '@/lib/whatsapp/desligar'
import { recusaDaEscolha, temExcedente, type Ativos, type TipoDoExcedente } from '@/lib/planos/escolha-do-plano'

const SEM_REPASSE = { agendamentos: [], cancelar: [], oportunidades: [] }

/** O que a rede tem ATIVO hoje, por tipo, e o que passa do plano que vale. */
export async function ativosEExcedente(tenantId: string): Promise<{
  excede: ExcedenteDoPlano
  ativos: Ativos
}> {
  const admin = createAdminClient()
  const [excede, unidades, membros, whatsapp] = await Promise.all([
    ler(admin.rpc('rede_excedente_do_plano', { p_tenant: tenantId }), 'conferir o que passa do plano') as Promise<ExcedenteDoPlano | null>,
    ler(admin.from('branches').select('id, name').eq('tenant_id', tenantId).eq('is_active', true).order('name'),
      'ler as unidades ativas') as Promise<{ id: string; name: string }[] | null>,
    ler(admin.from('users').select('id, name').eq('tenant_id', tenantId).eq('is_active', true).order('name'),
      'ler a equipe ativa') as Promise<{ id: string; name: string }[] | null>,
    ler(admin.from('whatsapp_numbers').select('id, label').eq('tenant_id', tenantId).eq('is_active', true).order('label'),
      'ler os números ativos') as Promise<{ id: string; label: string | null }[] | null>,
  ])
  return {
    excede: excede ?? {},
    ativos: {
      unidades: (unidades ?? []).map(u => ({ id: u.id, nome: u.name })),
      membros: (membros ?? []).map(m => ({ id: m.id, nome: m.name })),
      whatsapp: (whatsapp ?? []).map(w => ({ id: w.id, nome: w.label ?? 'WhatsApp' })),
    },
  }
}

/**
 * A Admin da rede escolheu o que fica no plano menor (R111-7, R120 e R122, o
 * Heitor, 17/12): o resto é DESATIVADO, pelos mesmos caminhos do Desativar de
 * hoje (o membro com o repasse dele, a unidade passando a principal adiante,
 * o número desconectado). Nada se apaga. Fica no registro da plataforma, com
 * quem escolheu; cada desativação, na Auditoria da rede, em nome dela.
 *
 * Quem chama confere que `ctx` é a Admin da rede (o cargo de sistema gravado),
 * fora da sessão de suporte. A escolha é conferida de novo contra o que a rede
 * tem hoje: o que fica cabe no plano que vale agora.
 */
export async function aplicarEscolha(ctx: TenantContext, escolha: EscolhaDoPlano): Promise<{ error?: string }> {
  const tenantId = ctx.tenantId!
  const { excede, ativos } = await ativosEExcedente(tenantId)
  // Já cabe (o plano não mudou, ou alguém desativou antes): nada sai.
  if (!temExcedente(excede)) {
    revalidateTag(tagDaRede(tenantId), { expire: 0 })
    return {}
  }
  const recusa = recusaDaEscolha({
    excede, escolha, eu: ctx.internalUserId,
    ativos: { unidades: ativos.unidades.map(u => u.id), membros: ativos.membros.map(m => m.id), whatsapp: ativos.whatsapp.map(w => w.id) },
  })
  if (recusa) return { error: recusa }

  const admin = createAdminClient()
  const erros: string[] = []
  const saiu: Record<TipoDoExcedente, string[]> = { unidades: [], membros: [], whatsapp: [] }
  const ativosDe = (t: TipoDoExcedente) => new Map(ativos[t].map(a => [a.id, a.nome]))

  // Os membros primeiro: o repasse dos agendamentos vai a quem atende na unidade dele.
  const membrosAtivos = ativosDe('membros')
  for (const sai of escolha.saem.membros) {
    if (!membrosAtivos.has(sai.id)) continue
    const membro = await ler(admin.from('users').select('id, name, auth_id, is_active, role_id')
      .eq('id', sai.id).eq('tenant_id', tenantId).maybeSingle(), 'buscar o membro') as
      { id: string; name: string; auth_id: string | null; is_active: boolean; role_id: string | null } | null
    if (!membro) continue
    const r = await desativarMembro(admin, ctx, membro, sai.repasse ?? SEM_REPASSE, '/admin/team')
    if (r?.error) erros.push(`${membro.name}: ${r.error}`)
    else saiu.membros.push(membro.name)
  }

  const numerosAtivos = ativosDe('whatsapp')
  for (const id of escolha.saem.whatsapp) {
    if (!numerosAtivos.has(id)) continue
    const r = await desligarNumero(ctx, id, 'plano')
    if (r.error) erros.push(`${numerosAtivos.get(id)}: ${r.error}`)
    else saiu.whatsapp.push(numerosAtivos.get(id)!)
  }

  const unidadesAtivas = ativosDe('unidades')
  for (const id of escolha.saem.unidades) {
    if (!unidadesAtivas.has(id)) continue
    await desativarUnidade(tenantId, id)
    saiu.unidades.push(unidadesAtivas.get(id)!)
  }

  if (saiu.unidades.length || saiu.membros.length || saiu.whatsapp.length) {
    try {
      await registrarAutomatico('assinatura.escolha_do_plano', tenantId, {
        origem: 'clinica', ator: { id: ctx.internalUserId, nome: ctx.userName }, saiu,
      })
    } catch (e) {
      console.error('[escolha-do-plano] registro:', (e as Error).message)
    }
  }
  // O portão (R122-1) libera a equipe na próxima tela, se já cabe.
  revalidateTag(tagDaRede(tenantId), { expire: 0 })
  return erros.length ? { error: erros.join(' ') } : {}
}
