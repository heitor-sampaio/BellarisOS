import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { comissaoSobreABase } from '@/lib/comissoes/config'

/**
 * D7 da 49ª simulação (comissoes:CB-01, "sobre o valor inteiro (sem tirar a taxa nem o insumo; os pontos e o voucher
 * usados não saem dele)"; princípio 3): depois da R55 (o Heitor, 29/11: "Troca os nomes"), o rótulo da base cheia
 * passou a começar por "sobre", e a configuração antepunha "sobre a" — "a comissão é sobre a sobre o valor inteiro".
 * O "sobre" vai uma vez só; o rótulo da R55 não muda.
 */
const WEB = join(__dirname, '..')

describe('D7 da 49ª: a frase da base na configuração das comissões', () => {
  it('a base cheia: "sobre o valor inteiro (…)", sem "sobre a sobre"', () => {
    expect(comissaoSobreABase({ desconta_taxa: false, desconta_insumos: false, base_com_pontos: 'PRECO' }))
      .toBe('sobre o valor inteiro (sem tirar a taxa nem o insumo; os pontos e o voucher usados não saem dele)')
  })
  it('a base com algo descontado: "sobre a base sem …"', () => {
    expect(comissaoSobreABase({ desconta_taxa: true, desconta_insumos: false, base_com_pontos: 'PRECO' }))
      .toBe('sobre a base sem a taxa da maquininha (os pontos e o voucher usados não saem dela)')
    expect(comissaoSobreABase({ desconta_taxa: false, desconta_insumos: false, base_com_pontos: 'VALOR_PAGO' }))
      .toBe('sobre a base sem os pontos e o voucher usados (sem taxa nem insumo descontados)')
  })
  it('a tela usa a frase, sem antepor "sobre a" ao rótulo', () => {
    const t = readFileSync(join(WEB, 'components', 'admin', 'settings-comissoes.tsx'), 'utf8')
    expect(t).not.toMatch(/sobre a \$\{rotuloDaBase\(/)
    expect(t).toContain('Nada é descontado: a comissão é ${comissaoSobreABase(c)}.')
  })
})
