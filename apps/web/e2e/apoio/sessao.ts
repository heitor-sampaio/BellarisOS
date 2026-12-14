import { request } from '@playwright/test'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { banco, tenantId, PREFIXO, criarLoginDeTeste, porSenhaDeTeste } from './banco'
import { apagarClientes } from './limpeza'
import { redeAdiada } from './limpeza-adiada'

/**
 * Logins de teste que NÃO são o admin da rede, e a sessão de cada um.
 *
 * A suíte roda como admin da rede, que vê tudo — e aí nenhuma regra de acesso
 * pode ser provada: a tela abre de qualquer jeito. Até 2026-09-27 só existia
 * o "SDR com CRM só os meus"; a varredura de cobertura mostrou que nenhum
 * teste entrava como usuário de UNIDADE, como cargo sem um módulo, ou como
 * CLIENTE FINAL. Daí os três criadores daqui.
 *
 * A sessão sai por `sessaoDeTeste` (senha aleatória, ou magic link no limite
 * do Auth) + `/api/auth/session`, o caminho do app nativo. O cargo é novo a cada
 * rodada, então o cache de permissões (`permissions:<tenant>`, por cargo) não
 * tem nada velho para servir.
 *
 * Tudo nasce com prefixo `[e2e]` e e-mail `e2e-*@bellaris.invalid`: se o
 * `limpar()` não rodar, a varredura do `global-setup` recolhe.
 */

export interface SessaoDeTeste {
  /** Arquivo de `storageState` — `browser.newContext({ storageState })`. */
  estado: string
  /** Token da sessão, para falar com o PostgREST COMO a pessoa — é o que prova a RLS. */
  accessToken: string
  /** Para onde `/api/auth/session` mandaria esta pessoa depois do login. */
  destino: string
  limpar: () => Promise<void>
}

export interface MembroDeTeste extends SessaoDeTeste {
  userId: string
  roleId: string
}

export interface ClienteDeTeste extends SessaoDeTeste {
  clientId: string
  branchId: string
  slug: string
}

type Modulo =
  | 'agenda' | 'atendimento' | 'clients' | 'loyalty' | 'medical_records' | 'documents' | 'procedures' | 'stock' | 'financial'
  | 'cashier' | 'crm' | 'marketing' | 'reports' | 'team' | 'forms' | 'roles'
  | 'settings' | 'automations' | 'copilot' | 'audit'

export interface Permissao {
  modulo: Modulo
  /** 'NONE' grava a linha sem acesso. Sem escopo: saiu o "só os meus" (o Heitor, 2026-11-23). */
  nivel:  'NONE' | 'VIEW' | 'MANAGE'
}

/**
 * O módulo Atendimento (2026-11-18) pela regra da migration
 * `20261123900001`: o cargo de teste que não o diz ganha o que a rede ganhou —
 * Agenda em Ver ou Gerenciar E Prontuário em Gerenciar → Atendimento em
 * Gerenciar; só a Agenda → Atendimento em Ver. Os specs escritos antes do
 * módulo seguem valendo; quem quer outro, diz.
 */
export function comAtendimento(permissoes: Permissao[]): Permissao[] {
  if (permissoes.some(p => p.modulo === 'atendimento')) return permissoes
  const agenda = permissoes.find(p => p.modulo === 'agenda' && p.nivel !== 'NONE')
  if (!agenda) return permissoes
  const prontuario = permissoes.some(p => p.modulo === 'medical_records' && p.nivel === 'MANAGE')
  return [...permissoes, { modulo: 'atendimento', nivel: prontuario ? 'MANAGE' : 'VIEW' }]
}

/**
 * A sessão de um login [e2e] criado aqui, sem ficar preso no limite do Auth.
 *
 * O Auth limita POR IP e por tipo: a verificação de token (o magic link) é um
 * balde, a entrada com senha é outro. Com as duas metades da completa juntas,
 * o balde da verificação esgotava — e é o mesmo que o próprio app usa no
 * "entrar como" do suporte (2026-10-05: até ~5 min de espera não bastaram).
 * Então o login de teste ganha uma senha aleatória (pela API de admin, que
 * não tem limite) e entra por ela; no limite, alterna para o magic link, e
 * entre um e outro espera. Só vale para os logins que o apoio CRIA: o admin
 * real (global-setup) continua no magic link e nunca tem a senha tocada.
 */
