import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { vendaDoEstornoEmTexto, textoDoQueFicaNoEstorno } from '@/lib/financeiro/reabertura-do-estorno'

/**
 * R102 (o Heitor, 10/12: "A janela pede a forma do que fica (a proposta)"). O estorno da venda de produto leva o
 * pago menos o crédito interno já devolvido numa devolução de parte (PR-08), do pagamento mais recente para trás.
 * Quando o pagamento pego em parte é no CARTÃO, o estorno parcial não existe (EX-06: "estorna-se o pagamento todo
 * e lança-se de novo o que fica, na forma escolhida"), e a função recusava. Agora a janela do estorno da venda pede
 * a forma do que fica — o mesmo `EscolhaDaDevolucao` da devolução de parte — e o banco estorna o cartão inteiro e
 * lança de novo o que fica, pago, na forma escolhida. Nos outros casos, nada muda.
 */
const sp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
const raiz = join(__dirname, '..')
const fonte = (...p: string[]) => readFileSync(join(raiz, ...p), 'utf8').replace(/\r/g, '')

describe('R102: a janela sabe quando o cartão seria pego em parte', () => {
  it('Crédito R$ 190 com R$ 100 já devolvidos em crédito interno: o cartão volta inteiro e ficam R$ 100', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', descricao: 'Venda', valor: 190, pago: true, metodo: 'CREDIT_CARD', vezes: 3, bandeira: 'VISA', pagoEm: '2026-12-10T12:00:00.000Z', criadoEm: '2026-12-10T12:00:00.000Z' },
    ], 100)
    expect(v.total).toBe(90)
    expect(v.cartaoEmParte).toEqual({
      id: 'a', descricao: 'Venda', metodo: 'CREDIT_CARD', vezes: 3, bandeira: 'VISA', valor: 190, volta: 90, fica: 100, cartao: true,
    })
  })

  it('no débito também', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 190, pago: true, metodo: 'DEBIT_CARD', vezes: null, pagoEm: '2026-12-10T12:00:00.000Z', criadoEm: '2026-12-10T12:00:00.000Z' },
    ], 100)
    expect(v.cartaoEmParte?.fica).toBe(100)
    expect(v.cartaoEmParte?.volta).toBe(90)
  })

  it('no Pix pego em parte, nada muda (o "Estorno parcial" de sempre): a janela não pede forma', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 190, pago: true, metodo: 'PIX', vezes: null, pagoEm: '2026-12-10T12:00:00.000Z', criadoEm: '2026-12-10T12:00:00.000Z' },
    ], 100)
    expect(v.cartaoEmParte).toBeNull()
  })

  it('o cartão que volta inteiro (sem crédito já devolvido) não é pego em parte', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 190, pago: true, metodo: 'CREDIT_CARD', vezes: 1, pagoEm: '2026-12-10T12:00:00.000Z', criadoEm: '2026-12-10T12:00:00.000Z' },
    ])
    expect(v.cartaoEmParte).toBeNull()
  })

  it('o cartão mais antigo, que o crédito já cobre inteiro, não volta nem é pego em parte', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 100, pago: true, metodo: 'CREDIT_CARD', vezes: 1, pagoEm: '2026-12-10T10:00:00.000Z', criadoEm: '2026-12-10T10:00:00.000Z' },
      { id: 'b', valor: 90, pago: true, metodo: 'PIX', vezes: null, pagoEm: '2026-12-10T11:00:00.000Z', criadoEm: '2026-12-10T11:00:00.000Z' },
    ], 100)
    expect(v.cartaoEmParte).toBeNull()
  })

  it('a janela diz quanto fica e em que forma', () => {
    expect(sp(textoDoQueFicaNoEstorno(100, '', 1))).toBe('Fica pago: R$ 100,00.')
    expect(sp(textoDoQueFicaNoEstorno(100, 'PIX', 1))).toBe('Fica pago: R$ 100,00 (Pix).')
    expect(sp(textoDoQueFicaNoEstorno(100, 'CREDIT_CARD', 3))).toBe('Fica pago: R$ 100,00 (Crédito 3x).')
  })
})

