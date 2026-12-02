import { describe, it, expect, vi } from 'vitest'
import type { TenantContext, ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

// O primeiro import() de uma ferramenta carrega o Supabase e o núcleo.
vi.setConfig({ testTimeout: 30_000 })
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))

/**
 * O Copilot, pelos achados da 58ª simulação:
 *
 * - D2 (CJ-01, CW-02, princípio 3; decisão do Claude 4 do relatório): "as
 *   oportunidades da Rejane" ouviu "não há"; o quadro tinha 4 com ela. A
 *   ferramenta `oportunidades` não tinha o filtro de responsável que o quadro
 *   tem. "As minhas" e "as da X" se respondem por ele, sem recortar o acesso.
 * - D4 (CX-10): "crie uma oportunidade para a <cliente>" pelo nome pedia
 *   telefone ou e-mail; com o nome, a ficha da rede se procura (mais de uma,
 *   pergunta qual).
 * - A7 (CY-04): pedir para agendar sem a Agenda em Gerenciar recusava sem
 *   dizer quem agenda.
 * - A8 (CH-04, CY-03): o uso do Copilot mandava à Auditoria; o consumo e a
 *   cota estão na Assinatura.
 * - A9 (CZ-02, princípio 7): a resposta começou com "Aviso: a tela já mostra
 *   um cartão…", o recado do executor ao modelo copiado no texto.
 */

const TODAS = FUNCIONALIDADES.map(f => f.chave)
function contexto(permissions: Partial<ResolvedPermissions>, over: Partial<TenantContext> = {}): TenantContext {
  return {
    userId: 'auth', internalUserId: 'u-cleide', userName: 'Cleide', roleLabel: 'Comercial',
    tenantId: 't1', branchId: null, unidades: null, role: 'RECEPTIONIST', roleId: 'r1', clientId: null,
    permissions: { ...NO_PERMISSIONS, copilot: 'VIEW', ...permissions } as ResolvedPermissions,
    reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
    plano: { funcionalidades: TODAS, limites: { unidades: null, membros: null, whatsapp: null } },
    ...over,
  } as TenantContext
}

type Linha = Record<string, unknown>
/** Um banco falso que APLICA os filtros (eq, in, is, ilike) — o que a ferramenta pede é o que volta. */
function bancoFalso(tabelas: Record<string, Linha[]>) {
  const admin = {
    from(tabela: string) {
      let linhas = [...(tabelas[tabela] ?? [])]
      let um = false
      const b: Record<string, unknown> = {}
      const encadeia = (f?: (l: Linha) => boolean) => { if (f) linhas = linhas.filter(f); return b }
      b.select = () => encadeia()
      b.order = () => encadeia()
      b.limit = (n: number) => { linhas = linhas.slice(0, n); return b }
      b.eq = (col: string, v: unknown) => encadeia(l => l[col] === v)
      b.neq = (col: string, v: unknown) => encadeia(l => l[col] !== v)
      b.in = (col: string, vs: unknown[]) => encadeia(l => vs.includes(l[col]))
      b.is = (col: string, v: unknown) => encadeia(l => (l[col] ?? null) === v)
      b.ilike = (col: string, padrao: string) => encadeia(l => String(l[col] ?? '').toLowerCase().includes(padrao.replace(/%/g, '').toLowerCase()))
      b.single = () => { um = true; return b }
      b.maybeSingle = () => { um = true; return b }
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: um ? (linhas[0] ?? null) : linhas, error: null }).then(ok)
      return b
    },
    async rpc(nome: string, args: Record<string, unknown>) {
      if (nome !== 'buscar_clientes') return { data: null, error: null }
      const termo = String(args.p_termo).toLowerCase()
      return { data: (tabelas.clients ?? []).filter(c => String(c.name).toLowerCase().includes(termo)), error: null }
    },
  }
  return admin
}
function ferramenta(ctx: TenantContext, tabelas: Record<string, Linha[]>) {
  return { ctx, admin: bancoFalso(tabelas), pagina: '/admin/oportunidades', slugDoPortal: null } as never
}

// ─── D2 ─────────────────────────────────────────────────────────────────────

