'use server'

import { cargosAcimaDoMeu, recusaDoCargoAcima } from '@/lib/equipe/cargo-acima'
import { avisoDeQuemEntrouSemComissao } from '@/lib/equipe/textos-do-cadastro'
import { cargoSeDaPelaEquipe, ehCargoNaoDefinido } from '@/lib/cargos/sem-acesso'
import { avisoDoCargoSemAcesso } from '@/lib/equipe/cargos-sem-acesso'
import { conferirLimite, DIGEST_LIMITE_DO_PLANO } from '@estetica-os/nucleo/lib/planos/limites'
import { erroDoAuth } from '@/lib/erro-do-auth'
import { normalizarHorario, type Horario } from '@/lib/agenda/horario'
import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission, can, temRecurso, unidadesDoContexto } from '@/lib/auth'
import { parseDinheiro } from '@estetica-os/utils'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { createAdminClient } from '@/lib/supabase/admin'
import { membroCriado, membroDesativado, membroReativado } from '@/lib/events/cadastro'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { cargoEhAdminDaRede, souAdminDaRede, recusaDeMexerNaAdmin } from '@/lib/equipe/admin-da-rede'
import { comLoginNovo } from '@/lib/login-novo'
import { EntradaDoRepasse, aplicarRepasse, pendenciasDoMembro, type PendenciasDoMembro } from '@/lib/equipe/repasse'
import { falaDaRede } from '@/lib/unidades/uma-so'
import { atendeDoFormulario, atendeQueGrava, atendeForaDasUnidades, atendeTodasDoFormulario, pedidoNoModo, listaDeUnidades, ATENDE_SO_NAS_UNIDADES_DA_PESSOA } from '@/lib/equipe/atende'
import { alcancaOMembro, mantemAAbrangencia } from '@/lib/equipe/alcance-do-membro'
import { unidadesDoFormulario, unidadesDoMembro, unidadesQueGrava, FORA_DO_ALCANCE_PARA_DESATIVAR, CARGO_DE_QUEM_TEM_OUTRA_UNIDADE } from '@/lib/unidades/do-membro'

/** As unidades ATIVAS da rede (o checklist do "Atende" só marca estas). */
async function unidadesAtivas(admin: ReturnType<typeof createAdminClient>, tenantId: string): Promise<string[]> {
  return ((await ler(admin.from('branches').select('id').eq('tenant_id', tenantId).eq('is_active', true), 'carregar as unidades da rede')) ?? [])
    .map(b => b.id as string)
}

/**
 * A recusa do "Atende" fora das unidades da pessoa (o Heitor, 2026-11-23: "uma
 * pessoa só pode atender nas unidades que faz parte"), com os nomes das de fora.
 */
async function recusaDoAtendeFora(admin: ReturnType<typeof createAdminClient>, tenantId: string, fora: string[]): Promise<string> {
  const nomes = ((await ler(admin.from('branches').select('name').eq('tenant_id', tenantId).in('id', fora).order('name'),
    'buscar as unidades do “Atende”')) ?? []).map(b => b.name as string)
  if (!nomes.length) return ATENDE_SO_NAS_UNIDADES_DA_PESSOA
  return `${ATENDE_SO_NAS_UNIDADES_DA_PESSOA} ${listaDeUnidades(nomes)} ${nomes.length > 1 ? 'não estão' : 'não está'} entre as unidades dela: marque em “Unidades” ou tire do “Atende”.`
}

/**
 * O "Atende" que fica quando o formulário não manda a lista (só
 * `providesServices`): a que seguia as unidades da pessoa acompanha a mudança
 * delas no banco (`atende_em_sincronizar`) — nada a conferir; a escolhida à
 * mão fica como está, e é ela que se confere.
 */
function atendeQueSobraSemALista(antes: string[], unidadesDeAntes: string[]): string[] {
  const seguia = antes.length === 0
    || (antes.length === new Set(unidadesDeAntes).size && antes.every(u => unidadesDeAntes.includes(u)))
  return seguia ? [] : antes
}

/**
 * As UNIDADES que o formulário dá ao membro (EQ1a do Bloco Equipe,
 * 2026-11-14): null = "A rede inteira"; senão a principal primeiro (vira
 * `users.branch_id`, e as outras `users.outras_unidades`).
 *
 * A abrangência é do MEMBRO, não do nome do cargo: "A rede inteira" só a dá
 * quem a tem; quem tem unidades dá só as DELAS, e a unidade que o membro já
 * tinha fora do alcance de quem edita fica como estava (H7). Devolve `null`
 * quando o formulário não mexe nas unidades (a edição sem o campo).
 */
async function unidadesDoPedido(
  admin: ReturnType<typeof createAdminClient>,
  ctx: Awaited<ReturnType<typeof getTenantContext>>,
  formData: FormData,
  /** As de antes (edição): null = era a rede inteira; undefined = membro novo. */
  antes?: string[] | null,
): Promise<{ unidades: string[] | null } | { error: string } | null> {
  const deQuemEdita = unidadesDoContexto(ctx)
  let pedido = unidadesDoFormulario(formData)
  if (pedido === null) {
    if (antes !== undefined) return null
    // Membro novo sem unidade no pedido: quem é da rede escolhe; quem tem
    // unidades, a unidade em que está.
    if (deQuemEdita === null) return { error: 'Selecione a unidade.' }
    pedido = [ctx.branchId!]
  }
  const ativas = await unidadesAtivas(admin, ctx.tenantId!)
  // A5 da 44ª (princípio 3): as desativadas DELA que o campo "Unidades"
  // mostrou — desmarcada lá, ela sai; a que ela não tem não entra.
  const desativadasNaTela = String(formData.get('unidadesDesativadas') ?? '').split(',').map(u => u.trim()).filter(Boolean)
  const r = unidadesQueGrava({ pedido, antes, deQuemEdita, ativas, desativadasNaTela })
  if ('error' in r) return r
  for (const u of r.unidades ?? []) {
    const ok = await assertBranchInTenant(admin, ctx.tenantId!, u)
    if ('error' in ok) return ok
  }
  return r
}

