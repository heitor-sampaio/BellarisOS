import { describe, expect, it } from 'vitest'
import { montarAviso } from '@/lib/infra/aviso'
import { conferirTarefas, haQuantoTempo, saudeDaInfra, situacaoDoServico, type Rodada } from '@/lib/infra/situacao'
import { TAREFAS } from '@/lib/infra/servicos'

/** O monitoramento da infra (o Heitor, 31/12/2026: "status dos serviços, conferidos a cada 5 minutos"). */
const agora = new Date('2026-12-31T15:00:00Z')
const ha = (min: number) => new Date(agora.getTime() - min * 60_000).toISOString()
const rodada = (medidas: Rodada['medidas'] = {}, em = ha(2)): Rodada => ({ em, avisa: true, medidas })
const bom = { ok: true, ms: 300 }
const ruim = { ok: false, ms: 0, erro: 'respondeu 502' }

describe('a situação de um serviço', () => {
  it('funcionando, lento, instável na primeira falha, fora do ar na segunda', () => {
    expect(situacaoDoServico(bom, false)).toEqual({ texto: 'funcionando', tom: 'bom' })
    expect(situacaoDoServico({ ok: true, ms: 3001 }, false)).toEqual({ texto: 'lento', tom: 'aviso' })
    expect(situacaoDoServico(ruim, false)).toEqual({ texto: 'instável', tom: 'aviso' })
    expect(situacaoDoServico(ruim, true)).toEqual({ texto: 'fora do ar', tom: 'perigo' })
    expect(situacaoDoServico(undefined, false)).toEqual({ texto: 'sem conferir', tom: 'neutro' })
  })
})

describe('a infra numa linha', () => {
  it('o pior manda', () => {
    expect(saudeDaInfra(rodada({ app: bom, banco: bom }), [], agora)).toEqual({ texto: 'tudo funcionando', tom: 'bom' })
    expect(saudeDaInfra(rodada({ app: bom, banco: { ok: true, ms: 4000 } }), [], agora)).toEqual({ texto: 'Banco de dados lento', tom: 'aviso' })
    expect(saudeDaInfra(rodada({ app: ruim }), [], agora)).toEqual({ texto: 'App da rede instável', tom: 'aviso' })
    expect(saudeDaInfra(rodada({ app: ruim, banco: { ok: true, ms: 4000 } }), ['app'], agora)).toEqual({ texto: 'App da rede fora do ar', tom: 'perigo' })
    expect(saudeDaInfra(rodada({ app: ruim, banco: ruim }), ['app', 'banco'], agora)).toEqual({ texto: '2 serviços fora do ar', tom: 'perigo' })
  })
  it('a conferência parada é o problema: o último resultado não vale mais', () => {
    expect(saudeDaInfra(rodada({ app: bom }, ha(40)), [], agora)).toEqual({ texto: 'sem conferência há 40 min', tom: 'perigo' })
    expect(saudeDaInfra(null, [], agora)).toEqual({ texto: 'ainda não conferida', tom: 'neutro' })
  })
})

describe('as tarefas agendadas', () => {
  const todas = (x: Record<string, { ultimo_ok_em: string | null; desde?: string }> = {}) => TAREFAS.map(t => ({
    job: t.chave, desde: ha(5), ultima_em: null, ok: null, ms: null, ultimo_ok_em: ha(5), ...x[t.chave] }))
  it('em dia, e atrasada quando passa do limite dela sem dar certo', () => {
    expect(conferirTarefas(todas(), agora)).toEqual({ ok: true, ms: 0 })
    expect(conferirTarefas(todas({ automacoes: { ultimo_ok_em: ha(19) }, assinaturas: { ultimo_ok_em: ha(120) } }), agora)).toEqual({ ok: true, ms: 0 })
    expect(conferirTarefas(todas({ automacoes: { ultimo_ok_em: ha(21) }, assinaturas: { ultimo_ok_em: ha(180) } }), agora))
      .toEqual({ ok: false, ms: 0, erro: 'Automações há 21 min e Assinaturas há 3 h sem rodar certo' })
  })
  it('a que nunca rodou conta desde que passou a ser acompanhada', () => {
    expect(conferirTarefas(todas({ automacoes: { ultimo_ok_em: null, desde: ha(10) } }), agora).ok).toBe(true)
    expect(conferirTarefas(todas({ automacoes: { ultimo_ok_em: null, desde: ha(30) } }), agora).ok).toBe(false)
  })
})

