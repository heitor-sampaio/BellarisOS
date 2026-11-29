import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D4 da 48ª simulação (crm-inbox:OP-01, "a linha do tempo (inclusive o que a
 * cliente ligada fez)"). No Estúdio Bergamota, o card das A01–A05 só contava
 * o que se fez NO card (criado, etapa, responsável, agendamento criado,
 * cadastrado): a compra, o check-in, o atendimento e a falta da cliente ligada
 * não apareciam. `getLeadEvents` lia só `lead_events`.
 *
 * Agora a linha do tempo do card junta o que a cliente ligada fez desde que a
 * oportunidade nasceu (`crm_fatos_da_cliente`, lido pelo servidor): o check-in,
 * o atendimento, a falta e o cancelamento do agendamento, a compra (o pacote
 * vendido — não o de fora —, o pré-pago, o plano no primeiro recebimento) e a
 * compra cancelada. Decisão do Claude, 29/11: o que é da agenda aparece a quem
 * tem a Agenda ou os Clientes em Ver (é o que a agenda e o Histórico da ficha
 * já mostram); a compra, a quem vê o card (o card já diz "Comprou X" e o
 * vendido a quem tem o CRM, OP-29/OP-30).
 */

const WEB = join(__dirname, '..')
const fonte = (rel: string) => readFileSync(join(WEB, rel), 'utf8')
const pasta = join(WEB, '..', '..', 'supabase', 'migrations')
const migrations = readdirSync(pasta).filter(n => n.endsWith('.sql')).sort().map(n => readFileSync(join(pasta, n), 'utf8'))

const linhas = [
  { id: 'a1:check-in', tipo: 'CHECK_IN', em: '2026-11-29T13:00:00Z', o_que: 'Limpeza de pele', quem: null, valor: null },
  { id: 'a1:atendida', tipo: 'ATENDIDA', em: '2026-11-29T14:00:00Z', o_que: 'Limpeza de pele', quem: 'Ana', valor: null },
  { id: 'a2:faltou', tipo: 'FALTOU', em: '2026-11-28T13:00:00Z', o_que: 'Peeling', quem: null, valor: null },
  { id: 'p1:comprou', tipo: 'COMPROU', em: '2026-11-29T15:00:00Z', o_que: 'Pacote 3 limpezas', quem: null, valor: '480.00' },
  { id: 'p1:cancelou', tipo: 'CANCELOU_COMPRA', em: '2026-11-29T16:00:00Z', o_que: 'Pacote 3 limpezas', quem: null, valor: 480 },
]

describe('D4: o que a cliente fez entra na linha do tempo do card [OP-01]', () => {
  it('cada fato vira uma linha, com o texto da ficha e o valor', async () => {
    const { fatosDaClienteNaLinhaDoTempo } = await import('@/lib/crm/fatos-da-cliente')
    const ev = fatosDaClienteNaLinhaDoTempo(linhas, { veAgenda: true })
    const por = (id: string) => ev.find(e => e.id === `cliente:${id}`)!
    expect(por('a1:check-in').fato).toEqual({ tipo: 'CHECK_IN', titulo: 'Check-in: Limpeza de pele', detalhe: null })
    expect(por('a1:atendida').fato).toEqual({ tipo: 'ATENDIDA', titulo: 'Atendimento: Limpeza de pele', detalhe: 'com Ana' })
    expect(por('a2:faltou').fato?.titulo).toBe('Não compareceu: Peeling')
    expect(por('p1:comprou').fato).toEqual({ tipo: 'COMPROU', titulo: 'Comprou Pacote 3 limpezas', detalhe: 'R$ 480,00' })
    expect(por('p1:cancelou').fato).toEqual({ tipo: 'CANCELOU_COMPRA', titulo: 'Compra cancelada: Pacote 3 limpezas', detalhe: 'R$ 480,00 cancelado' })
    expect(por('a1:check-in')).toMatchObject({ type: 'CLIENTE', created_at: '2026-11-29T13:00:00Z', actor_name: null })
  })

  it('sem a Agenda e sem os Clientes, só a compra', async () => {
    const { fatosDaClienteNaLinhaDoTempo } = await import('@/lib/crm/fatos-da-cliente')
    const ev = fatosDaClienteNaLinhaDoTempo(linhas, { veAgenda: false })
    expect(ev.map(e => e.fato?.tipo).sort()).toEqual(['CANCELOU_COMPRA', 'COMPROU'])
  })

  it('junta com a linha do tempo do card, do mais recente ao mais antigo', async () => {
    const { fatosDaClienteNaLinhaDoTempo, juntarNaLinhaDoTempo } = await import('@/lib/crm/fatos-da-cliente')
    const doCard = [{ id: 'e1', type: 'CREATED' as const, from_stage_name: null, to_stage_name: 'Novo', from_funnel_name: null, to_funnel_name: 'Vendas', actor_name: 'Jussara', changes: null, created_at: '2026-11-28T10:00:00Z' }]
    const juntos = juntarNaLinhaDoTempo(doCard, fatosDaClienteNaLinhaDoTempo(linhas, { veAgenda: true }))
    expect(juntos.map(e => e.id)).toEqual(['cliente:p1:cancelou', 'cliente:p1:comprou', 'cliente:a1:atendida', 'cliente:a1:check-in', 'cliente:a2:faltou', 'e1'])
  })

  it('getLeadEvents lê os fatos pelo servidor, desde que a oportunidade nasceu, com a régua da agenda', () => {
    const a = fonte('actions/lead-events.ts')
    const corpo = a.slice(a.indexOf('export async function getLeadEvents('), a.indexOf('export async function getClientEvents('))
    expect(corpo).toMatch(/rpc\('crm_fatos_da_cliente'/)
    expect(corpo).toMatch(/p_desde:\s*lead\.created_at/)
    expect(corpo).toMatch(/veAgenda:\s*can\(ctx, 'agenda', 'VIEW'\) \|\| can\(ctx, 'clients', 'VIEW'\)/)
    expect(corpo).toContain('juntarNaLinhaDoTempo(')
  })

  it('a função do banco: só service_role, a ficha da rede, o pacote de fora fora', () => {
    const sql = migrations.filter(m => /function\s+public\.crm_fatos_da_cliente\s*\(/i.test(m)).at(-1) ?? ''
    expect(sql).not.toBe('')
    expect(sql).toMatch(/x\.tenant_id = p_tenant and x\.id = p_cliente/)
    expect(sql).toMatch(/not cp\.de_fora/)
    expect(sql).toMatch(/revoke execute on function public\.crm_fatos_da_cliente\(uuid, uuid, timestamptz\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.crm_fatos_da_cliente\(uuid, uuid, timestamptz\) to service_role/)
    expect(sql).toMatch(/notify pgrst, 'reload schema'/)
  })

  it('a tela mostra o fato, e o "sem movimento há" conta só o que se fez no card', () => {
    const t = fonte('components/branch/lead-timeline.tsx')
    expect(t).toContain('data-fato-da-cliente')
    expect(t).toMatch(/const paradoDesde = eventos\?\.find\(e => !e\.fato\)\?\.created_at \?\? null/)
  })
})
