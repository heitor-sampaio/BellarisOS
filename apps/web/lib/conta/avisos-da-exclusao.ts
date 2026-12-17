import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyUser } from '@/lib/notifications/notify'
import { ler } from '@/lib/db'
import { quemResponde } from '@/lib/lgpd/aviso-do-pedido'
import { adminsDaRede } from '@/lib/equipe/admin-da-rede'
import { quemRecebeOAvisoDaExclusao } from '@/lib/conta/quem-recebe-o-aviso'

/**
 * Os avisos da exclusão de conta (o Heitor, 2026-12-03). Nunca lançam: rodam
 * no `after()`, com o login já apagado.
 */

export interface FichaDaConta { tenant_id: string; client_id: string; nome: string }
export interface MembroDaConta { id: string; tenant_id: string; nome: string; branch_id: string | null; outras_unidades: string[] | null }

/**
 * R85: cada rede da cliente recebe no sino o pedido de eliminação, para tratar
 * pela LGPD como hoje (quem tem Clientes em Gerenciar e as Admins da rede, os
 * mesmos do pedido de dados). O aviso abre a ficha dela.
 */
export async function avisarRedesDaClienteQueExcluiu(fichas: FichaDaConta[]): Promise<void> {
  const admin = createAdminClient()
  await Promise.allSettled(fichas.map(async f => {
    const quem = await quemResponde(admin, f.tenant_id, false)
    const nome = f.nome || 'Uma cliente'
    await Promise.allSettled(quem.map(({ id, caminho }) => notifyUser(admin, id, {
      type: 'lgpd.pedido',
      title: `${nome} excluiu a conta do app`,
      body: `${nome} excluiu a conta do app e pediu a eliminação dos dados. A ficha continua na rede, sem o acesso ao app.`,
      data: { clientId: f.client_id, caminho: caminho.replace(/\/settings\?tab=lgpd$/, `/clients/${f.client_id}`) },
    })))
  })).catch(e => console.error('[avisarRedesDaClienteQueExcluiu]', e))
}

/**
 * R86: quem tem a Equipe em Gerenciar E alcança a pessoa (a regra da Equipe
 * para desativar e repassar, `quemRecebeOAvisoDaExclusao`), e as Admins da
 * rede. O aviso leva à Equipe, onde se repassa o que ficou com a pessoa.
 */
export async function avisarEquipeDoMembroQueExcluiu(m: MembroDaConta): Promise<void> {
  try {
    const admin = createAdminClient()
    const cargos = await ler(admin.from('role_permissions').select('role_id')
      .eq('tenant_id', m.tenant_id).eq('module', 'team').eq('level', 'MANAGE'), 'listar os cargos com a Equipe em Gerenciar') as { role_id: string }[] | null
    const roleIds = (cargos ?? []).map(c => c.role_id)
    type Quem = { id: string; branch_id: string | null; outras_unidades: string[] | null; branches: { slug: string } | null }
    const comEquipe = roleIds.length ? (await ler(admin.from('users').select('id, branch_id, outras_unidades, branches(slug)')
      .eq('tenant_id', m.tenant_id).eq('is_active', true).in('role_id', roleIds),
    'listar quem tem a Equipe em Gerenciar') as unknown as Quem[] | null ?? []) : []
    const admins = await adminsDaRede(admin, m.tenant_id)
    const ativas = new Set(admins.size ? (await ler(admin.from('users').select('id')
      .eq('tenant_id', m.tenant_id).eq('is_active', true).in('id', [...admins]), 'as Admins da rede ativas') as { id: string }[] | null ?? []).map(a => a.id) : [])
    const recebem = quemRecebeOAvisoDaExclusao(m, comEquipe, ativas)
    const caminhoDe = (id: string) => {
      if (ativas.has(id)) return '/admin/team'
      const u = comEquipe.find(x => x.id === id)
      const slug = u?.branch_id ? u.branches?.slug ?? null : null
      return slug ? `/${slug}/team` : '/admin/team'
    }
    await Promise.allSettled([...recebem].map(id => notifyUser(admin, id, {
      type: 'equipe.conta_excluida',
      title: `${m.nome} excluiu a conta`,
      body: `${m.nome} excluiu a conta e saiu da equipe. Repasse na Equipe os agendamentos e as oportunidades que ficaram com essa pessoa.`,
      data: { membroId: m.id, caminho: caminhoDe(id) },
    })))
  } catch (e) {
    console.error('[avisarEquipeDoMembroQueExcluiu]', e)
  }
}
