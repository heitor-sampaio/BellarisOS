'use server'

import { enderecoComNumero, numeroSemLogradouro, NUMERO_SEM_LOGRADOURO } from '@/lib/unidades/endereco-com-numero'
import { conferirLimite, DIGEST_LIMITE_DO_PLANO } from '@estetica-os/nucleo/lib/planos/limites'
import { lerHorarioDoForm } from '@/lib/agenda/horario'
import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission, assertUnidade } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { slugDoTexto, candidatosDeEndereco, escolherEndereco } from '@/lib/unidades/endereco'
import { maskCPF, maskCNPJ } from '@estetica-os/utils'
import { umaVez, chaveDoEnvio } from '@/lib/envio-unico'
import { FUSOS } from '@/lib/unidades/fuso'
import { atendeAoMudarDeUnidade } from '@/lib/equipe/atende'
import { equipeComAUnidade, unidadesAtivasDaRede } from '@/lib/unidades/desativar'
import { soDestaUnidade, unidadesAoMudar, principalAoDesativar } from '@/lib/unidades/o-que-fica'

/**
 * O fuso do formulário (F62): sem o campo, nada muda (undefined); fora da
 * lista, é impossível — recusado.
 */
function lerFusoDoForm(formData: FormData): string | undefined | { erro: string } {
  const v = formData.get('fuso')
  if (typeof v !== 'string' || !v) return undefined
  return FUSOS.some(f => f.valor === v) ? v : { erro: 'Fuso horário inválido.' }
}

/**
 * A unidade nova SEM CNPJ pergunta antes (cfg-01, revisão do Heitor de
 * 2026-11-02: "se em branco, avisa e confirma decisão. Talvez uma clínica
 * possa ter 2 unidades físicas operando no mesmo CNPJ. Uma unidade física não
 * precisa necessariamente de um novo CNPJ. Flexibilidade é a palavra").
 * Nada se grava; a tela mostra o aviso com o CNPJ da rede para usar
 * (`cnpjDaRede`, já formatado; nulo se a rede não tem) e "Criar sem CNPJ".
 */
export type RespostaDeCriarUnidade =
  | { error: string }
  | { success: boolean }
  | { perguntaCnpj: { cnpjDaRede: string | null } }

/** A resposta da pessoa ao "sem CNPJ": `rede` usa o da rede, `sem` cria sem. */
const RESPOSTAS_DO_CNPJ = ['rede', 'sem'] as const

function documentoLegivel(doc: string | null): string | null {
  if (!doc) return null
  const d = doc.replace(/\D/g, '')
  return d.length === 14 ? maskCNPJ(d) : d.length === 11 ? maskCPF(d) : doc
}

