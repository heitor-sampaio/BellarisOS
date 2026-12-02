import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { escolhaDeNovoDoEstornoEmTexto, tituloDoEmAbertoDaComanda, type ComandaDoPdv } from '@/lib/pdv/situacoes'

/**
 * A comanda do PDV diz só o que se aplica a ela (princípio 7: o nome certo, e o
 * que não se aplica não aparece).
 *
 * EX-10: a comanda reaberta pelo estorno diz o que foi estornado, e "Ao receber
 * de novo, o desconto se escolhe de novo." é do pagamento que teve desconto (o
 * exemplo da regra). A tela dizia a frase sempre, também no Pix de R$ 130,00
 * sem desconto nenhum (A2 da 59ª).
 *
 * CR-06: "Parcelas desta venda" é o título da comanda com as parcelas do
 * crediário. A comanda fechada em "A receber", sem parcelas, mostrava o valor
 * único sob esse título (A3 da 59ª): ela diz "A receber desta venda".
 */

const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8').replace(/\r/g, '')

const comanda = (mais: Partial<ComandaDoPdv>): ComandaDoPdv => ({
  id: 'c', numero: 1, origem: 'ATENDIMENTO', abertaEm: '2026-12-01T21:00:00Z', canceladaEm: null, canceladaMotivo: null,
  clienteId: 'cl', cliente: 'Filomena', agendamentoId: 'ag', procedimento: 'Limpeza', profissional: 'Sofia', agendadoPara: null,
  atendimento: 'COMPLETED', valor: 130, paga: false, pagaEm: null, recebido: null, forma: null, estornada: false,
  planoId: null, emAberto: 0, parcelasEmAberto: 0, proximaParcela: null, produtos: 0, jaPago: 0,
  formas: [], desconto: 0, fidelidade: 0, voucher: null, estornoAnterior: null,
  ...mais,
} as ComandaDoPdv)
const estorno = (mais: { desconto?: number; fidelidade?: number; voucher?: string | null }) =>
  ({ quando: '2026-12-02T03:05:00Z', valor: 130, forma: 'PIX', vezes: 1, desconto: 0, fidelidade: 0, voucher: null, ...mais })

describe('A2 (EX-10): "o desconto se escolhe de novo" só quando houve desconto', () => {
  const escolheDeNovo = () => escolhaDeNovoDoEstornoEmTexto
  it('o Pix sem desconto não fala de desconto', () => {
    expect(typeof escolheDeNovo()).toBe('function')
    expect(escolheDeNovo()(comanda({ estornoAnterior: estorno({}) as never }))).toBeNull()
  })
  it('com desconto, a frase da regra', () => {
    expect(escolheDeNovo()(comanda({ estornoAnterior: estorno({ desconto: 30 }) as never })))
      .toBe('Ao receber de novo, o desconto se escolhe de novo.')
  })
  it('com o voucher ou os pontos (que o "Receber" põe entre os descontos), também', () => {
    expect(escolheDeNovo()(comanda({ estornoAnterior: estorno({ fidelidade: 40, voucher: 'V40' }) as never })))
      .toBe('Ao receber de novo, o desconto se escolhe de novo.')
  })
  it('sem estorno anterior, ou paga de novo, nada', () => {
    expect(escolheDeNovo()(comanda({}))).toBeNull()
    expect(escolheDeNovo()(comanda({ paga: true, estornoAnterior: estorno({ desconto: 30 }) as never }))).toBeNull()
  })
  it('a tela usa a função, e não escreve a frase fixa', () => {
    const tela = ler('components/shared/pdv/pdv-tela.tsx')
    expect(tela).toContain('escolhaDeNovoDoEstornoEmTexto(c)')
    expect(tela).not.toContain('Ao receber de novo, o desconto se escolhe de novo.')
  })
})

describe('A3 (CR-06): o valor único a receber não é "Parcelas desta venda"', () => {
  const titulo = () => tituloDoEmAbertoDaComanda
  it('as parcelas do crediário: "Parcelas desta venda"', () => {
    expect(typeof titulo()).toBe('function')
    expect(titulo()([{ numero: 1, total: 2 }, { numero: 2, total: 2 }])).toBe('Parcelas desta venda')
  })
  it('o "A receber" sem parcelas: "A receber desta venda"', () => {
    expect(titulo()([{ numero: null, total: null }])).toBe('A receber desta venda')
  })
  it('a tela usa a função, e não o título fixo', () => {
    const tela = ler('components/shared/pdv/pdv-tela.tsx')
    expect(tela).toContain('titulo={tituloDoEmAbertoDaComanda(e.parcelasDaComanda)}')
    expect(tela).not.toContain('titulo="Parcelas desta venda"')
  })
})
