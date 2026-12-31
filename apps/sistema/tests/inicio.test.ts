import { describe, it, expect } from 'vitest'
import type { RedeDaLista } from '@/lib/redes/lista-de-trabalho'
import { gruposDeAtencao, type EntradaDaAtencao } from '@/lib/inicio/atencao'
import { saudeDosCustos, saudeDosEmails, saudeDosWebhooks, saudeDoWhatsapp } from '@/lib/inicio/saude'
import { acessosRecentes, novasNaSemana, resultadoDoMes } from '@/lib/inicio/numeros'

/** O Início como painel (o Heitor, 31/12/2026: "um dashboard de resumo geral do estado do sistema"). */
const agora = new Date('2026-12-31T15:00:00Z')
const rede = (id: string, r: Partial<RedeDaLista> = {}): RedeDaLista => ({
  id, name: `Rede ${id}`, is_active: true, plan_status: 'active', trial_ends_at: null, em_atraso_desde: null, ...r,
})
const atraso = { plan_status: 'past_due', em_atraso_desde: '2026-12-26', trial_ends_at: '2026-12-26T02:59:59Z' }
const suspensa = { ...atraso, plan_status: 'suspended' }
const grupos = (e: Partial<EntradaDaAtencao>) =>
  gruposDeAtencao({ redes: [], contatos: [], parados: [], faturas: [], chamados: [], agora, ...e })
const ver = (e: Partial<EntradaDaAtencao>) => grupos(e).filter(g => g.linhas.length)
  .map(g => [`${g.linhas.length} ${g.titulo}`, g.nota, g.linhas.map(l => [l.nome, l.texto])])

describe('Precisam de atenção, por motivo', () => {
  it('o teste que acabou sem assinar não é atraso: ninguém deve nada', () => {
    expect(ver({ redes: [rede('a', atraso), rede('b', suspensa)] })).toEqual([
      ['2 testes acabaram sem assinar', '1 ainda com acesso', [
        ['Rede a', 'Teste terminou em 25/12/2026'], ['Rede b', 'Teste terminou em 25/12/2026, suspensa'],
      ]],
    ])
  })

  it('com fatura vencida, é cobrança', () => {
    expect(ver({ redes: [rede('a', atraso), rede('b', suspensa)], faturas: [
      { tenant_id: 'a', situacao: 'RECEIVED' }, { tenant_id: 'a', situacao: 'OVERDUE' }, { tenant_id: 'b', situacao: 'OVERDUE' },
    ] })).toEqual([['2 redes com fatura vencida', '1 suspensa', [
      ['Rede a', 'Em atraso desde 26/12/2026'], ['Rede b', 'Suspensa, em atraso desde 26/12/2026'],
    ]]])
  })

  it('em atraso ou suspensa sem fatura vencida nem fim de teste fica num grupo à parte', () => {
    expect(ver({ redes: [rede('a', { plan_status: 'suspended' }), rede('b', atraso)], faturas: [{ tenant_id: 'b', situacao: 'PENDING' }] })
      .map(g => g[0])).toEqual(['2 em atraso ou suspensas'])
  })

  it('a rede com dois motivos está nos dois', () => {
    expect(ver({
      redes: [rede('a', { plan_status: 'trial', trial_ends_at: '2027-01-02T02:59:59Z' })],
      contatos: [{ tenant_id: 'a', proximo_contato: '2026-12-31', created_at: '2026-12-20T12:00:00Z' }],
    })).toEqual([
      ['1 contato para hoje', null, [['Rede a', 'Contato combinado para hoje']]],
      ['1 teste acabando', 'o primeiro termina amanhã', [['Rede a', 'Teste termina amanhã']]],
    ])
  })

  it('o chamado aberto entra, só de rede que conta, o mais antigo antes', () => {
    const chamado = (numero: number, tenant_id: string, last_message_at: string) => ({ id: `c${numero}`, numero, tenant_id, last_message_at })
    const g = grupos({ redes: [rede('a')], chamados: [
      chamado(8, 'a', '2026-12-31T12:00:00Z'), chamado(7, 'a', '2026-12-28T12:00:00Z'), chamado(9, 'interna', '2026-12-01T12:00:00Z'),
    ] }).find(x => x.chave === 'chamado')!
    expect(g.titulo).toBe('chamados esperando resposta')
    // Abre a rede: o Sistema não tem atalho para o suporte (o Heitor, 06/10/2026).
    expect(g.linhas.map(l => [l.id, l.rede, l.texto])).toEqual([['c7', 'a', 'Chamado nº 7, há 3 dias'], ['c8', 'a', 'Chamado nº 8, hoje']])
  })

  it('os cinco de sempre aparecem zerados, no fim; os raros, só quando há', () => {
    expect(grupos({}).map(g => g.chave)).toEqual(['contato', 'teste-acabando', 'teste-acabou', 'fatura', 'chamado'])
    expect(grupos({ redes: [rede('a', { is_active: false })], parados: [] }).map(g => `${g.linhas.length} ${g.titulo}`)).toEqual([
      '1 desligada à mão', '0 contatos para hoje', '0 testes acabando', '0 testes acabaram sem assinar', '0 redes com fatura vencida', '0 chamados esperando resposta',
    ])
  })
})

