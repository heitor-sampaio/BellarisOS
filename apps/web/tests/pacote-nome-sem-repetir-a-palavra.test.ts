import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { LancamentoDoExtrato } from '@/lib/comissoes/leitura'

/**
 * crm-inbox:OP-29 e princípio 7 (o nome certo), a mesma régua da A4 da 53ª
 * ("Comprou Pacote Pacote 3 limpezas"): onde o sistema escreve "pacote" antes
 * do nome do pacote, a palavra não se repete quando o nome já começa por ela
 * (sem diferença de maiúscula; "Pacotão" não é a palavra). No app é
 * `nomeDePacote`; no banco, `private.nome_de_pacote` (a mesma régua). O que já
 * foi gravado fica (é o retrato).
 */
const WEB = join(__dirname, '..')
const fonte = (rel: string) => readFileSync(join(WEB, rel), 'utf8')

describe('nomeDePacote: a palavra só entra quando o nome não começa por ela', () => {
  it('com a palavra, sem ela, minúscula, "Pacotão"', async () => {
    const { nomeDePacote } = await import('@/lib/pacotes/nome-de-pacote')
    expect(nomeDePacote('Pacote 3 limpezas')).toBe('Pacote 3 limpezas')
    expect(nomeDePacote('pacote 3 drenagens')).toBe('pacote 3 drenagens')
    expect(nomeDePacote('PACOTE verão')).toBe('PACOTE verão')
    expect(nomeDePacote('3 peelings')).toBe('Pacote 3 peelings')
    expect(nomeDePacote('Pacotão verão')).toBe('Pacote Pacotão verão')
    expect(nomeDePacote('Pacote')).toBe('Pacote')
    // A palavra do lugar (minúscula no meio da frase).
    expect(nomeDePacote('3 peelings', 'pacote')).toBe('pacote 3 peelings')
    expect(nomeDePacote('Pacote 3 limpezas', 'pacote')).toBe('Pacote 3 limpezas')
  })
})

const base: LancamentoDoExtrato = {
  id: 'l1', professionalId: 'p1', branchId: 'b1', releasedAt: '2026-11-10T13:00:00Z', kind: 'LIBERACAO', motivo: null, amount: 45,
  status: 'OPEN', payoutId: null, appointmentId: null, scheduledAt: '2026-11-10T13:00:00Z', cliente: 'Gercina', procedimento: null,
  origem: 'PACOTE_VENDA', preco: 450, regraTipo: 'PERCENTAGE', regraValor: 10, pacote: 'Pacote 3 limpezas', descontaTaxa: false, descontaInsumos: false,
  previsto: null, baseComPontos: 'PRECO', plano: null, base: 450, baseDesconto: 0, baseTaxa: 0, baseInsumos: 0, baseFator: 1, pagoEm: null,
  regraDe: 'ITEM',
}

describe('o extrato das comissões', () => {
  it('"Venda do Pacote 3 limpezas", a sessão e a responsável', async () => {
    const { origemDoLancamento, tituloDoLancamento } = await import('@/lib/comissoes/extrato-texto')
    expect(tituloDoLancamento(base)).toBe('Venda do Pacote 3 limpezas')
    expect(origemDoLancamento({ ...base, origem: 'PACOTE' })).toBe('Sessão do Pacote 3 limpezas')
    expect(origemDoLancamento({ ...base, origem: 'PACOTE_RESPONSAVEL' })).toBe('Pacote 3 limpezas (responsável)')
    // O nome sem a palavra segue como era.
    expect(tituloDoLancamento({ ...base, pacote: '10 drenagens' })).toBe('Venda do pacote 10 drenagens')
    expect(origemDoLancamento({ ...base, origem: 'PACOTE_RESPONSAVEL', pacote: '10 drenagens' })).toBe('Pacote 10 drenagens (responsável)')
  })
})

