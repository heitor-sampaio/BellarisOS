import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { contar, ler, lerTodas } from '@/lib/db'
import { comAsArquivadasEmUso, tagsAtivasDaRede } from '@/lib/tags/vocabulario'
import { unidadesParaLer, nomeNaTela } from '@/lib/unidades/da-tela'
import type { ClienteDoPublico } from '@/lib/clientes/publico'
import { ehDeRegistro, TODAS_AS_CLIENTES, type Catalogo, type Opcao, type OpcoesDaRede, type Publico, type Regra } from '@/lib/publicos/tipos'

/**
 * Os públicos no servidor. Recebe a rede por parâmetro: quem chama já conferiu
 * a pessoa (por isso fora de `actions/`). Quem está no público é sempre a conta
 * do banco (`publico_clientes`): a prévia, o disparo e o cron leem a mesma.
 */
export type { ClienteDoPublico }

const argumentos = (tenantId: string, publico: Publico, agora: Date) =>
  ({ p_tenant: tenantId, p_publico: publico, p_agora: agora.toISOString() })

/** Todas as clientes do público, em páginas. */
export function lerClientesDoPublico(tenantId: string, publico: Publico, agora = new Date()): Promise<ClienteDoPublico[]> {
  const admin = createAdminClient()
  return lerTodas<ClienteDoPublico>(
    (de, ate) => admin.rpc('publico_clientes', argumentos(tenantId, publico, agora)).order('id').range(de, ate),
    'carregar o público',
  )
}

export function contarClientesDoPublico(tenantId: string, publico: Publico, agora = new Date()): Promise<number> {
  return contar(
    createAdminClient().rpc('publico_clientes', argumentos(tenantId, publico, agora), { count: 'exact', head: true }),
    'contar o público',
  )
}

/** Quantas do público têm um aparelho para o aviso no celular (a régua do disparo). */
export async function contarComAparelhoDoPublico(tenantId: string, publico: Publico, agora = new Date()): Promise<number> {
  return Number(await ler(createAdminClient().rpc('publico_com_aparelho_de', argumentos(tenantId, publico, agora)), 'contar quem recebe o aviso') ?? 0)
}

/** Os dois números da tela. */
export async function alcanceDoPublico(tenantId: string, publico: Publico): Promise<{ count: number; comAparelho: number }> {
  const agora = new Date()
  const [count, comAparelho] = await Promise.all([
    contarClientesDoPublico(tenantId, publico, agora), contarComAparelhoDoPublico(tenantId, publico, agora),
  ])
  return { count, comAparelho }
}

/** Por que o público não vale, na frase do banco; nulo quando vale. */
export async function recusaDoPublico(publico: unknown): Promise<string | null> {
  return await ler(createAdminClient().rpc('publico_conferir', { p_publico: publico }), 'conferir o público') as string | null
}

export const catalogoDoPublico = cache(async (): Promise<Catalogo> =>
  await ler(createAdminClient().rpc('publico_catalogo'), 'carregar os dados do público') as unknown as Catalogo)

export interface PublicoGravado extends Publico { id: string; nome: string; arquivado_em: string | null }
export interface PublicoDaLista extends PublicoGravado { campanhas: { id: string; name: string; status: string }[] }

const COLUNAS = 'id, nome, juncao, regras, arquivado_em'

/** Os públicos da rede, por nome, com as campanhas que usam cada um. */
export async function listarPublicos(tenantId: string): Promise<PublicoDaLista[]> {
  const admin = createAdminClient()
  const [publicos, campanhas] = await Promise.all([
    lerTodas<PublicoGravado>((de, ate) => admin.from('publicos').select(COLUNAS)
      .eq('tenant_id', tenantId).order('nome').order('id').range(de, ate), 'carregar os públicos'),
    lerTodas<{ id: string; name: string; status: string; publico_id: string }>((de, ate) => admin.from('notification_campaigns')
      .select('id, name, status, publico_id').eq('tenant_id', tenantId).not('publico_id', 'is', null)
      .order('created_at', { ascending: false }).order('id').range(de, ate), 'carregar as campanhas dos públicos'),
  ])
  return publicos.map(p => ({
    ...p,
    campanhas: campanhas.filter(c => c.publico_id === p.id).map(({ id, name, status }) => ({ id, name, status })),
  }))
}

export async function lerPublicoGravado(tenantId: string, id: string): Promise<PublicoGravado | null> {
  return await ler(createAdminClient().from('publicos').select(COLUNAS)
    .eq('tenant_id', tenantId).eq('id', id).maybeSingle(), 'carregar o público') as PublicoGravado | null
}

