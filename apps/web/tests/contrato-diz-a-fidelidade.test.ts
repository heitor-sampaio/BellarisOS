import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { valoresDoPagamento, pagamentoNormalizado, fidelidadeDoRetrato } from '@/lib/checkout/pagamento'

const ler = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

// R97 (o Heitor, 10/12: "O contrato diz o voucher e os pontos (a proposta)"): um pacote de
// R$ 400,00 pago com R$ 360,00 em dinheiro, um voucher de R$ 20,00 e R$ 20,00 em pontos dizia
// "R$ 400,00 à vista, em dinheiro". O contrato diz quanto entrou em cada meio.
describe('R97: a forma de pagamento do contrato diz o voucher e os pontos', () => {
  const fid = { voucher: 20, pontos: 20 }

  it('à vista numa forma: o dinheiro e a fidelidade, cada um com o seu valor', () => {
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'CASH' }, 400, 0, fid)['pagamento.forma'])
      .toMatch(/^R\$\s400,00 à vista: R\$\s360,00 em dinheiro, R\$\s20,00 com o voucher e R\$\s20,00 em pontos$/)
  })

  it('só o voucher, ou só os pontos', () => {
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'PIX' }, 400, 0, { voucher: 50, pontos: 0 })['pagamento.forma'])
      .toMatch(/^R\$\s400,00 à vista: R\$\s350,00 no Pix e R\$\s50,00 com o voucher$/)
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'PIX' }, 400, 0, { voucher: 0, pontos: 30 })['pagamento.forma'])
      .toMatch(/^R\$\s400,00 à vista: R\$\s370,00 no Pix e R\$\s30,00 em pontos$/)
  })

  it('no cartão em vezes: as vezes sobre o que foi no cartão', () => {
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'CREDIT_CARD', vezes: 3 }, 400, 0, { voucher: 0, pontos: 40 })['pagamento.forma'])
      .toMatch(/^R\$\s400,00: R\$\s360,00 no cartão de crédito em 3x de R\$\s120,00 e R\$\s40,00 em pontos$/)
  })

  it('dividido em duas formas: as formas (já sem a fidelidade) e a fidelidade no fim', () => {
    const dividido = { forma: 'AVISTA' as const, metodo: 'CASH', valor: 260, outras: [{ metodo: 'PIX', valor: 100 }] }
    expect(valoresDoPagamento(dividido, 400, 0, { voucher: 0, pontos: 40 })['pagamento.forma'])
      .toMatch(/^R\$\s400,00 à vista: R\$\s260,00 em dinheiro \+ R\$\s100,00 no Pix \+ R\$\s40,00 em pontos$/)
  })

  it('pago todo com a fidelidade: só ela', () => {
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'PIX' }, 40, 0, fid)['pagamento.forma'])
      .toMatch(/^R\$\s40,00 à vista: R\$\s20,00 com o voucher e R\$\s20,00 em pontos$/)
  })

  it('com desconto, a frase do desconto segue no fim', () => {
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'CASH' }, 400, 40, { voucher: 0, pontos: 60 })['pagamento.forma'])
      .toMatch(/^R\$\s360,00 à vista: R\$\s300,00 em dinheiro e R\$\s60,00 em pontos, com desconto de R\$\s40,00 sobre R\$\s400,00$/)
  })

  it('sem fidelidade, nada muda', () => {
    expect(valoresDoPagamento({ forma: 'AVISTA', metodo: 'CASH' }, 400, 0, { voucher: 0, pontos: 0 })['pagamento.forma'])
      .toMatch(/^R\$\s400,00 à vista, em dinheiro$/)
  })

  it('o retrato guarda a fidelidade só quando há, e ela volta do retrato', () => {
    expect(pagamentoNormalizado({ forma: 'AVISTA', metodo: 'CASH' }, 0)).toEqual({ forma: 'AVISTA', metodo: 'CASH' })
    expect(pagamentoNormalizado({ forma: 'AVISTA', metodo: 'CASH' }, 0, { voucher: 0, pontos: 0 })).toEqual({ forma: 'AVISTA', metodo: 'CASH' })
    const r = pagamentoNormalizado({ forma: 'AVISTA', metodo: 'CASH' }, 0, fid)
    expect(r).toEqual({ forma: 'AVISTA', metodo: 'CASH', voucher: 20, pontos: 20 })
    expect(fidelidadeDoRetrato(r)).toEqual(fid)
    expect(fidelidadeDoRetrato({ forma: 'AVISTA', metodo: 'CASH' })).toEqual({ voucher: 0, pontos: 0 })
  })
})

describe('R97: a fidelidade da venda chega ao contrato', () => {
  it('o documento monta e guarda o retrato com a fidelidade', () => {
    const r = ler('lib/documentos/renderizar.ts')
    expect(r).toMatch(/valoresDoPagamento\(pagamento, doPacote\.subtotal, desconto, fidelidade\)/)
    expect(r).toMatch(/valoresDoPagamento\(pagamento, subtotal, desconto, fidelidade\)/)
    expect(r).toMatch(/pagamentoNormalizado\(opcoes\.pagamento\.valor, opcoes\.pagamento\.desconto \?\? 0, opcoes\.pagamento\.fidelidade\)/)
    expect(r).toMatch(/fidelidadeDoRetrato\(doc\.payment_snapshot\)/)
  })

  it('a venda do pacote passa os pontos e o voucher ao contrato e aos documentos', () => {
    const a = ler('actions/pacotes.ts')
    expect(a).toMatch(/contratoDaVendaDoPacote\(\{[\s\S]{0,300}fidelidade: fidelidadeDoContrato\(fid\.dados\)/)
    expect(a).toMatch(/prepararDocumentosDoPacote\(ctx\.tenantId!, clientPackageId, lido\.data, reais, fidelidadeDoContrato\(fid\.dados\)\)/)
    const p = ler('lib/documentos/pacote.ts')
    expect(p).toMatch(/pagamentoNormalizado\(args\.pagamento, args\.desconto, args\.fidelidade\)/)
  })

  it('o plano: a documentação recebe a escolha da tela, e o fechamento confere o contrato depois da fidelidade', () => {
    expect(ler('components/branch/checkout-wizard.tsx')).toMatch(/prepararDocumentosDoCheckout\(plan\.id, montarPagamento\(\), descontoDoEstado\(desconto\), \{[^}]*fidelidade: fid\.paraEnviar/)
    const d = ler('actions/documentos.ts')
    expect(d).toMatch(/prepararDocumentosDoPlano\(ctx\.tenantId!, planId, pagamento, ctx\.internalUserId \?\? null, doDesconto\.reais, fidelidade\)/)
    const t = ler('actions/treatment-plans.ts')
    const daFid = t.indexOf('const daFidelidade = await fidelidadeDaVenda(')
    const recusa = t.indexOf('const recusaDosDocumentos = await recusaDosDocumentosDoPlano(')
    expect(daFid).toBeGreaterThan(-1)
    expect(recusa).toBeGreaterThan(daFid)
    expect(t).toMatch(/recusaDosDocumentosDoPlano\(ctx\.tenantId!, planId, pagamento, doDesconto\.reais, fidelidadeDoContrato\(daFidelidade\.dados\)\)/)
  })
})
