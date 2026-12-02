import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import {
  acompanharTestes, validarAnotacao, textoDoUltimoAcesso,
  type RedeEmTesteDoBanco, type AnotacaoDoBanco,
} from '@/lib/redes/em-teste'

/**
 * O acompanhamento das redes em teste grátis (o Heitor, 02/12: "uma espécie de
 * CRM pra saber exatamente quem entrou em periodo de testes, quanto tempo está
 * no periodo de testes, quando foi o ultimo login, se criou uma unidade…").
 *
 * As contas são dias de CALENDÁRIO em Brasília, o mesmo relógio do fim do
 * teste (`diasDoTeste`): o banco grava `trial_ends_at` às 23:59:59 de São Paulo.
 */

// 02/12/2026, 10:00 em Brasília.
const AGORA = new Date('2026-12-02T13:00:00Z')

function rede(p: Partial<RedeEmTesteDoBanco> = {}): RedeEmTesteDoBanco {
  return {
    id: p.id ?? 'r1', nome: p.nome ?? 'Rede Íris', email: 'rede@x.com', telefone: null,
    // 01/12, 10:00 em Brasília.
    entrou_em: '2026-12-01T13:00:00Z',
    fim_do_teste: '2026-12-15T23:59:59-03:00',
    responsavel_nome: 'Ana', responsavel_email: 'ana@x.com', responsavel_telefone: '(48) 99999-0000',
    email_confirmado: true, ultimo_acesso: '2026-12-02T12:00:00Z',
    unidades: 1, membros: 2, clientes: 3, agendamentos: 4,
    situacao: 'trial', ativa: true, pagou_em: null,
    ...p,
  }
}

function nota(p: Partial<AnotacaoDoBanco> & { tenant_id: string }): AnotacaoDoBanco {
  return { id: p.id ?? 'n1', nota: p.nota ?? 'Liguei.', proximo_contato: p.proximo_contato ?? null,
    created_at: p.created_at ?? '2026-12-01T15:00:00Z', autor: p.autor ?? 'Heitor', ...p }
}

describe('o tempo no teste', () => {
  it('diz o dia do teste, o total e quanto falta (dia + falta = total)', () => {
    const [r] = acompanharTestes([rede()], [], AGORA).redes
    expect(r!.diaDoTeste).toBe(2)
    expect(r!.duracaoDoTeste).toBe(15)
    expect(r!.faltam).toBe(13)
    expect(r!.textoDoDia).toBe('Dia 2 de 15')
    expect(r!.textoDoFim).toBe('termina em 13 dias')
  })

  it('no dia em que entrou é o dia 1; a hora do dia não muda a conta', () => {
    const [r] = acompanharTestes([rede({ entrou_em: '2026-12-02T02:59:00Z' })], [], AGORA).redes
    // 01/12 23:59 em Brasília: ontem, embora em UTC seja o mesmo dia de hoje.
    expect(r!.diaDoTeste).toBe(2)
    const [hoje] = acompanharTestes([rede({ entrou_em: '2026-12-02T03:00:00Z' })], [], AGORA).redes
    expect(hoje!.diaDoTeste).toBe(1)
  })

  it('no último dia, "termina hoje"; passado o fim, "terminou"; sem fim, "sem prazo"', () => {
    const ultimo = new Date('2026-12-16T02:00:00Z') // 15/12, 23:00 em Brasília
    expect(acompanharTestes([rede()], [], ultimo).redes[0]!.textoDoFim).toBe('termina hoje')
    const depois = new Date('2026-12-16T03:00:01Z')
    const [fim] = acompanharTestes([rede()], [], depois).redes
    expect(fim!.faltam).toBeNull()
    expect(fim!.textoDoFim).toBe('terminou')
    const [sem] = acompanharTestes([rede({ fim_do_teste: null })], [], AGORA).redes
    expect(sem!.duracaoDoTeste).toBeNull()
    expect(sem!.textoDoDia).toBe('Dia 2')
    expect(sem!.textoDoFim).toBe('sem prazo')
  })
})

describe('o último acesso', () => {
  it('hoje, ontem, há N dias e nunca', () => {
    expect(textoDoUltimoAcesso('2026-12-02T12:00:00Z', AGORA)).toBe('hoje')
    expect(textoDoUltimoAcesso('2026-12-02T02:00:00Z', AGORA)).toBe('ontem') // 01/12 23:00 em Brasília
    expect(textoDoUltimoAcesso('2026-11-25T15:00:00Z', AGORA)).toBe('há 7 dias')
    expect(textoDoUltimoAcesso(null, AGORA)).toBe('Nunca')
  })
})