export async function sessaoDeTeste(authId: string, email: string): Promise<{ cliente: SupabaseClient; sessao: Session }> {
  const db = banco()
  const senha = `E2e-${randomUUID()}`
  await porSenhaDeTeste(db, authId, senha)
  const cliente = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  const esperas = [0, 0, 10, 15, 20, 30, 45, 60, 60, 60]
  let motivo = ''
  for (let i = 0; i < esperas.length; i++) {
    if (esperas[i]) {
      console.warn(`[e2e] ${motivo}: esperando ${esperas[i]} s para abrir a sessão`)
      await new Promise(ok => setTimeout(ok, esperas[i]! * 1000))
    }
    const r = i % 2 === 0
      ? await cliente.auth.signInWithPassword({ email, password: senha })
      : await (async () => {
        const { data: link, error } = await db.auth.admin.generateLink({ type: 'magiclink', email })
        if (error || !link?.properties?.hashed_token) return { data: { session: null }, error: error ?? { message: 'o link não veio' } }
        return cliente.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' })
      })()
    if (r.data.session) return { cliente, sessao: r.data.session }
    const erro = r.error as { message?: string; status?: number; name?: string } | null
    motivo = `${erro?.message || 'a sessão não veio'}${erro?.status ? ` (HTTP ${erro.status})` : ''}`
    // O Auth que caiu (5xx, ou o fetch que nem voltou) também tenta de novo:
    // na completa de 04/11 o /token levou 49 s e respondeu 504 com o banco
    // engasgado, e o teste morreu em "abrir a sessão: {}". Abrir sessão de
    // novo não grava nada que precise de cuidado.
    const caiu = (erro?.status ?? 0) >= 500 || erro?.name === 'AuthRetryableFetchError'
    if (!/rate limit/i.test(motivo) && !caiu) break
  }
  throw new Error(`abrir a sessão: ${motivo}`)
}

/** Sessão (`sessaoDeTeste`) → cookies gravados no arquivo, pelo caminho do app nativo. */
async function abrirSessao(authId: string, email: string, estado: string): Promise<{ accessToken: string; destino: string }> {
  const { sessao: s } = await sessaoDeTeste(authId, email)
  const sessao = { session: s }

  // Contexto VAZIO: herdar a sessão padrão do config (o admin) deixava os
  // cookies dele no arquivo da pessoa — e, com o cookie da sessão Secure no
  // build, o do admin sobrevivia ao lado e era o que o servidor lia.
  const ctx = await request.newContext({
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    storageState: { cookies: [], origins: [] },
  })
  const res = await ctx.post('/api/auth/session', {
    data: { access_token: sessao.session.access_token, refresh_token: sessao.session.refresh_token },
  })
  if (!res.ok()) throw new Error(`/api/auth/session respondeu ${res.status()}`)
  const corpo = await res.json().catch(() => ({})) as { redirectTo?: string }
  fs.mkdirSync(path.dirname(estado), { recursive: true })
  await ctx.storageState({ path: estado })
  await ctx.dispose()
  return { accessToken: sessao.session.access_token, destino: corpo.redirectTo ?? '' }
}

/**
 * Um membro da equipe com o cargo que o teste descrever.
 *
 * `permissoes` é a matriz INTEIRA do cargo: módulo fora da lista fica sem
 * acesso — é assim que se testa a negativa ("financeiro fechado para quem não
 * tem"). `branchId` nulo é abrangência de rede; preenchido, é gente de unidade.
 */
