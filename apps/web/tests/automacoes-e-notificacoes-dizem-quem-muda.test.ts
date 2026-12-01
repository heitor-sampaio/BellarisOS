import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * D5 da 55ª (CU-01 e CU-03): as Automações e as Notificações (campanhas) são
 * configuração da rede toda, e quem só as vê não lia "Esta configuração é só da
 * Admin da rede." nem "Quem muda: …" — o aviso pedia o módulo em Gerenciar, e
 * desde 24/11 esses módulos só têm Sem acesso e Ver (`MODULE_LEVELS`). As
 * Notificações ainda convidavam a "Crie sua primeira campanha".
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const ARQ_DO_AVISO = 'components/shared/aviso-da-config-da-rede.tsx'

describe('D5: o aviso da configuração da rede toda é um só', () => {
  it('diz de quem é e quem muda, pelo nome', async () => {
    expect(existsSync(join(__dirname, '..', ARQ_DO_AVISO)), ARQ_DO_AVISO).toBe(true)
    const { AvisoDaConfigDaRede } = await import('@/components/shared/aviso-da-config-da-rede')
    const html = renderToStaticMarkup(createElement(AvisoDaConfigDaRede, { quemMuda: ['Ana', 'Bia'] }))
    expect(html).toContain('data-config-da-rede')
    expect(html).toContain('Esta configuração é só da Admin da rede.')
    expect(html).toMatch(/data-quem-muda[^>]*>Quem muda: Ana e Bia\.</)
    const so = renderToStaticMarkup(createElement(AvisoDaConfigDaRede, { quemMuda: [] }))
    expect(so).not.toContain('data-quem-muda')
  })

  it('as abas de Configurações, as Automações e as Notificações usam o mesmo aviso', () => {
    expect(fonte('app/_shared/configuracoes.tsx')).toMatch(/<AvisoDaConfigDaRede /)
    expect(fonte('components/admin/automacoes/lista.tsx')).toMatch(/<AvisoDaConfigDaRede /)
    expect(fonte('components/admin/notification-campaigns-list.tsx')).toMatch(/<AvisoDaConfigDaRede /)
  })
})

describe('D5: quem só vê as Automações e as campanhas lê o aviso', () => {
  for (const [pagina, modulo] of [['app/admin/automacoes/page.tsx', 'automations'], ['app/admin/notificacoes/page.tsx', 'marketing']] as const) {
    it(`${pagina}: o aviso não pede o ${modulo} em Gerenciar, e leva quem muda`, () => {
      const t = fonte(pagina)
      expect(t).not.toMatch(new RegExp(`avisoDaRede=\\{[^}]*can\\(ctx, '${modulo}', 'MANAGE'\\)`))
      expect(t).not.toMatch(/const gerencia = can\(ctx, 'marketing', 'MANAGE'\)[\s\S]*avisoDaRede=\{gerencia/)
      expect(t).toMatch(/avisoDaRede=\{!mexeNaConfigDaRede\(ctx\) \? CONFIG_DA_REDE : null\}/)
      expect(t).toMatch(/quemMuda=\{/)
      expect(t).toMatch(/adminsAtivasDaRede\(ctx\.tenantId!\)/)
    })
  }

  it('as Notificações só convidam a criar quem cria', () => {
    const lista = fonte('components/admin/notification-campaigns-list.tsx')
    expect(lista).toMatch(/\{podeEditar && \(\s*<p[^>]*>\s*Crie sua primeira campanha/)
  })
})
