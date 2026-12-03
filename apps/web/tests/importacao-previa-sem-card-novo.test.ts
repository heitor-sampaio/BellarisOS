import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A10 da 51ª, na PRÉVIA (IM-12: "A prévia diz o que vai acontecer"; IM-06: quem
 * já tem oportunidade aberta no mesmo funil não ganha outra). O resultado já
 * deixou de dizer "a oportunidade entra com…" na linha que não cria card; a
 * prévia seguia dizendo. Duas linhas não criam card:
 * (1) a que repete o telefone de uma linha anterior (o card é o da primeira);
 * (2) a da pessoa que já tem oportunidade aberta no funil escolhido — o
 *     servidor diz quais, pela MESMA conta da importação
 *     (`contatosComOportunidadeAberta`, que o `processar.ts` também usa).
 * A prévia tira os avisos do card dessas linhas e diz no destino, curto.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('as linhas que não criam card, na prévia', () => {
  it('a que repete o telefone (com ou sem o nono dígito) e a da pessoa que já tem card aberto', async () => {
    const { linhasSemCardNovo } = await import('@/lib/importacao/o-que-entra')
    const prontas = [
      { numero: 2, dados: { name: 'Ana', phone: '5588999990001' } },
      { numero: 3, dados: { name: 'Bia', phone: '558899990001' } },
      { numero: 4, dados: { name: 'Carla', phone: '5588999990003' } },
      { numero: 5, dados: { name: 'Dora', email: 'dora@exemplo.invalid' } },
      { numero: 6, dados: { name: 'Dora 2', email: 'DORA@exemplo.invalid' } },
      { numero: 7, dados: { name: 'Eva', phone: '5588999990007' } },
    ]
    const s = linhasSemCardNovo({ destino: 'contatos', prontas, comOportunidadeAberta: new Set([4]) })
    expect(s.get(2)).toBeUndefined()
    expect(s.get(3)).toEqual({ linha: 2 })
    expect(s.get(4)).toEqual({ aberta: true })
    expect(s.get(5)).toBeUndefined()
    expect(s.get(6)).toEqual({ linha: 5 })
    expect(s.get(7)).toBeUndefined()
  })

  it('a linha cujo card vai para uma etapa fechada (ganho, perdido) não segura o card da seguinte', async () => {
    const { linhasSemCardNovo } = await import('@/lib/importacao/o-que-entra')
    const prontas = [
      { numero: 2, dados: { name: 'Ana', phone: '5588999990001', op_etapa: 'ganho' } },
      { numero: 3, dados: { name: 'Ana', phone: '5588999990001' } },
      { numero: 4, dados: { name: 'Ana', phone: '5588999990001' } },
    ]
    const s = linhasSemCardNovo({
      destino: 'contatos', prontas, comOportunidadeAberta: new Set(), etapaDaTela: 'novo', etapasAbertas: new Set(['novo']),
    })
    expect(s.get(2)).toBeUndefined()
    expect(s.get(3)).toBeUndefined()
    expect(s.get(4)).toEqual({ linha: 3 })
  })

  it('o destino diz, curto, por que a linha não cria card — e o "junta com a linha N" já diz', async () => {
    const { destinoDeCadaLinha, linhasSemCardNovo } = await import('@/lib/importacao/o-que-entra')
    const prontas = [
      { numero: 2, dados: { name: 'Ana', phone: '5588999990001' } },
      { numero: 3, dados: { name: 'Bia', phone: '5588999990001' }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
      { numero: 4, dados: { name: 'Carla', phone: '5588999990003' } },
    ]
    const cruzados = [{ numero: 4, nome: 'Carla Souza', como: 'telefone' as const }]
    const semCardNovo = linhasSemCardNovo({ destino: 'clientes', prontas, comOportunidadeAberta: new Set([4]) })
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados, naoCompletar: new Set([3]), semCardNovo })
    expect(d.get(2)).toBe('ficha nova')
    expect(d.get(3)).toBe('ficha nova (o mesmo telefone da linha 2) · a oportunidade é a da linha 2')
    expect(d.get(4)).toBe('completa a ficha de Carla Souza (o mesmo telefone) · já tem oportunidade aberta neste funil')
    const c = destinoDeCadaLinha({ destino: 'contatos', prontas, cruzados, naoCompletar: new Set(), semCardNovo })
    expect(c.get(3)).toBe('junta com a linha 2 (o mesmo telefone)')
  })

  it('os avisos do card saem da linha que não cria card; os outros ficam', async () => {
    const { avisosDaLinhaNaPrevia } = await import('@/lib/importacao/o-que-entra')
    const l = { numero: 3, avisos: ['CPF inválido ("1"): importada sem o CPF.'], avisosDoCard: ['Valor ilegível ("x"): a oportunidade entra sem o valor.'] }
    expect(avisosDaLinhaNaPrevia(l, new Map([[3, { linha: 2 }]]))).toEqual(['CPF inválido ("1"): importada sem o CPF.'])
    expect(avisosDaLinhaNaPrevia(l, new Map())).toEqual([
      'CPF inválido ("1"): importada sem o CPF.', 'Valor ilegível ("x"): a oportunidade entra sem o valor.',
    ])
    // Sem "criar oportunidade", nenhuma linha cria card.
    expect(avisosDaLinhaNaPrevia(l, new Map(), false)).toEqual(['CPF inválido ("1"): importada sem o CPF.'])
  })

  it('a tela separa os avisos do card, pede ao servidor quem já tem card aberto e usa as duas contas', () => {
    const tela = fonte('components/branch/importador-de-contatos.tsx')
    expect(tela).toMatch(/validarLinha\(destino, mapa, l, refs, \{ avisosDoCard \}\)/)
    // R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)"): vai junto a unidade dos pacotes de antes.
    expect(tela).toMatch(/cruzamentoDaImportacao\(\{ destino, linhas, etapaId: comOportunidade \? etapaId : null, branchId: unidadeDosPacotes \}\)/)
    expect(tela).toMatch(/linhasSemCardNovo\(/)
    expect(tela).toMatch(/etapasAbertas/)
    expect(tela).toMatch(/avisosDaLinhaNaPrevia\(/)
    expect(tela).toMatch(/semCardNovo/)
  })

  it('o resultado e a prévia usam a mesma conta da oportunidade aberta', () => {
    expect(fonte('lib/importacao/processar.ts')).toMatch(/contatosComOportunidadeAberta\(/)
    expect(fonte('actions/importacao.ts')).toMatch(/contatosComOportunidadeAberta\(/)
  })
})

// --- a conta única: quem já tem oportunidade aberta no funil da etapa ---------

type Resp = { data: unknown; error: null }
const pedidos: { tabela: string; ops: { op: string; args: unknown[] }[] }[] = []
let responder: (tabela: string, ops: { op: string; args: unknown[] }[]) => unknown = () => null
function construtor(tabela: string) {
  const p = { tabela, ops: [] as { op: string; args: unknown[] }[] }
  pedidos.push(p)
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'in', 'or', 'order', 'range', 'maybeSingle']) b[op] = (...args: unknown[]) => { p.ops.push({ op, args }); return b }
  b.then = (ok: (r: Resp) => unknown) => Promise.resolve({ data: responder(tabela, p.ops), error: null }).then(ok)
  return b
}
const adminFalso = { from: construtor } as never

beforeEach(() => { pedidos.length = 0 })

describe('contatosComOportunidadeAberta', () => {
  it('as pessoas com oportunidade numa etapa ABERTA do funil da etapa escolhida', async () => {
    const { contatosComOportunidadeAberta } = await import('@/lib/importacao/oportunidade-aberta')
    responder = (tabela, ops) => {
      if (tabela === 'crm_stages' && ops.some(o => o.op === 'maybeSingle')) return { funnel_id: 'f1' }
      if (tabela === 'crm_stages') return [{ id: 'novo', outcome: 'OPEN' }, { id: 'aval', outcome: null }, { id: 'fechado', outcome: 'WON' }]
      if (tabela === 'leads') {
        const etapas = ops.find(o => o.op === 'in' && o.args[0] === 'crm_stage_id')?.args[1] as string[]
        expect(etapas).toEqual(['novo', 'aval'])
        return [{ contato_id: 'c1' }, { contato_id: 'c1' }]
      }
      return null
    }
    expect([...await contatosComOportunidadeAberta(adminFalso, 't', ['c1', 'c2'], 'novo')]).toEqual(['c1'])
    // Sem pessoa, nada se consulta.
    pedidos.length = 0
    expect((await contatosComOportunidadeAberta(adminFalso, 't', [], 'novo')).size).toBe(0)
    expect(pedidos).toHaveLength(0)
  })
})

// --- o servidor da prévia: diz, por linha, quem já tem card aberto -----------

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('@/lib/importacao/processar', () => ({ processarImportacao: vi.fn(), manterImportacoes: vi.fn() }))
let podeOCrm = true
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ({ tenantId: 't', permissions: {} }),
  can: (_c: unknown, modulo: string) => modulo === 'crm' ? podeOCrm : true,
  assertPermission: vi.fn(), assertRecurso: vi.fn(), alcancaUnidade: () => true,
}))
const rpcs: { nome: string; args: Record<string, unknown> }[] = []
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: construtor,
    rpc: (nome: string, args: Record<string, unknown>) => {
      rpcs.push({ nome, args })
      const destino = args.p_destino
      // clientes: a linha 2 completa a ficha f9; a pessoa do CRM das linhas 2 e 3 é c1, a da 4, c2.
      const data = destino === 'clientes'
        ? [{ numero: 2, id: 'f9', nome: 'Ana', como: 'telefone' }]
        : [{ numero: 2, id: 'c1', nome: 'Ana', como: 'telefone' }, { numero: 3, id: 'c1', nome: 'Ana', como: 'telefone' }, { numero: 4, id: 'c2', nome: 'Carla', como: 'telefone' }]
      return Promise.resolve({ data, error: null })
    },
  }),
}))

