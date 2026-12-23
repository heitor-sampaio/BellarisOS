import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * O motor da campanha por WhatsApp quando o banco falha por um instante, e
 * quando a falha da Meta chega antes da conclusão (menores da revisão; o
 * Heitor, 23/12: "tambem ja resolve os pequenos problemas que ficaram").
 */
const estado = vi.hoisted(() => ({ erroNoNumero: false, provider: 'uazapi', concluiu: 0, mandar: [] as unknown[], pausas: [] as string[], rpcs: [] as [string, Record<string, unknown>][], chamadas: 0 }))
const config = { numeroId: 'n1', mensagem: { tipo: 'texto', texto: 'Oi', imagem: null, foraDaJanela: { templateId: 't', imagem: null, valores: {} } }, intervaloMin: 1, intervaloMax: 1, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu' }

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ after: (f: () => unknown) => f() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: (tabela: string) => {
    const resposta = () => tabela === 'whatsapp_numbers' ? (estado.erroNoNumero ? { data: null, error: { message: 'conexão caiu' } } : { data: { id: 'n1', tenant_id: 'r', provider: estado.provider, label: 'N', is_active: true, config: {} }, error: null })
      : tabela === 'campanha_rodadas' ? { data: { id: 'rod', tenant_id: 'r', numero_id: 'n1', config, espera_ate: null, espera_motivo: null, notification_campaigns: { name: 'C' } }, error: null }
      : tabela === 'messages' ? { data: { id: 'm1', campanha_destinatario_id: 'd1', erro_codigo: 131048, erro_texto: 'segurou', provider: 'official' }, error: null }
      : { data: { name: 'Ana' }, error: null }
    const q: unknown = new Proxy({}, { get: (_, k) => k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve(resposta()).then(ok) : () => q })
    return q
  },
  rpc: (nome: string, args: Record<string, unknown>) => {
    estado.rpcs.push([nome, args])
    const data = nome === 'campanha_pegar_numero' ? estado.chamadas++ < 1 : nome === 'campanha_rodada_da_vez' ? 'rod' : nome === 'campanha_proxima' ? { id: 'd1', client_id: 'c1' }
      : nome === 'campanha_classificar' ? [{ client_id: 'c1', telefone: '5548999990000', chave: 'k', motivo: null }] : nome === 'campanha_concluir_envio' ? estado.concluiu
      : nome === 'campanha_falhou_depois' ? { rodada_id: 'rod', viva: true, seguidas: 0 } : null
    return Promise.resolve({ data, error: null })
  },
}) }))
vi.mock('@/lib/campanhas/rodada', () => ({ pausarSozinha: async (_: string, m: string) => { estado.pausas.push(m) }, pausarPorFalhas: async () => { estado.pausas.push('cinco') } }))
vi.mock('@/lib/campanhas/mensagem', () => ({ mandarParaACliente: async () => estado.mandar.shift() }))
vi.mock('@/lib/campanhas/preferencia', () => ({ gravarPreferencia: async () => true, lerPreferencia: async () => null }))
vi.mock('@/lib/inbox/enviar', () => ({ enviarNaConversa: async () => ({ ok: true }) }))
vi.mock('@/lib/channels/factory', () => ({ resolverCanal: async () => null }))
vi.mock('@/lib/redes/bloqueio', () => ({ redeEstaBloqueada: async () => false }))
vi.mock('@estetica-os/nucleo/lib/planos/da-rede', () => ({ redeTemRecurso: async () => true }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDaRede: async () => 'America/Sao_Paulo' }))

const recusada = { situacao: 'FALHOU', efeito: 'pausar', texto: 'O canal não respondeu.', codigo: null, conversaId: null, recusada: true }
const concluidas = () => estado.rpcs.filter(([n]) => n === 'campanha_concluir_envio').map(([, a]) => a.p_situacao)
const rodar = async () => { const { rodarNumero } = await import('@/lib/campanhas/motor'); await rodarNumero('n1') }

beforeEach(() => { Object.assign(estado, { erroNoNumero: false, provider: 'uazapi', concluiu: 0, mandar: [], pausas: [], rpcs: [], chamadas: 0 }); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('o banco falha por um instante', () => {
  it('ao ler o número: a campanha não pausa, e o cron retoma', async () => {
    estado.erroNoNumero = true
    await rodar()
    expect(estado.pausas).toEqual([])
    expect(estado.rpcs.at(-1)![0]).toBe('campanha_soltar_numero')
  })
  it('o limite da Meta não se dá por inexistente: a leitura que falha é erro', async () => {
    estado.erroNoNumero = true
    const { limiteDoNumero } = await import('@/lib/whatsapp/limite')
    await expect(limiteDoNumero('n1')).rejects.toThrow()
  })
  it('a recusada antes de sair tenta mais uma vez; só a segunda recusa pausa', async () => {
    estado.mandar = [recusada, { situacao: 'ENVIADA', conversaId: 'v' }]
    await rodar()
    expect(estado.pausas).toEqual([])
    expect(concluidas()).toEqual(['ENVIADA'])
    estado.chamadas = 0; estado.rpcs = []; estado.mandar = [recusada, recusada]
    await rodar()
    expect(estado.pausas).toEqual(['O canal não respondeu.'])
    expect(concluidas()).toEqual(['FILA'])
  }, 15_000)
})

describe('a falha que chega antes da conclusão', () => {
  it('a do número pausa e devolve a cliente à fila', async () => {
    estado.mandar = [{ situacao: 'ENVIADA', conversaId: 'v' }]; estado.concluiu = 1
    await rodar()
    expect(estado.rpcs.find(([n]) => n === 'campanha_falhou_depois')?.[1]).toMatchObject({ p_destinatario: 'd1', p_situacao: 'FILA', p_na_conclusao: true })
    expect(estado.pausas).toEqual(['segurou'])
  })
})
