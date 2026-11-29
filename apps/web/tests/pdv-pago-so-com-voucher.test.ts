import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { recebidaAgoraEmTexto, pagoSoComFidelidadeEmTexto, type ComandaDoPdv } from '@/lib/pdv/situacoes'

/**
 * A8 da 46ª (princípio 3): o atendimento pago só com o voucher fechava no PDV com "Recebido R$ 0,00 (Sem forma de
 * pagamento)", enquanto o lançamento dizia "Pago com o voucher “…”: R$ 150,00". O PDV diz o mesmo que o
 * lançamento (`textoDoPagoSemDinheiro`): pago com o voucher (ou com os pontos), com o valor.
 */

const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8').replace(/\r/g, '')
const sp = (s: string | null | undefined) => s?.replace(/\s/g, ' ')
const comanda = (mais: Partial<ComandaDoPdv>): ComandaDoPdv => ({
  id: 'c', numero: 1, origem: 'ATENDIMENTO', abertaEm: '2026-11-29T09:00:00Z', canceladaEm: null, canceladaMotivo: null,
  clienteId: 'cl', cliente: 'Benilde', agendamentoId: 'ag', procedimento: 'Peeling', profissional: 'Sofia', agendadoPara: null,
  atendimento: 'COMPLETED', valor: 0, paga: true, pagaEm: '2026-11-29T15:10:00Z', recebido: 0, forma: null, estornada: false,
  planoId: null, emAberto: 0, parcelasEmAberto: 0, proximaParcela: null, produtos: 0, jaPago: 0,
  formas: [], desconto: 0, fidelidade: 150, voucher: 'Peeling grátis', estornoAnterior: null,
  ...mais,
} as ComandaDoPdv)

describe('a comanda paga só com o voucher ou com os pontos', () => {
  it('o aviso do que acabou de ser recebido diz o voucher e o valor', () => {
    expect(sp(recebidaAgoraEmTexto(comanda({}))))
      .toBe('Pago com o voucher “Peeling grátis”: R$ 150,00. A comanda saiu das abertas e está em “Fechadas hoje”.')
  })
  it('só com os pontos, "Pago com pontos"', () => {
    expect(sp(pagoSoComFidelidadeEmTexto(comanda({ voucher: null, fidelidade: 40 })))).toBe('Pago com pontos: R$ 40,00')
  })
  it('com dinheiro junto, o recebido de sempre', () => {
    const c = comanda({ recebido: 50, forma: 'PIX', formas: [{ forma: 'PIX', vezes: 1, valor: 50 }], fidelidade: 100 })
    expect(pagoSoComFidelidadeEmTexto(c)).toBeNull()
    expect(sp(recebidaAgoraEmTexto(c))).toBe('Recebido R$ 50,00 (Pix). A comanda saiu das abertas e está em “Fechadas hoje”.')
  })
  it('a linha da comanda paga diz o mesmo, no lugar de "Sem forma de pagamento · R$ 0,00 recebidos"', () => {
    const t = ler('components/shared/pdv/pdv-tela.tsx')
    expect(t).toMatch(/pagoSoComFidelidadeEmTexto\(c\) \?\?/)
  })
})