describe('cruzamentoDaImportacao: as linhas da pessoa que já tem card aberto', () => {
  const ETAPA = '0b8e8a8e-1f5d-4a1e-9c33-2b6f1f2f0a01'
  const linhas = [2, 3, 4].map(n => ({ numero: n, phone: `558899999000${n}`, name: `P${n}` }))
  beforeEach(() => {
    rpcs.length = 0
    podeOCrm = true
    responder = (tabela, ops) => {
      if (tabela === 'crm_stages' && ops.some(o => o.op === 'maybeSingle')) return { funnel_id: 'f1' }
      if (tabela === 'crm_stages') return [{ id: ETAPA, outcome: 'OPEN' }]
      if (tabela === 'leads') return [{ contato_id: 'c1' }]
      return null
    }
  })

  it('clientes: acha a PESSOA do CRM de cada linha (a regra do processar) e diz quais já têm card', async () => {
    const { cruzamentoDaImportacao } = await import('@/actions/importacao')
    const r = await cruzamentoDaImportacao({ destino: 'clientes', linhas, etapaId: ETAPA })
    expect('itens' in r && r.itens.map(i => i.numero)).toEqual([2])
    expect('itens' in r && r.comOportunidadeAberta).toEqual([2, 3])
    expect('itens' in r && r.etapasAbertas).toEqual([ETAPA])
    expect(rpcs.map(x => x.args.p_destino)).toEqual(['clientes', 'contatos'])
  })

  it('sem a etapa (importação sem oportunidade), ou sem o CRM em Gerenciar, não pergunta', async () => {
    const { cruzamentoDaImportacao } = await import('@/actions/importacao')
    const r = await cruzamentoDaImportacao({ destino: 'clientes', linhas, etapaId: null })
    expect('itens' in r && r.comOportunidadeAberta).toEqual([])
    expect(rpcs.map(x => x.args.p_destino)).toEqual(['clientes'])
    podeOCrm = false
    rpcs.length = 0
    const s = await cruzamentoDaImportacao({ destino: 'clientes', linhas, etapaId: ETAPA })
    expect('itens' in s && s.comOportunidadeAberta).toEqual([])
    expect(rpcs.map(x => x.args.p_destino)).toEqual(['clientes'])
  })
})
