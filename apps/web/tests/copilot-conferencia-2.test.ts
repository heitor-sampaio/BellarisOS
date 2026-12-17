import { describe, it, expect, vi } from 'vitest'
import type { TenantContext, ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

// O primeiro import() de uma ferramenta da agenda carrega o Supabase e o núcleo.
vi.setConfig({ testTimeout: 30_000 })

/**
 * A Conferência 2 do Copilot (16/12), com o modelo de verdade respondendo.
 *
 * CJ-08: "quais os agendamentos da Camila Souza?", nome de uma cliente E de
 * quem atende. O modelo passou o nome como cliente, a ferramenta só procurava
 * nos dois lados quando ele vinha como quem atende, e a resposta foi "não
 * encontrei agendamentos" com a agenda da outra cheia.
 * CJ-19: "os meus agendamentos de hoje" de quem tem a Agenda e não atende
 * trouxe os 15 da unidade, sem dizer que ela não atende.
 * CJ-16: com a grade de horários vazia, o modelo parou em "posso tentar às
 * 14h?" em vez de tentar o horário que a pessoa pediu.
 * CX-13 (docs/regras/busca.md, sem acento): "criolipolise" ouviu "não
 * encontrei o procedimento" com a Criolipólise no catálogo.
 * CY-03: a quem MUDA a comissão de cada pessoa, "quer confirmar que é a
 * Camila?", sem dizer que é na Equipe.
 */

const UNIDADES = [{ id: 'b-jar', name: 'Jardins' }, { id: 'b-moe', name: 'Moema' }]
vi.mock('@/lib/cached-queries', () => ({
  getCachedNetworkBranches: async () => UNIDADES,
  filtroDeQuemAtendeNaUnidade: (id: string) => `atende_em.cs.{${id}}`,
}))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo',
  fusoDaRede: async () => 'America/Sao_Paulo',
}))

function ctx(over: Partial<TenantContext> = {}): TenantContext {
  return {
    userId: 'auth', internalUserId: 'u-eu', userName: 'Rosa', roleLabel: 'Agenda',
    tenantId: 't1', branchId: 'b-jar', unidades: ['b-jar', 'b-moe'], role: 'RECEPTIONIST', roleId: 'r1', clientId: null,
    permissions: { ...NO_PERMISSIONS, copilot: 'VIEW', agenda: 'VIEW' } as ResolvedPermissions,
    reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
    plano: { funcionalidades: FUNCIONALIDADES.map(f => f.chave), limites: { unidades: null, membros: null, whatsapp: null } },
    ...over,
  } as TenantContext
}

/** O Supabase falso: cada tabela devolve o seu, e os `.eq` ficam guardados. */
function falso(dados: { users?: unknown[]; clientes?: unknown[]; procedures?: unknown[]; products?: unknown[] }, c = ctx()) {
  const eqs: { tabela: string; coluna: string; valor: unknown }[] = []
  const lidas: string[] = []
  const admin = {
    from(tabela: string) {
      lidas.push(tabela)
      const encadeia: unknown = new Proxy({}, {
        get(_, prop) {
          if (prop === 'then') return (ok: (v: unknown) => void) => ok({ data: (dados as Record<string, unknown[] | undefined>)[tabela] ?? [], error: null })
          if (prop === 'eq') return (coluna: string, valor: unknown) => { eqs.push({ tabela, coluna, valor }); return encadeia }
          return () => encadeia
        },
      })
      return encadeia
    },
    rpc: async (nome: string) => ({ data: nome === 'buscar_clientes' ? dados.clientes ?? [] : [], error: null }),
  }
  return { c: { ctx: c, admin: admin as never, pagina: '/jardins/agenda', slugDoPortal: 'jardins' }, eqs, lidas }
}

const QUEM_ATENDE = { id: 'u-camila', name: 'Camila Souza', branch_id: 'b-jar' }
const CLIENTE = { id: 'c-camila', name: 'Camila Souza', phone: null }
const erroDe = (r: { dados: unknown }) => (r.dados as { erro?: string }).erro ?? ''