export async function createBranch(
  _prev: RespostaDeCriarUnidade | undefined,
  formData: FormData,
): Promise<RespostaDeCriarUnidade> {
  const ctx = await getTenantContext()
  // Abrir unidade nova é configuração da rede toda: só da Admin da rede (o
  // Heitor, 18/11: "só pela conta admin"; era quem tinha "A rede inteira").
  // A recusa volta como { error } (D2 da 68ª; §14: o formulário é do
  // useActionState, e a recusa lançada virava a tela de erro).
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const name     = (formData.get('name') as string)?.trim()
  const slugRaw  = (formData.get('slug') as string)?.trim()
  // O CNPJ NUNCA vem da rede calado (cfg-01): vazio (ou sem o campo) pergunta,
  // e só a resposta (`_cnpj`) decide — o da rede ou nenhum. Duas unidades
  // com o mesmo CNPJ podem existir.
  const documentoDoForm = (formData.get('document') as string | null)?.trim() || null
  const respostaDoCnpj = RESPOSTAS_DO_CNPJ.find(r => r === formData.get('_cnpj')) ?? null
  const stateRegistration = (formData.get('state_registration') as string)?.trim() || null
  const email    = (formData.get('email') as string)?.trim().toLowerCase() || null
  const phone    = (formData.get('phone') as string)?.trim() || null
  // O número entra no endereço, depois do logradouro (A7 da 9ª). Sem o
  // logradouro, o "200" virava o endereço (UN-05; decisão do Claude, 26/11).
  if (numeroSemLogradouro(formData.get('address') as string | null, formData.get('address_number') as string | null)) {
    return { error: NUMERO_SEM_LOGRADOURO }
  }
  const address  = enderecoComNumero(formData.get('address') as string | null, formData.get('address_number') as string | null)
  const city     = (formData.get('city') as string)?.trim() || null
  const state    = (formData.get('state') as string)?.trim().toUpperCase() || null
  const zipCode  = (formData.get('zip_code') as string)?.trim() || null
  // O horário de funcionamento (o setup pergunta; a criação avulsa não manda = o padrão).
  const horarioLido = lerHorarioDoForm(formData)
  if (horarioLido && 'erro' in horarioLido) return { error: horarioLido.erro }
  const horario = horarioLido ?? undefined
  const fuso = lerFusoDoForm(formData)
  if (typeof fuso === 'object') return { error: fuso.erro }

  if (!name) return { error: 'Nome é obrigatório.' }
  // O LIMITE de unidades do plano da rede (lib/planos/limites.ts).
  const limite = await conferirLimite(ctx.tenantId!, 'unidades')
  if (limite) return { error: limite }

  const base = slugDoTexto(slugRaw || name)
  if (!base) return { error: 'Endereço inválido.' }

  const supabase = createAdminClient()

  // O endereço é ÚNICO no sistema inteiro (lib/unidades/endereco.ts): o nome;
  // ocupado — por outra clínica ou por uma rota do sistema —, o nome com a
  // clínica no fim; depois, numerado. Sem erro na tela. Dois cadastros ao mesmo
  // tempo batem no índice (23505): procura de novo.
  const rede = await ler(supabase.from('tenants').select('name, document').eq('id', ctx.tenantId!).single(), 'buscar a rede')
  const nomeDaRede = (rede?.name as string | undefined) ?? ''
  const documentoDaRede = documentoLegivel((rede?.document as string | null) ?? null)
  if (!documentoDoForm && !respostaDoCnpj) return { perguntaCnpj: { cnpjDaRede: documentoDaRede } }
  const document = documentoDoForm ?? (respostaDoCnpj === 'rede' ? documentoDaRede : null)

  // O mesmo envio (duplo clique) cria UMA unidade (D10, `lib/envio-unico.ts`).
  return umaVez(ctx.tenantId!, 'createBranch', chaveDoEnvio(formData),
    () => inserirUnidade(ctx.tenantId!, base, nomeDaRede, {
      name, document, state_registration: stateRegistration, email, phone, address, city, state, zip_code: zipCode,
      ...(horario ? { horario } : {}),
      ...(fuso ? { fuso } : {}),
    }),
    { gravou: r => 'success' in r })
}

/** Grava a unidade com um endereço livre (lib/unidades/endereco.ts). */
async function inserirUnidade(
  tenantId: string, base: string, nomeDaRede: string, campos: Record<string, unknown>,
): Promise<RespostaDeCriarUnidade> {
  const supabase = createAdminClient()
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const candidatos = candidatosDeEndereco(base, nomeDaRede)
    const ocupados = await ler(supabase.from('branches').select('slug').in('slug', candidatos), 'conferir os endereços') as { slug: string }[] | null
    const slug = escolherEndereco(base, nomeDaRede, new Set((ocupados ?? []).map(o => o.slug)))
    if (!slug) return { error: 'Não achei um endereço livre para esta unidade. Tente outro nome.' }

    const { error: insertError } = await supabase.from('branches').insert({ tenant_id: tenantId, slug, ...campos })
    if (insertError?.code === '23505') continue
    if (insertError) return { error: 'Erro ao criar unidade. Tente novamente.' }

    revalidatePath('/admin/branches')
    revalidateTag(`branches:${tenantId}`, { expire: 0 })
    await expirarQuemAtendeNaRedeInteira(tenantId)
    return { success: true }
  }
  return { error: 'Erro ao criar unidade. Tente novamente.' }
}

