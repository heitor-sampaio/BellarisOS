import { describe, it, expect } from 'vitest'
import { etapaDaRede, funilDoCadastro, type FatosDoCadastro } from '@/lib/redes/funil-do-cadastro'

/**
 * O funil do cadastro na aba "Em teste" (o Heitor, 2026-12-24: "faz o funil na
 * aba Em teste"; 23/12: "a maioria deles nao criou rede e eu nao consigo saber
 * onde estamos perdendo eles").
 */
const AGORA = new Date('2026-12-24T15:00:00Z')
const r = (p: Partial<FatosDoCadastro> = {}): FatosDoCadastro => ({
  entrou_em: '2026-12-20T15:00:00Z', rede_em: null, unidade_em: null, cliente_em: null, agendamento_em: null,
  pagou_em: null, situacao: 'trial', pelo_sistema: false, ...p,
})

describe('a etapa em que a rede parou', () => {
  it('é a última cumprida, e conta há quanto tempo', () => {
    expect(etapaDaRede(r(), AGORA)).toMatchObject({ chave: 'cadastro', texto: 'Só se cadastrou', ha: 'há 4 dias' })
    expect(etapaDaRede(r({ rede_em: '2026-12-23T15:00:00Z' }), AGORA)).toMatchObject({ chave: 'rede', ha: 'ontem' })
    expect(etapaDaRede(r({ rede_em: '2026-12-21T15:00:00Z', unidade_em: '2026-12-24T14:00:00Z' }), AGORA))
      .toMatchObject({ chave: 'unidade', ha: 'hoje' })
  })
  it('em atraso sem nunca ter pago é o teste que acabou, não uma assinatura (31/12/2026)', () => {
    expect(etapaDaRede(r({ situacao: 'past_due' }), AGORA).chave).toBe('cadastro')
    expect(etapaDaRede(r({ situacao: 'past_due', pagou_em: '2026-12-22T15:00:00Z' }), AGORA).chave).toBe('assinou')
  })
  it('uma etapa pulada não segura a seguinte', () => {
    expect(etapaDaRede(r({ unidade_em: '2026-12-21T15:00:00Z', agendamento_em: '2026-12-22T15:00:00Z' }), AGORA).chave).toBe('agendamento')
  })
  it('assinou: pagou, ou a plataforma já a tem como assinante', () => {
    expect(etapaDaRede(r({ pagou_em: '2026-12-22T15:00:00Z' }), AGORA)).toMatchObject({ chave: 'assinou', ha: 'há 2 dias' })
    expect(etapaDaRede(r({ situacao: 'active' }), AGORA)).toMatchObject({ chave: 'assinou', ha: null })
    expect(etapaDaRede(r({ situacao: 'canceled' }), AGORA).chave).toBe('cadastro')
  })
})

describe('o funil', () => {
  const redes = [
    r(), r(), r(), // três só se cadastraram
    r({ rede_em: '2026-12-21T15:00:00Z' }),
    r({ unidade_em: '2026-12-21T15:00:00Z' }), // chegou à unidade: passou também pelos dados da rede
    r({ pagou_em: '2026-12-22T15:00:00Z', unidade_em: '2026-12-21T15:00:00Z' }),
  ]
  it('cada etapa conta quem chegou nela, e quantos pararam antes da seguinte', () => {
    const f = funilDoCadastro(redes, 4, AGORA)
    expect(f.map(e => [e.chave, e.chegaram, e.pararam])).toEqual([
      ['abriu', 10, 4], ['cadastro', 6, 3], ['rede', 3, 1], ['unidade', 2, 1],
      ['cliente', 1, 0], ['agendamento', 1, 0], ['assinou', 1, 0],
    ])
    expect(f[0]!.parte).toBe(1)
    expect(f[1]!.parte).toBeCloseTo(0.6)
  })
  it('a etapa que mais perde gente é a única marcada', () => {
    expect(funilDoCadastro(redes, 4, AGORA).filter(e => e.maiorPerda).map(e => e.chave)).toEqual(['abriu'])
    expect(funilDoCadastro(redes, 0, AGORA).filter(e => e.maiorPerda).map(e => e.chave)).toEqual(['cadastro'])
  })
  it('quem já agenda está usando o teste: aparece como quem ainda não assinou, e nunca é a maior perda', () => {
    const usando = r({ unidade_em: '2026-12-21T15:00:00Z', agendamento_em: '2026-12-22T15:00:00Z' })
    const f = funilDoCadastro([usando, usando, usando, r()], 0, AGORA)
    expect(f.find(e => e.chave === 'agendamento')).toMatchObject({ pararam: 3, maiorPerda: false, textoDosQuePararam: '3 ainda não assinaram' })
    expect(f.find(e => e.chave === 'cadastro')).toMatchObject({ maiorPerda: true, textoDosQuePararam: '1 parou aqui' })
    expect(f.find(e => e.chave === 'assinou')!.textoDosQuePararam).toBeNull()
  })
  it('só os cadastros dos últimos 30 dias, e não a rede criada pelo "Nova rede"', () => {
    const f = funilDoCadastro([r({ entrou_em: '2026-11-20T15:00:00Z' }), r({ pelo_sistema: true }), r()], 0, AGORA)
    expect(f.find(e => e.chave === 'cadastro')!.chegaram).toBe(1)
  })
  it('sem cadastro nenhum, tudo zero e nenhuma marcada', () => {
    const f = funilDoCadastro([], 0, AGORA)
    expect(f.every(e => e.chegaram === 0 && e.parte === 0 && !e.maiorPerda)).toBe(true)
  })
})