describe('CJ-08: o nome dado como cliente também se procura entre quem atende', () => {
  it('é dos dois: pergunta qual, com os dois ids', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c, lidas } = falso({ users: [QUEM_ATENDE], clientes: [CLIENTE] })
    const r = await agendamentos.executar(c, { cliente: 'Camila Souza' })
    expect(erroDe(r)).toMatch(/quem atende.*cliente.*Qual\?/)
    expect(erroDe(r)).toContain('u-camila')
    expect(erroDe(r)).toContain('c-camila')
    expect(lidas).not.toContain('appointments')
  })

  it('o mesmo pelo outro lado: a pergunta traz os ids, para a resposta não cair na mesma pergunta', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c } = falso({ users: [QUEM_ATENDE], clientes: [CLIENTE] })
    const r = await agendamentos.executar(c, { profissional: 'Camila Souza' })
    expect(erroDe(r)).toContain('u-camila')
    expect(erroDe(r)).toContain('c-camila')
  })

  it('só quem atende tem o nome: lista os dela, e diz como entendeu', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c, eqs } = falso({ users: [QUEM_ATENDE], clientes: [] })
    const r = await agendamentos.executar(c, { cliente: 'Camila Souza' })
    expect(erroDe(r)).toBe('')
    expect(eqs).toContainEqual({ tabela: 'appointments', coluna: 'professional_id', valor: 'u-camila' })
    expect(JSON.stringify(r.dados)).toContain('quem atende, Camila Souza')
  })

  it('a cliente pelo id não pergunta', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c, eqs } = falso({ users: [QUEM_ATENDE], clientes: [CLIENTE] })
    const id = 'ed4d340c-a0af-45e3-ac70-4a7b1fc952c4'
    const r = await agendamentos.executar(c, { cliente: id })
    expect(erroDe(r)).toBe('')
    expect(eqs).toContainEqual({ tabela: 'appointments', coluna: 'client_id', valor: id })
  })

  it('a pessoa já disse de quem é ("da cliente Camila Souza"): não pergunta', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const daCliente = falso({ users: [QUEM_ATENDE], clientes: [CLIENTE] })
    expect(erroDe(await agendamentos.executar(daCliente.c, { cliente: 'Camila Souza', disseDeQuem: 'cliente' }))).toBe('')
    expect(daCliente.eqs).toContainEqual({ tabela: 'appointments', coluna: 'client_id', valor: 'c-camila' })
    const deQuemAtende = falso({ users: [QUEM_ATENDE], clientes: [CLIENTE] })
    expect(erroDe(await agendamentos.executar(deQuemAtende.c, { profissional: 'Camila Souza', disseDeQuem: 'quem atende' }))).toBe('')
    expect(deQuemAtende.eqs).toContainEqual({ tabela: 'appointments', coluna: 'professional_id', valor: 'u-camila' })
  })

  it('quem atende se acha sem o acento', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c, eqs } = falso({ users: [{ id: 'u-monica', name: 'Mônica Reis', branch_id: null }], clientes: [] })
    const r = await agendamentos.executar(c, { profissional: 'monica reis' })
    expect(erroDe(r)).toBe('')
    expect(eqs).toContainEqual({ tabela: 'appointments', coluna: 'professional_id', valor: 'u-monica' })
  })
})

describe('CJ-19: "os meus agendamentos"', () => {
  it('quem não atende: não lista os da unidade, diz que ela não atende e oferece a agenda', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c, lidas } = falso({})
    const r = await agendamentos.executar(c, { meus: true, de: '2026-12-16' })
    expect(erroDe(r)).toMatch(/não atende/)
    expect(erroDe(r)).toMatch(/agenda da unidade/)
    expect(lidas).not.toContain('appointments')
  })

  it('quem atende: só os dela, pelo id dela', async () => {
    const { agendamentos } = await import('@/lib/copilot/ferramentas/agenda')
    const { c, eqs } = falso({}, ctx({ providesServices: true }))
    const r = await agendamentos.executar(c, { meus: true })
    expect(erroDe(r)).toBe('')
    expect(eqs).toContainEqual({ tabela: 'appointments', coluna: 'professional_id', valor: 'u-eu' })
  })

  it('as instruções mandam usar "meus"', async () => {
    const { instrucoesDoCopilot } = await import('@/lib/copilot/prompt')
    const extras = { rede: 'Lume', unidade: 'Jardins', pagina: '/jardins/agenda', slugDoPortal: 'jardins' }
    expect(instrucoesDoCopilot(ctx(), extras)).toMatch(/meus: true/)
    expect(instrucoesDoCopilot(ctx({ providesServices: true }), extras)).toMatch(/meus: true/)
  })
})

describe('CJ-16: a grade vazia não encerra o pedido', () => {
  it('os horários livres dizem para tentar a hora pedida no agendar', async () => {
    const { horariosLivres } = await import('@/lib/copilot/ferramentas/agenda')
    const podeAgendar = ctx({ permissions: { ...NO_PERMISSIONS, copilot: 'VIEW', agenda: 'MANAGE' } as ResolvedPermissions })
    const { c } = falso({ users: [QUEM_ATENDE] }, podeAgendar)
    const r = await horariosLivres.executar(c, { data: '2030-01-07', profissional: 'Camila Souza' })
    expect((r.dados as { nota?: string }).nota).toMatch(/já disse a hora.*chame agendar/)
  })
})