export async function criarMembro(
  marca: string,
  opcoes: {
    permissoes: Permissao[]
    branchId?: string | null
    inboxCaixas?: 'todas' | 'minhas'
    rotulo?: string
    /** Outra rede `[e2e]` (`criarOutraRede`). Sem isto, a rede de teste. */
    tenant?: string
    /**
     * O membro entra no cargo de DONO da rede (o `NETWORK_ADMIN` que toda rede
     * tem), em vez de um cargo novo com `permissoes`. É o que prova um corte
     * que vale "inclusive para o dono" (o plano da rede).
     */
    donoDaRede?: boolean
    /**
     * O membro entra num cargo que a rede JÁ tem, pela chave (`BRANCH_ADMIN`,
     * o "Gerente" modelo…), em vez de um cargo novo — é o que prova a matriz
     * com que o cargo modelo nasce. `permissoes` fica sem uso.
     */
    cargoDaRede?: string
    /**
     * As unidades em que o membro ATENDE (`users.atende_em`, o "Atende" da
     * Equipe — não é permissão: abre só as vistas pessoais, UM5). O plano é
     * do Atendimento em Gerenciar (UM3, 2026-11-23), não de quem atende.
     */
    atendeEm?: string[]
    /**
     * As OUTRAS unidades do membro, além de `branchId` (EQ1a, 2026-11-14:
     * `users.outras_unidades`). Só com `branchId`.
     */
    outrasUnidades?: string[]
    /**
     * O estado do tour do sistema (`users.tour_estado`, 14/12). Padrão
     * `'concluido'`: o membro de teste não vê o cartão de boas-vindas, que só o
     * spec do tour pede (`'nao_visto'`).
     */
    tour?: 'nao_visto' | 'em_andamento' | 'concluido' | 'pulado'
  },
): Promise<MembroDeTeste> {
  const db     = banco()
  const tenant = opcoes.tenant ?? await tenantId()
  const email  = `e2e-membro-${marca}@bellaris.invalid`
  const rotulo = opcoes.rotulo ?? 'Membro'
  const estado = path.join(__dirname, '..', '.auth', `membro-${marca}.json`)
  const branchId = opcoes.branchId ?? null

  let roleId: string | null = null
  let cargoProprio = false
  let authId: string | null = null
  let userId: string | null = null

  const limpar = async () => {
    // Membro de uma rede de teste que a completa adiou: sai com ela, no fim da
    // rodada (o login também — `apoio/limpeza-adiada.ts`, F25).
    if (redeAdiada(opcoes.tenant)) { fs.rmSync(estado, { force: true }); return }
    // Agendar pelo núcleo grava quem agendou (`created_by_id`, sem cascade): o
    // agendamento prendia o membro, e a rede [e2e] dele ficava no banco.
    if (userId) await db.from('appointments').update({ created_by_id: null }).eq('created_by_id', userId)
    if (userId) await db.from('users').delete().eq('id', userId)
    if (authId) await db.auth.admin.deleteUser(authId)
    if (roleId && cargoProprio) {
      await db.from('role_report_tabs').delete().eq('role_id', roleId)
      await db.from('role_permissions').delete().eq('role_id', roleId)
      await db.from('tenant_roles').delete().eq('id', roleId)
    }
    fs.rmSync(estado, { force: true })
  }

  try {
    if (opcoes.donoDaRede || opcoes.cargoDaRede) {
      const { data: dono, error: erroDono } = await db.from('tenant_roles').select('id')
        .eq('tenant_id', tenant).eq('key', opcoes.cargoDaRede ?? 'NETWORK_ADMIN').single<{ id: string }>()
      if (erroDono || !dono) throw new Error(`achar o cargo de dono da rede: ${erroDono?.message}`)
      roleId = dono.id
    } else {
    const { data: cargo, error: erroCargo } = await db.from('tenant_roles')
      .insert({
        tenant_id: tenant, key: `E2E_${marca}`.toUpperCase(), label: `${PREFIXO} ${rotulo} ${marca}`,
        inbox_caixas: opcoes.inboxCaixas ?? 'todas',
      })
      .select('id').single<{ id: string }>()
    if (erroCargo) throw new Error(`criar o cargo: ${erroCargo.message}`)
    roleId = cargo!.id
    cargoProprio = true
    }

    if (cargoProprio && opcoes.permissoes.length) {
      const { error: erroPerm } = await db.from('role_permissions').insert(comAtendimento(opcoes.permissoes).map(p => ({
        tenant_id: tenant, role_id: roleId, module: p.modulo, level: p.nivel, scope: 'ALL',
      })))
      if (erroPerm) throw new Error(`gravar a matriz do cargo: ${erroPerm.message}`)
    }

    // Com o banco parado, o Auth falha calado ("criar o login: {}"): repete (F45).
    authId = await criarLoginDeTeste(db, email, 'criar o login')

    const { error: erroClaims } = await db.rpc('set_user_claims', {
      p_auth_id: authId, p_tenant_id: tenant, p_branch_id: branchId, p_role_id: roleId,
    })
    if (erroClaims) throw new Error(`gravar as claims: ${erroClaims.message}`)

    const { data: membro, error: erroMembro } = await db.from('users')
      .insert({
        auth_id: authId, tenant_id: tenant, branch_id: branchId,
        name: `${PREFIXO} ${rotulo} ${marca}`, email, role_id: roleId,
        ...(opcoes.atendeEm?.length ? { atende_em: opcoes.atendeEm } : {}),
        ...(opcoes.outrasUnidades?.length ? { outras_unidades: opcoes.outrasUnidades } : {}),
        tour_estado: opcoes.tour ?? 'concluido',
      })
      .select('id').single<{ id: string }>()
    if (erroMembro) throw new Error(`criar o membro: ${erroMembro.message}`)
    userId = membro!.id

    // Sessão por último, com as claims já gravadas — o token nasce com elas.
    const { accessToken, destino } = await abrirSessao(authId!, email, estado)
    return { userId, roleId: roleId!, accessToken, destino, estado, limpar }
  } catch (e) {
    await limpar()
    throw e
  }
}