describe('as anotações e o próximo contato', () => {
  it('o próximo contato é o da anotação MAIS NOVA, e as anotações vêm da mais nova para a mais antiga', () => {
    const [r] = acompanharTestes([rede()], [
      nota({ id: 'a', tenant_id: 'r1', created_at: '2026-12-01T15:00:00Z', proximo_contato: '2026-12-01' }),
      nota({ id: 'b', tenant_id: 'r1', created_at: '2026-12-02T12:00:00Z', proximo_contato: '2026-12-09' }),
      nota({ id: 'c', tenant_id: 'outra', created_at: '2026-12-02T12:30:00Z', proximo_contato: '2026-12-02' }),
    ], AGORA).redes
    expect(r!.anotacoes.map(a => a.id)).toEqual(['b', 'a'])
    expect(r!.proximoContato).toBe('2026-12-09')
    expect(r!.contato).toBe('marcado')
  })

  it('a anotação mais nova sem data tira o próximo contato', () => {
    const [r] = acompanharTestes([rede()], [
      nota({ id: 'a', tenant_id: 'r1', created_at: '2026-12-01T15:00:00Z', proximo_contato: '2026-12-01' }),
      nota({ id: 'b', tenant_id: 'r1', created_at: '2026-12-02T12:00:00Z', proximo_contato: null }),
    ], AGORA).redes
    expect(r!.proximoContato).toBeNull()
    expect(r!.contato).toBeNull()
  })

  it('o contato é "atrasado" antes de hoje e "hoje" no dia (em Brasília)', () => {
    const atrasado = acompanharTestes([rede()], [nota({ tenant_id: 'r1', proximo_contato: '2026-12-01' })], AGORA).redes[0]!
    expect(atrasado.contato).toBe('atrasado')
    // 02/12, 23:30 em Brasília (já é 03/12 em UTC): ainda é hoje.
    const noite = new Date('2026-12-03T02:30:00Z')
    expect(acompanharTestes([rede()], [nota({ tenant_id: 'r1', proximo_contato: '2026-12-02' })], noite).redes[0]!.contato).toBe('hoje')
  })
})

describe('a ordem e o resumo', () => {
  const redes = [
    rede({ id: 'longe', nome: 'B longe', fim_do_teste: '2026-12-30T23:59:59-03:00' }),
    rede({ id: 'perto', nome: 'C perto', fim_do_teste: '2026-12-05T23:59:59-03:00', ultimo_acesso: null }),
    rede({ id: 'semfim', nome: 'A sem fim', fim_do_teste: null }),
    rede({ id: 'ligar', nome: 'D ligar', fim_do_teste: '2026-12-29T23:59:59-03:00' }),
    rede({ id: 'atrasada', nome: 'E atrasada', fim_do_teste: '2026-12-28T23:59:59-03:00', ultimo_acesso: null }),
  ]
  const anotacoes = [
    nota({ id: 'n1', tenant_id: 'ligar', proximo_contato: '2026-12-02' }),
    nota({ id: 'n2', tenant_id: 'atrasada', proximo_contato: '2026-11-30' }),
    nota({ id: 'n3', tenant_id: 'longe', proximo_contato: '2026-12-20' }),
  ]

  it('primeiro o contato para hoje (o mais atrasado antes), depois o teste que termina antes; sem prazo no fim', () => {
    const { redes: lista } = acompanharTestes(redes, anotacoes, AGORA)
    expect(lista.map(r => r.id)).toEqual(['atrasada', 'ligar', 'perto', 'longe', 'semfim'])
  })

  it('o resumo conta da mesma lista', () => {
    const { resumo } = acompanharTestes(redes, anotacoes, AGORA)
    expect(resumo).toEqual({ emTeste: 5, terminamEm7Dias: 1, nuncaAcessaram: 2, contatoParaHoje: 2 })
  })
})

describe('as redes que saíram do teste (o Heitor, 02/12: "4 - sim")', () => {
  // Saiu = não está mais em teste ligada: assinou, ficou em atraso, foi
  // suspensa, cancelada ou desligada. O banco só manda as dos últimos 30 dias.
  const redes = [
    rede({ id: 'emteste', nome: 'A em teste' }),
    rede({ id: 'assinou', nome: 'B assinou', situacao: 'active', pagou_em: '2026-11-28T14:00:00Z',
      fim_do_teste: '2026-12-10T23:59:59-03:00' }),
    rede({ id: 'atraso', nome: 'C atraso', situacao: 'past_due', fim_do_teste: '2026-11-30T23:59:59-03:00' }),
    rede({ id: 'desligada', nome: 'D desligada', ativa: false, fim_do_teste: '2026-11-20T23:59:59-03:00' }),
    rede({ id: 'ligar', nome: 'E ligar', situacao: 'canceled', fim_do_teste: '2026-11-15T23:59:59-03:00' }),
  ]
  const anotacoes = [nota({ id: 'n1', tenant_id: 'ligar', proximo_contato: '2026-12-02' })]

  it('ficam numa lista à parte, com a situação, o fim do teste e o pagamento', () => {
    const { redes: emTeste, saidas } = acompanharTestes(redes, anotacoes, AGORA)
    expect(emTeste.map(r => r.id)).toEqual(['emteste'])
    expect(saidas.map(r => r.id).sort()).toEqual(['assinou', 'atraso', 'desligada', 'ligar'])
    const assinou = saidas.find(r => r.id === 'assinou')!
    expect(assinou.situacao).toBe('active')
    expect(assinou.ativa).toBe(true)
    expect(assinou.pagouEm).toBe('2026-11-28T14:00:00Z')
    expect(saidas.find(r => r.id === 'desligada')!.ativa).toBe(false)
  })

  it('primeiro o contato para hoje; depois quem saiu mais recentemente (o fim do teste mais novo)', () => {
    const { saidas } = acompanharTestes(redes, anotacoes, AGORA)
    expect(saidas.map(r => r.id)).toEqual(['ligar', 'assinou', 'atraso', 'desligada'])
  })

  it('o resumo do topo é das redes em teste; o contato para hoje conta as duas listas', () => {
    const { resumo } = acompanharTestes(redes, anotacoes, AGORA)
    expect(resumo).toEqual({ emTeste: 1, terminamEm7Dias: 0, nuncaAcessaram: 0, contatoParaHoje: 1 })
  })
})

