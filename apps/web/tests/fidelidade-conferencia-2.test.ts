import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { textoDaReaberturaDoPacote, textoDaReaberturaDoPlano, textoDaReaberturaDoPrePago } from '@/lib/financeiro/reabertura-do-estorno'
import { situacaoDoPremio } from '@/lib/fidelidade/indicacao'
import { dicaDoCancelamentoDoVoucher } from '@/lib/fidelidade/voucher'
import { estornoDaVendaEmTexto, type ComandaDoPdv } from '@/lib/pdv/situacoes'

/**
 * Conferência 2, Fidelidade (16/12): o que as regras dizem e o sistema não fazia.
 */

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8').replace(/\r\n/g, '\n')
const migrations = path.join(raiz, '..', '..', 'supabase', 'migrations')
const sp = (t: string) => t.replace(/\u00a0/g, ' ')

function ultimaDefinicao(nome: string): string {
  const re = new RegExp(String.raw`create\s+or\s+replace\s+function\s+public\.${nome}\s*\(`, 'i')
  const arquivo = readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()
    .filter(f => re.test(readFileSync(path.join(migrations, f), 'utf8'))).pop()!
  const texto = readFileSync(path.join(migrations, arquivo), 'utf8')
  return texto.slice(texto.search(re))
}

describe('SA-06: um aviso por lote novo de pontos que entra na janela', () => {
  it('o que já foi avisado é o lote, não uma data', () => {
    const corpo = ultimaDefinicao('avisos_de_vencimento')
    expect(corpo).toMatch(/aviso_vencimento_lotes/)
    expect(corpo).not.toMatch(/fidelidade_a_expirar\(v_linha\.conta, coalesce\(v_linha\.avisado/)
  })
})

describe('PG-02: o plano da assinatura sem a fidelidade é como o programa desligado', () => {
  it('a leitura da configuração confere o plano, para toda tela que pergunta se está ligada', () => {
    const l = fonte('lib/fidelidade/leitura.ts')
    const corpo = l.slice(l.indexOf('export async function configDaRede'), l.indexOf('export async function pontosVencendo'))
    expect(corpo).toMatch(/redeTemRecurso\(tenantId, 'fidelidade'\)/)
  })
  it('a rotina do aviso de vencimento também', () => {
    expect(ultimaDefinicao('avisos_de_vencimento')).toMatch(/private\.rede_tem_recurso\(c\.tenant_id, 'fidelidade'\)/)
  })
})

describe('EX-08 e ES-01: os pontos voltam à cliente, e a cobrança volta inteira', () => {
  it('o valor reaberto soma a parte que os pontos e o voucher pagaram', () => {
    expect(ultimaDefinicao('estornar_e_reabrir')).toMatch(/v_tx\.amount \+ coalesce\(v_tx\.loyalty_discount, 0\)/)
  })
  it('a janela diz o mesmo valor que o banco reabre', () => {
    const a = fonte('actions/financial.ts')
    const ini = a.indexOf('export async function reaberturaDoEstorno')
    const corpo = a.slice(ini, a.indexOf('export async function', ini + 10))
    expect(corpo).toContain('loyalty_discount')
    expect(corpo.match(/textoDaReabertura\w+\(Number\(tx\.amount\) \+ daFidelidade, /g)).toHaveLength(3)
  })
  it('pago todo com a fidelidade, a janela não diz que o dinheiro volta', () => {
    expect(sp(textoDaReaberturaDoPrePago(5, 'na ficha', null, true)))
      .toBe('O pré-pago volta a ter R$ 5,00 a receber. Para desfazer a venda, cancele a sessão pré-paga na ficha.')
    expect(sp(textoDaReaberturaDoPlano(300, 'aqui', null, true))).toBe('O plano volta a ter R$ 300,00 a receber. Para desfazer a venda:')
    expect(sp(textoDaReaberturaDoPacote(1000, 0, 5, 'aqui', null, true))).toBe('O pacote volta a ter R$ 1.000,00 a receber. Para desfazer a venda:')
  })
})

describe('EX-08: a comanda da venda estornada diz a parte dos pontos e do voucher', () => {
  const hora = () => '09:27'
  const comanda = (estorno: Record<string, unknown>, emAberto = 80) => ({
    origem: 'VENDA', emAberto,
    estornoAnterior: { quando: '2026-12-16T12:27:00Z', valor: 75, forma: 'PIX', vezes: 1, desconto: 0, fidelidade: 5, voucher: null, ...estorno },
  }) as unknown as ComandaDoPdv
  it('com dinheiro junto', () => {
    expect(sp(estornoDaVendaEmTexto(comanda({}), hora)!)).toBe('Estornada às 09:27 — R$ 75,00, Pix, com R$ 5,00 da fidelidade: o valor voltou a receber.')
    expect(sp(estornoDaVendaEmTexto(comanda({ voucher: 'Mimo' }), hora)!)).toBe('Estornada às 09:27 — R$ 75,00, Pix, com o voucher “Mimo” (R$ 5,00): o valor voltou a receber.')
    expect(sp(estornoDaVendaEmTexto(comanda({}, 0), hora)!)).toBe('Recebida de novo depois do estorno das 09:27 (R$ 75,00, Pix, com R$ 5,00 da fidelidade).')
  })
  it('paga toda com os pontos: sem "R$ 0,00"', () => {
    expect(sp(estornoDaVendaEmTexto(comanda({ valor: 0, forma: null, fidelidade: 80 }), hora)!)).toBe('Estornada às 09:27 — R$ 80,00 da fidelidade: o valor voltou a receber.')
  })
})

describe('A23 da 10ª: pago todo com os pontos se desfaz, em toda porta do estorno', () => {
  it('a janela pergunta ao servidor, e o botão da ficha, do PDV e do atendimento diz "Desfazer o pagamento"', () => {
    expect(fonte('components/shared/confirmar-estorno.tsx')).toMatch(/r\.pagoSemDinheiro/)
    expect(fonte('components/shared/acoes-do-lancamento-da-ficha.tsx')).toMatch(/l\.valor === 0 && !l\.metodo \? 'Desfazer o pagamento' : 'Estornar'/)
  })
})

describe('BO-04 e BO-08: a indicação diz o que aconteceu', () => {
  it('sem prêmio: o motivo vale também para a recompensa arquivada na hora do pagamento', () => {
    const t = situacaoDoPremio({ id: 'i', nome: 'Jussara', premioEm: null, estornadoEm: null, jaPagou: true }, { fidelidadeLigada: true, premio: 'RECOMPENSA' })
    expect(t).toBe('sem prêmio: o primeiro pagamento dela foi antes da indicação ou sem um prêmio valendo')
  })
  it('cancelar o voucher que não custou pontos não promete pontos de volta', () => {
    expect(dicaDoCancelamentoDoVoucher(0)).toBe('Este voucher não custou pontos')
    expect(dicaDoCancelamentoDoVoucher(500)).toBe('Os pontos voltam ao cliente')
    expect(fonte('components/branch/vouchers-do-cliente.tsx')).toContain('dicaDoCancelamentoDoVoucher(v.points_cost)')
  })
})
