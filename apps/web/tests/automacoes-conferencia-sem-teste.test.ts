import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MODELOS_DE_AUTOMACAO } from '@/lib/automacoes/modelos'
import { estaNaHora, filtrosDaBusca } from '@/lib/automacoes/tempo'
import { podeAtivar } from '@/lib/automacoes/validar'
import { NODES } from '@estetica-os/types'

/**
 * Conferência das regras sem teste (17/12): os modelos e a montagem do fluxo.
 * MO-06 (a descrição do lembrete), MO-07 (a reativação mensal repete a quem
 * segue sumida, com o corte de 60 dias), AX-01 (sem canal, a mensagem não
 * liga) e AX-07 (qual oportunidade o fluxo usa).
 */

type Linha = Record<string, unknown>
const banco: Record<string, Linha[]> = {}

/** Lê o campo, também o pontilhado do embed (`crm_stages.outcome`). */
function campo(l: Linha, caminho: string): unknown {
  return caminho.split('.').reduce<unknown>((v, k) => (v as Linha | null | undefined)?.[k], l)
}

function construtor(tabela: string) {
  const filtros: [string, unknown][] = []
  let ordem: { coluna: string; asc: boolean } | null = null
  let limite: number | null = null
  let uma = false
  const b: Record<string, unknown> = {}
  b.select = () => b
  b.eq = (c: string, v: unknown) => { filtros.push([c, v]); return b }
  b.order = (c: string, o?: { ascending?: boolean }) => { ordem = { coluna: c, asc: o?.ascending !== false }; return b }
  b.limit = (n: number) => { limite = n; return b }
  b.maybeSingle = () => { uma = true; return b }
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    let casam = (banco[tabela] ?? []).filter(l => filtros.every(([c, v]) => campo(l, c) === v))
    if (ordem) {
      const { coluna, asc } = ordem
      casam = [...casam].sort((a, z) => String(a[coluna]).localeCompare(String(z[coluna])) * (asc ? 1 : -1))
    }
    if (limite !== null) casam = casam.slice(0, limite)
    return Promise.resolve({ data: uma ? (casam[0] ?? null) : casam, error: null }).then(ok, falhou)
  }
  return b
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor }) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo', fusoDaRede: async () => 'America/Sao_Paulo',
}))

const modelo = (chave: string) => MODELOS_DE_AUTOMACAO.find(m => m.chave === chave)!

describe('MO-06: a descrição do lembrete', () => {
  it('MO-06: a descrição do modelo diz "se ele não tiver sido cancelado"', () => {
    expect(modelo('lembrete-antes-do-agendamento').descricao).toContain('se ele não tiver sido cancelado')
  })
})

describe('MO-07: a reativação de quem sumiu', () => {
  const grafo = modelo('reativacao').grafo()
  const relogio = grafo.nos.find(n => n.tipo === NODES.GATILHO_AGENDA)!.config as Parameters<typeof estaNaHora>[0]
  const busca = grafo.nos.find(n => n.tipo === NODES.BUSCAR_CLIENTES)!.config as Parameters<typeof filtrosDaBusca>[0]
  const FUSO = 'America/Sao_Paulo'

  it('MO-07: o modelo roda todo mês, no dia 1 às 09:00, e busca quem está sem atendimento há 60 dias', () => {
    expect(relogio).toMatchObject({ frequencia: 'mensal', diaDoMes: 1, hora: '09:00' })
    expect(busca).toMatchObject({ semRetornoHaDias: 60 })
  })

  it('MO-07: tendo rodado no dia 1 do mês anterior, no dia 1 deste mês às 09:10 está na hora de novo', () => {
    const rodouEmNovembro = '2026-11-01T12:05:00.000Z' // 01/11, 09:05 em Brasília
    expect(estaNaHora(relogio, rodouEmNovembro, new Date('2026-12-01T12:10:00.000Z'), FUSO)).toBe(true)
    // Controle: no mesmo dia em que já rodou, não repete; e fora do dia 1, não roda.
    expect(estaNaHora(relogio, '2026-12-01T12:05:00.000Z', new Date('2026-12-01T12:10:00.000Z'), FUSO)).toBe(false)
    expect(estaNaHora(relogio, rodouEmNovembro, new Date('2026-12-02T12:10:00.000Z'), FUSO)).toBe(false)
  })

  it('MO-07: semRetornoHaDias 60 vira o corte de 60 dias (sem retorno desde e cliente desde antes)', () => {
    const agora = new Date('2026-12-01T12:10:00.000Z')
    const corte = new Date(agora.getTime() - 60 * 24 * 3600 * 1000).toISOString()
    const f = filtrosDaBusca(busca, FUSO, agora)
    expect(f.sem_retorno_desde).toBe(corte)
    expect(f.cliente_desde_antes).toBe(corte)
  })

  it('MO-07: a descrição avisa que quem continuar sumida recebe de novo no mês seguinte', () => {
    expect(modelo('reativacao').descricao).toContain('Quem continuar sem voltar recebe de novo no mês seguinte.')
  })
})