/**
 * O cargo a dar é da rede e pode ser dado por quem age. Cargo de sistema não
 * se dá pela Equipe — com UMA exceção (revisão do Heitor, 2026-10-29: "somente
 * um admin pode promover alguém a admin"): quem TEM o cargo de sistema Admin
 * da rede dá esse cargo a outro membro. `admin: true` diz que é ele, e a
 * abrangência dele é sempre a rede.
 */
async function assertRoleInTenant(
  admin: ReturnType<typeof createAdminClient>,
  ctx: Awaited<ReturnType<typeof getTenantContext>>,
  roleId: string,
  /** O cargo que o membro JÁ TEM (editar sem trocar): a regra do "acima" vale para quem DÁ o cargo. */
  opcoes: { jaETeuCargo?: boolean } = {},
): Promise<{ error: string } | { ok: true; admin: boolean; cargo: { id: string; key: string | null; is_system: boolean | null } }> {
  const role = await ler(admin
    .from('tenant_roles')
    .select('key, is_system, label')
    .eq('id', roleId)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle(), 'buscar o cargo')
  if (!role) return { error: 'Cargo inválido.' }
  const cargo = { id: roleId, key: (role as { key: string | null }).key, is_system: (role as { is_system: boolean | null }).is_system }
  const souAdmin = await souAdminDaRede(admin, ctx)
  if (await cargoEhAdminDaRede(admin, ctx.tenantId!, roleId)) {
    if (!souAdmin) return { error: await falaDaRede(ctx.tenantId, 'Só quem é Admin da rede dá o cargo de Admin da rede.') }
    return { ok: true, admin: true, cargo }
  }
  // O "Não definido" se dá pela Equipe (item 20 de 18/11, o Heitor: "pode
  // criar, e quem tem cargo não definido não tem permissão de nada"). Ele não
  // dá nada, então não passa do cargo de ninguém.
  if (!cargoSeDaPelaEquipe(cargo)) return { error: 'Esse cargo não pode ser atribuído pela equipe.' }
  if (ehCargoNaoDefinido(cargo)) return { ok: true, admin: false, cargo }
  // Ninguém dá um cargo com mais acesso que o próprio (C62, F70; H7 = b). A
  // Admin da rede dá qualquer um.
  const acima = opcoes.jaETeuCargo ? undefined : (await cargosAcimaDoMeu(admin, ctx, [roleId], souAdmin)).get(roleId)
  if (acima) return { error: recusaDoCargoAcima((role as { label: string }).label, acima) }
  return { ok: true, admin: false, cargo }
}

/**
 * A unidade do membro tem de ser DA REDE.
 *
 * O `branchId` vem do formulário. Sem esta conferência, um admin de rede
 * criava um membro preso à unidade de OUTRA clínica — e toda consulta que
 * filtra só por `branch_id` passava a entregar os dados dela a esse membro.
 * O id da unidade não é segredo: o slug aparece na URL.
 */
async function assertBranchInTenant(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string,
  branchId: string | null,
): Promise<{ error: string } | { ok: true }> {
  if (branchId === null) return { ok: true }
  const unidade = await ler(admin
    .from('branches').select('id').eq('id', branchId).eq('tenant_id', tenantId).maybeSingle(),
    'buscar a unidade')
  return unidade ? { ok: true } : { error: 'Unidade inválida.' }
}

/**
 * O registro no conselho (A13 da 12ª, princípio 1): opcional, texto curto. Sem
 * o campo no formulário (chamador antigo), não muda (`undefined`); vazio, nulo.
 */
function registroDoFormulario(formData: FormData): string | null | undefined {
  const bruto = formData.get('registro_conselho')
  if (typeof bruto !== 'string') return undefined
  const limpo = bruto.trim().replace(/\s+/g, ' ').slice(0, 60)
  return limpo || null
}