/**
 * O SDR de sempre: CRM em Gerenciar, de rede. (Era `membroComEscopoProprio`,
 * com o CRM "só os meus" — saiu em 23/11.)
 */
export async function membroDoCrm(
  marca: string,
  opcoes: { inboxCaixas?: 'todas' | 'minhas' } = {},
): Promise<MembroDeTeste> {
  return criarMembro(`sdr${marca}`, {
    rotulo: 'SDR',
    permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }],
    inboxCaixas: opcoes.inboxCaixas,
  })
}

/**
 * Um cliente final com conta no portal, e a sessão dele.
 *
 * Mesmo caminho do cadastro com login (`addClient`): cliente com `auth_id`,
 * conta de fidelidade e `set_client_claims`. O JWT dele traz `client_id` e
 * `role: CLIENT`, sem `tenant_id` (§5).
 */
export async function clienteComSessao(
  marca: string,
  unidade: { id: string; slug: string },
  /** Rede do cliente (uma rede [e2e]); sem ela, a rede de teste padrão. */
  opcoes: { tenant?: string } = {},
): Promise<ClienteDeTeste> {
  const db     = banco()
  const tenant = opcoes.tenant ?? await tenantId()
  const email  = `e2e-cliente-${marca}@bellaris.invalid`
  const estado = path.join(__dirname, '..', '.auth', `cliente-${marca}.json`)

  let authId: string | null = null
  let clientId: string | null = null

  const limpar = async () => {
    // Cliente de uma rede de teste que a completa adiou: sai com ela, no fim.
    if (redeAdiada(opcoes.tenant)) { fs.rmSync(estado, { force: true }); return }
    if (clientId) {
      const falhas = await apagarClientes([clientId])
      for (const f of falhas) console.warn(`[e2e] cliente de teste: não apagou ${f.o_que}: ${f.erro}`)
    }
    if (authId) await db.auth.admin.deleteUser(authId)
    fs.rmSync(estado, { force: true })
  }

  try {
    authId = await criarLoginDeTeste(db, email, 'criar o login do cliente')

    const { data: cliente, error: erroCliente } = await db.from('clients')
      .insert({
        tenant_id: tenant, branch_id: unidade.id, name: `${PREFIXO} Cliente portal ${marca}`,
        phone: '5548' + String(Date.now()).slice(-9), email, auth_id: authId, is_active: true,
        // O login leva ao portal da ÚLTIMA unidade usada, não à de cadastro
        // (auditoria das regras, 18/11 — `lib/clientes/unidade-do-portal.ts`):
        // a cliente de teste "já usou" a unidade pedida, e o destino é ela.
        // Sem isto, numa rede com várias, valeria a primeira ativa por nome.
        portal_ultima_unidade: unidade.id,
      })
      .select('id').single<{ id: string }>()
    if (erroCliente) throw new Error(`criar o cliente: ${erroCliente.message}`)
    clientId = cliente!.id

    await db.from('loyalty_accounts').upsert({ client_id: clientId }, { onConflict: 'client_id' })
    const { error: erroClaims } = await db.rpc('set_client_claims', { p_auth_id: authId, p_client_id: clientId })
    if (erroClaims) throw new Error(`gravar as claims do cliente: ${erroClaims.message}`)

    const { accessToken, destino } = await abrirSessao(authId!, email, estado)
    return { clientId, branchId: unidade.id, slug: unidade.slug, accessToken, destino, estado, limpar }
  } catch (e) {
    await limpar()
    throw e
  }
}
export const sessaoPorEmail = abrirSessao