describe('o e-mail', () => {
  const q = (x = {}) => ({ id: 'a', servico: 'app', desde: '2026-12-31T14:10:00Z', ate: null, erro: 'respondeu 502', avisada_em: null, ...x })
  it('a queda, com o que houve e desde quando, em Brasília', () => {
    const a = montarAviso([q()], 'https://sis.test')!
    expect(a.assunto).toBe('Caiu: App da rede')
    expect(a.texto).toContain('App da rede está fora do ar desde 31/12 às 11:10 (respondeu 502).')
    expect(a.texto).toContain('https://sis.test/infra')
    expect(a.marcar).toEqual([{ id: 'a', tipo: 'caiu' }])
  })
  it('a volta, com quanto durou; a que caiu e voltou sem aviso sai num e-mail só', () => {
    const volta = q({ ate: '2026-12-31T14:25:00Z', avisada_em: 'x' })
    expect(montarAviso([volta], 'u')!.assunto).toBe('Voltou: App da rede')
    expect(montarAviso([volta], 'u')!.texto).toContain('App da rede voltou às 11:25 de 31/12, depois de 15 min fora do ar.')
    expect(montarAviso([q({ ate: '2026-12-31T14:25:00Z' })], 'u')!.marcar).toEqual([{ id: 'a', tipo: 'voltou' }])
  })
  it('várias de uma vez, e a chave muda com o conjunto', () => {
    const a = montarAviso([q(), q({ id: 'b', servico: 'banco' })], 'u')!
    expect(a.assunto).toBe('Infra: 2 caíram')
    expect(a.chave).not.toBe(montarAviso([q()], 'u')!.chave)
    expect(a.chave).toBe(montarAviso([q({ id: 'b', servico: 'banco' }), q()], 'u')!.chave)
    expect(montarAviso([], 'u')).toBeNull()
  })
  it('as peças do e-mail bonito: o título, um item por queda e o link', () => {
    const a = montarAviso([q()], 'https://sis.test')!
    expect(a.link).toBe('https://sis.test/infra')
    expect(a.titulo).toBe('App da rede está fora do ar')
    expect(a.itens).toEqual([{ nome: 'App da rede', selo: 'fora do ar', tom: 'perigo', linhas: ['Desde 31/12 às 11:10', 'Motivo: respondeu 502'] }])
    const v = montarAviso([q({ ate: '2026-12-31T14:25:00Z' })], 'u')!
    expect(v.titulo).toBe('App da rede voltou')
    expect(v.itens).toEqual([{ nome: 'App da rede', selo: 'voltou', tom: 'bom', linhas: ['Voltou às 11:25 de 31/12', 'Ficou 15 min fora do ar', 'Motivo: respondeu 502'] }])
    expect(montarAviso([q(), q({ id: 'b', servico: 'banco' })], 'u')!.titulo).toBe('2 serviços fora do ar')
    expect(montarAviso([q(), q({ id: 'b', servico: 'banco', ate: '2026-12-31T14:25:00Z' })], 'u')!.titulo).toBe('1 caiu, 1 voltou')
  })
  it('as tarefas e a conferência falam do que são', () => {
    const erro = 'Automações há 21 min sem rodar certo'
    expect(montarAviso([q({ servico: 'tarefas', erro })], 'u')).toMatchObject({ titulo: 'Há tarefas agendadas atrasadas', itens: [{ selo: 'atrasadas' }] })
    expect(montarAviso([q({ servico: 'tarefas', erro, ate: '2026-12-31T14:25:00Z' })], 'u')!.titulo).toBe('As tarefas agendadas voltaram ao horário')
    expect(montarAviso([q({ servico: 'conferencia', erro: 'sem conferência', ate: '2026-12-31T14:25:00Z' })], 'u'))
      .toMatchObject({ titulo: 'A conferência ficou parada', itens: [{ selo: 'ficou parada', tom: 'aviso', linhas: ['De 31/12 às 11:10 até 31/12 às 11:25', 'Nesse período nada foi conferido'] }] })
  })
})

it('há quanto tempo', () => {
  expect([0, 1, 59, 60, 150, 1500, 4320].map(m => haQuantoTempo(ha(m), agora))).toEqual(['agora', '1 min', '59 min', '1 h', '2 h', '1 dia', '3 dias'])
})
