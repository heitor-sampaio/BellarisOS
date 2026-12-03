import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textosDosDescontos } from '@/lib/financeiro/desconto-do-lancamento'
import { subtituloDoPagamento, descontoDaLinhaDaFicha } from '@/lib/clientes/pagamento-na-linha-do-tempo'
import { juntarAsFormasDaParcela, formasDaParcelaEmTexto } from '@/lib/financeiro/formas-da-parcela'

/**
 * D2 da 64ª [vendas-financeiro:VD-10, "O motivo aparece na linha do tempo";
 * princípio 3]: a B02 pagou com 10% de desconto e motivo, e a linha do tempo
 * da ficha (unidade e rede) dizia só "Pagamento: … · Pix · R$ …". O app da
 * cliente já mostrava o desconto com o motivo (`descontosDosLancamentos`): a
 * ficha usa o mesmo dado e o mesmo texto ("Desconto R$ 20,00 · cliente fiel").
 * E a parcela recebida em mais de uma forma diz as formas, como a lista do
 * Financeiro ("Pix R$ 400,00 + Dinheiro R$ 200,00"), não só a primeira.
 */

const WEB = join(__dirname, '..')
const fonte = (rel: string) => readFileSync(join(WEB, rel), 'utf8')
const sp = (t: string | null) => t?.replace(/\s/g, ' ') ?? null

const lancamento = (extra: Record<string, unknown>) => ({
  id: 'x', type: 'INCOME', amount: 100, payment_method: 'PIX', cartao_vezes: null, is_paid: true,
  paid_at: '2026-12-01T13:00:00Z', created_at: '2026-12-01T12:00:00Z', notes: null, category: 'Serviços',
  description: 'Venda', parcela_numero: null, parcela_total: null, sale_discount: 0, desconto_motivo: null,
  product_sale_id: null, client_package_id: null, procedure_sale_id: null, treatment_plan_id: null,
  ...extra,
})

describe('D2 da 64ª: o pagamento da linha do tempo diz o desconto e o motivo', () => {
  it('a venda: o motivo no primeiro lançamento, com o desconto gravado na venda; a 2ª parcela, nada', () => {
    const linhas = [
      lancamento({ id: 'v1', product_sale_id: 'ps', desconto_motivo: 'Kit da casa', parcela_numero: 1, parcela_total: 2 }),
      lancamento({ id: 'v2', product_sale_id: 'ps', parcela_numero: 2, parcela_total: 2, paid_at: '2026-12-02T13:00:00Z' }),
    ]
    const textos = textosDosDescontos(linhas, new Map([['ps', 10]]))
    expect(sp(textos.v1 ?? null)).toBe('Desconto R$ 10,00 · Kit da casa')
    expect(textos.v2).toBeUndefined()
    const [primeira, segunda] = juntarAsFormasDaParcela(linhas)
    const desconto = descontoDaLinhaDaFicha(primeira!, textos)
    expect(sp(subtituloDoPagamento({ formas: null, desconto }, 'Pix'))).toBe('Pix · Desconto R$ 10,00 · Kit da casa')
    expect(subtituloDoPagamento({ formas: null, desconto: descontoDaLinhaDaFicha(segunda!, textos) }, 'Pix')).toBe('Pix')
  })

  it('o avulso: o desconto e o motivo do próprio lançamento', () => {
    const textos = textosDosDescontos([lancamento({ id: 'a1', sale_discount: 20, desconto_motivo: 'cliente fiel' })], new Map())
    expect(sp(subtituloDoPagamento({ formas: null, desconto: textos.a1 }, 'Dinheiro'))).toBe('Dinheiro · Desconto R$ 20,00 · cliente fiel')
  })

  it('a parcela em Pix + Dinheiro: as duas formas, e o desconto mesmo quando o motivo está na outra forma', () => {
    const parcela = { description: 'Pacote — parcela 1/2', parcela_numero: 1, parcela_total: 2, client_package_id: 'pk' }
    const linhas = [
      lancamento({ ...parcela, id: 'p1', amount: 400, payment_method: 'PIX' }),
      lancamento({ ...parcela, id: 'p2', amount: 200, payment_method: 'CASH', desconto_motivo: 'pacote fechado' }),
    ]
    const textos = textosDosDescontos(linhas, new Map([['pk', 50]]))
    const juntas = juntarAsFormasDaParcela(linhas)
    expect(juntas).toHaveLength(1)
    const [linha] = juntas
    const formas = { texto: formasDaParcelaEmTexto(linha!.formasDaParcela!) }
    expect(sp(subtituloDoPagamento({ formas, desconto: descontoDaLinhaDaFicha(linha!, textos) }, 'Pix')))
      .toBe('Pix R$ 400,00 + Dinheiro R$ 200,00 · Desconto R$ 50,00 · pacote fechado')
  })

  it('o estornado e o estorno não levam o desconto', () => {
    const linhas = [
      lancamento({ id: 'e1', sale_discount: 20, desconto_motivo: 'cliente fiel', notes: 'Estornada' }),
      lancamento({ id: 'e2', sale_discount: 20, desconto_motivo: 'cliente fiel', category: 'Estorno', amount: -80 }),
    ]
    const textos = textosDosDescontos(linhas, new Map())
    for (const l of juntarAsFormasDaParcela(linhas)) expect(descontoDaLinhaDaFicha(l, textos), l.id).toBeNull()
  })

  it('sem desconto, só a forma; sem forma nem desconto, nada', () => {
    expect(subtituloDoPagamento({ formas: null, desconto: null }, 'Pix')).toBe('Pix')
    expect(subtituloDoPagamento({ formas: null, desconto: 'Desconto R$ 20,00' }, null)).toBe('Desconto R$ 20,00')
    expect(subtituloDoPagamento({ formas: null, desconto: null }, null)).toBeNull()
  })

  it('a ficha e o Financeiro usam as mesmas funções', () => {
    const f = fonte('lib/clientes/financeiro-da-ficha.ts')
    expect(f).toMatch(/financial_transactions[\s\S]*sale_discount[\s\S]*desconto_motivo/)
    expect(f).toMatch(/descontosDosLancamentos\(/)
    expect(f).toMatch(/descontoDaLinhaDaFicha\(/)
    expect(fonte('lib/financeiro/desconto-do-lancamento.ts')).toMatch(/return textosDosDescontos\(/)
  })

  for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
    it(`${pagina}: a linha "Pagamento" sai de subtituloDoPagamento(tx, …)`, () => {
      expect(fonte(pagina)).toMatch(/subtituloDoPagamento\(tx,/)
    })
  }
})