describe('a agenda e o app', () => {
  it('a sessão do pacote no agendamento', async () => {
    const { textoDaSessaoDoPacote } = await import('@/lib/appointments/sessao-do-pacote')
    expect(textoDaSessaoDoPacote({ numero: 1, total: 3, nome: 'Pacote 3 limpezas', deFora: false })).toBe('Sessão 1 de 3 do Pacote 3 limpezas, já paga.')
    expect(textoDaSessaoDoPacote({ numero: 1, total: 3, nome: '3 peelings', deFora: false })).toBe('Sessão 1 de 3 do pacote 3 peelings, já paga.')
  })
  it('o crédito ao agendar', async () => {
    const { textoDoCreditoAoAgendar } = await import('@/lib/creditos/texto-do-pago')
    expect(textoDoCreditoAoAgendar({ tipo: 'PACOTE', origem: 'Pacote 3 limpezas', procedimento: 'Limpeza', numero: 2, total: 3 }))
      .toBe('Incluído no Pacote 3 limpezas (sessão 2 de 3)')
    expect(textoDoCreditoAoAgendar({ tipo: 'PACOTE', origem: '3 peelings', procedimento: 'Peeling', numero: 2, total: 3 }))
      .toBe('Incluído no pacote 3 peelings (sessão 2 de 3)')
  })
  it('o botão "Usar o pacote" da janela do agendamento', () => {
    expect(fonte('components/branch/janela-do-agendamento-acoes.tsx')).toContain("`o ${nomeDePacote(c.origem, 'pacote')}`")
  })
})

describe('a venda, a Auditoria e o Copilot', () => {
  it('a descrição dos lançamentos novos da venda do pacote', () => {
    expect(fonte('actions/pacotes.ts')).toContain('lancamentosDoPagamento(vendido, pagamentoDaVenda, nomeDePacote(pacote.name as string))')
  })
  it('a Auditoria: "Vendeu o Pacote 3 limpezas" e o cancelamento', () => {
    const f = fonte('lib/auditoria/frase.ts')
    expect(f).toContain("`Vendeu ${nome ? `o ${nomeDePacote(nome, 'pacote')}` : 'um pacote'}")
    expect(f).toContain("oQue = nome ? `o ${nomeDePacote(nome, 'pacote')}` : 'um pacote'")
  })
  it('o Copilot: o nome da venda em aberto', () => {
    expect(fonte('lib/copilot/ferramentas/clientes.ts')).toContain("nomeDePacote(p.service_packages?.name ?? '').trim()")
  })
})

describe('no banco: as funções que ainda escreviam a palavra antes do nome', () => {
  const pasta = join(WEB, '..', '..', 'supabase', 'migrations')
  const migration = (prefixo: string) => readdirSync(pasta).filter(n => n.startsWith(prefixo) && n.endsWith('.sql'))
    .map(n => readFileSync(join(pasta, n), 'utf8'))[0] ?? ''
  // A comissão numa migration à parte: depois da que adia a comissão do
  // cancelamento, a que mexe no cancelamento do pacote não fala de comissão
  // (tests/comissoes-base-efetiva, R43 de 28/11).
  const trocas: [string, string, string][] = [
    ['20270101200004', 'private.comissao_acertar_linha(uuid, text, uuid)', "'Venda do ' || private.nome_de_pacote(sp.name, 'pacote')"],
    ['20270101200003', 'public.pacote_cancelar_devolvendo(uuid, uuid, uuid, text, text, text, text, numeric, boolean, text, jsonb)', "'O ' || private.nome_de_pacote(coalesce(v_nome, ''), 'pacote') || ' foi cancelado"],
    ['20270101200003', 'public.pacote_vender_com_equipe(uuid, uuid, uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, numeric)', "private.nome_de_pacote(v_pac.name, 'Pacote —')"],
    ['20270101200003', 'public.pacote_vender(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, numeric)', "private.nome_de_pacote(v_pac.name, 'Pacote —')"],
  ]
  it('a migration troca o trecho no corpo vivo, com a contagem', () => {
    for (const [prefixo, fn, novo] of trocas) {
      const sql = migration(prefixo)
      expect(sql, prefixo).not.toBe('')
      expect(sql, prefixo).toMatch(/notify pgrst, 'reload schema'/)
      const i = sql.indexOf(`'${fn}'::regprocedure`)
      expect(i, fn).toBeGreaterThan(0)
      const chamada = sql.slice(i, sql.indexOf('\n);', i))
      expect(chamada, fn).toContain(novo)
      expect(chamada, fn).toMatch(/array\[1\]/)
    }
  })
  it('a função do nome leva a palavra do lugar, e o nulo segue nulo', () => {
    const da0002 = readdirSync(pasta).filter(n => n.startsWith('20270101200002')).map(n => readFileSync(join(pasta, n), 'utf8'))[0] ?? ''
    expect(da0002).toMatch(/private\.nome_de_pacote\(p_nome text, p_palavra text default 'Pacote'\)/)
    expect(da0002).toMatch(/immutable\s+strict/i)
    expect(da0002).toMatch(/else p_palavra \|\| ' ' \|\| p_nome/)
  })
})
