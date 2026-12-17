'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission } from '@/lib/auth'
import { comissaoDoFormulario, gravarComissaoDoProcedimento, recusaDaComissaoDaAdmin } from '@/lib/comissoes/gravacao'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { parseDinheiro, DINHEIRO_INVALIDO } from '@estetica-os/utils'
import { procedimentoCriado, procedimentoPrecoAlterado } from '@/lib/events/cadastro'
import { marcaSemInsumo } from '@/lib/procedimentos/sem-insumo'
import { PRECO_NEGATIVO } from '@/lib/procedimentos/preco-no-campo'
import { diferencaDasLigacoes } from '@/lib/procedimentos/ligacoes'
import { lerPontosDoProcedimento } from '@/lib/fidelidade/pontos-acima-do-comum'
import { TIPOS_DE_OUTROS_DOCUMENTOS, type TipoDeModelo } from '@/lib/documentos/variaveis'

/**
 * Procedimento é dado da REDE.
 *
 * O catálogo, o preço e a disponibilidade valem para todas as unidades, então
 * incluir, editar e remover é de quem tem abrangência de rede — decisão de
 * produto de 2026-09-18. Existia um caminho paralelo (`createBranchProcedure`)
 * que deixava a unidade criar procedimento local pelo `/[slug]/procedures`,
 * com metade dos campos: saiu junto.
 *
 * A checagem é por abrangência (`branchId === null`), nunca por nome de cargo.
 * `procedures: MANAGE` continua valendo — é a permissão que decide o quê; a
 * abrangência decide onde.
 */
/**
 * Os ids que o formulário do procedimento traz — unidades (disponibilidade e
 * preço), produtos (insumos) e ficha — são DA REDE? Até 2026-09-28 iam direto
 * para as tabelas de ligação: o procedimento aparecia na unidade de outra
 * clínica e consumia o produto dela no fechamento. Devolve a recusa, ou null.
 */
async function idsDoFormularioDaRede(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string,
  ids: { unidades: string[]; produtos: string[]; ficha: string | null; termo: string | null; contrato: string | null; outros?: string[] },
): Promise<string | null> {
  const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))]
  const unidades = unicos(ids.unidades)
  const produtos = unicos(ids.produtos)
  const outros   = unicos(ids.outros ?? [])
  const modelos = unicos([ids.termo, ids.contrato, ...outros].filter((x): x is string => !!x))
  const [u, pr, f, m] = await Promise.all([
    unidades.length
      ? ler(admin.from('branches').select('id').eq('tenant_id', tenantId).in('id', unidades), 'conferir as unidades')
      : Promise.resolve([]),
    produtos.length
      ? ler(admin.from('products').select('id').eq('tenant_id', tenantId).in('id', produtos), 'conferir os insumos')
      : Promise.resolve([]),
    ids.ficha
      ? ler(admin.from('forms').select('id').eq('tenant_id', tenantId).eq('tipo', 'PROCEDIMENTO').eq('id', ids.ficha).maybeSingle(), 'conferir a ficha')
      : Promise.resolve({ id: null }),
    modelos.length
      ? ler(admin.from('document_templates').select('id, kind').eq('tenant_id', tenantId).in('id', modelos), 'conferir os modelos de documento')
      : Promise.resolve([]),
  ])
  if ((u ?? []).length !== unidades.length) return 'Unidade não encontrada.'
  if ((pr ?? []).length !== produtos.length) return 'Insumo não encontrado.'
  if (!f) return 'Ficha não encontrada.'
  // O banco também recusa (chave composta com a rede e o gatilho do tipo);
  // aqui é para a mensagem sair em português.
  const tipoDe = new Map((m ?? []).map(x => [x.id as string, x.kind as string]))
  if (ids.termo && tipoDe.get(ids.termo) !== 'TERMO') return 'Termo de consentimento não encontrado.'
  if (ids.contrato && tipoDe.get(ids.contrato) !== 'CONTRATO') return 'Contrato não encontrado.'
  // "Outros documentos" (DC1b/PC7): documento, termo ou contrato do
  // procedimento da rede — o contrato de plano e o de pacote são da venda.
  if (outros.some(id => !TIPOS_DE_OUTROS_DOCUMENTOS.includes(tipoDe.get(id) as TipoDeModelo))) {
    return 'Outros documentos: um dos documentos escolhidos não foi encontrado.'
  }
  return null
}

