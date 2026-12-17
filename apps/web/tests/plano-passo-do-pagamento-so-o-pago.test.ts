import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rotuloDoPassoDoPagamento } from '@/lib/plano-de-tratamento/textos'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * O passo 3, "Contrato e pagamento", com a régua do PL-20 (o Heitor, 17/12,
 * fora da lista: "Corrigir"; 18/11: "Uma coisa só foi vendida se foi paga."):
 * "Recebido" e "Recebido em parte" contam só o lançamento PAGO. O crediário
 * lançado no PDV sem nada pago dizia "Recebido em parte · R$ 900,00 a
 * receber". A caixa "Falta receber: a comanda do plano está no PDV" segue só
 * para o plano que o PDV ainda não lançou (lançado, a comanda já saiu de lá).
 */
describe('o passo "Contrato e pagamento" conta só o pago', () => {
  it('o passo diz recebido pelo lançamento pago, e a comanda no PDV pelo lançado', () => {
    const acao = ler('actions/treatment-plans.ts')
    expect(acao).toMatch(/recebido:\s+a\.pago,/)
    expect(acao).toMatch(/lancado:\s+a\.recebido,/)
    expect(acao).not.toMatch(/recebido:\s+a\.recebido,/)
  })

  it('a caixa "Falta receber" no PDV só aparece com o plano ainda não lançado', () => {
    expect(ler('components/branch/passos-do-plano.tsx')).toMatch(/!passos\.lancado && !cancelado && \(/)
  })

  it('o crediário sem nada pago: Falta receber, não "Recebido em parte"', () => {
    expect(rotuloDoPassoDoPagamento({ recebido: false, aReceber: 900 })).toEqual({ texto: 'Falta receber', falta: true })
  })
})