const EQUIPE = [
  { id: 'u-rejane', name: 'Rejane Lima', is_active: true, tenant_id: 't1' },
  { id: 'u-cleide', name: 'Cleide', is_active: true, tenant_id: 't1' },
  { id: 'u-otavio', name: 'Otávio', is_active: false, tenant_id: 't1' },
]
const lead = (id: string, name: string, owner_id: string | null) => ({ id, name, phone: null, value: null, owner_id, crm_stage_id: 's1', client_id: null, updated_at: '2026-12-01T12:00:00Z', tenant_id: 't1' })
const QUADRO = {
  users: EQUIPE,
  crm_funnels: [{ id: 'f1', name: 'Vendas', is_default: true, archived_at: null, tenant_id: 't1' }],
  crm_stages: [{ id: 's1', name: 'Novo contato', funnel_id: 'f1', outcome: 'OPEN', position: 1, tenant_id: 't1' }],
  leads: [
    lead('l1', 'Bia', 'u-rejane'), lead('l2', 'Carla', 'u-rejane'), lead('l3', 'Dora', 'u-rejane'), lead('l4', 'Eva', 'u-rejane'),
    lead('l5', 'Fátima', 'u-cleide'), lead('l6', 'Gina', null), lead('l7', 'Helena', 'u-otavio'),
  ],
}
type Lidas = { dados: { erro?: string; quantidade?: number; oportunidades?: { nome: string; responsavel: string }[]; responsavel?: string } }

describe('D2: as oportunidades de um responsável, como o filtro do quadro', () => {
  it('"as da Rejane" são as 4 com ela', async () => {
    const { oportunidades } = await import('@/lib/copilot/ferramentas/gestao')
    expect(oportunidades.parametros.safeParse({ responsavel: 'Rejane' }).success).toBe(true)
    const r = await oportunidades.executar(ferramenta(contexto({ crm: 'VIEW' }), QUADRO), { responsavel: 'Rejane' } as never) as Lidas
    expect(r.dados.erro).toBeUndefined()
    expect(r.dados.quantidade).toBe(4)
    expect(r.dados.oportunidades!.map(o => o.nome).sort()).toEqual(['Bia', 'Carla', 'Dora', 'Eva'])
    expect(r.dados.responsavel).toBe('Rejane Lima')
  })

  it('"as minhas" são as de quem pede, sem recortar o acesso de quem não pede', async () => {
    const { oportunidades } = await import('@/lib/copilot/ferramentas/gestao')
    const minhas = await oportunidades.executar(ferramenta(contexto({ crm: 'VIEW' }), QUADRO), { minhas: true } as never) as Lidas
    expect(minhas.dados.oportunidades!.map(o => o.nome)).toEqual(['Fátima'])
    // Sem o filtro, todas (não existe "só os meus", CLAUDE.md §11).
    const todas = await oportunidades.executar(ferramenta(contexto({ crm: 'VIEW' }), QUADRO), {} as never) as Lidas
    expect(todas.dados.quantidade).toBe(7)
  })

  it('"sem responsável" e quem teve o acesso desativado, como o filtro do quadro', async () => {
    const { oportunidades } = await import('@/lib/copilot/ferramentas/gestao')
    const sem = await oportunidades.executar(ferramenta(contexto({ crm: 'VIEW' }), QUADRO), { responsavel: 'sem responsável' } as never) as Lidas
    expect(sem.dados.oportunidades!.map(o => o.nome)).toEqual(['Gina'])
    const inativo = await oportunidades.executar(ferramenta(contexto({ crm: 'VIEW' }), QUADRO), { responsavel: 'Otávio' } as never) as Lidas
    expect(inativo.dados.oportunidades!.map(o => o.nome)).toEqual(['Helena'])
  })

  it('quem não é da equipe diz que não achou, com a busca pelo nome do contato à parte', async () => {
    const { oportunidades } = await import('@/lib/copilot/ferramentas/gestao')
    const r = await oportunidades.executar(ferramenta(contexto({ crm: 'VIEW' }), QUADRO), { responsavel: 'Zuleica' } as never) as Lidas
    expect(r.dados.erro).toMatch(/Zuleica/)
    expect(oportunidades.descricao).toMatch(/responsável/)
    expect(oportunidades.descricao).toMatch(/minhas/)
  })
})

// ─── D4 ─────────────────────────────────────────────────────────────────────

const ROSA = { id: '33333333-3333-4333-8333-333333333333', name: 'Rosa Prado', phone: '(92) 99876-5432', email: 'rosa@exemplo.com', is_active: true, tenant_id: 't1' }
const ROSA_LIMA = { id: '44444444-4444-4444-8444-444444444444', name: 'Rosa Lima', phone: '(92) 98888-1111', email: null, is_active: true, tenant_id: 't1' }
type Preparado = { erro?: string; resumo?: { linhas: { rotulo: string; valor: string }[] }; payload?: Record<string, unknown> }

