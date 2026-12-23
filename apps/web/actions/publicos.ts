'use server'

import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { createAdminClient } from '@/lib/supabase/admin'
import { alcanceDoPublico, recusaDoPublico } from '@/lib/publicos/ler'
import type { Publico, RegraDeCampo } from '@/lib/publicos/tipos'

/**
 * Os públicos das campanhas (o Heitor, 18/12). Ver, e contar um público
 * salvo, é do Marketing em Ver; montar (e contar regras soltas), editar, arquivar e apagar é da Admin da rede, como a campanha
 * (configuração da rede toda: o Heitor, 18/11).
 */

const TELA = '/admin/notificacoes/publicos'
const NAO_ACHEI = 'Público não encontrado.'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ehId = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

/** Só as chaves que o público tem; o que vier torto segue torto para o banco recusar com a frase dele. */
function soOPublico(entrada: unknown): Publico {
  const e = (entrada ?? {}) as Partial<Publico>
  const condicao = (c: RegraDeCampo) => c && typeof c === 'object'
    ? { campo: c.campo, operador: c.operador, ...(c.valor !== undefined && { valor: c.valor }) } : c
  const regras = Array.isArray(e.regras) ? e.regras.map(r => r && typeof r === 'object' && 'registro' in r
    ? {
        registro: r.registro, quantos: r.quantos,
        ...(['pelo_menos', 'no_maximo'].includes(r.quantos) && r.n !== undefined && { n: r.n }),
        condicoes: Array.isArray(r.condicoes) ? r.condicoes.map(condicao) : r.condicoes,
      }
    : condicao(r as RegraDeCampo)) : e.regras
  return { juncao: e.juncao, regras } as Publico
}

async function quemMexe() {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  const recusa = recusaDaConfigDaRede(ctx)
  if (!recusa) assertPermission(ctx, 'marketing', 'MANAGE')
  return { ctx, recusa }
}

/**
 * Quantas clientes as regras que se montam alcançam. Só de quem monta: com regras
 * livres, a contagem diria a quem só vê o Marketing o que é do Financeiro ou da
 * Agenda ("esta cliente pagou mais de R$ 5.000?"). O público salvo se conta pelo
 * id (`previewAudienceCount`).
 */
export async function contarPublicoNaTela(publico: Publico): Promise<{ count: number; comAparelho: number } | { error: string }> {
  const { ctx, recusa } = await quemMexe()
  if (recusa) return { error: recusa }
  const limpo = soOPublico(publico)
  const invalido = await recusaDoPublico(limpo)
  if (invalido) return { error: invalido }
  return alcanceDoPublico(ctx.tenantId!, limpo)
}

export async function salvarPublico(input: { id?: string; nome: string; publico: Publico }): Promise<{ id: string } | { error: string }> {
  const { ctx, recusa } = await quemMexe()
  if (recusa) return { error: recusa }
  if (input.id !== undefined && !ehId(input.id)) return { error: NAO_ACHEI }
  const nome = typeof input.nome === 'string' ? input.nome.trim() : ''
  if (nome.length < 2 || nome.length > 60) return { error: 'Dê um nome ao público, de 2 a 60 letras.' }
  const publico = soOPublico(input.publico)
  const torto = await recusaDoPublico(publico)
  if (torto) return { error: torto }

  const admin = createAdminClient()
  const linha = { nome, juncao: publico.juncao, regras: publico.regras }
  const { data, error } = input.id
    ? await admin.from('publicos').update(linha).eq('id', input.id).eq('tenant_id', ctx.tenantId!).select('id').maybeSingle()
    : await admin.from('publicos').insert({ ...linha, tenant_id: ctx.tenantId!, criado_por: ctx.internalUserId }).select('id').single()
  if (error) return { error: error.code === '23505' ? 'Já existe um público com esse nome.' : 'Não consegui salvar o público. Tente de novo.' }
  if (!data) return { error: NAO_ACHEI }
  revalidatePath(TELA)
  return { id: data.id as string }
}

export async function arquivarPublico(id: string, arquivar: boolean): Promise<{ error?: string }> {
  const { ctx, recusa } = await quemMexe()
  if (recusa) return { error: recusa }
  if (!ehId(id)) return { error: NAO_ACHEI }
  const { data, error } = await createAdminClient().from('publicos')
    .update({ arquivado_em: arquivar === true ? new Date().toISOString() : null })
    .eq('id', id).eq('tenant_id', ctx.tenantId!).select('id').maybeSingle()
  if (error) return { error: 'Não consegui salvar o público. Tente de novo.' }
  if (!data) return { error: NAO_ACHEI }
  revalidatePath(TELA)
  revalidatePath(`${TELA}/${id}`)
  return {}
}

/** Só o que nenhuma campanha usa: o banco recusa o resto (a chave estrangeira). */
export async function apagarPublico(id: string): Promise<{ error?: string }> {
  const { ctx, recusa } = await quemMexe()
  if (recusa) return { error: recusa }
  if (!ehId(id)) return { error: NAO_ACHEI }
  const { data, error } = await createAdminClient().from('publicos')
    .delete().eq('id', id).eq('tenant_id', ctx.tenantId!).select('id').maybeSingle()
  if (error) {
    return { error: error.code === '23503' ? 'Este público é usado por uma campanha. Arquive em vez de apagar.' : 'Não consegui apagar o público. Tente de novo.' }
  }
  if (!data) return { error: NAO_ACHEI }
  revalidatePath(TELA)
  return {}
}