export async function createTeamMember(
  _prevState: { error: string } | { success: boolean } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  // Um membro criado pelo suporte seria um login permanente, fora do prazo da autorização.
  const travado = bloqueioDoSuporte(ctx, 'cadastrar membro na equipe')
  if (travado) return { error: travado }

  const name             = (formData.get('name') as string)?.trim()
  const email            = (formData.get('email') as string)?.trim().toLowerCase()
  const roleId           = formData.get('roleId') as string
  const password         = formData.get('password') as string
  // O "Atende" por unidade (decisão 2 da 8ª): a lista do checklist; o
  // formulário de antes manda só `providesServices` (o gatilho do banco dá a
  // unidade que a pessoa alcança).
  const pedidoDoAtende   = atendeDoFormulario(formData)
  const todasPedido      = atendeTodasDoFormulario(formData)
  let   providesServices = pedidoDoAtende ? pedidoDoAtende.length > 0 : formData.get('providesServices') === 'on'
  const redirectPath     = (formData.get('redirectPath') as string) ?? '/admin/team'
  const registroConselho = registroDoFormulario(formData)
  // O percentual padrão de comissão de quem atende (A10): só quem gere o financeiro grava.
  const comissaoTexto    = ((formData.get('comissao_padrao') as string | null) ?? '').trim()
  let   comissaoPadrao   = providesServices && comissaoTexto ? parseDinheiro(comissaoTexto) : null
  if (comissaoPadrao !== null && (!Number.isFinite(comissaoPadrao) || comissaoPadrao < 0 || comissaoPadrao > 100)) {
    return { error: 'A comissão padrão é um percentual entre 0 e 100.' }
  }

  if (!name || !email || !roleId || !password) return { error: 'Preencha todos os campos.' }
  if (password.length < 8) return { error: 'A senha deve ter pelo menos 8 caracteres.' }
  // O LIMITE de membros do plano da rede (lib/planos/limites.ts).
  const limite = await conferirLimite(ctx.tenantId!, 'membros')
  if (limite) return { error: limite }

  const admin = createAdminClient()

  const roleCheck = await assertRoleInTenant(admin, ctx, roleId)
  if ('error' in roleCheck) return roleCheck

  // A Admin da rede é sempre da rede, peça o formulário o que pedir.
  const pedidas = roleCheck.admin ? { unidades: null } : await unidadesDoPedido(admin, ctx, formData)
  if (!pedidas) return { error: 'Selecione a unidade.' }
  if ('error' in pedidas) return pedidas
  const unidades = pedidas.unidades
  const effectiveBranchId = unidades?.[0] ?? null
  const ativasAoCriar = pedidoDoAtende ? await unidadesAtivas(admin, ctx.tenantId!) : []
  // Com "todas as unidades dela", o servidor monta a lista (2ª revisão da 64ª).
  const atendeEm = pedidoDoAtende
    ? atendeQueGrava({
        pedido: pedidoNoModo({ pedido: pedidoDoAtende, todas: todasPedido, unidadesDaPessoa: unidades, ativas: ativasAoCriar }),
        antes: [], ativas: ativasAoCriar, unidadeDeQuemEdita: unidadesDoContexto(ctx), unidadesDaPessoa: unidades,
      })
    : null
  // O "Atende" só vale nas unidades da pessoa (o Heitor, 2026-11-23). Sem a
  // lista (o formulário de antes), o gatilho do banco dá as unidades dela.
  const foraDoAtende = atendeForaDasUnidades(atendeEm ?? [], unidades)
  if (foraDoAtende.length) return { error: await recusaDoAtendeFora(admin, ctx.tenantId!, foraDoAtende) }
  if (atendeEm) {
    providesServices = atendeEm.length > 0
    if (!providesServices) comissaoPadrao = null
  }

  // 1. Criar usuário no Supabase Auth (exige service role)
  // A senha é de quem criou: provisória, troca-se no primeiro acesso (o proxy).
  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { senha_provisoria: true },
  })
  if (authError || !authData.user) {
    if (authError?.message?.includes('already registered')) {
      return { error: 'Esse e-mail já está cadastrado.' }
    }
    // Em português (D12): a senha fraca, o e-mail inválido… o Auth fala inglês.
    console.error('[equipe] criar o login:', authError?.code, authError?.message)
    return { error: erroDoAuth(authError) }
  }

  const authId = authData.user.id

  // 2 e 3. As claims no JWT (role do cargo; abrangência = branch_id — a RLS
  // depende delas) e a linha em `users`. Falhou um dos dois, o login some
  // (`comLoginNovo`): nenhum login sem vínculo (o Heitor, 2026-11-01). Antes,
  // claims que falhavam deixavam o login solto.
  let novo: { id: string } | null
  // PN-11: duas criações ao mesmo tempo na última vaga passam pela conta lá de
  // cima, e o banco barra a segunda (`limite_do_plano`): a mesma frase do limite.
  let noLimite = false
  try {
    novo = await comLoginNovo(admin, authId, async () => {
      await gravar(admin.rpc('set_user_claims', {
        p_auth_id:   authId,
        p_tenant_id: ctx.tenantId!,
        p_branch_id: effectiveBranchId,
        p_role_id:   roleId,
      }), 'gravar o acesso do membro')
      const { data, error: insertError } = await admin.from('users').insert({
        auth_id:           authId,
        tenant_id:         ctx.tenantId!,
        branch_id:         effectiveBranchId,
        outras_unidades:   unidades?.slice(1) ?? [],
        name,
        email,
        role_id:           roleId,
        provides_services: providesServices,
        ...(atendeEm ? { atende_em: atendeEm } : {}),
        // O modo da caixa (Q10 × AG-62; decisão do Claude, 02/12, 64ª): "todas as
        // unidades dela" ou a lista escolhida à mão. Sem nada marcado, nenhum.
        ...(atendeEm && todasPedido !== null ? { atende_em_todas: todasPedido && atendeEm.length > 0 } : {}),
        ...(registroConselho !== undefined ? { registro_conselho: registroConselho } : {}),
      }).select('id').single()
      noLimite = insertError?.hint === DIGEST_LIMITE_DO_PLANO
      return insertError || !data ? null : data as { id: string }
    }, r => r === null)
  } catch {
    novo = null
  }
  if (!novo) return { error: noLimite ? (await conferirLimite(ctx.tenantId!, 'membros')) ?? 'O plano da sua rede está no limite de membros na equipe.' : 'Erro ao salvar membro. Tente novamente.' }

  await membroCriado(novo.id as string, ctx)

  // A comissão é do financeiro, não da equipe: sem `financial: MANAGE` (e o
  // recurso no plano) o campo é ignorado, mesmo que venha no pedido.
  let avisoDaComissao: string | null = null
  if (comissaoPadrao !== null && can(ctx, 'financial', 'MANAGE') && temRecurso(ctx, 'comissoes')) {
    try {
      await gravar(admin.rpc('comissao_regras_definir', {
        p_tenant: ctx.tenantId!, p_profissional: novo.id as string,
        p_padrao: { tipo: 'PERCENTAGE', valor: comissaoPadrao }, p_excecoes: [], p_ator: ctx.internalUserId ?? null,
      }), 'salvar a comissão do membro')
    } catch {
      avisoDaComissao = 'O membro foi criado, mas a comissão não foi gravada: defina pelo chip de comissão na lista.'
    }
  }

  revalidatePath(redirectPath)
  revalidateTag(`professionals:${ctx.tenantId!}`, { expire: 0 })
  revalidateTag(`user:${authId}`, { expire: 0 })
  if (avisoDaComissao) return { error: avisoDaComissao }
  // Item 21 de 18/11: o cargo que não abre módulo nenhum se grava (princípio
  // 2) e se avisa — ela entra e não vê nada.
  const avisoDoCargo = roleCheck.admin ? null : await avisoDoCargoSemAcesso(admin, ctx, roleCheck.cargo, providesServices)
  // A3 da 8ª simulação: sem a comissão, o chip "Sem comissão" ficava escondido
  // na linha — quem cadastra fica sabendo na hora, e onde se define.
  const avisoSemComissao = providesServices && comissaoPadrao === null && can(ctx, 'financial', 'MANAGE') && temRecurso(ctx, 'comissoes')
    ? avisoDeQuemEntrouSemComissao(name) : null
  const aviso = [avisoDoCargo, avisoSemComissao].filter(Boolean).join(' ')
  return aviso ? { success: true, aviso } : { success: true }
}