describe('AX-01: o "Mandar mensagem" sem canal', () => {
  it('AX-01: sem canal, não liga', () => {
    const comCanal = modelo('reativacao').grafo()
    expect(podeAtivar(comCanal), 'controle: o modelo com canal liga').toBe(true)

    const semCanal = modelo('reativacao').grafo()
    const msg = semCanal.nos.find(n => n.tipo === NODES.ACAO_MENSAGEM)!
    delete (msg.config as Record<string, unknown>).canal
    expect(podeAtivar(semCanal)).toBe(false)
  })
})

describe('AX-07: a oportunidade do fluxo', () => {
  const lead = (id: string, outcome: string, created_at: string, extra: Linha = {}) => ({
    id, tenant_id: 't1', name: id, phone: null, email: null, source: null, owner_id: null, crm_stage_id: 's',
    client_id: null, contato_id: null, value: null, crm_stages: { name: outcome, outcome }, created_at, ...extra,
  })
  const deConversa = {
    id: 'ev', nome: 'conversa.mensagem_recebida', entidade: 'conversa', entidadeId: 'cv1',
    dados: { conversaId: 'cv1' }, atorNome: null, atorTipo: 'sistema', origem: 'webhook',
    ocorridoEm: '2026-12-01T12:00:00.000Z', branchId: null,
  }

  beforeEach(() => { for (const k of Object.keys(banco)) delete banco[k] })

  it('AX-07: no fato de conversa, é a oportunidade ligada à conversa', async () => {
    banco.conversations = [{ id: 'cv1', tenant_id: 't1', lead_id: 'L-da-conversa', contato_id: 'p1' }]
    banco.leads = [
      lead('L-da-conversa', 'OPEN', '2026-10-01T00:00:00Z', { contato_id: 'p1' }),
      lead('L-aberta-mais-nova', 'OPEN', '2026-11-30T00:00:00Z', { contato_id: 'p1' }),
    ]
    const { hidratar } = await import('@/lib/automacoes/contexto')
    const ctx: Linha = {}
    await hidratar(ctx, deConversa, 't1', 'lead')
    expect((ctx.lead as Linha).id).toBe('L-da-conversa')
  })

  it('AX-07: na conversa sem oportunidade, é a ABERTA mais recente da pessoa', async () => {
    banco.conversations = [{ id: 'cv1', tenant_id: 't1', lead_id: null, contato_id: 'p1' }]
    banco.leads = [
      lead('L-aberta-velha', 'OPEN', '2026-09-01T00:00:00Z', { contato_id: 'p1' }),
      lead('L-aberta-nova', 'OPEN', '2026-11-01T00:00:00Z', { contato_id: 'p1' }),
      lead('L-ganha', 'WON', '2026-11-20T00:00:00Z', { contato_id: 'p1' }),
      lead('L-de-outra-pessoa', 'OPEN', '2026-11-25T00:00:00Z', { contato_id: 'p2' }),
    ]
    const { hidratar } = await import('@/lib/automacoes/contexto')
    const ctx: Linha = {}
    await hidratar(ctx, deConversa, 't1', 'lead')
    expect((ctx.lead as Linha).id).toBe('L-aberta-nova')
  })

  it('AX-07: no fato de cliente sem oportunidade nem conversa, é a ABERTA mais recente (a ganha mais nova não entra)', async () => {
    banco.leads = [
      lead('L-aberta', 'OPEN', '2026-09-01T00:00:00Z', { client_id: 'cl1' }),
      lead('L-ganha', 'WON', '2026-11-20T00:00:00Z', { client_id: 'cl1' }),
    ]
    const { hidratar } = await import('@/lib/automacoes/contexto')
    const ctx: Linha = {}
    await hidratar(ctx, {
      id: 'ev', nome: 'cliente.atualizado', entidade: 'cliente', entidadeId: 'cl1', dados: { clienteId: 'cl1' },
      atorNome: null, atorTipo: 'membro', origem: 'app', ocorridoEm: '2026-12-01T12:00:00.000Z', branchId: null,
    }, 't1', 'lead')
    expect((ctx.lead as Linha).id).toBe('L-aberta')
  })
})