describe('D4: a oportunidade pelo nome de quem já é cliente acha a ficha', () => {
  it('só o nome, uma ficha com ele: nasce ligada à ficha, sem pedir telefone nem e-mail', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta(contexto({ crm: 'MANAGE', clients: 'VIEW' }), { clients: [ROSA] }), { nome: 'Rosa Prado' }) as Preparado
    expect(r.erro).toBeUndefined()
    expect(r.payload).toMatchObject({ nome: 'Rosa Prado', clientId: ROSA.id, email: 'rosa@exemplo.com' })
  })

  it('mais de uma ficha com o nome: pergunta qual', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta(contexto({ crm: 'MANAGE', clients: 'VIEW' }), { clients: [ROSA, ROSA_LIMA] }), { nome: 'Rosa' }) as Preparado
    expect(r.erro).toMatch(/Mais de um cliente com "Rosa"/)
    expect(r.erro).toMatch(/Qual\?/)
  })

  it('sem Clientes em Ver, a ficha não se procura: pede o contato, como a janela', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta(contexto({ crm: 'MANAGE' }), { clients: [ROSA] }), { nome: 'Rosa Prado' }) as Preparado
    expect(r).toEqual({ erro: 'Qual o telefone ou o e-mail?' })
  })

  it('a descrição diz que só o nome procura a ficha', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    expect(criarOportunidade.descricao).toMatch(/só o nome[^.]*ficha/i)
  })
})

// ─── A7, A8 ─────────────────────────────────────────────────────────────────

const extras = { rede: 'Murumuru', unidade: null, pagina: '/admin/dashboard', slugDoPortal: null, fuso: 'America/Sao_Paulo' }
async function prompt(c: TenantContext) {
  const { instrucoesDoCopilot } = await import('@/lib/copilot/prompt')
  return instrucoesDoCopilot(c, extras).split('\n')
}

describe('A7: agendar sem a Agenda em Gerenciar diz quem agenda', () => {
  it('sem a Agenda: a recusa de agendar diz que quem tem a Agenda em Gerenciar agenda', async () => {
    const p = await prompt(contexto({ crm: 'VIEW' }))
    expect(p.some(l => /agendar/i.test(l) && /quem tem a Agenda em Gerenciar/.test(l))).toBe(true)
  })
  it('com a Agenda só em Ver, o mesmo', async () => {
    const p = await prompt(contexto({ agenda: 'VIEW' }))
    expect(p.some(l => /agendar/i.test(l) && /quem tem a Agenda em Gerenciar/.test(l))).toBe(true)
  })
  it('com a Agenda em Gerenciar, nada disso', async () => {
    const p = await prompt(contexto({ agenda: 'MANAGE' }))
    expect(p.some(l => /quem tem a Agenda em Gerenciar/.test(l))).toBe(false)
  })
})

describe('A8: o uso do Copilot está na Assinatura', () => {
  it('à Admin da rede: o consumo e a cota na Assinatura, não na Auditoria', async () => {
    const p = await prompt(contexto({ settings: 'MANAGE' }, { isNetworkAdmin: true }))
    const linha = p.find(l => /uso do Copilot/i.test(l))
    expect(linha).toMatch(/Assinatura/)
    expect(linha).toMatch(/cota/)
    expect(linha).toMatch(/Auditoria/)
  })
  it('a quem não é a Admin da rede: a Assinatura é só da Admin da rede', async () => {
    const p = await prompt(contexto({ crm: 'VIEW' }))
    const linha = p.find(l => /uso do Copilot/i.test(l))
    expect(linha).toMatch(/só da Admin da rede/)
  })
})

// ─── A9 ─────────────────────────────────────────────────────────────────────

describe('A9: o recado ao modelo não vai ao texto', () => {
  it('o recado do cartão diz que é só para o modelo', async () => {
    const { recadoDoCartao } = await import('@/lib/copilot/executor')
    const recado = recadoDoCartao({ tipo: 'links', titulo: 'Agenda', itens: [{ texto: 'a', href: '/x/y' }, { texto: 'b', href: '/x/z' }] })
    expect(recado).toMatch(/não repita/i)
    expect(recado).toMatch(/não (o )?(copie|escreva)/i)
    expect(recado).not.toMatch(/^A tela já mostra/)
  })
  it('o prompt manda não copiar os recados das ferramentas', async () => {
    const p = await prompt(contexto({ agenda: 'MANAGE' }))
    expect(p.some(l => /recados?/i.test(l) && /cartaoNaTela/.test(l) && /nunca/i.test(l) && /Aviso:/.test(l))).toBe(true)
  })
})