/** O que a janela de editar recebe: erro, sucesso, a pergunta de rebaixar a Admin ou o repasse do "Atende" (D3 da 9ª). */
export type ResultadoDaEdicaoDoMembro =
  | { error: string } | { success: boolean; aviso?: string } | { pergunta: string }
  | { repasseDoAtende: PendenciasDoMembro & { unidades: string } }

export async function updateTeamMember(
  _prevState: ResultadoDaEdicaoDoMembro | undefined,
  formData: FormData,
): Promise<ResultadoDaEdicaoDoMembro> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'mudar o cargo ou o acesso de um membro')
  if (travado) return { error: travado }

  const userId           = formData.get('userId') as string
  const roleId           = formData.get('roleId') as string
  const pedidoDoAtende   = atendeDoFormulario(formData)
  const todasPedido      = atendeTodasDoFormulario(formData)
  const providesServices = formData.get('providesServices') === 'on'
  const redirectPath     = (formData.get('redirectPath') as string) ?? '/admin/team'
  const registroConselho = registroDoFormulario(formData)
  // O horário de atendimento (2026-10-21): vazio = segue a unidade.
  const horarioBruto     = formData.get('horario')
  let horario: Horario | null | undefined = undefined
  if (typeof horarioBruto === 'string') {
    if (!horarioBruto.trim()) horario = null
    else {
      try { horario = normalizarHorario(JSON.parse(horarioBruto)) } catch { horario = null }
      if (!horario) return { error: 'Horário inválido: confira se cada período fecha depois de abrir e se não há períodos sobrepostos.' }
    }
  }

  if (!userId || !roleId) return { error: 'Dados incompletos.' }

  const admin = createAdminClient()

  const member = await ler(admin
    .from('users')
    .select('id, auth_id, branch_id, outras_unidades, role_id, is_active, name, atende_em')
    .eq('id', userId)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle(), 'buscar o usuário')
  // O membro tem de estar ao alcance de quem edita (§11): a gerente da unidade
  // A editava — e puxava para a A — gente da B e até da rede.
  // Com várias unidades (EQ1a): o membro de alguma das de quem edita.
  if (!member || !alcancaOMembro(unidadesDoContexto(ctx), member as { branch_id: string | null; outras_unidades: string[] | null })) return { error: 'Membro não encontrado.' }
  const unidadesAntes = unidadesDoMembro({ branchId: member.branch_id as string | null, outrasUnidades: member.outras_unidades as string[] | null })

  // "Somente admin pode alterar admin" (revisão do Heitor, 2026-10-29): a
  // Admin da rede só é alterada — cargo, "atende", horário — por outra Admin
  // da rede, ou por ela mesma no que já podia. A gerente da rede, com a
  // Equipe em Gerenciar, deixou de poder.
  const recusa = await recusaDeMexerNaAdmin(admin, ctx, member as { id: string; role_id: string | null })
  if (recusa) return { error: recusa }

  // O cargo de SISTEMA de quem já o tem (D2 da simulação de 2026-10-29): a dona
  // da clínica (Admin da rede) que também atende marca o "atende", a comissão e
  // o horário sem passar pelo cargo. Mantido o mesmo cargo de sistema, cargo e
  // abrangência ficam como estão.
  const cargoAtual = member.role_id
    ? await ler(admin.from('tenant_roles').select('key, is_system')
        .eq('id', member.role_id as string).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o cargo do membro')
    : null
  // Tirar o cargo de Admin da rede: só outra Admin (conferido acima), nunca de
  // si mesma, e nunca da última Admin ativa — a rede ficaria sem ninguém com
  // acesso total.
  if (await cargoEhAdminDaRede(admin, ctx.tenantId!, member.role_id as string | null) && roleId !== member.role_id) {
    if (member.id === ctx.internalUserId) return { error: await falaDaRede(ctx.tenantId, 'Você não muda o próprio cargo de Admin da rede: peça a outra Admin.') }
    if (await ehAUltimaAdminAtiva(admin, ctx.tenantId!, member as { id: string; is_active: boolean; role_id: string | null })) {
      return { error: await falaDaRede(ctx.tenantId, ULTIMA_ADMIN) }
    }
    // A10 da 6ª simulação: rebaixar a dona não perguntava nada. A Admin
    // decide (princípio 2: no máximo, avisar) — mas confirmando.
    if (formData.get('_rebaixarAdmin') !== 'sim') {
      return { pergunta: await falaDaRede(ctx.tenantId,
        `${(member as { name?: string | null }).name ?? 'Esta pessoa'} é Admin da rede: com o cargo novo, deixa de ter acesso total e passa a ver só o que o cargo libera. Trocar o cargo mesmo assim?`) }
    }
  }
  // Só o cargo de Admin da rede: o "Não definido" (de sistema também) segue
  // editável nas unidades, e se troca como qualquer outro (item 20 de 18/11).
  const mantemCargoDoSistema = !!cargoAtual?.is_system && cargoAtual.key === 'NETWORK_ADMIN' && roleId === member.role_id
  // D14 da 40ª (EQ-05): quem tem unidades edita quem tem "A rede inteira" — o
  // "Atende" e o horário. O cargo (o de todas as unidades dele) e "A rede
  // inteira" (só quem a tem dá ou tira, EQ-04) ficam como estão.
  const mantemAbrangencia = mantemAAbrangencia(unidadesDoContexto(ctx), unidadesAntes)
  if (mantemAbrangencia && roleId !== member.role_id) return { error: CARGO_DE_QUEM_TEM_OUTRA_UNIDADE }
  const mantemCargoEUnidades = mantemCargoDoSistema || mantemAbrangencia

  let unidades = unidadesAntes
  let cargoDado: { id: string; key: string | null; is_system: boolean | null } | null = null
  if (!mantemCargoEUnidades) {
    // O cargo vale em TODAS as unidades do membro: quem não alcança todas não o
    // troca (H7: "gerente de uma unidade só mexe no que é da unidade").
    if (roleId !== member.role_id && !alcancaOMembro(unidadesDoContexto(ctx), member as { branch_id: string | null; outras_unidades: string[] | null }, true)) {
      return { error: CARGO_DE_QUEM_TEM_OUTRA_UNIDADE }
    }
    // Dar o cargo de Admin da rede só quem o tem (`assertRoleInTenant`).
    const roleCheck = await assertRoleInTenant(admin, ctx, roleId, { jaETeuCargo: roleId === member.role_id })
    if ('error' in roleCheck) return roleCheck
    if (!roleCheck.admin) cargoDado = roleCheck.cargo

    // A Admin da rede é sempre da rede, peça o formulário o que pedir.
    const pedidas = roleCheck.admin ? { unidades: null } : await unidadesDoPedido(admin, ctx, formData, unidadesAntes)
    if (pedidas && 'error' in pedidas) return pedidas
    if (pedidas) unidades = pedidas.unidades
  }
  const effectiveBranchId = unidades?.[0] ?? null

  // O checklist (decisão 2 da 8ª): quem tem unidades muda só as dela.
  const ativas = await unidadesAtivas(admin, ctx.tenantId!)
  // Com "todas as unidades dela", o servidor monta a lista: a unidade criada com
  // a janela aberta entra, e o modo não cai calado (2ª revisão da 64ª).
  const atendeEm = pedidoDoAtende
    ? atendeQueGrava({
        pedido: pedidoNoModo({ pedido: pedidoDoAtende, todas: todasPedido, unidadesDaPessoa: unidades, ativas }),
        antes: ((member as { atende_em?: string[] | null }).atende_em ?? []) as string[],
        ativas, unidadeDeQuemEdita: unidadesDoContexto(ctx), unidadesDaPessoa: unidades,
      })
    : null
  // O "Atende" só vale nas unidades da pessoa (o Heitor, 2026-11-23: "uma
  // pessoa só pode atender nas unidades que faz parte"). Marcar fora delas, ou
  // tirar dela uma unidade em que segue atendendo, é recusado — a marca não
  // some calada (princípio 3); a tela já oferece só as unidades dela, e tirar
  // uma do "Atende" passa pelo repasse abaixo.
  const atendeQueFica = atendeEm ?? (!providesServices ? [] : atendeQueSobraSemALista(
    ((member as { atende_em?: string[] | null }).atende_em ?? []) as string[], unidadesAntes ?? ativas))
  const foraDoAtende = atendeForaDasUnidades(atendeQueFica, unidades)
  if (foraDoAtende.length) return { error: await recusaDoAtendeFora(admin, ctx.tenantId!, foraDoAtende) }

  // Deixar de atender numa unidade com agendamentos em aberto ali (D3 da 9ª
  // simulação; decidido pelo princípio 3): eles sumiam da grade, sem aviso nem
  // repasse. Sem a resposta, o "Atende" não muda — a janela oferece o repasse
  // do Desativar (H6: repassar, um a um ou todos, ou cancelar); com ela, o
  // repasse vale antes, e o que falhar volta à tela sem mudar nada.
  const antesDoAtende = ((member as { atende_em?: string[] | null }).atende_em ?? []) as string[]
  const depoisDoAtende = atendeEm ?? (providesServices ? null : [])
  const saem = depoisDoAtende ? antesDoAtende.filter(u => !depoisDoAtende.includes(u)) : []
  if (saem.length) {
    const nomes = listaDeUnidades(((await ler(admin.from('branches').select('name')
      .eq('tenant_id', ctx.tenantId!).in('id', saem).order('name'), 'buscar as unidades que saem')) ?? []).map(b => b.name as string))
    const quem = { id: member.id as string, nome: ((member as { name?: string | null }).name ?? '') || 'Esta pessoa' }
    const resposta = formData.get('_repasseDoAtende')
    if (typeof resposta !== 'string' || !resposta) {
      const pendencias = await pendenciasDoMembro(admin, ctx, quem, { unidades: saem })
      if (pendencias.agendamentos.length) return { repasseDoAtende: { ...pendencias, unidades: nomes } }
    } else {
      let lido: ReturnType<typeof EntradaDoRepasse.safeParse> | null = null
      try { lido = EntradaDoRepasse.safeParse(JSON.parse(resposta)) } catch { lido = null }
      if (!lido?.success) return { error: 'O repasse veio inválido. Feche a janela e tente de novo.' }
      if (lido.data.agendamentos.length || lido.data.cancelar.length) {
        const falhas = await aplicarRepasse(admin, ctx, quem, { ...lido.data, oportunidades: [] }, { deixouDeAtenderEm: nomes })
        if (falhas.length) {
          revalidatePath(redirectPath)
          return { error: `O “Atende” não mudou: ${falhas.join(' ')} O resto do repasse já foi feito.` }
        }
      }
    }
  }

  const atualizar = admin
    .from('users')
    .update({
      ...(mantemCargoEUnidades ? {} : { role_id: roleId, branch_id: effectiveBranchId, outras_unidades: unidades?.slice(1) ?? [] }),
      // Com a lista, o gatilho do banco acerta `provides_services` (= atende em alguma).
      ...(atendeEm ? { atende_em: atendeEm } : { provides_services: providesServices }),
      // O modo da caixa (Q10 × AG-62; decisão do Claude, 02/12, 64ª): só quem
      // alcança TODAS as unidades dela o muda (H7); a lista vazia o desliga no banco.
      ...(atendeEm && todasPedido !== null && alcancaOMembro(unidadesDoContexto(ctx), { branch_id: effectiveBranchId, outras_unidades: unidades?.slice(1) ?? [] }, true)
        ? { atende_em_todas: todasPedido && atendeEm.length > 0 } : {}),
      ...(horario !== undefined ? { horario } : {}),
      ...(registroConselho !== undefined ? { registro_conselho: registroConselho } : {}),
    })
    .eq('id', userId)
    .eq('tenant_id', ctx.tenantId!)
  // D9 da 32ª: a lista do formulário é a que fica — sem a marca, o gatilho
  // (`atende_em_sincronizar`) estendia a lista igual à de antes para a unidade
  // acrescentada às "Unidades" (migration 20261210500001).
  const { error } = await (atendeEm ? atualizar.setHeader('x-bellaris-atende-escolhido', '1') : atualizar)
  // A trava do banco (`users_ultima_admin`, migration 20270116500001): a outra
  // Admin saiu ao mesmo tempo (excluiu a conta, foi desativada em outra aba).
  if (error) return { error: error.message?.includes('ultima_admin') ? await falaDaRede(ctx.tenantId, ULTIMA_ADMIN) : 'Erro ao atualizar membro.' }

  // Reemite os claims do JWT. O app já lê cargo e abrangência do banco (com a
  // invalidação de `user:` logo abaixo), então a mudança vale na hora; os claims
  // continuam sendo reescritos porque é deles que o RLS do Postgres depende.
  // Com o cargo de sistema mantido, cargo e abrangência não mudaram.
  if (!mantemCargoEUnidades) {
    await gravar(admin.rpc('set_user_claims', {
      p_auth_id:   member.auth_id,
      p_tenant_id: ctx.tenantId!,
      p_branch_id: effectiveBranchId,
      p_role_id:   roleId,
    }), 'atualizar o acesso do membro')
  }

  revalidatePath(redirectPath)
  revalidateTag(`professionals:${ctx.tenantId!}`, { expire: 0 })
  // `updateTag` expira na hora; o perfil 'max' ainda serviria o valor velho na
  // próxima requisição — um cargo rebaixado ganharia mais uma com o acesso antigo.
  revalidateTag(`user:${member.auth_id}`, { expire: 0 })
  // Item 21 de 18/11: salvo com um cargo que não abre nada, avisa — não recusa (princípio 2).
  const aviso = cargoDado
    ? await avisoDoCargoSemAcesso(admin, ctx, cargoDado, atendeEm ? atendeEm.length > 0 : providesServices)
    : null
  return aviso ? { success: true, aviso } : { success: true }
}

