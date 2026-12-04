import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D1 da 69ª (comissoes:CF-11, princípio 3): "na rede com mais de uma unidade,
 * a tela diz" que o fechamento é por unidade. A frase sumia para quem alcança
 * uma unidade só numa rede de duas (Financeiro em Gerenciar, só uma unidade):
 * `porUnidade` contava as unidades que a tela recebe (as da pessoa) e as do
 * resumo, não as da REDE.
 *
 * A conta é das unidades de leitura da rede (`unidadesParaLer`), feita no
 * servidor; à tela vai só o sim ou o não (nada da outra unidade: nome, número).
 */
const raiz = join(__dirname, '..')
const tela = readFileSync(join(raiz, 'components/shared/financeiro-comissoes.tsx'), 'utf8')
const corpo = readFileSync(join(raiz, 'app/_shared/comissoes-da-equipe.tsx'), 'utf8')

describe('D1 da 69ª: o fechamento por unidade se diz pelas unidades da REDE', () => {
  it('a tela decide pela marca que o servidor manda, não pelas unidades dela nem pelo resumo', () => {
    const linha = tela.split(/\r?\n/).find(l => /const porUnidade =/.test(l)) ?? ''
    expect(linha).toMatch(/p\.redeComVariasUnidades/)
    expect(linha).not.toMatch(/p\.unidades/)
    expect(linha).not.toMatch(/p\.resumo/)
  })

  it('a marca é obrigatória na tela (quem a monta não a esquece)', () => {
    expect(tela).toMatch(/^\s*redeComVariasUnidades:\s*boolean/m)
  })

  it('o corpo conta as unidades de leitura da rede e manda só o sim ou o não', () => {
    expect(corpo).toMatch(/redeComVariasUnidades=\{redeComVariasUnidades\}/)
    expect(corpo).toMatch(/const redeComVariasUnidades = \(await unidadesParaLer\(ctx\.tenantId!?, \{ periodo: JANELA_DAS_COMISSOES\(\) \}\)\)\.length > 1/)
  })

  // Revisão da 69ª: sem o período, a unidade desativada que só tem movimento
  // antigo (a comissão paga meses atrás) não conta, e a frase sumia na rede
  // que a página mostra com duas unidades. A conta usa a MESMA janela das
  // páginas (400 dias), num lugar só.
  it('a conta usa a mesma janela das páginas, num lugar só', () => {
    const paginas = ['app/admin/financeiro/comissoes/page.tsx', 'app/[slug]/financeiro/comissoes/page.tsx']
      .map(f => readFileSync(join(raiz, f), 'utf8'))
    for (const pg of paginas) {
      expect(pg).toMatch(/unidadesParaLer\(ctx\.tenantId!?, \{\s*periodo: JANELA_DAS_COMISSOES\(\)/)
      expect(pg).not.toMatch(/400 \* 86_400_000/)
    }
  })
})
