import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas, ler } from '@/lib/db'
import {
  situacaoDoEstoque, estoqueBaixo, saldoParaMostrar, minimoParaMostrar, formatarQuantidadeComUnidade, ROTULO_DA_SITUACAO,
  minimoEhDoCadastro, rotuloDoMinimo,
} from './situacao'
import { comOQueNuncaEntrou, type LinhaDoQuadro, type ProdutoDoQuadro } from './quadro-do-minimo'

/**
 * Os produtos no mínimo ou abaixo dele (A39 da 10ª simulação, 2026-11-10: o
 * "abaixo do mínimo" só aparecia no Estoque e no relatório — o dashboard da
 * UNIDADE não tinha o quadro que o da rede tem). A régua é a da tela de
 * estoque (`situacaoDoEstoque`, J-43: no rendimento, com "No mínimo" separado
 * de "Abaixo do mínimo"). É uma lista, não um número: o quadro diz quais.
 *
 * D14 da 28ª (ES-20: "Sem estoque" é separado, "uma conta de produtos igual no
 * Estoque e nos Relatórios"): o Protetor zerado com mínimo 5 contava no
 * "Estoque no mínimo ou abaixo: 1", e o Estoque dizia "Estoque baixo 0". O
 * zerado vem marcado (`semEstoque`) e o quadro o mostra à parte, fora da conta;
 * e a lista não se corta antes de contar (o número é o de todos).
 *
 * D3 da 54ª (ES-20, ES-30: o "Sem estoque" do dashboard conta os mesmos
 * produtos que o filtro do Estoque): todo produto ativo sem saldo positivo na
 * unidade, com ou sem mínimo, e também o que nunca entrou nela
 * (`comOQueNuncaEntrou`). O "no mínimo ou abaixo" segue pedindo o mínimo.
 */
export interface ItemAbaixoDoMinimo {
  productName: string
  branchName:  string
  branchSlug:  string
  /** "268 UI", na unidade de consumo. */
  saldo:       string
  minimo:      string
  /** "Abaixo do mínimo", "No mínimo" ou "Sem estoque". */
  situacao:    string
  /** Zerado (sem saldo positivo): fora da conta do "no mínimo ou abaixo" (ES-20). */
  semEstoque:  boolean
}

type Linha = LinhaDoQuadro

/** A conta do quadro, sobre as linhas já lidas (as gravadas e as que nunca entraram). */
export function itensDoQuadro(linhas: Linha[]): ItemAbaixoDoMinimo[] {
  return linhas
    .filter(b => b.products?.is_active !== false)
    .map(b => {
      const saldo = { embalagens: Number(b.current_stock), rendimento: b.current_rendimento != null ? Number(b.current_rendimento) : null, minimo: Number(b.min_stock) }
      const medidas = { unit: b.products?.unit ?? '', consumption_unit: b.products?.consumption_unit ?? null, units_per_package: b.products?.units_per_package ?? null }
      return { b, saldo, medidas, situacao: situacaoDoEstoque(saldo, medidas) }
    })
    .filter(s => s.situacao === 'SEM_ESTOQUE' || estoqueBaixo(s.situacao))
    .map(s => ({
      productName: s.b.products?.name ?? '—',
      branchName:  s.b.branches?.name ?? '—',
      branchSlug:  s.b.branches?.slug ?? '',
      saldo:       formatarQuantidadeComUnidade(saldoParaMostrar(s.saldo, s.medidas)),
      // A15 da 14ª: o mínimo herdado do cadastro diz "(do cadastro)", como no Estoque.
      minimo:      rotuloDoMinimo(minimoParaMostrar(s.saldo, s.medidas), minimoEhDoCadastro(s.saldo.minimo, s.b.products?.min_stock != null ? Number(s.b.products.min_stock) : null)),
      situacao:    ROTULO_DA_SITUACAO[s.situacao],
      semEstoque:  s.situacao === 'SEM_ESTOQUE',
    }))
}

type Resposta<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

export async function itensAbaixoDoMinimo(branchIds: string[]): Promise<ItemAbaixoDoMinimo[]> {
  if (!branchIds.length) return []
  const admin = createAdminClient()
  const [linhas, unidades, existentes] = await Promise.all([
    lerTodas<Linha>((de, ate) => admin.from('branch_product_stock')
      .select('product_id, current_stock, min_stock, current_rendimento, branch_id, products!inner(name, is_active, unit, consumption_unit, units_per_package, min_stock), branches(name, slug)')
      .in('branch_id', branchIds)
      .eq('products.is_active', true)
      .order('current_stock', { ascending: true }).order('product_id').order('branch_id')
      .range(de, ate) as unknown as Resposta<Linha>,
    'carregar os saldos abaixo do mínimo'),
    ler(
      admin.from('branches').select('id, name, slug, tenant_id').in('id', branchIds) as unknown as PromiseLike<{ data: { id: string; name: string; slug: string; tenant_id: string }[] | null; error: { message: string } | null }>,
      'carregar as unidades do quadro do mínimo'),
    // Todo par produto × unidade que já tem linha (também a do produto desativado): a gravada vale.
    lerTodas<{ product_id: string; branch_id: string }>((de, ate) => admin.from('branch_product_stock')
      .select('product_id, branch_id')
      .in('branch_id', branchIds)
      .order('product_id').order('branch_id')
      .range(de, ate) as unknown as Resposta<{ product_id: string; branch_id: string }>,
    'carregar os saldos já abertos'),
  ])
  const redes = [...new Set((unidades ?? []).map(u => u.tenant_id))]
  const produtos = redes.length ? await lerTodas<ProdutoDoQuadro & { id: string }>((de, ate) => admin.from('products')
    .select('id, name, is_active, unit, consumption_unit, units_per_package, min_stock')
    .in('tenant_id', redes)
    .eq('is_active', true)
    .order('id')
    .range(de, ate) as unknown as Resposta<ProdutoDoQuadro & { id: string }>,
  'carregar os produtos ativos da rede') : []
  return itensDoQuadro(comOQueNuncaEntrou(linhas, produtos, unidades ?? [], existentes))
}
