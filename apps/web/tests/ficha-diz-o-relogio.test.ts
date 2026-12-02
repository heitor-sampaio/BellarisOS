import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { relogioDaLinhaDoTempo } from '@/lib/clientes/hora-na-ficha'

/**
 * A1 da 61ª simulação (indicadores FU-04: "Quando a unidade não está no horário
 * de Brasília, a tela diz qual é o relógio"; "Vale em toda tela que mostra
 * hora"). Na rede de Manaus, a ficha mostrava a hora sem dizer o relógio: a
 * "Linha do tempo" ("Hoje, 07:12"), os agendamentos da Visão geral e a aba
 * Documentos ("atendimento de 02/12 às 07:00", "Pedido no portal em … às …").
 * O mesmo rótulo curto das outras telas (`NotaDoFuso`, que cala em Brasília),
 * junto da hora; o evento de outra unidade diz o relógio dela, como os
 * agendamentos da ficha (`quandoNaFicha`). Decisão do Claude, 02/12 (61ª),
 * pela FU-04.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/unidade/clients/c1' }))
vi.mock('@/actions/documentos', () => ({}))
vi.mock('@/components/shared/definir-pagamento', () => ({ DefinirPagamento: () => null }))

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const texto = (html: string) => html.replace(/<[^>]+>/g, '')

const item = {
  id: 'd1', titulo: 'Termo do peeling', tipo: 'TERMO' as const, status: 'PENDENTE' as const, exigencia: 'BLOQUEIA' as const,
  faltando: [], procedimento: 'Peeling', criadoEm: '2026-12-02T10:00:00Z', assinadoEm: null,
  canal: null, codigo: null, motivo: null,
  // 11:00 UTC = 07:00 em Manaus (UTC−4) = 08:00 em Brasília.
  agendamentoEm: '2026-12-02T11:00:00Z',
  pedidoNoPortalEm: '2026-12-02T10:30:00Z',
  linkAte: '2026-12-09T10:30:00Z',
}

async function termos(fuso: string | null) {
  const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
  const { FusoProvider } = await import('@/components/shared/fuso')
  const lista = createElement(TermosDoCliente, { itens: [item], slug: 'unidade' })
  return texto(renderToStaticMarkup(fuso ? createElement(FusoProvider, { fuso } as Parameters<typeof FusoProvider>[0], lista) : lista))
}

describe('A1 da 61ª: a ficha diz o relógio fora de Brasília', () => {
  it('aba Documentos: o atendimento, o pedido no portal e o link dizem "Horário de Manaus"', async () => {
    const t = await termos('America/Manaus')
    expect(t).toContain('atendimento de 02/12/2026 às 07:00 · Horário de Manaus')
    expect(t).toContain('Pedido no portal em 02/12/2026 às 06:30 · Horário de Manaus')
    expect(t).toContain('vale até 09/12/2026 às 06:30 · Horário de Manaus')
  })
  it('aba Documentos: em Brasília, nada a mais', async () => {
    const t = await termos(null)
    expect(t).toContain('atendimento de 02/12/2026 às 08:00')
    expect(t).not.toContain('Horário de')
  })
  it('o link acabado de gerar também diz o relógio', () => {
    const f = fonte('components/shared/termos-do-cliente.tsx')
    expect(f).toMatch(/Link de uso único, vale até \{formatDate\(link\.dados\.expiraEm, fuso\)\} às \{formatTime\(link\.dados\.expiraEm, fuso\)\}<NotaDoFuso prefixo=" · " \/>\./)
  })
  it('Linha do tempo, Próximos agendamentos e Em aberto de dias anteriores: o rótulo no cabeçalho', () => {
    const f = fonte('components/branch/client-profile.tsx')
    const cabecalho = (de: string) => f.slice(f.indexOf(de), f.indexOf(de) + 400)
    expect(cabecalho('Linha do tempo')).toMatch(/<NotaDoFuso prefixo=" · " \/>/)
    expect(cabecalho('>Próximos agendamentos<')).toMatch(/<NotaDoFuso prefixo=" · " \/>/)
    expect(cabecalho('>Em aberto de dias anteriores<')).toMatch(/<NotaDoFuso prefixo=" · " \/>/)
  })
  it('Linha do tempo: o evento de outra unidade, com a hora à mostra, diz o relógio dela', () => {
    const agora = new Date()
    expect(relogioDaLinhaDoTempo(agora.toISOString(), 'America/Cuiaba', 'America/Sao_Paulo', agora)).toBe('horário de Cuiabá')
    // No relógio da tela, o cabeçalho já diz: nada na linha.
    expect(relogioDaLinhaDoTempo(agora.toISOString(), 'America/Manaus', 'America/Manaus', agora)).toBeNull()
    expect(relogioDaLinhaDoTempo(agora.toISOString(), null, 'America/Manaus', agora)).toBeNull()
    // Sem a hora (só o dia), sem o relógio.
    expect(relogioDaLinhaDoTempo('2026-01-10T15:00:00Z', 'America/Cuiaba', 'America/Sao_Paulo', agora)).toBeNull()
    const f = fonte('components/branch/client-profile.tsx')
    expect(f).toMatch(/relogioDaLinhaDoTempo\(ev\.date, ev\.fuso, fuso\)/)
  })
})