describe('R102: o banco estorna o cartão inteiro e lança de novo o que fica (produto_estornar_venda)', () => {
  const pasta = join(raiz, '..', '..', 'supabase', 'migrations')
  const nome = readdirSync(pasta).find(f => /^2027012940\d{4}_estorno_da_venda_no_cartao_lanca_o_que_fica\.sql$/.test(f))
  const sql = nome ? readFileSync(join(pasta, nome), 'utf8').replace(/\r/g, '') : ''

  it('a migration existe, na faixa da área', () => {
    expect(nome, 'supabase/migrations/2027012940…_estorno_da_venda_no_cartao_lanca_o_que_fica.sql').toBeTruthy()
  })

  it('a função ganha o p_novo (DROP + CREATE), com a mesma porta fechada à sessão', () => {
    expect(sql).toMatch(/drop function/i)
    expect(sql).toContain('public.produto_estornar_venda(uuid, uuid, text, text, boolean)')
    expect(sql).toContain('p_novo jsonb DEFAULT NULL::jsonb')
    expect(sql).toContain('revoke all on function public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb) from public, anon, authenticated;')
    expect(sql).toContain('grant execute on function public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb) to service_role;')
  })

  it('no cartão pego em parte: sem a forma, a recusa de sempre; com ela, o estorno inteiro e o que fica lançado de novo', () => {
    expect(sql).toContain('No cartão, o estorno é do pagamento inteiro:')
    expect(sql).toContain('Diga a forma do pagamento do que fica.')
    expect(sql).toMatch(/v_fica := round\(v_tx\.amount - v_resto, 2\);\s+perform public\.estornar_transacao\(v_tx\.id, p_tenant, p_ator, v_motivo\);/)
    expect(sql).toContain("v_novo_metodo::public.\"PaymentMethod\"")
    expect(sql).toContain("private.bandeira_do_cartao(v_novo_metodo, p_novo ->> 'bandeira')")
    expect(sql).toContain("nullif(p_novo ->> 'maquininha', '')::uuid")
  })

  it('sem política nova, e o PostgREST recarrega', () => {
    expect(sql).not.toMatch(/create policy/i)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})

describe('R102: a action e a janela levam a forma do que fica', () => {
  it('reverseTransaction recebe o pagamento novo, confere as vezes e a maquininha da rede e o passa ao banco só quando há', () => {
    const acao = fonte('actions', 'financial.ts')
    expect(acao).toMatch(/export async function reverseTransaction\(transactionId: string, slug: string, motivo\?: string, voltou\?: boolean, novo\?: unknown, esperado\?: number\)/)
    expect(acao).toContain('recusaDoPagamentoDoUsado(ctx.tenantId!')
    expect(acao).toContain('p_novo: pagamentoDoUsadoParaOBanco(')
  })

  it('a janela do estorno da venda usa a mesma escolha da devolução de parte, só no cartão pego em parte', () => {
    const janela = fonte('components', 'shared', 'confirmar-estorno.tsx')
    expect(janela).toContain('<EscolhaDaDevolucao')
    expect(janela).toContain('soEstorno')
    expect(janela).toContain('escolhaCompleta(')
    expect(janela).toContain('escolhaParaAAcao(')
    expect(janela).toContain('useFaltaAMaquininhaDoUsado(')
    expect(janela).toContain('data-o-que-fica')
    expect(janela).toContain('textoDoQueFicaNoEstorno(')
    expect(janela).toMatch(/onConfirmar: \(motivo: string, voltou\?: boolean, novo\?: PagamentoDoUsado \| null, esperado\?: number\) => void/)
  })

  it('as três telas que estornam passam a forma adiante', () => {
    for (const arq of [['components', 'admin', 'admin-financial-view.tsx'], ['components', 'branch', 'financial-table.tsx'], ['components', 'shared', 'acoes-do-lancamento-da-ficha.tsx']]) {
      expect(fonte(...arq), arq.join('/')).toMatch(/reverseTransaction\([^)]*, voltou, novo, esperado\)/)
    }
  })
})