describe('a anotação editada (o Heitor, 02/12: "Anotações devem poder ser editadas e apagadas")', () => {
  it('leva a data da edição; a ordem e o próximo contato seguem a data em que foi criada', () => {
    const [r] = acompanharTestes([rede()], [
      nota({ id: 'a', tenant_id: 'r1', created_at: '2026-12-01T15:00:00Z', proximo_contato: '2026-12-01',
        updated_at: '2026-12-02T12:30:00Z' }),
      nota({ id: 'b', tenant_id: 'r1', created_at: '2026-12-02T12:00:00Z', proximo_contato: '2026-12-09' }),
    ], AGORA).redes
    expect(r!.anotacoes.map(a => a.id)).toEqual(['b', 'a'])
    expect(r!.anotacoes[1]!.updated_at).toBe('2026-12-02T12:30:00Z')
    expect(r!.proximoContato).toBe('2026-12-09')
  })
})

describe('validar a anotação', () => {
  it('a nota é obrigatória; a data é opcional e precisa ser um dia de verdade', () => {
    expect(validarAnotacao('  ', '')).toEqual({ ok: false, error: 'Escreva a anotação.' })
    expect(validarAnotacao('Liguei, volta segunda.', '')).toEqual({ ok: true, nota: 'Liguei, volta segunda.', proximoContato: null })
    expect(validarAnotacao(' Ok ', '2026-12-09')).toEqual({ ok: true, nota: 'Ok', proximoContato: '2026-12-09' })
    expect(validarAnotacao('Ok', '2026-02-30')).toEqual({ ok: false, error: 'A data do próximo contato não existe.' })
    expect(validarAnotacao('Ok', 'amanhã')).toEqual({ ok: false, error: 'A data do próximo contato não existe.' })
    expect(validarAnotacao(42, null)).toEqual({ ok: false, error: 'Escreva a anotação.' })
  })

  it('a nota longa é recusada (o banco guarda até 2000 caracteres)', () => {
    expect(validarAnotacao('x'.repeat(2001), '')).toEqual({ ok: false, error: 'A anotação passa de 2000 caracteres.' })
  })
})

describe('a migration do acompanhamento', () => {
  const dir = path.resolve(__dirname, '../../../supabase/migrations')
  const arquivo = readdirSync(dir).find(f => f.endsWith('_acompanhamento_do_teste_gratis.sql'))
  const sql = arquivo ? readFileSync(path.join(dir, arquivo), 'utf8') : ''

  it('existe', () => {
    expect(arquivo).toBeTruthy()
  })

  it('a tabela das anotações: RLS ligada, nenhuma política para a sessão, só as restritivas do suporte', () => {
    expect(sql).toMatch(/create table if not exists public\.platform_trial_notes/)
    expect(sql).toMatch(/alter table public\.platform_trial_notes enable row level security/)
    expect(sql).not.toMatch(/create policy (?!suporte_sem_escrita_)\w+ on public\.platform_trial_notes/)
    for (const p of ['suporte_sem_escrita_ins', 'suporte_sem_escrita_upd', 'suporte_sem_escrita_del']) {
      expect(sql).toContain(`create policy ${p} on public.platform_trial_notes`)
    }
    expect(sql).toMatch(/revoke all on table public\.platform_trial_notes from anon, authenticated/)
  })

  it('a anotação guarda quando foi editada', () => {
    expect(sql).toMatch(/updated_at\s+timestamptz/)
  })

  it('a função traz também as redes que saíram do teste nos últimos 30 dias, com a situação e o pagamento', () => {
    expect(sql).toMatch(/situacao text, ativa boolean, pagou_em timestamptz/)
    expect(sql).toMatch(/interval '30 days'/)
  })

  it('a função das redes em teste é só do servidor e não conta a entrada do suporte como acesso', () => {
    expect(sql).toMatch(/create or replace function public\.plataforma_redes_em_teste\(\)/)
    expect(sql).toMatch(/security definer/)
    expect(sql).toMatch(/revoke execute on function public\.plataforma_redes_em_teste\(\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.plataforma_redes_em_teste\(\) to service_role/)
    expect(sql).toMatch(/auth_session_id/)
  })

  it('termina recarregando o esquema do PostgREST', () => {
    expect(sql.trim()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