/**
 * "Outros documentos" do formulário (DC1b, 2026-11-14): sem o campo, o
 * formulário não mexe neles (undefined); com o campo, a lista sem repetidos.
 */
function outrosDocumentosDoFormulario(formData: FormData): string[] | undefined | { error: string } {
  const bruto = formData.get('outros_documentos')
  if (bruto === null) return undefined
  try {
    const lista = JSON.parse(String(bruto) || '[]') as unknown
    if (!Array.isArray(lista) || lista.some(x => typeof x !== 'string')) return { error: 'Outros documentos inválidos.' }
    return [...new Set(lista as string[])]
  } catch {
    return { error: 'Outros documentos inválidos.' }
  }
}

/**
 * Os campos de dinheiro do formulário (D3, 2026-10-29): o que `parseDinheiro`
 * não lê sem adivinhar ("0.012") é RECUSADO com a frase de sempre — antes
 * virava zero nos custos, em silêncio. Custo vazio é zero.
 */
function dinheiroDoFormulario(formData: FormData): { price: number; laborCost: number; otherCosts: number } | { error: string } {
  const lerCampo = (campo: string, rotulo: string): number | { error: string } => {
    const texto = String(formData.get(campo) ?? '').trim()
    if (!texto) return 0
    const n = parseDinheiro(texto)
    if (Number.isNaN(n)) return { error: `${rotulo}: ${DINHEIRO_INVALIDO}` }
    return n
  }
  // O preço vazio é R$ 0,00 — o procedimento gratuito (A1 da 6ª simulação,
  // princípios 2 e 4: o valor é da clínica, e a tela avisa que fica gratuito).
  const price = lerCampo('price', 'Preço')
  if (typeof price !== 'number') return price
  // Negativo é impossível (o Heitor, 17/12, fora da lista): a frase curta, sem gravar.
  if (price < 0) return { error: PRECO_NEGATIVO }
  const laborCost = lerCampo('labor_cost', 'Mão de obra')
  if (typeof laborCost !== 'number') return laborCost
  const otherCosts = lerCampo('other_costs', 'Outros custos')
  if (typeof otherCosts !== 'number') return otherCosts
  return { price, laborCost, otherCosts }
}

/**
 * As salas em que o procedimento é feito (D5, 2026-10-30). `null` = o
 * formulário não trouxe o campo (rede sem sala): as ligações ficam como estão.
 * As salas têm de ser ATIVAS e de unidades da rede.
 */
async function salasDoFormulario(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, formData: FormData,
): Promise<{ ids: string[] | null } | { error: string }> {
  if (!formData.has('room_ids')) return { ids: null }
  let lidas: unknown
  try { lidas = JSON.parse(String(formData.get('room_ids') || '[]')) } catch { return { error: 'Salas inválidas.' } }
  if (!Array.isArray(lidas) || lidas.some(x => typeof x !== 'string')) return { error: 'Salas inválidas.' }
  const ids = [...new Set(lidas as string[])]
  if (!ids.length) return { ids }
  const achadas = await ler(admin.from('rooms').select('id, branches!inner(tenant_id)')
    .in('id', ids).eq('is_active', true).eq('branches.tenant_id', tenantId), 'conferir as salas')
  if ((achadas ?? []).length !== ids.length) return { error: 'Sala não encontrada.' }
  return { ids }
}

/**
 * Troca as ligações do procedimento pelas do formulário, gravando SÓ a
 * diferença (A3 da 38ª simulação; plataforma:AD-13, princípio 3): era apagar
 * todas e recriar, e salvar só a comissão saía na Auditoria "Apagou 3" / "Criou 3
 * profissionais do procedimento". `chave` é a ligação dentro do procedimento;
 * `campos`, os valores que, mudando, atualizam a linha (o insumo, o preço).
 */
type Ligacao = Record<string, unknown>
async function trocarLigacoes(
  admin: ReturnType<typeof createAdminClient>, tabela: string, procedureId: string,
  chave: string, desejadas: Ligacao[], campos: readonly string[], oQue: string,
) {
  const existentes = (await ler(admin.from(tabela).select([chave, ...campos].join(', ')).eq('procedure_id', procedureId),
    `ler ${oQue}`) ?? []) as unknown as Ligacao[]
  const { apagar, criar, mudar } = diferencaDasLigacoes(existentes, desejadas, chave, campos)
  if (apagar.length) {
    await gravar(admin.from(tabela).delete().eq('procedure_id', procedureId).in(chave, apagar.map(e => e[chave] as string)), `tirar ${oQue}`)
  }
  if (criar.length) await gravar(admin.from(tabela).insert(criar), `salvar ${oQue}`)
  for (const m of mudar) {
    await gravar(admin.from(tabela).update(Object.fromEntries(campos.map(c => [c, m[c]])))
      .eq('procedure_id', procedureId).eq(chave, m[chave] as string), `atualizar ${oQue}`)
  }
}