/**
 * O gatilho `atende_na_unidade_nova` põe a unidade no "Atende" de quem está em
 * "atende em todas as unidades dela" (`users.atende_em_todas`; Q10 e AG-62, o
 * Heitor, 14/11): a nova, em quem tem "A rede inteira"; a reativada, também em
 * quem a tem entre as dela (AG-72; D1 da 64ª). Desativar não tira a marca de
 * ninguém. O "Atende" mora no membro em cache e na lista de quem atende (que só
 * lista unidade ativa): os dois expiram aqui, para quem é da rede inteira e,
 * na reativada, para quem tem a unidade marcada.
 */
async function expirarQuemAtendeNaRedeInteira(tenantId: string, reativada?: string): Promise<void> {
  revalidateTag(`professionals:${tenantId}`, { expire: 0 })
  const quem = createAdminClient().from('users').select('auth_id').eq('tenant_id', tenantId).eq('provides_services', true)
  const daRede = await ler(reativada ? quem.or(`branch_id.is.null,atende_em.cs.{${reativada}}`) : quem.is('branch_id', null),
    'ler quem atende na rede inteira') as { auth_id: string | null }[] | null
  for (const m of daRede ?? []) if (m.auth_id) revalidateTag(`user:${m.auth_id}`, { expire: 0 })
}

export async function updateBranch(
  branchId: string,
  _prev: { error: string } | { success: boolean } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')

  const name              = (formData.get('name') as string)?.trim()
  const document          = (formData.get('document') as string)?.trim() || null
  const stateRegistration = (formData.get('state_registration') as string)?.trim() || null
  const email             = (formData.get('email') as string)?.trim().toLowerCase() || null
  const phone             = (formData.get('phone') as string)?.trim() || null
  // O Número à parte, como na unidade nova (D9 da 13ª, F70); sem o campo, o endereço como veio.
  if (numeroSemLogradouro(formData.get('address') as string | null, formData.get('address_number') as string | null)) {
    return { error: NUMERO_SEM_LOGRADOURO }
  }
  const address           = formData.has('address_number')
    ? enderecoComNumero(formData.get('address') as string | null, formData.get('address_number') as string | null)
    : (formData.get('address') as string)?.trim() || null
  const city              = (formData.get('city') as string)?.trim() || null
  const state             = (formData.get('state') as string)?.trim().toUpperCase() || null
  const zipCode           = (formData.get('zip_code') as string)?.trim() || null
  // O horário de funcionamento (2026-10-21): vazio = sem cadastro (o padrão).
  const horarioLido = lerHorarioDoForm(formData)
  if (horarioLido && 'erro' in horarioLido) return { error: horarioLido.erro }
  const horario = horarioLido
  const fuso = lerFusoDoForm(formData)
  if (typeof fuso === 'object') return { error: fuso.erro }

  if (!name) return { error: 'Nome é obrigatório.' }
  // Quem tem unidade fixa edita a dela; a da rede, todas (§11). Até 2026-09-28
  // a gerente da unidade A reescrevia os dados da B.
  assertUnidade(ctx, branchId)

  const supabase = createAdminClient()

  const { error: updateError } = await supabase
    .from('branches')
    .update({
      name,
      document,
      state_registration: stateRegistration,
      email,
      phone,
      address,
      city,
      state,
      zip_code: zipCode,
      ...(horario !== undefined ? { horario } : {}),
      ...(fuso ? { fuso } : {}),
    })
    .eq('id', branchId)
    .eq('tenant_id', ctx.tenantId!)

  if (updateError) return { error: 'Erro ao salvar. Tente novamente.' }

  revalidatePath('/admin/branches')
  revalidatePath(`/admin/branches/${branchId}`)
  // A aba Unidade do portal da unidade (H7): é por ela que a gerente edita a dela.
  revalidatePath('/[slug]/settings', 'page')
  revalidateTag(`branches:${ctx.tenantId!}`, { expire: 0 })
  return { success: true }
}