/**
 * O público de uma campanha. A que foi criada pelo código antigo entre a
 * migration e a publicação tem as regras nela mesma (`audience_rules`) e nenhum
 * público: elas são traduzidas, nunca tomadas por "todas as clientes".
 */
export async function publicoDaCampanha(camp: {
  tenant_id: string; publico_id?: string | null; audience_rules?: unknown
}): Promise<{ nome: string | null; publico: Publico; soDaCampanha: boolean }> {
  if (camp.publico_id) {
    const p = await lerPublicoGravado(camp.tenant_id, camp.publico_id)
    if (!p) throw new Error('O público da campanha não foi encontrado.')
    return { nome: p.nome, publico: { juncao: p.juncao, regras: p.regras }, soDaCampanha: false }
  }
  const antigas = camp.audience_rules
  if (antigas && typeof antigas === 'object' && Object.keys(antigas).length) {
    const publico = await ler(createAdminClient().rpc('publico_das_regras_antigas', { p_regras: antigas }), 'ler as regras da campanha') as unknown as Publico
    if (publico.regras.length) return { nome: null, publico, soDaCampanha: true }
  }
  return { nome: null, publico: TODAS_AS_CLIENTES, soDaCampanha: false }
}

const porNome = (a: Opcao, b: Opcao) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')

/**
 * As opções de cada fonte da rede. É filtro: o procedimento, o produto e o
 * pacote desativados, e quem saiu da equipe, continuam nas compras e nos
 * atendimentos de antes, e seguem na lista com a marca.
 */
export const opcoesDoPublico = cache(async (tenantId: string): Promise<OpcoesDaRede> => {
  const admin = createAdminClient()
  type Linha = { id: string; name: string; is_active: boolean | null }
  const cadastro = <T extends Linha>(tabela: string, extra: string, oQue: string) => lerTodas<T>((de, ate) =>
    admin.from(tabela).select(`id, name, is_active${extra}`).eq('tenant_id', tenantId).order('name').order('id').range(de, ate) as never, oQue)
  const [procedimentos, produtos, pacotes, equipe, unidades, tags] = await Promise.all([
    cadastro<Linha & { category: string | null }>('procedures', ', category', 'carregar os procedimentos'),
    cadastro<Linha>('products', '', 'carregar os produtos'),
    cadastro<Linha>('service_packages', '', 'carregar os pacotes'),
    cadastro<Linha & { provides_services: boolean | null }>('users', ', provides_services', 'carregar a equipe'),
    unidadesParaLer(tenantId),
    comAsArquivadasEmUso(tenantId, tagsAtivasDaRede(tenantId)),
  ])
  const opcao = (l: Linha): Opcao => ({ valor: l.id, rotulo: l.is_active === false ? `${l.name} (desativado)` : l.name })
  const categorias = [...new Set(procedimentos.map(p => p.category?.trim()).filter((c): c is string => !!c))]
  return {
    procedimentos: procedimentos.map(opcao).sort(porNome),
    categorias:    categorias.map(c => ({ valor: c, rotulo: c })).sort(porNome),
    produtos:      produtos.map(opcao).sort(porNome),
    pacotes:       pacotes.map(opcao).sort(porNome),
    profissionais: equipe.map(u => ({
      valor: u.id, rotulo: u.is_active === false ? `${u.name} (acesso desativado)` : u.name,
      ...(u.provides_services ? {} : { soNome: true }),
    })).sort(porNome),
    unidades:      unidades.map(u => ({ valor: u.id, rotulo: nomeNaTela(u) })),
    tags:          tags.map(t => ({ valor: t, rotulo: t })),
  }
})

/** As opções da rede mais os nomes das clientes que as regras citam. */
export async function nomesDasRegras(tenantId: string, regras: readonly Regra[]): Promise<OpcoesDaRede> {
  const catalogo = await catalogoDoPublico()
  const deCliente = new Set(catalogo.campos.filter(c => c.fonte === 'clientes').map(c => c.chave))
  const ids = [...new Set(regras.flatMap(r => ehDeRegistro(r) ? r.condicoes : [r])
    .filter(c => deCliente.has(c.campo) && Array.isArray(c.valor)).flatMap(c => c.valor as string[]))]
  const admin = createAdminClient()
  const lotes = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100))
  const [opcoes, ...achadas] = await Promise.all([
    opcoesDoPublico(tenantId),
    ...lotes.map(lote => ler(admin.from('clients').select('id, name').eq('tenant_id', tenantId).in('id', lote), 'ler as clientes do público')),
  ])
  const clientes = (achadas.flat() as { id: string; name: string }[]).map(c => ({ valor: c.id, rotulo: c.name }))
  return { ...opcoes, clientes }
}