/** Troca as salas ligadas ao procedimento pelas do formulário. */
async function gravarSalasDoProcedimento(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, procedureId: string, ids: string[],
) {
  await trocarLigacoes(admin, 'procedure_rooms', procedureId, 'room_id',
    ids.map(room_id => ({ procedure_id: procedureId, room_id, tenant_id: tenantId })), [], 'as salas do procedimento')
}

/**
 * "Quem realiza" (por-01, revisão do Heitor de 2026-11-02): as profissionais
 * que fazem o procedimento. `null` = o formulário não trouxe o campo (as
 * ligações ficam como estão); vazio = todas as que atendem. Só membros ATIVOS
 * da rede que atendem (`provides_services`).
 */
async function profissionaisDoFormulario(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, formData: FormData,
): Promise<{ ids: string[] | null } | { error: string }> {
  if (!formData.has('professional_ids')) return { ids: null }
  let lidas: unknown
  try { lidas = JSON.parse(String(formData.get('professional_ids') || '[]')) } catch { return { error: 'Profissionais inválidas.' } }
  if (!Array.isArray(lidas) || lidas.some(x => typeof x !== 'string')) return { error: 'Profissionais inválidas.' }
  const ids = [...new Set(lidas as string[])]
  if (!ids.length) return { ids }
  const achadas = await ler(admin.from('users').select('id')
    .in('id', ids).eq('tenant_id', tenantId).eq('is_active', true).eq('provides_services', true), 'conferir quem realiza')
  if ((achadas ?? []).length !== ids.length) return { error: 'Profissional não encontrada.' }
  return { ids }
}

/** Troca quem realiza o procedimento pelas do formulário. */
async function gravarQuemRealiza(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, procedureId: string, ids: string[],
) {
  await trocarLigacoes(admin, 'procedure_professionals', procedureId, 'user_id',
    ids.map(user_id => ({ procedure_id: procedureId, user_id, tenant_id: tenantId })), [], 'quem realiza o procedimento')
}