export async function toggleBranchStatus(branchId: string, isActive: boolean): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  // Desativar uma unidade tira a agenda dela do ar: configuração da rede toda,
  // só da Admin da rede (18/11, "só pela conta admin"). A gerente da A
  // desativava a B. A tela esconde os botões; a recusa volta como { error }
  // (§14: lançada, chegava à tela como "algo deu errado").
  const recusa = recusaDaConfigDaRede(ctx)
  if (recusa) return { error: recusa }
  assertPermission(ctx, 'settings', 'MANAGE')

  const supabase = createAdminClient()
  // Reativar conta para o LIMITE de unidades do plano (lib/planos/limites.ts).
  // A recusa volta como { error }, como no criar (PN-11, "a tela diz o limite";
  // decisão E do Claude, 26/11): lançada, a tela inteira virava "Limite do
  // plano atingido". O Reativar (`ReativarUnidade`) a mostra ao lado do botão.
  if (isActive) {
    const atual = await ler(supabase.from('branches').select('is_active').eq('id', branchId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade')
    if (atual && !atual.is_active) {
      const limite = await conferirLimite(ctx.tenantId!, 'unidades')
      if (limite) return { error: limite }
    }
  }
  const salvo = await supabase
    .from('branches')
    .update({ is_active: isActive })
    .eq('id', branchId)
    .eq('tenant_id', ctx.tenantId!)
  // Dois cliques ao mesmo tempo passam pela conta acima e param no banco
  // (`trg_limite_do_plano`, com o hint do digest): a mesma recusa, no lugar.
  if (salvo.error?.hint === DIGEST_LIMITE_DO_PLANO) {
    return { error: (await conferirLimite(ctx.tenantId!, 'unidades')) ?? 'O plano da sua rede chegou ao limite de unidades ativas.' }
  }
  await gravar(Promise.resolve(salvo), 'salvar a unidade')

  revalidatePath('/admin/branches')
  revalidatePath(`/admin/branches/${branchId}`)
  revalidateTag(`branches:${ctx.tenantId!}`, { expire: 0 })
  if (isActive) await expirarQuemAtendeNaRedeInteira(ctx.tenantId!, branchId)
  else await passarAPrincipalAdiante(ctx.tenantId!, branchId)
  return {}
}

/**
 * Desativada a unidade, quem a tinha como a PRINCIPAL e tem outra ativa fica
 * onde está, e a próxima vira a principal (o Heitor, 28/11, à R51: "Só quem
 * tem só ela vai junto; quem tem outra fica, e a próxima vira a principal (a
 * proposta)"). A próxima é a primeira ativa das outras (`principalAoDesativar`),
 * e a desativada continua entre as dela: as unidades dela são as mesmas, então
 * o "Atende" não sai de nenhuma. A principal é a claim e o destino do login:
 * os claims se reemitem e o cache do membro expira na hora.
 */
async function passarAPrincipalAdiante(tenantId: string, branchId: string): Promise<void> {
  const admin = createAdminClient()
  const [equipe, ativas] = await Promise.all([
    equipeComAUnidade(admin, tenantId, branchId), unidadesAtivasDaRede(admin, tenantId),
  ])
  let mudou = false
  for (const m of equipe) {
    const nova = principalAoDesativar(m, branchId, ativas)
    if (!nova) continue
    await gravar(admin.from('users').update(nova)
      .eq('id', m.id).eq('tenant_id', tenantId).eq('branch_id', branchId), 'passar a principal da pessoa adiante')
    if (m.auth_id) {
      await gravar(admin.rpc('set_user_claims', {
        p_auth_id: m.auth_id, p_tenant_id: tenantId, p_branch_id: nova.branch_id, p_role_id: m.role_id,
      }), 'atualizar o acesso da pessoa')
      revalidateTag(`user:${m.auth_id}`, { expire: 0 })
    }
    mudou = true
  }
  if (mudou) {
    revalidateTag(`professionals:${tenantId}`, { expire: 0 })
    revalidatePath('/admin/team')
  }
}

/**
 * Muda a equipe FIXA de uma unidade para outra (C67 do levantamento das
 * regras, F70; H6 = a): é o que a janela de desativar oferece antes de tirar a
 * unidade do ar. Vai só quem é "só dela" — sem outra unidade ativa (o Heitor,
 * 28/11, à R51: "Só quem tem só ela vai junto; quem tem outra fica, e a
 * próxima vira a principal (a proposta)"; `soDestaUnidade`, a mesma regra da
 * janela). Mudar a pessoa de unidade é da Equipe em Gerenciar, e só dela
 * (cada passo, um módulo — "nenhuma ação pede dois", 23/11; pedia também as
 * Configurações), e de quem é da rede. Move a abrangência (a unidade de quem
 * entra só nela) e reemite os claims. O "Atende" só vale nas unidades da
 * pessoa (o Heitor, 2026-11-23): a marca na unidade que sai vai para a que
 * entra (`atendeAoMudarDeUnidade`); o resto do "Atende" fica como estava.
 */
export async function moverEquipeDaUnidade(
  origemId: string, destinoId: string,
): Promise<{ error: string } | { ok: true; movidos: number }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'team', 'MANAGE')
  if (ctx.branchId !== null) return { error: 'Mudar a equipe de unidade é de quem é da rede.' }
  const travado = bloqueioDoSuporte(ctx, 'mudar a equipe de unidade')
  if (travado) return { error: travado }
  if (!origemId || !destinoId || origemId === destinoId) return { error: 'Escolha outra unidade.' }

  const admin = createAdminClient()
  const unidades = await ler(admin.from('branches').select('id, is_active')
    .eq('tenant_id', ctx.tenantId!).in('id', [origemId, destinoId]), 'conferir as unidades') as { id: string; is_active: boolean }[] | null
  const destino = (unidades ?? []).find(u => u.id === destinoId)
  if (!(unidades ?? []).some(u => u.id === origemId) || !destino) return { error: 'Unidade não encontrada.' }
  if (!destino.is_active) return { error: 'A unidade escolhida está desativada.' }

  const [equipe, ativas] = await Promise.all([
    equipeComAUnidade(admin, ctx.tenantId!, origemId), unidadesAtivasDaRede(admin, ctx.tenantId!),
  ])
  const fixos = equipe.filter(m => soDestaUnidade(m, origemId, ativas))
  for (const m of fixos) {
    // A unidade e o "Atende" no MESMO update: o gatilho do "Atende" só segue
    // as unidades novas quando a lista era "todas as dela"; a escolhida à mão
    // ficava com a unidade que saiu, fora das unidades da pessoa.
    const atende = atendeAoMudarDeUnidade(m.atende_em ?? [], origemId, destinoId)
    await gravar(admin.from('users').update({ ...unidadesAoMudar(m, origemId, destinoId), ...(atende ? { atende_em: atende } : {}) })
      .eq('id', m.id).eq('tenant_id', ctx.tenantId!), 'mudar a pessoa de unidade')
    if (m.auth_id) {
      await gravar(admin.rpc('set_user_claims', {
        p_auth_id: m.auth_id, p_tenant_id: ctx.tenantId!, p_branch_id: destinoId, p_role_id: m.role_id,
      }), 'atualizar o acesso da pessoa')
      revalidateTag(`user:${m.auth_id}`, { expire: 0 })
    }
  }
  revalidateTag(`professionals:${ctx.tenantId!}`, { expire: 0 })
  revalidatePath('/admin/team')
  revalidatePath('/admin/settings')
  return { ok: true, movidos: fixos.length }
}
