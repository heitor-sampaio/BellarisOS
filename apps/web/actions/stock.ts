'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission, alcancaUnidade, can } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, lerTodas, mensagemDoErro } from '@/lib/db'
import { umaVez, chaveDoEnvio } from '@/lib/envio-unico'
import { ajusteDeEstoqueCore, entradaDeEstoqueCore, produtoEUnidadesDaRede, recusaDoRegistroNaTransferencia, saldoAgoraEmTexto, unidadeDesativada, RECUSA_DA_UNIDADE_DESATIVADA } from '@/lib/estoque/movimentos'
import { recusaDoCustoDaEntrada, recusaDoEstoqueAcimaDoRegistro } from '@/lib/estoque/limites-do-registro'
import { medidaNoPlural, recusaDaEmbalagem, recusaDoEstoqueNoPlural } from '@/lib/estoque/medidas'
import { lerUso, RECUSA_SEM_USO, type UsoDoProduto } from '@/lib/estoque/uso'
import { prefixoDoSku } from '@/lib/estoque/sku'
import { lerMotivoDaPerda, rotuloDoMotivo, motivoDaPerdaDeHoje } from '@/lib/estoque/perda'
import { comissaoDoProdutoNoFormulario } from '@/lib/comissoes/gravacao'
import { aplicacoesDoLote as aplicacoesDoLoteCore, type AplicacaoDoLote } from '@/lib/estoque/aplicacoes-do-lote'
import { unidadeDoInsumo, type UnidadesDoProduto } from '@/lib/estoque/unidade-de-consumo'
import { notaDaTransferencia, notaDeTransferenciaSemNome } from '@/lib/estoque/transferencia'
import { partesDoMovimento, type PartesDoMovimento } from '@/lib/estoque/lotes-do-movimento'
import { idDaVendaDoMovimento } from '@/lib/estoque/venda-do-movimento'
import { notaSemACliente } from '@/lib/estoque/nota-sem-cliente'
import { vencidoNaSaidaDoMovimento } from '@/lib/vendas/lote-vencido'
import { fusosDasUnidades, fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { linhasDoEstoqueInicial } from '@/lib/estoque/estoque-inicial'
// D1 da 36ª: o cruzamento do mínimo vai à fila no banco; o aviso sai logo depois do movimento.
import { avisarOMinimoDepois } from '@/lib/estoque/aviso-do-minimo'

function str(fd: FormData, key: string) {
  return (fd.get(key) as string | null)?.trim() || null
}

async function nextSku(tenantId: string, category: string | null, uso: UsoDoProduto | null = null): Promise<string> {
  const admin  = createAdminClient()
  // A6 da 7ª simulação: sem categoria, o que se vende não segue a sequência dos insumos.
  const prefix = prefixoDoSku(category, uso)

  const data = await ler(admin
    .from('products')
    .select('sku')
    .eq('tenant_id', tenantId)
    .like('sku', `${prefix}-%`), 'carregar os produtos')

  const maxNum = (data ?? []).reduce((max, p) => {
    const seq = parseInt((p.sku ?? '').split('-').pop() ?? '0', 10)
    return isNaN(seq) ? max : Math.max(max, seq)
  }, 0)

  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`
}

/**
 * A categoria do formulário é desta rede (C24): o id de outra rede entrava no
 * produto, com o nome dela. `undefined` = recusada; null = sem categoria.
 */
async function categoriaDaRede(tenantId: string, categoryId: string | null): Promise<{ nome: string } | null | undefined> {
  if (!categoryId) return null
  if (!/^[0-9a-f-]{36}$/i.test(categoryId)) return undefined
  const cat = await ler(createAdminClient().from('product_categories').select('name')
    .eq('id', categoryId).eq('tenant_id', tenantId).maybeSingle(), 'buscar a categoria') as { name: string } | null
  return cat ? { nome: cat.name } : undefined
}

/**
 * A marca ou o fornecedor ESCOLHIDO da lista (E14): o id é desta rede? Devolve
 * o nome (o banco liga o movimento à lista por ele); null = sem; `undefined` =
 * o id não é desta rede.
 */
async function nomeNaLista(tenantId: string, lista: 'marcas' | 'fornecedores', id: string | null): Promise<string | null | undefined> {
  if (!id) return null
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined
  const linha = await ler(createAdminClient().from(lista).select('nome')
    .eq('id', id).eq('tenant_id', tenantId).maybeSingle(), `buscar ${lista === 'marcas' ? 'a marca' : 'o fornecedor'}`) as { nome: string } | null
  return linha ? linha.nome : undefined
}

function num(fd: FormData, key: string): number | null {
  const v = str(fd, key)
  if (!v) return null
  const n = parseFloat(v.replace(',', '.'))
  return isNaN(n) ? null : n
}

// --- Catálogo de produtos ------------------------------------------

/**
 * Onde o produto está disponível e o preço de venda (E2: os checkboxes Insumo e
 * Venda direta, que a tela manda como `uso`): a Venda direta precisa de preço —
 * não haveria por quanto vender; só Insumo grava o preço nulo. O campo vazio é
 * nenhum dos dois marcado (recusado: o produto não estaria em lugar nenhum).
 * Sem o campo (um chamador antigo), vale o preço de venda: com ele, os dois.
 */
function usoEPrecoDoFormulario(fd: FormData): { uso: UsoDoProduto; preco: number | null } | { error: string } {
  const preco = num(fd, 'sale_price')
  const pedido = str(fd, 'uso')
  if (fd.has('uso') && !pedido) return { error: RECUSA_SEM_USO }
  const uso = pedido == null ? (preco != null ? 'AMBOS' : 'INSUMO') : lerUso(pedido)
  if (!uso) return { error: RECUSA_SEM_USO }
  if (uso === 'INSUMO') return { uso, preco: null }
  if (preco == null || !(preco > 0)) return { error: 'Informe o preço de venda: o produto de Venda direta é vendido por ele.' }
  return { uso, preco }
}

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function createProduct(
  ...args: Parameters<typeof createProductInterno>
): ReturnType<typeof createProductInterno> {
  try {
    return await createProductInterno(...args)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function createProductInterno(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')

    const name = str(formData, 'name')
    if (!name) return { error: 'Nome é obrigatório.' }
    const unit = str(formData, 'unit')
    if (!unit) return { error: 'Unidade é obrigatória.' }
    // D2 da 31ª (decisão do Claude, 26/11): "1 g com 1000 g" não existe — a
    // embalagem é o que se conta na prateleira, o conteúdo é quanto ela tem.
    const upp = num(formData, 'units_per_package')
    const consumo = str(formData, 'consumption_unit')
    const embalagemImpossivel = recusaDaEmbalagem(unit, upp, consumo)
    if (embalagemImpossivel) return { error: embalagemImpossivel }

    const usoEPreco = usoEPrecoDoFormulario(formData)
    if ('error' in usoEPreco) return { error: usoEPreco.error }
    // A comissão de venda do produto, registrada no cadastro (o Heitor, 03/11):
    // conferida ANTES de gravar — quem não muda comissão é recusado inteiro.
    const comissao = comissaoDoProdutoNoFormulario(ctx, formData)
    if (comissao.error) return { error: comissao.error }

    const admin = createAdminClient()
    // E13 (o Heitor, 13/11: "Quem cadastra é só quem tem permissão de
    // gerenciar"): o Estoque em Gerenciar, acima, e só isso — a regra "Só a
    // rede" (C63) saiu.

    const categoryId = str(formData, 'category_id')
    // Resolve o nome da categoria para geração do SKU e campo denormalizado
    const cat = await categoriaDaRede(ctx.tenantId!, categoryId)
    if (cat === undefined) return { error: 'Categoria não encontrada.' }
    const categoryName = cat?.nome ?? null
    // E10/E14: o produto não tem marca nem fornecedor — quem os tem é a ENTRADA
    // (aqui, a do estoque inicial), escolhidos das listas da rede.
    const marcaInicial = await nomeNaLista(ctx.tenantId!, 'marcas', str(formData, 'initial_marca_id'))
    if (marcaInicial === undefined) return { error: 'Marca não encontrada.' }
    const fornecedorInicial = await nomeNaLista(ctx.tenantId!, 'fornecedores', str(formData, 'initial_fornecedor_id'))
    if (fornecedorInicial === undefined) return { error: 'Fornecedor não encontrado.' }

    // O estoque inicial, dividido entre as unidades (E11: "com possibilidade de
    // dividir a entrada entre as unidades"): uma linha por unidade, com a
    // quantidade dela. Sem unidade no formulário, vale a unidade em que a
    // pessoa está (o chamador de uma unidade só). Cada unidade é da rede, ATIVA
    // e ao alcance de quem cadastra (E13 + EQ1d: a tela mostra só as dela, e
    // esconder na tela não basta) — conferido ANTES de o produto nascer (D8 da 9ª).
    const pedido = linhasDoEstoqueInicial(formData, ctx.branchId)
    if ('error' in pedido) return { error: pedido.error }
    const linhas = pedido.linhas
    if (linhas.length > 0) {
      const ids = linhas.map(l => l.unidade)
      if (!ids.every(u => /^[0-9a-f-]{36}$/i.test(u))) return { error: 'Unidade não encontrada.' }
      const daRede = await ler(admin.from('branches').select('id, is_active')
        .in('id', ids).eq('tenant_id', ctx.tenantId!), 'conferir as unidades do estoque inicial') as { id: string; is_active: boolean }[] | null
      const achadas = new Map((daRede ?? []).map(b => [b.id, b]))
      for (const u of ids) {
        if (!achadas.has(u) || !alcancaUnidade(ctx, u)) return { error: 'O estoque inicial vai só para as suas unidades.' }
        if (achadas.get(u)!.is_active === false) return { error: RECUSA_DA_UNIDADE_DESATIVADA }
      }
    }

    // O nome repetido AVISA, sem recusar (A6 da 9ª; princípio 2): dois "Manta
    // térmica" iguais apareciam em dobro no seletor de insumo, sem nada que os
    // distinguisse. Confirmado, cadastra.
    if (formData.get('_nomeRepetido') !== 'sim') {
      const mesmos = await ler(admin.from('products').select('name, sku')
        .eq('tenant_id', ctx.tenantId!).eq('is_active', true).ilike('name', name.replace(/[%_\\]/g, '\\$&')).limit(3),
      'conferir o nome do produto') as { name: string; sku: string | null }[] | null
      if (mesmos?.length) {
        const skus = mesmos.map(m => m.sku).filter(Boolean).join(', ')
        return { pergunta: `Já existe o produto “${mesmos[0]!.name}”${skus ? ` (${skus})` : ''}. Cadastrar outro com o mesmo nome? O SKU os diferencia no seletor de insumo.` }
      }
    }

    // C24: o mínimo não é negativo (ATD-E02) — antes do código, que gasta a sequência.
    const minStock = num(formData, 'min_stock') ?? 0
    if (minStock < 0) return { error: 'O mínimo não pode ser negativo.' }
    // O custo do cadastro e o da entrada inicial, pela régua da Entrada (o negativo
    // é impossível; o que `products.cost_price` não guarda também) — o negativo
    // do estoque inicial sumia calado, e o do cadastro ia ao banco.
    const initialCost = num(formData, 'initial_cost')
    const recusaDoCusto = recusaDoCustoDaEntrada(num(formData, 'cost_price')) ?? recusaDoCustoDaEntrada(initialCost)
    if (recusaDoCusto) return { error: recusaDoCusto }
    // A quantidade inicial de cada unidade, que o registro não guarda (numeric(10,4)
    // no lote e no movimento, este na unidade de consumo; decisão do Claude, 25/11).
    const fator = consumo && upp && upp > 0 ? upp : 1
    for (const l of linhas) {
      const acima = recusaDoEstoqueAcimaDoRegistro({
        quantidade: l.quantidade, fator, medida: medidaNoPlural(unit, 2) || 'embalagens', consumo: fator !== 1 ? consumo : null,
      })
      if (acima) return { error: acima }
    }
    const sku = await nextSku(ctx.tenantId!, categoryName, usoEPreco.uso)

    // UMA transação (E11; o padrão do projeto: o app calcula, uma função
    // grava): o produto e o estoque inicial de cada unidade — movimento, saldo
    // com o mínimo, lote e custo (estoque_inicial). Uma linha que falha (a
    // unidade de outra rede, a desativada, a repetida — o banco confere de
    // novo) e nada fica, nem o produto. Sem despesa: movimentação de estoque
    // nunca gera despesa (D13 revisto, 2026-10-28).
    try {
      await gravar(admin.rpc('produto_cadastrar', {
        p_tenant: ctx.tenantId!,
        p_produto: {
          name, sku, category: categoryName, category_id: categoryId, unit,
          barcode:           str(formData, 'barcode'),
          cost_price:        num(formData, 'cost_price'),
          sale_price:        usoEPreco.preco,
          uso:               usoEPreco.uso,
          min_stock:         minStock,
          consumption_unit:  str(formData, 'consumption_unit'),
          units_per_package: num(formData, 'units_per_package'),
          ...(comissao.patch ?? {}),
        },
        p_linhas: linhas,
        p_custo: initialCost && initialCost > 0 ? initialCost : null,
        p_observacao: str(formData, 'initial_notes') ?? 'Estoque inicial',
        p_lote: str(formData, 'initial_batch'), p_validade: str(formData, 'initial_expires_at'),
        p_autor: ctx.internalUserId,
        // C16 + E14 (caminho irmão da Entrada): a marca, o fornecedor e a nota desta entrada.
        p_fornecedor: fornecedorInicial, p_nota_fiscal: str(formData, 'initial_nota_fiscal'),
        p_marca: marcaInicial,
      }), 'cadastrar o produto')
    } catch (e) {
      return { error: linhas.length > 0
        ? `O produto não foi criado: o estoque inicial não entrou (${mensagemDoErro(e)}).`
        : mensagemDoErro(e) }
    }
    // O estoque inicial abaixo do mínimo é um cruzamento (D1 da 36ª).
    if (linhas.length > 0) avisarOMinimoDepois(ctx.tenantId!)

    revalidatePath('/admin/produtos')
    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath(`/*/stock`)
    // updateTag, não revalidateTag 'max': o 'max' serve a lista velha mais uma vez,
    // e o produto recém-criado não aparecia no "Novo procedimento" nem no
    // atendimento (simulação de 2026-10-20).
    revalidateTag(`products:${ctx.tenantId!}`, { expire: 0 })
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function updateProduct(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')

    const productId = str(formData, '_productId')
    if (!productId) return { error: 'Produto não identificado.' }

    const name = str(formData, 'name')
    if (!name) return { error: 'Nome é obrigatório.' }
    const unit = str(formData, 'unit')
    if (!unit) return { error: 'Unidade é obrigatória.' }
    // D2 da 31ª: a mesma régua do cadastro. O produto gravado assim antes se
    // corrige aqui: trocar a embalagem não mexe em número nenhum (o saldo e os
    // lotes já são embalagens, os movimentos já estão no conteúdo).
    const upp = num(formData, 'units_per_package')
    const consumo = str(formData, 'consumption_unit')
    const embalagemImpossivel = recusaDaEmbalagem(unit, upp, consumo)
    if (embalagemImpossivel) return { error: embalagemImpossivel }

    const usoEPreco = usoEPrecoDoFormulario(formData)
    if ('error' in usoEPreco) return { error: usoEPreco.error }
    // A comissão de venda do produto (o Heitor, 03/11), conferida antes de gravar.
    const comissao = comissaoDoProdutoNoFormulario(ctx, formData)
    if (comissao.error) return { error: comissao.error }

    const admin = createAdminClient()

    const categoryId = str(formData, 'category_id')
    const cat = await categoriaDaRede(ctx.tenantId!, categoryId)
    if (cat === undefined) return { error: 'Categoria não encontrada.' }
    const categoryName = cat?.nome ?? null

    // C24: o mínimo não é negativo (ATD-E02).
    const minStock = num(formData, 'min_stock') ?? 0
    if (minStock < 0) return { error: 'O mínimo não pode ser negativo.' }

    // Preserva SKU existente; gera novo somente se ainda não tem e uma categoria foi definida
    const current = await ler(admin.from('products').select('sku').eq('id', productId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o produto')
    if (!current) return { error: 'Produto não encontrado.' }
    let sku = current.sku ?? null
    if (!sku && categoryName) {
      sku = await nextSku(ctx.tenantId!, categoryName, usoEPreco.uso)
    }

    const { error } = await admin.from('products')
      .update({
        name,
        sku,
        category:    categoryName,
        category_id: categoryId,
        unit,
        barcode:          str(formData, 'barcode'),
        // C17: o custo NÃO se edita aqui — é o da última entrada (a base do
        // custo de consumo e do valor em estoque). O formulário de edição não
        // tem o campo, e gravar `num(…)` zerava o custo a cada edição.
        sale_price:        usoEPreco.preco,
        uso:               usoEPreco.uso,
        min_stock:         minStock,
        consumption_unit:  str(formData, 'consumption_unit'),
        units_per_package: num(formData, 'units_per_package'),
        ...(comissao.patch ?? {}),
        updated_at:        new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('tenant_id', ctx.tenantId!)

    if (error) return { error: error.message }

    revalidatePath('/admin/produtos')
    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath(`/*/stock`)
    // updateTag, não revalidateTag 'max': o 'max' serve a lista velha mais uma vez,
    // e o produto recém-criado não aparecia no "Novo procedimento" nem no
    // atendimento (simulação de 2026-10-20).
    revalidateTag(`products:${ctx.tenantId!}`, { expire: 0 })
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function findProductByBarcode(barcode: string) {
  try {
    const ctx = await getTenantContext()
    // É a entrada por código de barras, e devolve o custo: só quem dá entrada
    // no estoque (C3 — respondia a qualquer membro, com o cost_price).
    assertPermission(ctx, 'stock', 'MANAGE')
    const admin = createAdminClient()

    const data = await ler(admin
      .from('products')
      .select('id, name, unit, cost_price, consumption_unit, units_per_package, sku, category, barcode')
      .eq('tenant_id', ctx.tenantId!)
      .eq('barcode', barcode.trim())
      .eq('is_active', true)
      .maybeSingle(), 'buscar o produto')

    if (!data) return { error: 'Nenhum produto encontrado com este código.' }
    return { product: data }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function toggleProductActive(
  ...args: Parameters<typeof toggleProductActiveInterno>
): ReturnType<typeof toggleProductActiveInterno> {
  try {
    return await toggleProductActiveInterno(...args)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function toggleProductActiveInterno(productId: string, isActive: boolean) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')

    const admin = createAdminClient()
    await gravar(admin.from('products')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .eq('tenant_id', ctx.tenantId!), 'mudar a situação do produto')

    revalidatePath('/admin/produtos')
    // updateTag, não revalidateTag 'max': o 'max' serve a lista velha mais uma vez,
    // e o produto recém-criado não aparecia no "Novo procedimento" nem no
    // atendimento (simulação de 2026-10-20).
    revalidateTag(`products:${ctx.tenantId!}`, { expire: 0 })
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

// --- Estoque por unidade -------------------------------------------

// `createStockMovement` e `updateBranchMinStock` foram removidas: as operações
// de estoque passaram todas pelo modal de gerenciar (adminAddStock,
// adminTransferStock, adminAdjustStock, adminUpdateMinStock), que os dois
// portais usam. Ficaram sem chamador quando a unidade adotou esse modal, e
// todo export de um arquivo `use server` é um endpoint público.

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function adminUpdateMinStock(
  ...args: Parameters<typeof adminUpdateMinStockInterno>
): ReturnType<typeof adminUpdateMinStockInterno> {
  try {
    return await adminUpdateMinStockInterno(...args)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function adminUpdateMinStockInterno(productId: string, branchId: string, minStock: number) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    if (!alcancaUnidade(ctx, branchId))
      return { error: 'Operação não permitida fora da sua unidade.' }
    // C24: o impossível é recusado (princípio 2) — o mínimo negativo.
    if (typeof minStock !== 'number' || !Number.isFinite(minStock)) return { error: 'Informe o mínimo.' }
    if (minStock < 0) return { error: 'O mínimo não pode ser negativo.' }

    const admin = createAdminClient()
    if (!(await produtoEUnidadesDaRede(admin, ctx.tenantId!, productId, [branchId])))
      return { error: 'Produto ou unidade não encontrado.' }
    await gravar(admin.from('branch_product_stock').upsert({
      product_id: productId,
      branch_id:  branchId,
      min_stock:  minStock,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'product_id,branch_id' }), 'salvar o estoque mínimo')
    // D2 da 11ª: a linha que NASCE herda o mínimo do cadastro (gatilho
    // trg_bps_minimo_do_produto); o mínimo salvo à mão é o da unidade, mesmo 0.
    await gravar(admin.from('branch_product_stock').update({ min_stock: minStock })
      .eq('product_id', productId).eq('branch_id', branchId), 'salvar o estoque mínimo')
    // Subir o mínimo acima do saldo é entrar nele (D1 da 36ª).
    avisarOMinimoDepois(ctx.tenantId!)

    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath(`/*/stock`)
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

// --- Gestão de estoque (NETWORK_ADMIN) ---------------------------

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function adminAddStock(
  ...args: Parameters<typeof adminAddStockInterno>
): ReturnType<typeof adminAddStockInterno> {
  try {
    // O mesmo envio (a chave da tela) entra UMA vez (D10, lib/envio-unico.ts).
    const ctx = await getTenantContext()
    return await umaVez(ctx.tenantId!, 'adminAddStock', chaveDoEnvio(args[1]), () => adminAddStockInterno(...args),
      { gravou: r => !!r.success })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function adminAddStockInterno(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')

    const productId = str(formData, 'productId')
    const branchId  = str(formData, 'branchId')
    if (!productId) return { error: 'Produto não identificado.' }
    if (!branchId)  return { error: 'Selecione uma unidade.' }
    if (!alcancaUnidade(ctx, branchId))
      return { error: 'Operação não permitida fora da sua unidade.' }

    const qtyRaw = str(formData, 'quantity')
    if (!qtyRaw) return { error: 'Quantidade é obrigatória.' }
    const qty = parseFloat(qtyRaw.replace(',', '.'))
    if (isNaN(qty) || qty <= 0) return { error: 'Quantidade deve ser maior que zero.' }

    // O núcleo (lib/estoque/movimentos.ts) é o mesmo do Copilot.
    const r = await entradaDeEstoqueCore(createAdminClient(), ctx, {
      productId, branchId, quantidade: qty,
      custoUnitario: num(formData, 'unit_cost'),
      observacao:    str(formData, 'notes'),
      lote:          str(formData, 'batch_number'),
      validade:      str(formData, 'expires_at'),
      // A37 da 10ª + E14: a nota da compra; a marca e o fornecedor desta entrada, escolhidos das listas da rede.
      marcaId:       str(formData, 'marca_id'),
      fornecedorId:  str(formData, 'fornecedor_id'),
      // Sem o id, o nome (o banco o põe na lista da rede — o mesmo nome é o mesmo item).
      marca:         str(formData, 'marca'),
      fornecedor:    str(formData, 'fornecedor'),
      notaFiscal:    str(formData, 'nota_fiscal'),
    })
    if ('error' in r) return { error: r.error }

    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath(`/*/stock`)
    // C16: a confirmação diz o saldo DEPOIS, na medida da prateleira.
    return { success: true, saldoAgora: await saldoAgoraEmTexto(createAdminClient(), productId, branchId) }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function adminTransferStock(
  ...args: Parameters<typeof adminTransferStockInterno>
): ReturnType<typeof adminTransferStockInterno> {
  try {
    // O mesmo envio (a chave da tela) transfere UMA vez (D10, lib/envio-unico.ts).
    const ctx = await getTenantContext()
    return await umaVez(ctx.tenantId!, 'adminTransferStock', chaveDoEnvio(args[1]), () => adminTransferStockInterno(...args),
      { gravou: r => !!r.success })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function adminTransferStockInterno(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
): Promise<{ error?: string; success?: boolean; saldos?: { origem: number; destino: number } }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')

    const productId    = str(formData, 'productId')
    const fromBranchId = str(formData, 'fromBranchId')
    const toBranchId   = str(formData, 'toBranchId')
    if (!productId)    return { error: 'Produto não identificado.' }
    if (!fromBranchId) return { error: 'Selecione a unidade de origem.' }
    if (!toBranchId)   return { error: 'Selecione a unidade de destino.' }
    if (fromBranchId === toBranchId) return { error: 'Origem e destino devem ser unidades diferentes.' }

    const qtyRaw = str(formData, 'quantity')
    if (!qtyRaw) return { error: 'Quantidade é obrigatória.' }
    const qty = parseFloat(qtyRaw.replace(',', '.'))
    if (isNaN(qty) || qty <= 0) return { error: 'Quantidade deve ser maior que zero.' }

    const notes = str(formData, 'notes')
    if (!alcancaUnidade(ctx, fromBranchId))
      return { error: 'Operação não permitida fora da sua unidade.' }
    const admin = createAdminClient()
    if (!(await produtoEUnidadesDaRede(admin, ctx.tenantId!, productId, [fromBranchId, toBranchId])))
      return { error: 'Produto ou unidade não encontrado.' }
    // F72 (H6): da desativada sai (é resolver o que sobrou); para ela, não.
    if (await unidadeDesativada(admin, ctx.tenantId!, toBranchId)) return { error: RECUSA_DA_UNIDADE_DESATIVADA }
    // O saldo do destino depois, que o registro não guarda (numeric(10,4); decisão do
    // Claude, 25/11): em português, antes do banco — voltava "numeric field overflow".
    const acimaDoRegistro = await recusaDoRegistroNaTransferencia(admin, { productId, origem: fromBranchId, destino: toBranchId, quantidade: qty })
    if (acimaDoRegistro) return { error: acimaDoRegistro }

    // As duas pernas, os dois saldos e o rendimento numa transação, com as
    // linhas travadas (estoque_transferir, 2026-10-08). Era ler os dois saldos
    // aqui e gravar os valores absolutos: duas transferências ao mesmo tempo
    // (ou uma transferência e uma conclusão) perdiam uma. O "estoque
    // insuficiente" também é conferido lá dentro, com a linha travada.
    const { data: saldos, error } = await admin.rpc('estoque_transferir', {
      p_produto: productId, p_origem: fromBranchId, p_destino: toBranchId,
      p_quantidade: qty, p_observacao: notes ?? null, p_autor: ctx.internalUserId,
    })
    if (error) {
      if (error.code === 'P0001') return { error: recusaDoEstoqueNoPlural(error.message) }
      throw new Error(`Não consegui transferir: ${error.message}`)
    }
    avisarOMinimoDepois(ctx.tenantId!)

    revalidatePath('/admin/estoque')
    // A16 da 8ª simulação: os saldos DEPOIS (o da função, com as linhas
    // travadas) — a gerente de unidade fixa não vê o estoque do destino.
    const s = saldos as { origem?: number; destino?: number } | null
    return { success: true, saldos: { origem: Number(s?.origem ?? 0), destino: Number(s?.destino ?? 0) } }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function adminAdjustStock(
  ...args: Parameters<typeof adminAdjustStockInterno>
): ReturnType<typeof adminAdjustStockInterno> {
  try {
    // C24: o mesmo envio ajusta UMA vez. O saldo é absoluto, mas a contagem
    // maior cria lote, e o movimento repetido aparece no Histórico.
    const ctx = await getTenantContext()
    return await umaVez(ctx.tenantId!, 'adminAdjustStock', chaveDoEnvio(args[1]), () => adminAdjustStockInterno(...args),
      { gravou: r => !!r.success })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function adminAdjustStockInterno(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')

    const productId = str(formData, 'productId')
    const branchId  = str(formData, 'branchId')
    if (!productId) return { error: 'Produto não identificado.' }
    if (!branchId)  return { error: 'Selecione uma unidade.' }
    if (!alcancaUnidade(ctx, branchId))
      return { error: 'Operação não permitida fora da sua unidade.' }

    const reason = str(formData, 'reason')
    if (!reason) return { error: 'Motivo do ajuste é obrigatório.' }

    const qtyRaw = (formData.get('new_quantity') as string | null)?.trim()
    if (!qtyRaw) return { error: 'Novo estoque é obrigatório.' }
    const newQty = parseFloat(qtyRaw.replace(',', '.'))
    if (isNaN(newQty) || newQty < 0) return { error: 'Novo estoque não pode ser negativo.' }
    // D3 da 7ª: a contagem na unidade de consumo (UI) ou em embalagens (a fração é o frasco aberto).
    const emConsumo = str(formData, 'unidade') === 'CONSUMO'

    // O núcleo (lib/estoque/movimentos.ts) é o mesmo do Copilot.
    // D5 da 10ª: o que a contagem achou a mais entra num lote (o escolhido, ou um novo sem número).
    const r = await ajusteDeEstoqueCore(createAdminClient(), ctx, {
      productId, branchId, novoSaldo: newQty, motivo: reason, emConsumo,
      loteId: str(formData, 'loteId'), loteValidade: str(formData, 'lote_validade'),
      // A10 da 24ª: o motivo "Correção de cadastro" — o ajuste não é perda.
      correcao: str(formData, 'tipo_do_ajuste') === 'correcao_de_cadastro',
    })
    if ('error' in r) return { error: r.error }

    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath(`/*/stock`)
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

/**
 * A saída por PERDA (D-7, decisão do Heitor, 2026-10-29): pelo lote escolhido
 * (ou, sem lote, o que vence primeiro), com o motivo, e SEM despesa — uma
 * transação (`estoque_perda`, a linha do saldo travada; recusa mais do que há
 * ou do que o lote tem). A quantidade é em embalagens, como a entrada e o
 * ajuste — ou, com `unidade = CONSUMO`, na unidade de consumo do produto
 * (est-03: "30 UI" do frasco aberto, sem a conta de cabeça; `estoque_perda_em`).
 */
export async function registrarPerda(
  ...args: Parameters<typeof registrarPerdaInterno>
): ReturnType<typeof registrarPerdaInterno> {
  try {
    // O mesmo envio (a chave da tela) baixa UMA vez (D10, lib/envio-unico.ts).
    const ctx = await getTenantContext()
    return await umaVez(ctx.tenantId!, 'registrarPerda', chaveDoEnvio(args[1]), () => registrarPerdaInterno(...args),
      { gravou: r => !!r.success })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function registrarPerdaInterno(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'stock', 'MANAGE')

  const productId = str(formData, 'productId')
  const branchId  = str(formData, 'branchId')
  const loteId    = str(formData, 'loteId')
  if (!productId) return { error: 'Produto não identificado.' }
  if (!branchId)  return { error: 'Selecione uma unidade.' }
  if (!alcancaUnidade(ctx, branchId)) return { error: 'Operação não permitida fora da sua unidade.' }
  const motivo = lerMotivoDaPerda(str(formData, 'motivo'))
  if (!motivo) return { error: 'Escolha o motivo da perda.' }
  const qtd = num(formData, 'quantity')
  if (qtd == null || !(qtd > 0)) return { error: 'Quantidade deve ser maior que zero.' }

  const admin = createAdminClient()
  if (!(await produtoEUnidadesDaRede(admin, ctx.tenantId!, productId, [branchId])))
    return { error: 'Produto ou unidade não encontrado.' }

  const { error } = await admin.rpc('estoque_perda_em', {
    p_produto: productId, p_unidade: branchId, p_lote: loteId, p_quantidade: qtd,
    p_em_consumo: str(formData, 'unidade') === 'CONSUMO',
    p_motivo: motivo, p_observacao: str(formData, 'notes'), p_autor: ctx.internalUserId,
  })
  if (error) {
    if (error.code === 'P0001') return { error: recusaDoEstoqueNoPlural(error.message) }
    throw new Error(`Não consegui registrar a perda: ${error.message}`)
  }
  avisarOMinimoDepois(ctx.tenantId!)

  revalidatePath('/admin/estoque')
  revalidatePath('/[slug]/estoque', 'page')
  return { success: true }
}

export interface MovimentoDeEstoque {
  id:           string
  type:         string
  quantity:     number
  balanceAfter: number
  notes:        string | null
  createdAt:    string
  branchName:   string
  /** A unidade do movimento: a de CONSUMO quando o produto tem (ml, UI), senão a embalagem. */
  unidade:      string
  /** Quanto uma embalagem rende, quando o produto conta em consumo — para a equivalência. */
  porEmbalagem: number | null
  /** O nome da embalagem (frasco), para a equivalência. */
  embalagem:    string
  /** O saldo depois, em embalagens (4,95 frascos) — só quando o produto conta em consumo. */
  saldoEmEmbalagens: number | null
  /**
   * O movimento em embalagens (−32 UI = −0,32 frasco; +300 UI = +3 frasco) —
   * só quando o produto conta em consumo (J-44: o histórico dizia "−1 ml" e a
   * pessoa pensava na seringa).
   */
  emEmbalagens: number | null
  /** O custo de UMA unidade de consumo gravado no movimento (R$ 6,50 a UI). */
  custoUnitario: number | null
  /** O custo de UMA embalagem (o de consumo × o rendimento): R$ 650 o frasco. */
  custoPorEmbalagem: number | null
  /** Os lotes do movimento (de onde saiu, ou o que a entrada criou) — J-45. */
  lotes: { numero: string | null; validade: string | null }[]
  /**
   * D5 da 33ª: o que cada lote cobriu, na unidade do movimento — "Lote AM1:
   * 2 ml · 2 ml sem lote" (o consumo de 4 ml que o AM1 cobriu em 2 ml), e a
   * entrada que foi cobrir a falta de antes (`partesDoMovimento`).
   */
  partes: PartesDoMovimento
  /**
   * D3 da 38ª (ES-24, "o vencido é sinalizado"): a venda ou o insumo que saiu de
   * lote já vencido no dia da saída — "1 un saiu do lote PS1, vencido em 14/11/2026".
   */
  vencidoNaSaida: string | null
  /** A37 da 10ª: o fornecedor e a nota fiscal da entrada. */
  fornecedor: string | null
  /** E14: a marca da entrada (o nome gravado nela). */
  marca: string | null
  notaFiscal: string | null
  /** A38 da 10ª: a entrada desfeita (quando e por quê). */
  desfeita: { em: string; motivo: string | null } | null
  /**
   * A entrada ainda se desfaz: o lote dela não teve saída (ou, sem lote, o
   * produto não tem lote com saldo na unidade). O banco confere de novo
   * (estoque_desfazer_entrada).
   */
  desfazivel: boolean
  /**
   * D5 da 11ª: o ajuste de inventário ainda se desfaz — nada saiu do lote dele
   * depois (o que achou a mais) ou dos lotes de onde saiu (o que achou a
   * menos). O banco confere de novo (estoque_desfazer_ajuste).
   */
  ajusteDesfazivel: boolean
  /** Este movimento desfaz um ajuste ("Ajuste desfeito"). */
  desfazAjuste: boolean
  /**
   * C69 (H12): a ÚLTIMA perda (não desfeita) do produto na unidade se desfaz.
   * O banco confere de novo (estoque_desfazer_perda).
   */
  perdaDesfazivel: boolean
  /**
   * A13 da 14ª (princípio 3): a perda que NÃO se desfaz diz por quê — só a
   * última de cada unidade se desfaz (C69), e as outras ficavam sem botão e
   * sem explicação. Nulo quando há o botão (ou não é perda).
   */
  perdaSemDesfazer: string | null
  /** C23: o brinde entregue pela fidelidade (o ajuste do voucher) — não é "Ajuste manual". */
  brinde: boolean
  /** A11 da 35ª (ES-28): a saída de uma venda estornada cujo produto NÃO voltou — é perda "Venda estornada". */
  vendaEstornadaSemVolta: boolean
  /** A10 da 24ª: o ajuste da "Correção de cadastro" — não é perda. */
  correcao: boolean
  /**
   * A13 da 31ª: o "Corrigir custo" do lote mudou o custo desta entrada — de
   * quanto (o custo com que foi gravada) para quanto, por EMBALAGEM, e quando.
   */
  custoCorrigido: { de: number; para: number; em: string | null } | null
}

/**
 * Histórico de movimentações de um produto.
 *
 * `branchId` vazio = todas as unidades, que é o que o portal da rede pede: de
 * onde saiu e para onde entrou, numa lista só. Não havia caminho nenhum para
 * isto na interface — dava para movimentar sem nunca ver o que já tinha sido
 * movimentado.
 */
export async function getProductMovements(
  productId: string,
  branchId: string,
  /**
   * C26: quantas, das mais recentes. Vem uma a MAIS, que diz à tela que há
   * mais antigas ("Ver mais antigas") — o corte em 80 era calado.
   */
  limite = 80,
): Promise<MovimentoDeEstoque[]> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'stock', 'VIEW')
  const quantas = Math.min(Math.max(Math.trunc(Number(limite) || 80), 1), 960)

  const admin = createAdminClient()
  let query = admin
    .from('stock_movements')
    .select('id, type, quantity, balance_after, notes, reference, created_at, unit_cost, motivo_da_perda, estoque_motivos_de_perda(nome), fornecedor, marca, nota_fiscal, desfeita_em, desfeita_motivo, desfeita_pelo, correcao_de_cadastro, custo_corrigido_de, custo_corrigido_em, branch_id, branches!inner(name, tenant_id), stock_movement_batches(quantity, product_batches(id, batch_number, expires_at, quantity))')
    .eq('product_id', productId)
    .eq('branches.tenant_id', ctx.tenantId!)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(quantas + 1)

  // Quem tem unidade fixa só vê a dela — qualquer que seja o pedido; a rede vê
  // todas. Antes o `branchId` do chamador vencia o do contexto.
  const recorte = ctx.branchId ?? branchId
  if (recorte) query = query.eq('branch_id', recorte)

  const [{ data, error }, produto] = await Promise.all([
    query,
    ler(admin.from('products').select('unit, consumption_unit, units_per_package')
      .eq('id', productId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'carregar o produto'),
  ])
  // Histórico vazio é um fato; histórico que falhou é outra coisa.
  if (error) throw new Error(`Não foi possível carregar o histórico: ${error.message}`)

  // Todo movimento está na unidade de CONSUMO desde 2026-10-27 (a entrada de
  // 5 frascos de 100 ml grava 500 ml). A regra de "conta em consumo" é a de
  // tem_unidade_de_consumo no banco.
  const upp       = Number(produto?.units_per_package ?? 0)
  const consumo   = (produto?.consumption_unit as string | null)?.trim() || null
  const emConsumo = upp > 0 && !!consumo
  const embalagem = (produto?.unit as string | null) ?? ''

  type Row = {
    id: string; type: string; quantity: number; balance_after: number
    notes: string | null; reference: string | null; created_at: string; branches: { name: string } | null
    unit_cost: number | string | null
    motivo_da_perda: string | null
    estoque_motivos_de_perda: { nome: string } | null
    fornecedor: string | null; marca: string | null; nota_fiscal: string | null; desfeita_em: string | null; desfeita_motivo: string | null
    desfeita_pelo: string | null
    correcao_de_cadastro: boolean | null
    custo_corrigido_de: number | string | null
    custo_corrigido_em: string | null
    branch_id: string
    stock_movement_batches: { quantity: number | string; product_batches: { id: string; batch_number: string | null; expires_at: string | null; quantity: number | string } | null }[] | null
  }
  const fator = emConsumo ? upp : 1
  const linhas = (data ?? []) as unknown as Row[]

  // D12 da 8ª: a nota antiga da transferência ("→ destino", "← origem") ganha o
  // nome da unidade da OUTRA perna, pela mesma `reference`. As novas já nascem com ele.
  const refs = [...new Set(linhas.filter(m => m.reference && notaDeTransferenciaSemNome(m.type, m.notes)).map(m => m.reference!))]
  const outraPerna = new Map<string, string>()
  if (refs.length) {
    const pernas = await ler(admin.from('stock_movements').select('type, reference, branches!inner(name, tenant_id)')
      .eq('product_id', productId).eq('branches.tenant_id', ctx.tenantId!).in('reference', refs), 'ler as transferências') as
      { type: string; reference: string; branches: { name: string } | null }[] | null
    for (const x of pernas ?? []) outraPerna.set(`${x.reference}|${x.type}`, x.branches?.name ?? '')
  }
  // A38 da 10ª: a entrada se desfaz enquanto o lote dela não teve saída — só a
  // ligação da própria entrada, com a quantidade inteira. Sem lote, só quando o
  // produto não tem lote com saldo na unidade (o gatilho tiraria de outro).
  const entradas = linhas.filter(m => m.type === 'PURCHASE' && Number(m.quantity) > 0 && !m.desfeita_em)
  const lotesDasEntradas = [...new Set(entradas.flatMap(m => (m.stock_movement_batches ?? []).map(l => l.product_batches?.id).filter(Boolean) as string[]))]
  const ligacoesDosLotes = new Map<string, number>()
  if (lotesDasEntradas.length) {
    const ligs = await ler(admin.from('stock_movement_batches').select('batch_id').in('batch_id', lotesDasEntradas), 'conferir as saídas dos lotes') as { batch_id: string }[] | null
    for (const l of ligs ?? []) ligacoesDosLotes.set(l.batch_id, (ligacoesDosLotes.get(l.batch_id) ?? 0) + 1)
  }
  // D5 da 11ª: os ajustes que ainda se desfazem. O movimento que DESFAZ um
  // ajuste é achado pelo `desfeita_pelo` do original (na lista ou fora dela).
  const ajustes = linhas.filter(m => m.type === 'MANUAL_ADJUSTMENT' && Number(m.quantity) !== 0 && !m.desfeita_em
    && !(m.reference ?? '').startsWith('voucher:'))
  const desfazimentos = new Set(linhas.map(m => m.desfeita_pelo).filter(Boolean) as string[])
  const semOriginalNaLista = ajustes.filter(m => !desfazimentos.has(m.id)).map(m => m.id)
  if (semOriginalNaLista.length) {
    const fora = await ler(admin.from('stock_movements').select('desfeita_pelo').in('desfeita_pelo', semOriginalNaLista), 'conferir os ajustes desfeitos') as { desfeita_pelo: string }[] | null
    for (const f of fora ?? []) desfazimentos.add(f.desfeita_pelo)
  }
  const lotesDosAjustes = [...new Set(ajustes.flatMap(m => (m.stock_movement_batches ?? []).map(l => l.product_batches?.id).filter(Boolean) as string[]))]
  const saidasDosLotes = new Map<string, { id: string; em: string }[]>()
  if (lotesDosAjustes.length) {
    const ligs = await ler(admin.from('stock_movement_batches').select('batch_id, movement_id, stock_movements!inner(created_at, quantity)')
      .in('batch_id', lotesDosAjustes).lt('stock_movements.quantity', 0), 'conferir as saídas dos lotes dos ajustes') as unknown as
      { batch_id: string; movement_id: string; stock_movements: { created_at: string } }[] | null
    for (const l of ligs ?? []) saidasDosLotes.set(l.batch_id, [...(saidasDosLotes.get(l.batch_id) ?? []), { id: l.movement_id, em: l.stock_movements.created_at }])
  }
  const saiuDepois = (loteId: string, m: Row) => (saidasDosLotes.get(loteId) ?? [])
    .some(s => s.id !== m.id && (s.em > m.created_at || (s.em === m.created_at && s.id > m.id)))
  const unidadesSemLote = [...new Set([...entradas, ...ajustes.filter(m => Number(m.quantity) > 0)]
    .filter(m => !(m.stock_movement_batches ?? []).length).map(m => m.branch_id))]
  const unidadesComLote = new Set<string>()
  if (unidadesSemLote.length) {
    const comSaldo = await ler(admin.from('product_batches').select('branch_id').eq('product_id', productId)
      .in('branch_id', unidadesSemLote).gt('quantity', 0), 'conferir os lotes com saldo') as { branch_id: string }[] | null
    for (const l of comSaldo ?? []) unidadesComLote.add(l.branch_id)
  }
  const desfazivel = (m: Row) => {
    if (m.type !== 'PURCHASE' || !(Number(m.quantity) > 0) || m.desfeita_em) return false
    const ligs = m.stock_movement_batches ?? []
    if (!ligs.length) return !unidadesComLote.has(m.branch_id)
    const l = ligs[0]!
    const lote = l.product_batches
    return !!lote && ligacoesDosLotes.get(lote.id) === 1 && Math.abs(Number(lote.quantity) - Number(l.quantity)) < 1e-6
  }
  const ajusteDesfazivel = (m: Row) => {
    if (m.type !== 'MANUAL_ADJUSTMENT' || !Number(m.quantity) || m.desfeita_em || desfazimentos.has(m.id)) return false
    if ((m.reference ?? '').startsWith('voucher:')) return false
    const ligs = m.stock_movement_batches ?? []
    if (Number(m.quantity) > 0) {
      if (!ligs.length) return !unidadesComLote.has(m.branch_id)
      const l = ligs[0]!
      const lote = l.product_batches
      return !!lote && !saiuDepois(lote.id, m) && Number(lote.quantity) + 1e-6 >= Number(l.quantity)
    }
    return ligs.every(l => !l.product_batches || !saiuDepois(l.product_batches.id, m))
  }
  // C69: a última perda não desfeita de cada unidade (a lista vem da mais
  // recente; a mais recente de todas está nela).
  const ultimaPerda = new Map<string, string>()
  for (const m of linhas) {
    if (m.type === 'LOSS' && Number(m.quantity) < 0 && !m.desfeita_em && !ultimaPerda.has(m.branch_id)) ultimaPerda.set(m.branch_id, m.id)
  }
  // A11 da 35ª (ES-28): a venda estornada cujo produto não voltou — a saída dela é perda.
  const vendasDosMovimentos = [...new Set(linhas.map(idDaVendaDoMovimento).filter(Boolean) as string[])]
  const estornadasSemVolta = new Set<string>()
  if (vendasDosMovimentos.length) {
    const vendas = await ler(admin.from('product_sales').select('id').eq('tenant_id', ctx.tenantId!)
      .in('id', vendasDosMovimentos).not('estornada_em', 'is', null).eq('produto_voltou', false),
      'conferir as vendas estornadas') as { id: string }[] | null
    for (const v of vendas ?? []) estornadasSemVolta.add(v.id)
  }
  // D3 da 38ª: o dia da saída é o da unidade dela (F62b).
  const fusos = linhas.some(m => (m.type === 'SALE' || m.type === 'PROCEDURE_USAGE') && (m.stock_movement_batches ?? []).length)
    ? await fusosDasUnidades(ctx.tenantId) : {}
  const partesDe = (m: Row) => partesDoMovimento({
    quantidade: Number(m.quantity), fator,
    ligacoes: (m.stock_movement_batches ?? []).flatMap(l => l.product_batches
      ? [{ numero: l.product_batches.batch_number, validade: l.product_batches.expires_at, embalagens: Number(l.quantity) }] : []),
  })
  // D2 da 60ª (ES-25): a cliente que a nota da venda, da devolução e do brinde
  // guarda só aparece a quem tem as Clientes em Ver, como no "Aplicado em".
  const veClientes = can(ctx, 'clients', 'VIEW')
  const recompensas = new Map<string, string>()
  const vouchers = veClientes ? [] : [...new Set(linhas.map(m => m.reference ?? '').filter(r => r.startsWith('voucher:')).map(r => r.slice('voucher:'.length)))]
  if (vouchers.length) {
    const vs = await ler(admin.from('loyalty_vouchers').select('id, name').eq('tenant_id', ctx.tenantId!).in('id', vouchers),
      'ler as recompensas entregues') as { id: string; name: string }[] | null
    for (const v of vs ?? []) recompensas.set(v.id, v.name)
  }
  const notaVisivel = (m: Row) => veClientes ? m.notes
    : notaSemACliente(m, recompensas.get((m.reference ?? '').slice('voucher:'.length)) ?? null)
  const nota = (m: Row) => {
    if (!m.reference || !notaDeTransferenciaSemNome(m.type, m.notes)) return notaVisivel(m)
    const outra = outraPerna.get(`${m.reference}|${m.type === 'TRANSFER_OUT' ? 'TRANSFER_IN' : 'TRANSFER_OUT'}`) || null
    return notaDaTransferencia(m.type, m.notes, outra)
  }
  return linhas.map(m => ({
    id:           m.id,
    type:         m.type,
    quantity:     Number(m.quantity),
    balanceAfter: Number(m.balance_after),
    // A perda diz o motivo antes da observação (D-7): "Vencido · frasco aberto". O nome
    // de hoje, pelo id: o renomeado diz o novo (o Heitor, 17/12, fora da lista).
    notes:        m.motivo_da_perda ? [rotuloDoMotivo(motivoDaPerdaDeHoje(m.motivo_da_perda, m.estoque_motivos_de_perda?.nome)), notaVisivel(m)].filter(Boolean).join(' · ') : nota(m),
    createdAt:    m.created_at,
    branchName:   m.branches?.name ?? '—',
    unidade:      emConsumo ? consumo! : embalagem,
    porEmbalagem: emConsumo ? upp : null,
    embalagem,
    saldoEmEmbalagens: emConsumo ? Math.round(Number(m.balance_after) / upp * 100) / 100 : null,
    emEmbalagens: emConsumo ? Math.round(Number(m.quantity) / upp * 100) / 100 : null,
    custoUnitario: m.unit_cost != null ? Number(m.unit_cost) : null,
    custoPorEmbalagem: m.unit_cost != null ? Math.round(Number(m.unit_cost) * fator * 100) / 100 : null,
    lotes: (m.stock_movement_batches ?? []).flatMap(l => l.product_batches
      ? [{ numero: l.product_batches.batch_number, validade: l.product_batches.expires_at }] : []),
    partes: partesDe(m),
    vencidoNaSaida: vencidoNaSaidaDoMovimento(m.type, partesDe(m).lotes, emConsumo ? consumo! : embalagem, new Date(m.created_at), fusos[m.branch_id]),
    fornecedor:   m.fornecedor,
    marca:        m.marca,
    notaFiscal:   m.nota_fiscal,
    desfeita:     m.desfeita_em ? { em: m.desfeita_em, motivo: m.desfeita_motivo } : null,
    desfazivel:   desfazivel(m),
    ajusteDesfazivel: ajusteDesfazivel(m),
    desfazAjuste: desfazimentos.has(m.id),
    perdaDesfazivel: ultimaPerda.get(m.branch_id) === m.id,
    perdaSemDesfazer: m.type === 'LOSS' && Number(m.quantity) < 0 && !m.desfeita_em && ultimaPerda.get(m.branch_id) !== m.id
      ? 'Só a perda mais nova de cada unidade se desfaz: para desfazer esta, desfaça antes as mais novas desta unidade.'
      : null,
    brinde: m.type === 'MANUAL_ADJUSTMENT' && (m.reference ?? '').startsWith('voucher:'),
    vendaEstornadaSemVolta: estornadasSemVolta.has(idDaVendaDoMovimento(m) ?? ''),
    correcao: m.type === 'MANUAL_ADJUSTMENT' && m.correcao_de_cadastro === true,
    custoCorrigido: m.custo_corrigido_de != null && m.unit_cost != null
      ? { de: Math.round(Number(m.custo_corrigido_de) * fator * 100) / 100, para: Math.round(Number(m.unit_cost) * fator * 100) / 100, em: m.custo_corrigido_em }
      : null,
  }))
}

/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function saveBarcodeToProduct(
  ...args: Parameters<typeof saveBarcodeToProductInterno>
): ReturnType<typeof saveBarcodeToProductInterno> {
  try {
    return await saveBarcodeToProductInterno(...args)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function saveBarcodeToProductInterno(productId: string, barcode: string) {
  try {
    const ctx   = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    const admin = createAdminClient()

    const prod = await ler(admin
      .from('products')
      .select('tenant_id')
      .eq('id', productId)
      .maybeSingle(), 'buscar o produto')
    if (!prod || prod.tenant_id !== ctx.tenantId)
      return { error: 'Produto não encontrado.' }

    const code = barcode.trim()
    const conflict = await ler(admin
      .from('products')
      .select('id, name')
      .eq('tenant_id', ctx.tenantId!)
      .eq('barcode', code)
      .neq('id', productId)
      .maybeSingle(), 'conferir o código de barras')
    if (conflict)
      return { error: `Código já vinculado ao produto "${conflict.name}".` }

    await gravar(admin
      .from('products')
      .update({ barcode: code, updated_at: new Date().toISOString() })
      .eq('id', productId), 'salvar o código de barras')

    revalidatePath('/admin/estoque')
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function searchProducts(query: string) {
  try {
    const ctx   = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    const admin = createAdminClient()

    const data = await ler(admin
      .from('products')
      .select('id, name, sku, unit, barcode')
      .eq('tenant_id', ctx.tenantId!)
      .eq('is_active', true)
      .ilike('name', `%${query.trim()}%`)
      .order('name')
      .limit(20), 'buscar o produto')

    return { products: (data ?? []) as { id: string; name: string; sku: string | null; unit: string; barcode: string | null }[] }
  } catch {
    return { products: [] as { id: string; name: string; sku: string | null; unit: string; barcode: string | null }[] }
  }
}

/**
 * Em quem foi aplicado o lote (A40 da 7ª simulação, 2026-11-05 — o recall): a
 * cliente, o dia, a profissional (ou quem vendeu) e a quantidade de cada saída
 * do lote para uma cliente. Pede o Estoque e as Clientes (a lista diz nomes de
 * cliente): sem as Clientes, a tela nem oferece. O lote é da rede e da unidade
 * ao alcance — quem tem unidade fixa só o da dela.
 */
export async function aplicacoesDoLote(loteId: string): Promise<{
  error?: string; lote?: { numero: string | null; produto: string }; aplicacoes?: AplicacaoDoLote[]
  /** Decisão A3 da 54ª (FU-02): a unidade do lote (o transferido é da que o recebeu) e o relógio dela. */
  unidade?: { nome: string; fuso: string }
}> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'VIEW')
    assertPermission(ctx, 'clients', 'VIEW')
    if (typeof loteId !== 'string' || !/^[0-9a-f-]{36}$/i.test(loteId)) return { error: 'Lote não encontrado.' }
    const admin = createAdminClient()
    const lote = await ler(admin.from('product_batches')
      .select('id, branch_id, batch_number, products!inner(name, unit, consumption_unit, units_per_package, tenant_id), branches(name)')
      .eq('id', loteId).eq('products.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o lote')
    if (!lote || !alcancaUnidade(ctx, lote.branch_id as string)) return { error: 'Lote não encontrado.' }
    const produto = lote.products as unknown as { name: string } & UnidadesDoProduto
    return {
      lote: { numero: (lote.batch_number as string | null) ?? null, produto: produto.name },
      unidade: { nome: (lote.branches as unknown as { name: string } | null)?.name ?? '', fuso: await fusoDaUnidade(ctx.tenantId, lote.branch_id as string) },
      aplicacoes: await aplicacoesDoLoteCore(admin, ctx.tenantId!, loteId, unidadeDoInsumo(produto), fatorDoProduto(produto)),
    }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/** O rendimento da embalagem em consumo (o `fator_de_consumo` do banco); sem unidade de consumo, 1. */
function fatorDoProduto(p: UnidadesDoProduto): number {
  return p.consumption_unit && Number(p.units_per_package) > 0 ? Number(p.units_per_package) : 1
}

/** Um lote que já acabou, como a tela o lista (D15 da 9ª). */
export interface LoteEsgotado { id: string; numero: string | null; validade: string | null }

/**
 * Os lotes ESGOTADOS do produto numa unidade (D15 da 9ª simulação, 2026-11-07):
 * a linha aberta do Estoque lista só os lotes com saldo, e o lote que acabou
 * sumia com o "Aplicado em" — o recall é justamente do lote que já foi usado.
 * Pede o Estoque; o produto é da rede e a unidade, ao alcance. O "Aplicado em"
 * de cada um segue pedindo as Clientes (`aplicacoesDoLote`).
 */
export async function lotesEsgotados(produtoId: string, unidadeId: string): Promise<{ error?: string; lotes?: LoteEsgotado[] }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'VIEW')
    const uuid = /^[0-9a-f-]{36}$/i
    if (typeof produtoId !== 'string' || !uuid.test(produtoId) || typeof unidadeId !== 'string' || !uuid.test(unidadeId)) return { error: 'Produto não encontrado.' }
    if (!alcancaUnidade(ctx, unidadeId)) return { error: 'Produto não encontrado.' }
    const admin = createAdminClient()
    const [produto, unidade] = await Promise.all([
      ler(admin.from('products').select('id').eq('id', produtoId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o produto'),
      ler(admin.from('branches').select('id').eq('id', unidadeId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade'),
    ])
    if (!produto || !unidade) return { error: 'Produto não encontrado.' }
    type Linha = { id: string; batch_number: string | null; expires_at: string | null }
    const lotes = await lerTodas<Linha>((de, ate) => admin.from('product_batches')
      .select('id, batch_number, expires_at')
      .eq('product_id', produtoId).eq('branch_id', unidadeId).lte('quantity', 0)
      .order('expires_at', { ascending: false, nullsFirst: false }).order('id')
      .range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: { message: string } | null }>,
    'carregar os lotes esgotados')
    return { lotes: lotes.map(l => ({ id: l.id, numero: l.batch_number, validade: l.expires_at })) }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Desfazer uma ENTRADA lançada errada (A38 da 10ª simulação, 2026-11-10: para
 * desfazer duas entradas erradas, o Time B fez um ajuste a menos e zerou pelo
 * FEFO o lote real). Enquanto o lote dela não teve saída: uma entrada ao
 * contrário, que tira do lote dela — não é perda nem consumo. A original fica,
 * marcada como desfeita, com o motivo. Pede o Estoque em Gerenciar e a unidade
 * da entrada ao alcance; a conferência do lote é do banco
 * (`estoque_desfazer_entrada`).
 */
export async function desfazerEntradaDeEstoque(movimentoId: string, motivo: string): Promise<{ error?: string; success?: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    if (typeof movimentoId !== 'string' || !/^[0-9a-f-]{36}$/i.test(movimentoId)) return { error: 'Entrada não encontrada.' }
    const porque = typeof motivo === 'string' ? motivo.trim() : ''
    if (!porque) return { error: 'Diga por que a entrada é desfeita.' }
    if (porque.length > 300) return { error: 'O motivo passa de 300 caracteres.' }
    const admin = createAdminClient()
    const mov = await ler(admin.from('stock_movements').select('id, branch_id, branches!inner(tenant_id)')
      .eq('id', movimentoId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a entrada')
    if (!mov || !alcancaUnidade(ctx, mov.branch_id as string)) return { error: 'Entrada não encontrada.' }
    const { error } = await admin.rpc('estoque_desfazer_entrada', {
      p_tenant: ctx.tenantId!, p_movimento: movimentoId, p_motivo: porque, p_autor: ctx.internalUserId,
    })
    if (error) {
      if (error.code === 'P0001') return { error: recusaDoEstoqueNoPlural(error.message) }
      throw new Error(`Não consegui desfazer a entrada: ${error.message}`)
    }
    avisarOMinimoDepois(ctx.tenantId!)
    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath('/*/stock')
    return { success: true }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * "Corrigir custo" do lote (A10 da 24ª simulação, o Heitor: "As duas"): o
 * custo digitado errado na entrada (R$ 40.000 por seringa) se corrige no
 * próprio lote enquanto NADA saiu dele — o valor em estoque, o insumo e a
 * margem passam a usar o certo, e a Auditoria guarda o antes e o depois. Saiu
 * algo, o caminho é o Ajuste com o motivo "Correção de cadastro". O custo é
 * por EMBALAGEM, como na Entrada; zero vale (princípio 2), negativo não. Pede
 * o Estoque em Gerenciar e a unidade do lote ao alcance; a conferência de que
 * nada saiu é do banco (`estoque_corrigir_custo_do_lote`).
 */
export async function corrigirCustoDoLote(loteId: string, custoPorEmbalagem: number): Promise<{ error?: string; success?: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    if (typeof loteId !== 'string' || !/^[0-9a-f-]{36}$/i.test(loteId)) return { error: 'Lote não encontrado.' }
    const custo = Number(custoPorEmbalagem)
    if (!Number.isFinite(custo) || custo < 0) return { error: 'Informe um custo de zero ou mais.' }
    const admin = createAdminClient()
    const lote = await ler(admin.from('product_batches').select('id, branch_id, branches!inner(tenant_id)')
      .eq('id', loteId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o lote')
    if (!lote || !alcancaUnidade(ctx, lote.branch_id as string)) return { error: 'Lote não encontrado.' }
    const { error } = await admin.rpc('estoque_corrigir_custo_do_lote', {
      p_tenant: ctx.tenantId!, p_lote: loteId, p_custo_embalagem: Math.round(custo * 100) / 100,
    })
    if (error) {
      if (error.code === 'P0001') return { error: recusaDoEstoqueNoPlural(error.message) }
      throw new Error(`Não consegui corrigir o custo do lote: ${error.message}`)
    }
    revalidatePath('/admin/estoque')
    revalidatePath('/[slug]/estoque', 'page')
    return { success: true }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * O custo que o Ajuste vai usar, antes de aplicar (A2 da 49ª; ES-26, "mostra a
 * conta antes de aplicar"): a sobra, ao custo do lote escolhido (o novo, ao
 * último custo); a falta, ao dos lotes de onde sai. A conta é do banco
 * (`estoque_custo_do_ajuste`, pelas mesmas funções que o ajuste grava); o
 * `delta` vem na unidade do MOVIMENTO (a de consumo, quando o produto tem). Pede
 * o que o Ajuste pede: o Estoque em Gerenciar e a unidade ao alcance. Nada se
 * grava. `custo` nulo = sem custo para dizer.
 */
export async function custoDoAjuste(produtoId: string, unidadeId: string, delta: number, loteId?: string | null): Promise<{ error?: string; custo?: number | null }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    const uuid = /^[0-9a-f-]{36}$/i
    if (typeof produtoId !== 'string' || !uuid.test(produtoId) || typeof unidadeId !== 'string' || !uuid.test(unidadeId)) return { error: 'Produto não encontrado.' }
    if (!alcancaUnidade(ctx, unidadeId)) return { error: 'Produto não encontrado.' }
    const variacao = Number(delta)
    if (!Number.isFinite(variacao) || variacao === 0) return { custo: null }
    const lote = typeof loteId === 'string' && uuid.test(loteId) ? loteId : null
    const { data, error } = await createAdminClient().rpc('estoque_custo_do_ajuste', {
      p_tenant: ctx.tenantId!, p_produto: produtoId, p_unidade: unidadeId, p_delta: variacao, p_lote: lote,
    })
    if (error) throw new Error(`Não consegui calcular o custo do ajuste: ${error.message}`)
    return { custo: data == null ? null : Number(data) }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * "Desfazer ajuste" (D5 da 11ª simulação): o ajuste de inventário lançado
 * errado — a Gisele contou em gramas querendo refis, e −14.745 g viraram perda
 * de R$ 567,79 que não aconteceu. Enquanto nada saiu do lote dele depois, o
 * ajuste se desfaz como a entrada (`desfazerEntradaDeEstoque`): o saldo e os
 * lotes voltam, o original fica marcado, e a perda que ele gerou sai de
 * "Perdas no período". Estoque em Gerenciar, a unidade do ajuste ao alcance;
 * a conferência dos lotes é do banco (`estoque_desfazer_ajuste`).
 */
export async function desfazerAjusteDeEstoque(movimentoId: string, motivo: string): Promise<{ error?: string; success?: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    if (typeof movimentoId !== 'string' || !/^[0-9a-f-]{36}$/i.test(movimentoId)) return { error: 'Ajuste não encontrado.' }
    const porque = typeof motivo === 'string' ? motivo.trim() : ''
    if (!porque) return { error: 'Diga por que o ajuste é desfeito.' }
    if (porque.length > 300) return { error: 'O motivo passa de 300 caracteres.' }
    const admin = createAdminClient()
    const mov = await ler(admin.from('stock_movements').select('id, branch_id, branches!inner(tenant_id)')
      .eq('id', movimentoId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o ajuste')
    if (!mov || !alcancaUnidade(ctx, mov.branch_id as string)) return { error: 'Ajuste não encontrado.' }
    const { error } = await admin.rpc('estoque_desfazer_ajuste', {
      p_tenant: ctx.tenantId!, p_movimento: movimentoId, p_motivo: porque, p_autor: ctx.internalUserId,
    })
    if (error) {
      if (error.code === 'P0001') return { error: recusaDoEstoqueNoPlural(error.message) }
      throw new Error(`Não consegui desfazer o ajuste: ${error.message}`)
    }
    avisarOMinimoDepois(ctx.tenantId!)
    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath('/*/stock')
    return { success: true }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * "Desfazer perda" (C69, H12 = a do levantamento das regras, 2026-11-11): a
 * perda lançada errada volta — simétrico ao "Desfazer entrada" e ao "Desfazer
 * ajuste". Só a ÚLTIMA perda (não desfeita) do produto na unidade, com o
 * motivo: a quantidade volta ao MESMO lote de onde saiu, o movimento fica
 * marcado (nada se apaga) e a perda sai de "Perdas no período"
 * (`estoque_desfazer_perda`, `metrics_perdas`). Estoque em Gerenciar, a
 * unidade da perda ao alcance.
 */
export async function desfazerPerdaDeEstoque(movimentoId: string, motivo: string): Promise<{ error?: string; success?: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    if (typeof movimentoId !== 'string' || !/^[0-9a-f-]{36}$/i.test(movimentoId)) return { error: 'Perda não encontrada.' }
    const porque = typeof motivo === 'string' ? motivo.trim() : ''
    if (!porque) return { error: 'Diga por que a perda é desfeita.' }
    if (porque.length > 300) return { error: 'O motivo passa de 300 caracteres.' }
    const admin = createAdminClient()
    const mov = await ler(admin.from('stock_movements').select('id, branch_id, branches!inner(tenant_id)')
      .eq('id', movimentoId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a perda')
    if (!mov || !alcancaUnidade(ctx, mov.branch_id as string)) return { error: 'Perda não encontrada.' }
    const { error } = await admin.rpc('estoque_desfazer_perda', {
      p_tenant: ctx.tenantId!, p_movimento: movimentoId, p_motivo: porque, p_autor: ctx.internalUserId,
    })
    if (error) {
      if (error.code === 'P0001') return { error: recusaDoEstoqueNoPlural(error.message) }
      throw new Error(`Não consegui desfazer a perda: ${error.message}`)
    }
    avisarOMinimoDepois(ctx.tenantId!)
    revalidatePath('/admin/estoque')
    if (ctx.branchId) revalidatePath('/*/stock')
    return { success: true }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

// --- Categorias, marcas e fornecedores (E1/E4/E5 do plano de adaptação) ---
//
// Três cadastros de texto livre da rede (e, desde 18/11, os motivos de perda), com a MESMA regra (o Heitor, 13/11:
// "é só quem tem permissão de gerenciar, mesma regra para categoria, marca e
// fornecedor"): criar, renomear, excluir — quem tem o Estoque em Gerenciar, e
// só isso. Ser da rede deixou de contar (era a recusaDaConfigDaRede, H7).

export type ListaDoEstoque = 'categorias' | 'marcas' | 'fornecedores' | 'motivos'
type DefinicaoDaLista = { tabela: 'product_categories' | 'marcas' | 'fornecedores' | 'estoque_motivos_de_perda'; coluna: 'name' | 'nome'; artigo: 'a' | 'o'; nome: string }
const LISTAS: Record<ListaDoEstoque, DefinicaoDaLista> = {
  categorias:   { tabela: 'product_categories', coluna: 'name', artigo: 'a', nome: 'categoria' },
  marcas:       { tabela: 'marcas',             coluna: 'nome', artigo: 'a', nome: 'marca' },
  fornecedores: { tabela: 'fornecedores',       coluna: 'nome', artigo: 'o', nome: 'fornecedor' },
  // Item 7 do escopo de 18/11 (o Heitor: "motivos de perda configuraveis, poder
  // adicionar/editar/excluir"): a mesma janela e a mesma regra das outras três
  // (decisão do Claude, 26ª, por analogia ao Bloco Estoque). A perda guarda o
  // NOME do motivo: renomear e excluir não mexem nas perdas já registradas.
  motivos:      { tabela: 'estoque_motivos_de_perda', coluna: 'nome', artigo: 'o', nome: 'motivo de perda' },
}
const nomeLimpo = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')
const chaveDoNome = (v: string) => nomeLimpo(v).toLocaleLowerCase('pt-BR')
const ehUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const naoAchou = (l: DefinicaoDaLista) => `${l.nome[0]!.toUpperCase()}${l.nome.slice(1)} não encontrad${l.artigo}.`
const jaExiste = (l: DefinicaoDaLista) => `Já existe ${l.artigo === 'a' ? 'uma' : 'um'} ${l.nome} com esse nome.`

function listaPedida(lista: unknown): DefinicaoDaLista | null {
  return typeof lista === 'string' && Object.hasOwn(LISTAS, lista) ? LISTAS[lista as ListaDoEstoque] : null
}

/** O item com o mesmo nome (sem caixa nem espaços) na lista da rede. */
async function itemPeloNome(l: DefinicaoDaLista, tenantId: string, nome: string): Promise<{ id: string; nome: string } | null> {
  const parecidos = await ler(createAdminClient().from(l.tabela).select(`id, ${l.coluna}`)
    .eq('tenant_id', tenantId).ilike(l.coluna, nome.replace(/[%_\\]/g, '\\$&')).limit(5),
  `buscar ${l.artigo} ${l.nome}`) as unknown as Record<string, string>[] | null
  const achado = (parecidos ?? []).find(x => chaveDoNome(x[l.coluna] ?? '') === chaveDoNome(nome))
  return achado ? { id: achado.id!, nome: achado[l.coluna]! } : null
}

function revalidarEstoque(tenantId: string, categoria: boolean) {
  revalidatePath('/admin/estoque')
  revalidatePath('/[slug]/estoque', 'page')
  if (categoria) revalidateTag(`products:${tenantId}`, { expire: 0 })
}

/**
 * Criar na lista — a janela da lista e o "+ Nova …" do campo com busca (o
 * produto, o estoque inicial, a Entrada). O nome que já existe (sem caixa nem
 * espaços) é o mesmo item: volta com `jaExistia`.
 */
export async function criarItemDoEstoque(lista: ListaDoEstoque, nome: string): Promise<{ error?: string; item?: { id: string; nome: string }; jaExistia?: boolean }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    const l = listaPedida(lista)
    if (!l) return { error: 'Lista desconhecida.' }
    const limpo = nomeLimpo(nome)
    if (!limpo) return { error: `Escreva o nome d${l.artigo} ${l.nome}.` }
    if (limpo.length > 120) return { error: 'O nome passa de 120 caracteres.' }
    const mesmo = await itemPeloNome(l, ctx.tenantId!, limpo)
    if (mesmo) return { item: mesmo, jaExistia: true }
    const linha: Record<string, string | null> = { tenant_id: ctx.tenantId!, [l.coluna]: limpo }
    if (l.tabela !== 'product_categories') linha.created_by = ctx.internalUserId
    const { data, error } = await createAdminClient().from(l.tabela).insert(linha).select('id').single<{ id: string }>()
    if (error?.code === '23505') {
      // Outra aba criou o mesmo ao mesmo tempo: é ele.
      const outro = await itemPeloNome(l, ctx.tenantId!, limpo)
      if (outro) return { item: outro, jaExistia: true }
      return { error: jaExiste(l) }
    }
    if (error || !data) throw new Error(`Não consegui criar ${l.artigo} ${l.nome}: ${error?.message}`)
    revalidarEstoque(ctx.tenantId!, false)
    return { item: { id: data.id, nome: limpo } }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Renomear. A categoria leva o nome novo aos produtos (o nome dela fica
 * copiado no produto, e o SKU não muda); o nome gravado nas entradas já feitas
 * fica (é o histórico), e o filtro segue pela ligação.
 */
export async function renomearItemDoEstoque(lista: ListaDoEstoque, id: string, nome: string): Promise<{ error?: string; success?: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    const l = listaPedida(lista)
    if (!l) return { error: 'Lista desconhecida.' }
    if (!ehUuid(id)) return { error: naoAchou(l) }
    const limpo = nomeLimpo(nome)
    if (!limpo) return { error: `Escreva o nome d${l.artigo} ${l.nome}.` }
    if (limpo.length > 120) return { error: 'O nome passa de 120 caracteres.' }
    const mesmo = await itemPeloNome(l, ctx.tenantId!, limpo)
    if (mesmo && mesmo.id !== id) return { error: jaExiste(l) }
    const admin = createAdminClient()
    const { data, error } = await admin.from(l.tabela).update({ [l.coluna]: limpo })
      .eq('id', id).eq('tenant_id', ctx.tenantId!).select('id').maybeSingle()
    if (error?.code === '23505') return { error: jaExiste(l) }
    if (error) throw new Error(`Não consegui renomear ${l.artigo} ${l.nome}: ${error.message}`)
    if (!data) return { error: naoAchou(l) }
    if (l.tabela === 'product_categories') {
      await gravar(admin.from('products').update({ category: limpo }).eq('tenant_id', ctx.tenantId!).eq('category_id', id).select('id'),
        'levar o nome novo da categoria aos produtos')
    }
    revalidarEstoque(ctx.tenantId!, l.tabela === 'product_categories')
    return { success: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Excluir. O que já foi gravado não se perde: o produto da categoria fica sem
 * categoria (o SKU não muda), e a entrada da marca ou do fornecedor guarda o
 * nome que tinha (só sai do filtro — a ligação vira nula no banco).
 */
export async function excluirItemDoEstoque(lista: ListaDoEstoque, id: string): Promise<{ error?: string; success?: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'stock', 'MANAGE')
    const l = listaPedida(lista)
    if (!l) return { error: 'Lista desconhecida.' }
    if (!ehUuid(id)) return { error: naoAchou(l) }
    const admin = createAdminClient()
    const existe = await ler(admin.from(l.tabela).select('id').eq('id', id).eq('tenant_id', ctx.tenantId!).maybeSingle(), `buscar ${l.artigo} ${l.nome}`)
    if (!existe) return { error: naoAchou(l) }
    if (l.tabela === 'product_categories') {
      await gravar(admin.from('products').update({ category: null, category_id: null }).eq('tenant_id', ctx.tenantId!).eq('category_id', id).select('id'),
        'tirar a categoria dos produtos')
    }
    await gravar(admin.from(l.tabela).delete().eq('id', id).eq('tenant_id', ctx.tenantId!).select('id'), `excluir ${l.artigo} ${l.nome}`)
    revalidarEstoque(ctx.tenantId!, l.tabela === 'product_categories')
    return { success: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}