/**
 * 18ª A29 (resto): o "Marcar <unidade> no Atende de X" da janela do Desativar
 * — quem atende em outra unidade passa a atender também nesta, e o repasse a
 * alcança. Pelo NÚCLEO da Equipe (`updateTeamMember`): o mesmo cargo, a lista
 * do "Atende" de antes mais a unidade, e todas as regras de lá (alcance, a
 * Admin da rede, só as unidades de quem edita, só unidades ativas, e o
 * "Atende" só nas unidades da pessoa — o Heitor, 2026-11-23).
 */
export async function marcarUnidadeNoAtende(userId: string, branchId: string, redirectPath = '/admin/team'): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuid.test(userId) || !uuid.test(branchId)) return { error: MEMBRO_NAO_ENCONTRADO }
  const membro = await ler(createAdminClient().from('users').select('id, role_id, atende_em')
    .eq('id', userId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o membro') as
    { id: string; role_id: string | null; atende_em: string[] | null } | null
  if (!membro?.role_id) return { error: MEMBRO_NAO_ENCONTRADO }
  const dados = new FormData()
  dados.set('userId', membro.id)
  dados.set('roleId', membro.role_id)
  dados.set('_atendeEm', '1')
  dados.set('atendeEm', [...new Set([...(membro.atende_em ?? []), branchId])].join(','))
  dados.set('providesServices', 'on')
  // Só um caminho interno (é o que a tela revalida).
  dados.set('redirectPath', /^\/[\w\-/]*$/.test(redirectPath) ? redirectPath : '/admin/team')
  const r = await updateTeamMember(undefined, dados)
  if ('error' in r) return { error: r.error }
  if ('pergunta' in r || 'repasseDoAtende' in r) return { error: 'Não deu para marcar por aqui: faça pela Equipe.' }
  return {}
}

const MEMBRO_NAO_ENCONTRADO = 'Membro não encontrado.'

/**
 * O membro, DA REDE da sessão, com o login dele.
 *
 * O `auth_id` vai para o Auth (bloquear, desbloquear): lido sem o filtro de
 * rede, um id de membro de outra clínica bloquearia a conta dela.
 */
async function membroDaRede(
  admin: ReturnType<typeof createAdminClient>,
  ctx: Awaited<ReturnType<typeof getTenantContext>>,
  userId: string,
) {
  const membro = await ler(admin
    .from('users').select('id, name, auth_id, branch_id, outras_unidades, is_active, role_id, conta_excluida_em')
    .eq('id', userId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o membro')
  // E ao alcance (§11): a gerente da unidade A desativava — e bania do login —
  // gente da B e admins da rede.
  // Nulo, e quem chama devolve `{ error }`: lançado, a mensagem chegava
  // trocada à tela em produção (C9).
  // Com várias unidades (EQ1a): de TODAS as dele — o login é um só. Quem
  // alcança só ALGUMA ouve o motivo (era "Membro não encontrado.", e a pessoa
  // estava na lista da Equipe dela — PLAT-03 da varredura de 18/11).
  if (!membro || !alcancaOMembro(unidadesDoContexto(ctx), membro as { branch_id: string | null; outras_unidades: string[] | null })) return null
  if (!alcancaOMembro(unidadesDoContexto(ctx), membro as { branch_id: string | null; outras_unidades: string[] | null }, true)) return FORA_DO_ALCANCE_PARA_DESATIVAR
  return membro as { id: string; name: string; auth_id: string | null; is_active: boolean; role_id: string | null; conta_excluida_em: string | null }
}

/** Quem excluiu a própria conta (R86, o Heitor, 2026-12-03) não volta pelo "Reativar": o login não existe mais. */
const RECUSA_DA_CONTA_EXCLUIDA = 'Essa pessoa excluiu a própria conta: o login dela não existe mais. O que ficou com ela se repassa pelo "Repassar".'

/**
 * Desativar (ou rebaixar) a ÚLTIMA Admin da rede ativa deixa a rede sem
 * ninguém de cargo de sistema — e só uma Admin dá esse cargo (revisão do
 * Heitor, 2026-10-29). Quem desativa é outra pessoa (ninguém se desativa).
 */
const ULTIMA_ADMIN = 'Essa é a única Admin da rede ativa: a rede ficaria sem ninguém com acesso total.'

async function ehAUltimaAdminAtiva(
  admin: ReturnType<typeof createAdminClient>,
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
 * O que fica com o membro ao desativá-lo — os agendamentos futuros e as
 * oportunidades abertas — e para quem pode ir (H6, decisão do Heitor,
 * 2026-11-01). A janela do "Desativar" mostra isso antes de confirmar.
 */
export async function pendenciasParaDesativar(userId: string): Promise<PendenciasDoMembro | { error: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  try {
    const admin = createAdminClient()
    const membro = await membroDaRede(admin, ctx, userId)
    if (!membro) return { error: MEMBRO_NAO_ENCONTRADO }
    if (typeof membro === 'string') return { error: membro }
    return await pendenciasDoMembro(admin, ctx, { id: membro.id, nome: membro.name })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

export async function deactivateTeamMember(
  userId: string, redirectPath: string = '/admin/team', repasseBruto?: unknown,
): Promise<{ error: string } | undefined> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  // Desativar a si mesmo tranca a pessoa do lado de fora sem ninguém para
  // desfazer — se for a única que administra a equipe, a rede fica sem.
  if (userId === ctx.internalUserId) return { error: 'Você não pode desativar o seu próprio acesso.' }
  // Tira o acesso de alguém da clínica: o suporte não faz (C7).
  const travado = bloqueioDoSuporte(ctx, 'desativar membro da equipe')
  if (travado) return { error: travado }
  const repasse = EntradaDoRepasse.safeParse(repasseBruto ?? {})
  if (!repasse.success) return { error: 'O repasse veio inválido. Recarregue a página e tente de novo.' }

  const admin = createAdminClient()
  const membro = await membroDaRede(admin, ctx, userId)
  if (!membro) return { error: MEMBRO_NAO_ENCONTRADO }
  if (typeof membro === 'string') return { error: membro }
  if (await ehAUltimaAdminAtiva(admin, ctx.tenantId!, membro)) {
    return { error: await falaDaRede(ctx.tenantId, ULTIMA_ADMIN) }
  }
  // Só outra Admin da rede desativa uma Admin (revisão do Heitor, 2026-10-29).
  const recusa = await recusaDeMexerNaAdmin(admin, ctx, membro)
  if (recusa) return { error: recusa }

  // O repasse escolhido na janela (H6), ANTES de desativar: cada item é
  // conferido de novo; o que falhar volta à tela e a pessoa segue ativa até
  // o repasse escolhido valer (a janela recarrega o que sobrou).
  if (repasse.data.agendamentos.length || repasse.data.cancelar.length || repasse.data.oportunidades.length) {
    const falhas = await aplicarRepasse(admin, ctx, { id: membro.id, nome: membro.name }, repasse.data)
    if (falhas.length) {
      revalidatePath(redirectPath)
      return { error: `A pessoa continua ativa: ${falhas.join(' ')} O resto do repasse já foi feito.` }
    }
  }

  {
    const { error } = await admin.from('users').update({ is_active: false }).eq('id', userId).eq('tenant_id', ctx.tenantId!)
    // A trava do banco, para a corrida que a conferência acima não vê.
    if (error?.message?.includes('ultima_admin')) return { error: await falaDaRede(ctx.tenantId, ULTIMA_ADMIN) }
    if (error) await gravar(Promise.resolve({ data: null, error }), 'desativar o membro')
  }
  let aviso: string | null = null

  // Desativar TIRA o acesso — até 2026-09-27 era só uma coluna que nada lia.
  // O bloqueio no Auth impede renovar o token e entrar de novo; o `updateTag`
  // faz o contexto (`buildContext`) ver o `is_active` já na próxima requisição,
  // e é ele que barra o token que ainda está na mão.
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
    .eq('target_user_id', userId).eq('tenant_id', ctx.tenantId!).is('revoked_at', null).maybeSingle(), 'buscar a autorização de suporte')
  if (vigente) {
    const sessoes = await gravar(admin.rpc('suporte_revogar_autorizacao', {
      p_grant: vigente.id, p_tenant: ctx.tenantId!, p_por_user: ctx.internalUserId, p_por_staff: null, p_motivo: 'membro desativado',
    }), 'revogar a autorização de suporte') as string[] | null
    for (const s of sessoes ?? []) revalidateTag(`suporte-sessao:${s}`, { expire: 0 })
  }

  // O retrato leva o cargo e a abrangência que a pessoa tinha — é o que uma
  // automação de "revogar o que ela ainda alcança" precisa saber, e depois de
  // desativada essa informação vira arqueologia.
  await membroDesativado(userId, ctx)

  revalidatePath(redirectPath)
  revalidateTag(`professionals:${ctx.tenantId!}`, { expire: 0 })
  if (aviso) return { error: aviso }
}

/**
 * O repasse do que ficou com quem excluiu a própria conta (R86, o Heitor,
 * 2026-12-03: "os agendamentos futuros e as oportunidades abertas dela ficam
 * para repassar, como no desativar"). A mesma janela e o mesmo núcleo
 * (`aplicarRepasse`) do Desativar; a pessoa já está desativada.
 */
export async function repassarDoMembroExcluido(
  userId: string, redirectPath: string = '/admin/team', repasseBruto?: unknown,
): Promise<{ error: string } | undefined> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'repassar o que ficou com um membro')
  if (travado) return { error: travado }
  const repasse = EntradaDoRepasse.safeParse(repasseBruto ?? {})
  if (!repasse.success) return { error: 'O repasse veio inválido. Recarregue a página e tente de novo.' }

  const admin = createAdminClient()
  const membro = await membroDaRede(admin, ctx, userId)
  if (!membro) return { error: MEMBRO_NAO_ENCONTRADO }
  if (typeof membro === 'string') return { error: membro }
  if (!membro.conta_excluida_em) return { error: 'Só se repassa assim o que ficou com quem excluiu a própria conta. Para os outros, é o "Desativar".' }
  const recusa = await recusaDeMexerNaAdmin(admin, ctx, membro)
  if (recusa) return { error: recusa }

  const falhas = await aplicarRepasse(admin, ctx, { id: membro.id, nome: membro.name }, repasse.data)
  revalidatePath(redirectPath)
  if (falhas.length) return { error: `${falhas.join(' ')} O resto do repasse já foi feito.` }
}

export async function reactivateTeamMember(userId: string, redirectPath: string = '/admin/team'): Promise<{ error: string } | undefined> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  // Devolve o acesso a alguém: o suporte não faz (C7).
  const travado = bloqueioDoSuporte(ctx, 'reativar membro da equipe')
  if (travado) return { error: travado }

  const admin = createAdminClient()
  const membro = await membroDaRede(admin, ctx, userId)
  if (!membro) return { error: MEMBRO_NAO_ENCONTRADO }
  if (typeof membro === 'string') return { error: membro }
  if (membro.conta_excluida_em) return { error: RECUSA_DA_CONTA_EXCLUIDA }
  // Só outra Admin da rede reativa uma Admin (revisão do Heitor, 2026-10-29).
  const recusa = await recusaDeMexerNaAdmin(admin, ctx, membro)
  if (recusa) return { error: recusa }
  // Reativar conta para o LIMITE de membros do plano (lib/planos/limites.ts).
  // Recusado como criar: o limite volta em { error } e aparece ao lado do
  // botão (PN-11; CLAUDE.md §14). Lançado, o botão dizia "Não deu certo".
  if (!membro.is_active) {
    const limite = await conferirLimite(ctx.tenantId!, 'membros')
    if (limite) return { error: limite }
  }
  await gravar(admin.from('users').update({ is_active: true }).eq('id', userId).eq('tenant_id', ctx.tenantId!), 'reativar o membro')
  let aviso: string | null = null
  if (membro.auth_id) {
    const { error: erroDesbloqueio } = await admin.auth.admin.updateUserById(membro.auth_id, { ban_duration: 'none' })
    if (erroDesbloqueio) aviso = `Reativado, mas não consegui desbloquear o login: ${erroDesbloqueio.message}. Tente reativar de novo.`
    revalidateTag(`user:${membro.auth_id}`, { expire: 0 })
  }

  await membroReativado(userId, ctx)

  revalidatePath(redirectPath)
  revalidateTag(`professionals:${ctx.tenantId!}`, { expire: 0 })
  if (aviso) return { error: aviso }
}
