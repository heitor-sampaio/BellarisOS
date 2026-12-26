import { describe, expect, it } from 'vitest'
import { centavosDigitados, faltaDe, montarCustos, semOsVaziosDoFim, nomeDoServico, type EntradaDosCustos } from '@/lib/custos/montar'

/** A aba Custos: o total, o que falta e o custo por rede pagante. */
const MES = '2026-12-01'
const entrada = (x: Partial<EntradaDosCustos> = {}): EntradaDosCustos => ({
  meses: [MES, '2026-11-01'], cotacao: 5, agora: new Date('2026-12-26T12:00:00Z'), pagantes: { [MES]: 4, '2026-11-01': 0 },
  railway: { [MES]: { usd: 6, origem: 'ate-agora', fecha: '2026-12-27T14:29:59Z', lidoEm: '2026-12-26T06:00:00Z' } },
  supabase: { porMes: { [MES]: { usd: 30, origem: 'fatura' } } },
  openai: { [MES]: { usd: 4, origem: 'ate-agora' } }, digitados: [], ...x,
})
const digitado = (servico: string, centavos: number, moeda: 'USD' | 'BRL' = 'USD', mes = MES) => ({ id: servico, mes, servico, centavos, moeda })
const doMes = (e: EntradaDosCustos, mes = MES) => montarCustos(e).find(m => m.mes === mes)!

describe('o mês', () => {
  it('soma os serviços e divide pelas redes pagantes', () => {
    expect(doMes(entrada())).toMatchObject({ total: 40, porRede: 10, pagantes: 4, faltando: [] })
  })
  it('o lançado em real entra pela cotação', () => {
    const m = doMes(entrada({ digitados: [digitado('Domínio', 5000, 'BRL')] }))
    expect(m.total).toBe(50)
    expect(m.linhas.at(-1)).toMatchObject({ servico: 'Domínio', usd: 10, centavos: 5000, moeda: 'BRL', origem: 'digitado' })
  })
  it('o digitado vale sobre o automático, com qualquer caixa', () => {
    const m = doMes(entrada({ digitados: [digitado('railway', 900)] }))
    expect(m.linhas.filter(l => l.servico === 'Railway')).toEqual([expect.objectContaining({ usd: 9, origem: 'digitado' })])
    expect(m.total).toBe(43)
  })
  it('falta um serviço: soma o que há e diz qual falta', () => {
    const m = doMes(entrada({ supabase: { porMes: { [MES]: { motivo: 'preço desconhecido' } } } }))
    expect(m).toMatchObject({ total: 10, faltando: ['Supabase'] })
    expect(m.linhas.find(l => l.servico === 'Supabase')).toMatchObject({ usd: null, motivo: 'preço desconhecido' })
  })
  it('a leitura que falhou diz o motivo; sem a chave, também', () => {
    expect(doMes(entrada({ supabase: { erro: 'recusou a chave' } })).linhas.find(l => l.servico === 'Supabase')!.motivo).toBe('recusou a chave')
    expect(doMes(entrada({ supabase: null })).faltando).toEqual(['Supabase'])
  })
  it('sem valor nenhum o total é nulo, nunca zero; sem pagante, sem custo por rede', () => {
    expect(doMes(entrada(), '2026-11-01')).toMatchObject({ total: null, porRede: null, faltando: ['Supabase', 'OpenAI', 'Railway'] })
    expect(doMes(entrada({ digitados: [digitado('Domínio', 100, 'USD', '2026-11-01')] }), '2026-11-01')).toMatchObject({ total: 1, porRede: null })
  })
  it('leitura da Railway com mais de dois dias fica marcada como antiga, só no ciclo aberto', () => {
    const r = (origem: 'ate-agora' | 'fatura', lidoEm: string) => doMes(entrada({ railway: { [MES]: { usd: 6, origem, lidoEm } } })).linhas.find(l => l.servico === 'Railway')!.antiga
    expect(r('ate-agora', '2026-12-26T06:00:00Z')).toBe(false)
    expect(r('ate-agora', '2026-12-23T06:00:00Z')).toBe(true)
    expect(r('fatura', '2026-12-01T06:00:00Z')).toBe(false)
  })
})

describe('o que a tela diz', () => {
  it('o que falta, com o artigo de cada um', () => {
    expect([faltaDe([]), faltaDe(['Railway']), faltaDe(['Supabase', 'OpenAI', 'Railway'])])
      .toEqual([null, 'falta a Railway', 'faltam o Supabase, a OpenAI e a Railway'])
  })
  it('o histórico para no mês mais antigo com valor, e guarda o buraco do meio', () => {
    const m = (mes: string, total: number | null) => ({ mes, total }) as never
    expect(semOsVaziosDoFim([m('d', null), m('n', 1), m('o', null), m('s', 2), m('a', null)]).map((x: { mes: string }) => x.mes)).toEqual(['d', 'n', 'o', 's'])
    expect(semOsVaziosDoFim([m('d', null), m('n', null)])).toHaveLength(1)
  })
})

describe('o que a pessoa digita', () => {
  it('vírgula, ponto de milhar e o ponto decimal copiado da fatura', () => {
    expect(['10,86', '10.86', '1.234,56', 'US$ 7', 'R$ 40,5', '0'].map(centavosDigitados)).toEqual([1086, 1086, 123456, 700, 4050, 0])
  })
  it('recusa negativo, texto, vazio e o que passa do teto', () => {
    for (const v of ['-1', 'abc', '', '1,2,3', '99999999999']) expect(centavosDigitados(v), v).toBeNull()
  })
  it('o nome do serviço: o fixo com o nome dele, o livre aparado', () => {
    expect(['railway', ' SUPABASE ', 'openai', '  Domínio   .com '].map(nomeDoServico)).toEqual(['Railway', 'Supabase', 'OpenAI', 'Domínio .com'])
    expect([nomeDoServico('a'), nomeDoServico('x'.repeat(61))]).toEqual([null, null])
  })
})
