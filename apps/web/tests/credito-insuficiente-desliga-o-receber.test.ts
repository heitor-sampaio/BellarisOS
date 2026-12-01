import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { creditoNoPagamento, creditoInsuficiente, textoDoSaldoDoCredito } from '@/lib/creditos/saldo-na-tela'

/**
 * R68 (o Heitor, 30/11: "Botão desligado, frase 'Crédito insuficiente'"):
 * receber com o crédito interno que não cobre o valor — o botão de receber
 * fica DESLIGADO e a tela diz "Crédito insuficiente". A recusa do banco
 * (`on_transaction_credit_use`) continua: é a defesa, não a tela.
 */
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')
const parte = (metodo: string, valor: string) => ({ metodo, valor, vezes: 1, bandeira: '', maquininha: '' })

describe('quanto do pagamento vai no crédito interno', () => {
  it('o à vista inteiro no crédito', () => {
    expect(creditoNoPagamento({ forma: 'AVISTA', metodo: 'INTERNAL_CREDIT', entrada: '', outras: [] }, 180)).toBe(180)
  })
  it('dividido: a 1ª forma no crédito fica com o que falta das outras', () => {
    expect(creditoNoPagamento({ forma: 'AVISTA', metodo: 'INTERNAL_CREDIT', entrada: '', outras: [parte('PIX', '50,00')] }, 180)).toBe(130)
  })
  it('a outra forma no crédito: o valor dela', () => {
    expect(creditoNoPagamento({ forma: 'AVISTA', metodo: 'PIX', entrada: '', outras: [parte('INTERNAL_CREDIT', '40,00')] }, 180)).toBe(40)
  })
  it('o crediário com a entrada no crédito: a entrada', () => {
    expect(creditoNoPagamento({ forma: 'PARCELADO', metodo: 'INTERNAL_CREDIT', entrada: '30,00', outras: [] }, 180)).toBe(30)
  })
  it('sem o crédito, ou no a receber: nada', () => {
    expect(creditoNoPagamento({ forma: 'AVISTA', metodo: 'PIX', entrada: '', outras: [] }, 180)).toBe(0)
    expect(creditoNoPagamento({ forma: 'A_RECEBER', metodo: '', entrada: '', outras: [] }, 180)).toBe(0)
  })
})

describe('o crédito insuficiente', () => {
  it('o saldo menor que o que vai no crédito: insuficiente', () => {
    expect(creditoInsuficiente(0, 180)).toBe(true)
    expect(creditoInsuficiente(100, 180)).toBe(true)
  })
  it('o saldo que cobre, nada no crédito ou o saldo ainda não lido: não', () => {
    expect(creditoInsuficiente(180, 180)).toBe(false)
    expect(creditoInsuficiente(0, 0)).toBe(false)
    expect(creditoInsuficiente(null, 180)).toBe(false)
  })
  it('a frase é "Crédito insuficiente", curta', () => {
    expect(textoDoSaldoDoCredito(0, 150)).toEqual({ texto: 'Crédito insuficiente', cobre: false })
  })
})

describe('o botão de receber fica desligado', () => {
  it('no Receber do PDV (o atendimento)', () => {
    const f = fonte('components/shared/receber-atendimento.tsx')
    expect(f).toMatch(/const creditoNaoCobre = useCreditoInsuficiente\(clienteId, creditoNoPagamento\(estado, total\)\)/)
    expect(f).toMatch(/<button type="submit" disabled=\{[^}]*creditoNaoCobre/)
  })
  it('nas vendas de produto e de procedimento', () => {
    const f = fonte('components/shared/vender.tsx')
    expect(f.match(/const creditoNaoCobre = useCreditoInsuficiente\(clienteId, creditoNoPagamento\(estado, fid\.aPagar\)\)/g)).toHaveLength(2)
    expect(f.match(/onClick=\{\(\) => vender\(\)\} disabled=\{[^}]*creditoNaoCobre/g)).toHaveLength(2)
  })
  it('na venda do pacote', () => {
    const f = fonte('components/shared/vender-pacote.tsx')
    expect(f).toMatch(/const creditoNaoCobre = useCreditoInsuficiente\(clienteId, creditoNoPagamento\(estado, fid\.aPagar\)\)/)
    expect(f).toMatch(/disabled=\{conferindo \|\| pendente[^}]*creditoNaoCobre/)
  })
  it('no Receber do plano', () => {
    const f = fonte('components/branch/checkout-wizard.tsx')
    expect(f).toMatch(/const creditoNaoCobre = useCreditoInsuficiente\(plan\.clientId, creditoDaPrimeiraEDasOutras\(paymentMethod, naPrimeiraForma, formaPgto === 'AVISTA' \? outras : \[\]\)\)/)
    expect(f).toMatch(/onClick=\{\(\) => irParaDocumentos\(\)\} disabled=\{[^}]*creditoNaoCobre/)
  })
})
