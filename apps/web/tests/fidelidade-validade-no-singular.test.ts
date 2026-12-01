import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validadeDaRecompensa } from '@/lib/fidelidade/formato'

/**
 * D10 da 48ª simulação (princípio 3: o mesmo texto da configuração): na ficha,
 * a recompensa de 1 dia dizia "vale 1 dias"; a configuração diz "vale 1 dia".
 * As duas telas usam o mesmo texto.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('a validade da recompensa no singular', () => {
  it('"vale 1 dia" e "vale 30 dias"', () => {
    expect(validadeDaRecompensa(1)).toBe('vale 1 dia')
    expect(validadeDaRecompensa(30)).toBe('vale 30 dias')
  })
  it('a ficha e a configuração usam o mesmo texto', () => {
    for (const f of ['components/branch/vouchers-do-cliente.tsx', 'components/admin/fidelidade-catalogo.tsx']) {
      const s = fonte(f)
      expect(s, f).toContain('validadeDaRecompensa(r.validity_days)')
      expect(s, f).not.toMatch(/vale \{r\.validity_days\} dias/)
    }
  })
  it('o mesmo plural nos pontos: o mínimo, o saldo e os pontos que os pagamentos deram', async () => {
    const { calcularDescontoComPontos } = await import('@/lib/fidelidade/resgate')
    const regras = { valorDoPonto: 0.1, minimo: 1, tetoPct: 100 }
    // R70 (o Heitor, 30/11: "Sem a ou o, somente 'cliente tem'").
    expect(calcularDescontoComPontos({ saldo: 1, preco: 100, pedido: 5, regras }).motivo).toBe('Saldo de pontos insuficiente: cliente tem 1 ponto.')
    expect(calcularDescontoComPontos({ saldo: 10, preco: 100, pedido: 1, regras: { ...regras, minimo: 2 } }).motivo).toBe('O mínimo para usar pontos é 2 pontos.')
    for (const f of ['components/shared/pontos-na-venda.tsx', 'components/shared/receber-atendimento.tsx']) {
      expect(fonte(f), f).not.toMatch(/Mínimo de \$\{[^}]+\} pontos/)
    }
    expect(fonte('components/shared/cancelar-pacote.tsx')).not.toMatch(/toLocaleString\('pt-BR'\)\} pontos<\/strong>/)
  })
})
