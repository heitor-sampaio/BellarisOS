import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * R91 (o Heitor, 04/12, "A mesma frase das outras"): a comissão do
 * procedimento, a configuração das comissões e a do crediário recusam com
 * "Esta configuração é só da Admin da rede.", como as outras configurações da
 * rede toda; e a nota do quadro de oportunidades diz a mesma frase e quem muda.
 */

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')

describe('R91: a frase da configuração da rede', () => {
  it('a nota do quadro diz a frase e quem muda, pelo nome', async () => {
    const { avisoDosFunis, CONFIG_DA_REDE } = await import('@/lib/configuracao-da-rede')
    const quem = { isNetworkAdmin: false }
    expect(avisoDosFunis(quem, [])).toBe(CONFIG_DA_REDE)
    expect(avisoDosFunis(quem, ['Clotilde'])).toBe('Esta configuração é só da Admin da rede. Quem muda: Clotilde.')
    expect(avisoDosFunis(quem, ['Clotilde', 'Neusa', 'Ivone']))
      .toBe('Esta configuração é só da Admin da rede. Quem muda: Clotilde, Neusa e Ivone.')
    expect(avisoDosFunis({ isNetworkAdmin: true }, ['Clotilde'])).toBeNull()
  })

  it('os dois quadros leem as Admins ativas para a nota', () => {
    for (const f of ['app/[slug]/oportunidades/page.tsx', 'app/admin/oportunidades/page.tsx']) {
      expect(fonte(f), f).toMatch(/adminsAtivasDaRede\(/)
      expect(fonte(f), f).toMatch(/avisoDosFunis\(ctx, /)
    }
  })

  it('as três recusas das comissões são a frase da rede, sem frase própria', () => {
    const corpo = fonte('actions/comissoes.ts')
    expect(corpo).not.toMatch(/vale para a rede inteira: quem muda/)
    expect(corpo.match(/!mexeNaConfigDaRede\(ctx\)\) return \{ error: CONFIG_DA_REDE \}/g)?.length ?? 0).toBe(3)
  })
})