// --- Criar procedimento (rede) -------------------------------------
/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function addProcedure(
  ...args: Parameters<typeof addProcedureInterno>
): ReturnType<typeof addProcedureInterno> {
  try {
    return await addProcedureInterno(...args)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function addProcedureInterno(
  _prev: { error?: string; success?: boolean; procedureId?: string } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'procedures', 'MANAGE')

  const name        = (formData.get('name') as string)?.trim()
  const category    = (formData.get('category') as string)?.trim()
  const description = (formData.get('description') as string)?.trim() || null
  const durationMin = parseInt(formData.get('duration_min') as string, 10)
  // Dinheiro como no resto do sistema: "180" é R$ 180,00 (D10).
  const dinheiro = dinheiroDoFormulario(formData)
  if ('error' in dinheiro) return { error: dinheiro.error }
  const { price, laborCost, otherCosts } = dinheiro
  const visibleOnClientApp = formData.get('visible_on_client_app') === 'on'
  // Consulta de avaliação: abre o planejamento de tratamento no atendimento.
  const fichaId = (formData.get('form_id') as string)?.trim() || null
  const termoId    = (formData.get('consent_template_id') as string)?.trim() || null
  const contratoId = (formData.get('contract_template_id') as string)?.trim() || null
  const outros = outrosDocumentosDoFormulario(formData)
  if (outros && !Array.isArray(outros)) return { error: outros.error }
  const pontos = pontosDeFidelidade(formData)
  if (pontos !== null && typeof pontos === 'object') return { error: pontos.erro }
  const branchIds      = JSON.parse((formData.get('branch_ids')     as string) || '[]') as string[]
  const products       = JSON.parse((formData.get('products')       as string) || '[]') as { product_id: string; quantity: number; unit_cost: number }[]
  const branchPricing  = JSON.parse((formData.get('branch_pricing') as string) || '[]') as { branch_id: string; price: number | null; labor_cost: number | null }[]

  if (!name || !category)                        return { error: 'Nome e categoria são obrigatórios.' }
  if (isNaN(durationMin) || durationMin < 1)     return { error: 'Duração inválida.' }
  if (isNaN(price))                              return { error: 'Preço inválido.' }
  if (price < 0 || branchPricing.some(b => b.price != null && b.price < 0)) return { error: PRECO_NEGATIVO }
  // A comissão do procedimento (2026-10-15) vem junto, mas é do financeiro:
  // conferida aqui, antes de qualquer gravação.
  const comissao = comissaoDoFormulario(ctx, formData)
  if (comissao.error) return { error: comissao.error }
  // O valor de uma Admin da rede só outra Admin muda (CLAUDE.md §11).
  if (comissao.entrada) {
    const daAdmin = await recusaDaComissaoDaAdmin(ctx, null, comissao.entrada)
    if (daAdmin) return { error: daAdmin }
  }

  const admin = createAdminClient()
  const recusa = await idsDoFormularioDaRede(admin, ctx.tenantId!, {
    unidades: [...branchIds, ...branchPricing.map(bp => bp.branch_id)],
    produtos: products.map(pp => pp.product_id),
    ficha:    fichaId,
    termo:    termoId,
    contrato: contratoId,
    outros,
  })
  if (recusa) return { error: recusa }
  const salas = await salasDoFormulario(admin, ctx.tenantId!, formData)
  if ('error' in salas) return { error: salas.error }
  const quemRealiza = await profissionaisDoFormulario(admin, ctx.tenantId!, formData)
  if ('error' in quemRealiza) return { error: quemRealiza.error }

  // Insere o procedimento no catálogo da rede (branch_id = null)
  const { data: procedure, error } = await admin
    .from('procedures')
    .insert({
      tenant_id:             ctx.tenantId!,
      branch_id:             null,
      name,
      category,
      description,
      duration_min:          durationMin,
      price,
      labor_cost:            laborCost,
      other_costs:           otherCosts,
      visible_on_client_app: visibleOnClientApp,
      form_id:               fichaId,
      consent_template_id:   termoId,
      contract_template_id:  contratoId,
      outros_documentos:     outros ?? [],
      // A7 da 23ª: "não usa insumo" só vale sem insumo ligado.
      sem_insumo:            marcaSemInsumo(formData.get('sem_insumo') === 'on', products.length),
      ...(pontos !== undefined && { loyalty_points: pontos }),
      is_active:             true,
    })
    .select('id')
    .single()

  if (error || !procedure) return { error: 'Erro ao criar procedimento.' }

  // Disponibilidade por unidade (vazio = todas)
  if (branchIds.length > 0) {
    await gravar(admin.from('procedure_branch_availability').insert(
      branchIds.map(bid => ({ procedure_id: procedure.id, branch_id: bid }))
    ), 'definir em quais unidades o procedimento aparece')
  }

  // Insumos
  if (products.length > 0) {
    await gravar(admin.from('procedure_products').insert(
      products.map(p => ({ procedure_id: procedure.id, product_id: p.product_id, quantity: p.quantity, unit_cost: p.unit_cost ?? 0 }))
    ), 'salvar os insumos do procedimento')
  }

  // Overrides de preço/custo por unidade
  if (branchPricing.length > 0) {
    await gravar(admin.from('procedure_branch_pricing').insert(
      branchPricing.map(bp => ({ procedure_id: procedure.id, branch_id: bp.branch_id, price: bp.price, labor_cost: bp.labor_cost }))
    ), 'salvar os preços por unidade')
  }

  // Emitido DEPOIS dos insumos e da disponibilidade: o retrato de um
  // procedimento recém-criado sem eles descreveria um estado que durou
  // milissegundos e nunca existiu para o usuário.
  // As salas em que é feito (D5).
  if (salas.ids) await gravarSalasDoProcedimento(admin, ctx.tenantId!, procedure.id as string, salas.ids)
  // Quem realiza (por-01).
  if (quemRealiza.ids) await gravarQuemRealiza(admin, ctx.tenantId!, procedure.id as string, quemRealiza.ids)

  await procedimentoCriado(procedure.id as string, ctx)

  // Por último: se falhar, o procedimento já existe — a tela diz, e a
  // comissão se acerta pelo chip da tabela.
  if (comissao.entrada) {
    try { await gravarComissaoDoProcedimento(ctx, procedure.id as string, comissao.entrada) } catch (e) {
      revalidatePath('/admin/procedures')
      return { error: `Procedimento criado, mas a comissão não foi salva: ${mensagemDoErro(e)}` }
    }
  }

  revalidatePath('/admin/procedures')
  revalidateTag(`procedures:${ctx.tenantId!}`, { expire: 0 })
  return { success: true, procedureId: procedure.id }
}

// --- Atualizar procedimento (rede) ---------------------------------
/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function updateProcedure(
  ...args: Parameters<typeof updateProcedureInterno>
): ReturnType<typeof updateProcedureInterno> {
  try {
    return await updateProcedureInterno(...args)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function updateProcedureInterno(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'procedures', 'MANAGE')

  const procedureId = formData.get('_procedureId') as string

  const existing = await ler(createAdminClient()
    .from('procedures')
    .select('id, price')
    .eq('id', procedureId)
    .eq('tenant_id', ctx.tenantId!)
    .single(), 'buscar o procedimento')
  if (!existing) return { error: 'Procedimento não encontrado.' }

  const name        = (formData.get('name') as string)?.trim()
  const category    = (formData.get('category') as string)?.trim()
  const description = (formData.get('description') as string)?.trim() || null
  const durationMin = parseInt(formData.get('duration_min') as string, 10)
  // Dinheiro como no resto do sistema: "180" é R$ 180,00 (D10).
  const dinheiro = dinheiroDoFormulario(formData)
  if ('error' in dinheiro) return { error: dinheiro.error }
  const { price, laborCost, otherCosts } = dinheiro
  const visibleOnClientApp = formData.get('visible_on_client_app') === 'on'
  // Consulta de avaliação: abre o planejamento de tratamento no atendimento.
  const fichaId = (formData.get('form_id') as string)?.trim() || null
  const termoId    = (formData.get('consent_template_id') as string)?.trim() || null
  const contratoId = (formData.get('contract_template_id') as string)?.trim() || null
  const outros = outrosDocumentosDoFormulario(formData)
  if (outros && !Array.isArray(outros)) return { error: outros.error }
  const pontos = pontosDeFidelidade(formData)
  if (pontos !== null && typeof pontos === 'object') return { error: pontos.erro }
  const branchIds     = JSON.parse((formData.get('branch_ids')     as string) || '[]') as string[]
  const products      = JSON.parse((formData.get('products')       as string) || '[]') as { product_id: string; quantity: number; unit_cost: number }[]
  const branchPricing = JSON.parse((formData.get('branch_pricing') as string) || '[]') as { branch_id: string; price: number | null; labor_cost: number | null }[]
  const changedBy     = ctx.internalUserId

  if (!name || !category)                    return { error: 'Nome e categoria são obrigatórios.' }
  if (isNaN(price))                          return { error: 'Preço inválido.' }
  if (price < 0 || branchPricing.some(bp => bp.price != null && bp.price < 0)) return { error: PRECO_NEGATIVO }
  const comissao = comissaoDoFormulario(ctx, formData)
  if (comissao.error) return { error: comissao.error }
  // O valor de uma Admin da rede só outra Admin muda (CLAUDE.md §11).
  if (comissao.entrada) {
    const daAdmin = await recusaDaComissaoDaAdmin(ctx, procedureId, comissao.entrada)
    if (daAdmin) return { error: daAdmin }
  }

  const admin = createAdminClient()
  const recusa = await idsDoFormularioDaRede(admin, ctx.tenantId!, {
    unidades: [...branchIds, ...branchPricing.map(bp => bp.branch_id)],
    produtos: products.map(pp => pp.product_id),
    ficha:    fichaId,
    termo:    termoId,
    contrato: contratoId,
    outros,
  })
  if (recusa) return { error: recusa }
  const salas = await salasDoFormulario(admin, ctx.tenantId!, formData)
  if ('error' in salas) return { error: salas.error }
  const quemRealiza = await profissionaisDoFormulario(admin, ctx.tenantId!, formData)
  if ('error' in quemRealiza) return { error: quemRealiza.error }

  // Histório de preço se alterado
  const precoAnterior = parseFloat(String(existing.price))
  const precoMudou    = price !== precoAnterior
  if (precoMudou) {
    await gravar(admin.from('procedure_price_history').insert({
      procedure_id: procedureId,
      price:        existing.price,
      changed_by:   changedBy,
    }), 'registrar o histórico de preço')
  }

  // Atualiza dados básicos
  const { error } = await admin
    .from('procedures')
    .update({ name, category, description, duration_min: durationMin, price, labor_cost: laborCost, other_costs: otherCosts, visible_on_client_app: visibleOnClientApp, form_id: fichaId, consent_template_id: termoId, contract_template_id: contratoId, sem_insumo: marcaSemInsumo(formData.get('sem_insumo') === 'on', products.length), ...(outros !== undefined && { outros_documentos: outros }), ...(pontos !== undefined && { loyalty_points: pontos }) })
    .eq('id', procedureId)
    .eq('tenant_id', ctx.tenantId!)

  if (error) return { error: 'Erro ao atualizar procedimento.' }

  // A disponibilidade por unidade, os insumos e os preços por unidade: só a diferença (A3 da 38ª).
  await trocarLigacoes(admin, 'procedure_branch_availability', procedureId, 'branch_id',
    branchIds.map(bid => ({ procedure_id: procedureId, branch_id: bid })), [], 'as unidades do procedimento')
  await trocarLigacoes(admin, 'procedure_products', procedureId, 'product_id',
    products.map(p => ({ procedure_id: procedureId, product_id: p.product_id, quantity: p.quantity, unit_cost: p.unit_cost ?? 0 })),
    ['quantity', 'unit_cost'], 'os insumos do procedimento')
  await trocarLigacoes(admin, 'procedure_branch_pricing', procedureId, 'branch_id',
    branchPricing.map(bp => ({ procedure_id: procedureId, branch_id: bp.branch_id, price: bp.price, labor_cost: bp.labor_cost })),
    ['price', 'labor_cost'], 'os preços por unidade')

  // Só quando o preço mudou de verdade. Editar a descrição e salvar é o uso
  // comum desta tela; emitir aí faria a automação de preço disparar à toa.
  // As salas em que é feito (D5): só quando o formulário as trouxe.
  if (salas.ids) await gravarSalasDoProcedimento(admin, ctx.tenantId!, procedureId, salas.ids)
  // Quem realiza (por-01): só quando o formulário o trouxe.
  if (quemRealiza.ids) await gravarQuemRealiza(admin, ctx.tenantId!, procedureId, quemRealiza.ids)

  if (precoMudou) await procedimentoPrecoAlterado(procedureId, ctx, precoAnterior)

  if (comissao.entrada) {
    try { await gravarComissaoDoProcedimento(ctx, procedureId, comissao.entrada) } catch (e) {
      revalidatePath('/admin/procedures')
      return { error: `Procedimento salvo, mas a comissão não: ${mensagemDoErro(e)}` }
    }
  }

  revalidatePath('/admin/procedures')
  revalidateTag(`procedures:${ctx.tenantId!}`, { expire: 0 })
  return { success: true }
}

// --- Ativar / desativar (rede) -------------------------------------
/**
 * Erro de banco vira mensagem na tela, e não uma exceção nua.
 *
 * As gravações lá dentro passaram a falhar alto (`gravar`). Sem esta
 * captura a exceção subiria até o cliente como rejeição sem tratamento: o
 * log teria o motivo e a tela não mostraria nada — que é o silêncio de
 * novo, só que mais caro de achar.
 */
export async function toggleProcedureStatus(
  ...args: Parameters<typeof toggleProcedureStatusInterno>
): Promise<{ error?: string }> {
  try {
    await toggleProcedureStatusInterno(...args)
    return {}
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

async function toggleProcedureStatusInterno(procedureId: string, isActive: boolean) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'procedures', 'MANAGE')

  const admin = createAdminClient()
  await gravar(admin
    .from('procedures')
    .update({ is_active: isActive })
    .eq('id', procedureId)
    .eq('tenant_id', ctx.tenantId!), 'mudar a situação do procedimento')

  revalidatePath('/admin/procedures')
  revalidateTag(`procedures:${ctx.tenantId!}`, { expire: 0 })
}

/**
 * Os pontos de fidelidade do procedimento, do formulário.
 *
 * O campo só aparece quando a rede ganha por procedimento: AUSENTE = não mexe no
 * que está gravado (undefined); vazio = sem pontos (null). Só o impossível se
 * recusa (o Heitor, 25/11: "Se não for impossível, ainda que improvável, pode
 * ser feito."): a fração, o negativo e o acima do integer da coluna; acima do
 * comum, a tela avisa (lib/fidelidade/pontos-acima-do-comum).
 */
function pontosDeFidelidade(formData: FormData): number | null | undefined | { erro: string } {
  if (!formData.has('loyalty_points')) return undefined
  const lido = lerPontosDoProcedimento(String(formData.get('loyalty_points') ?? ''))
  return 'erro' in lido ? lido : lido.pontos
}