describe('a saúde do sistema', () => {
  it('e-mails: a falha vence, e desligado não é problema', () => {
    expect(saudeDosEmails({ ligados: true, enviados: 26, falhas: 0 })).toMatchObject({ texto: '26 em 7 dias', tom: 'bom' })
    expect(saudeDosEmails({ ligados: true, enviados: 26, falhas: 1 })).toMatchObject({ texto: '1 falhou em 7 dias', tom: 'perigo' })
    expect(saudeDosEmails({ ligados: false, enviados: 0, falhas: 0 })).toMatchObject({ texto: 'desligados', tom: 'neutro' })
  })
  it('WhatsApp: o pior número manda', () => {
    expect(saudeDoWhatsapp([])).toMatchObject({ texto: 'nenhum conectado', tom: 'neutro' })
    expect(saudeDoWhatsapp(['ok', 'ok'])).toMatchObject({ texto: '2 funcionando', tom: 'bom' })
    expect(saudeDoWhatsapp(['ok', 'atencao'])).toMatchObject({ texto: '1 pede atenção', tom: 'aviso' })
    expect(saudeDoWhatsapp(['ok', 'atencao', 'parado'])).toMatchObject({ texto: '1 parado', tom: 'perigo' })
    expect(saudeDoWhatsapp(['ok', null])).toMatchObject({ texto: '1 sem conferir', tom: 'neutro' })
  })
  it('webhooks', () => {
    expect(saudeDosWebhooks({ ligados: 0, falhas: 0 })).toMatchObject({ texto: 'nenhum ligado', tom: 'neutro' })
    expect(saudeDosWebhooks({ ligados: 1, falhas: 0 })).toMatchObject({ texto: 'sem falha em 7 dias', tom: 'bom' })
    expect(saudeDosWebhooks({ ligados: 1, falhas: 2 })).toMatchObject({ texto: '2 falharam em 7 dias', tom: 'perigo' })
  })
  it('custos: o que falta, a leitura parada e a que não veio', () => {
    const linha = (antiga: boolean) => ({ antiga }) as never
    expect(saudeDosCustos({ faltando: [], linhas: [linha(false)] })).toMatchObject({ texto: 'em dia', tom: 'bom' })
    expect(saudeDosCustos({ faltando: ['Supabase'], linhas: [] })).toMatchObject({ texto: 'falta o Supabase', tom: 'aviso' })
    expect(saudeDosCustos({ faltando: [], linhas: [linha(true)] })).toMatchObject({ texto: 'parada há mais de 2 dias', tom: 'aviso' })
    expect(saudeDosCustos(null)).toMatchObject({ texto: 'não consegui ler', tom: 'perigo' })
  })
})

describe('os números do Início', () => {
  it('acessaram nos últimos 7 dias de calendário, em Brasília', () => {
    expect(acessosRecentes(['2026-12-31T12:00:00Z', '2026-12-25T03:00:00Z', '2026-12-25T02:59:00Z', null], agora)).toBe(2)
  })
  it('novas em 7 dias, na mesma janela', () => {
    expect(novasNaSemana(['2026-12-25T03:00:00Z', '2026-12-25T02:59:00Z'], agora)).toBe(1)
  })
  it('o resultado é o recebido menos os custos em reais; sem custo lido, não há resultado', () => {
    expect(resultadoDoMes(30_000, 20, 5.5)).toEqual({ custos: 11_000, resultado: 19_000 })
    expect(resultadoDoMes(0, 20, 5.5)).toEqual({ custos: 11_000, resultado: -11_000 })
    expect(resultadoDoMes(30_000, null, 5.5)).toEqual({ custos: null, resultado: null })
  })
})