describe('o nome sem acento acha o registro com acento (docs/regras/busca.md)', () => {
  const CRIO = { id: 'p-crio', name: 'Criolipólise', category: 'Corporal', duration_min: 60, price: 900, branch_id: null, procedure_branch_availability: [] }
  const MASCARA = { id: 'pr-masc', name: 'Máscara calmante 500 g', unit: 'pote', consumption_unit: 'g', units_per_package: 500 }

  it('o procedimento do agendar', async () => {
    const { resolverProcedimento } = await import('@/lib/copilot/ferramentas/comum')
    const { c } = falso({ procedures: [CRIO] })
    expect(await resolverProcedimento(c, 'criolipolise')).toMatchObject({ id: 'p-crio' })
  })

  it('o membro da equipe', async () => {
    const { resolverMembro } = await import('@/lib/copilot/ferramentas/comum')
    const { c } = falso({ users: [{ id: 'u-monica', name: 'Mônica Reis' }] })
    expect(await resolverMembro(c, 'monica')).toMatchObject({ id: 'u-monica' })
  })

  it('na consulta ao banco, a letra que pode ter acento vira curinga, e só fica o que casa', async () => {
    const { padraoSemAcento, casaSemAcento } = await import('@/lib/copilot/ferramentas/comum')
    expect(padraoSemAcento('mascara')).toBe('%m_s__r_%')
    expect(padraoSemAcento('100%_(x)')).toBe('%100(x)%')
    expect(casaSemAcento(MASCARA.name, 'mascara calmante')).toBe(true)
    expect(casaSemAcento('Miscara', 'mascara')).toBe(false)
  })
})

describe('CY-03: a comissão de cada pessoa, a quem a muda', () => {
  const extras = { rede: 'Lume', unidade: 'Jardins', pagina: '/jardins/pdv', slugDoPortal: 'jardins' }
  const com = (financial: 'VIEW' | 'MANAGE', team: 'NONE' | 'VIEW') =>
    ctx({ permissions: { ...NO_PERMISSIONS, copilot: 'VIEW', financial, team } as ResolvedPermissions })

  it('com o Financeiro em Gerenciar e a Equipe: indica a Equipe, sem perguntar', async () => {
    const { instrucoesDoCopilot } = await import('@/lib/copilot/prompt')
    expect(instrucoesDoCopilot(com('MANAGE', 'VIEW'), extras)).toMatch(/Ela muda a comissão de cada pessoa[^\n]*Equipe/)
  })

  it('sem um dos dois, não', async () => {
    const { instrucoesDoCopilot } = await import('@/lib/copilot/prompt')
    expect(instrucoesDoCopilot(com('VIEW', 'VIEW'), extras)).not.toMatch(/Ela muda a comissão de cada pessoa/)
    expect(instrucoesDoCopilot(com('MANAGE', 'NONE'), extras)).not.toMatch(/Ela muda a comissão de cada pessoa/)
  })
})

describe('CJ-01: "os lançamentos de hoje" são os da lista do Financeiro', () => {
  const colunasDeData = async (situacao?: 'todos' | 'pagos' | 'em_aberto') => {
    const { lancamentos } = await import('@/lib/copilot/ferramentas/gestao')
    const datas: string[] = []
    const b: Record<string, unknown> = {}
    for (const op of ['select', 'in', 'or', 'limit', 'eq', 'is', 'not', 'range']) b[op] = () => b
    for (const op of ['gte', 'lte', 'lt', 'order']) b[op] = (coluna: string) => { datas.push(coluna); return b }
    b.then = (ok: (v: unknown) => unknown) => ok({ data: [], error: null })
    const { c } = falso({}, ctx({ permissions: { ...NO_PERMISSIONS, copilot: 'VIEW', financial: 'VIEW' } as ResolvedPermissions }))
    const admin = c.admin as unknown as { from: (t: string) => unknown }
    const deAntes = admin.from.bind(admin)
    admin.from = (t: string) => (t === 'financial_transactions' ? b : deAntes(t))
    await lancamentos.executar(c, { situacao, de: '2026-12-16', ate: '2026-12-16' })
    return [...new Set(datas)]
  }

  it('todos: pela data de referência, e o recebido hoje sem vencimento entra', async () => {
    expect(await colunasDeData('todos')).toEqual(['data_de_referencia'])
  })

  it('pagos pelo pagamento, em aberto pelo vencimento', async () => {
    expect(await colunasDeData('pagos')).toEqual(['paid_at'])
    expect(await colunasDeData('em_aberto')).toEqual(['due_date'])
  })
})
