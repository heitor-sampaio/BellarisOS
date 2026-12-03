import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * D1 da 66ª simulação (plataforma:CG-17; princípio 3). Quem tem os Cargos em
 * Ver abria a aba Cargos e lia só "Esta configuração é só da Admin da rede.",
 * sem a lista dos cargos nem a matriz; a aba Fichas em Ver caía no mesmo
 * caminho (`daRedeToda` zerava o conteúdo de toda aba da rede toda).
 *
 * A regra é a fala do Heitor de 25/11, "8 - a": "o nível passa a se chamar
 * 'Ver': a pessoa abre a aba e lê, como já acontece". Mudar segue só da Admin
 * da rede (o Heitor, 18/11: "Configuração da rede toda só pela conta admin"):
 * quem só lê vê a lista e a matriz, sem botão de mudar.
 */
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/admin/settings',
  useSearchParams: () => new URLSearchParams('tab=permissions'),
}))
vi.mock('sonner', () => ({ toast: { success: () => {}, warning: () => {}, error: () => {} } }))
vi.mock('@/actions/roles', () => ({
  createRole: async () => undefined, updateRole: async () => undefined,
  deleteRole: async () => undefined, duplicarCargo: async () => undefined,
}))
vi.mock('@/actions/permissions', () => ({ saveRolePermissions: async () => undefined }))
vi.mock('@/actions/fichas', () => ({
  criarFicha: async () => ({}), atualizarFicha: async () => ({}), apagarFicha: async () => ({}), definirFichaAtiva: async () => ({}),
}))
vi.mock('@/actions/pre-atendimento', () => ({
  salvarFichaDePreAtendimento: async () => ({}), definirEnvioDoPreAtendimento: async () => ({}),
}))

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const CARGOS = [
  { id: 'r-adm', key: 'NETWORK_ADMIN', label: 'Admin da rede', is_system: true, memberCount: 1, inboxCaixas: 'todas' as const },
  { id: 'r-rec', key: 'RECEPCAO_X', label: 'Recepção Cagaita', is_system: false, memberCount: 2, inboxCaixas: 'todas' as const },
]
const MATRIZ = { 'r-rec': { agenda: { level: 'MANAGE' as const }, clients: { level: 'VIEW' as const } } }

const FICHA = {
  id: 'f1', name: 'Peeling químico', isActive: true,
  rows: [{ id: 'l1', fields: [{ id: 'c1', type: 'text' as const, label: 'Região tratada' }] }],
}

describe('D1 da 66ª: o que a aba da rede toda mostra a quem não é a Admin da rede', () => {
  it('Cargos e Fichas abrem só para ler; Geral também; as outras dizem de quem são, sem o conteúdo', async () => {
    const { oQueAAbaMostra } = await import('@/lib/configuracoes/abas')
    expect(oQueAAbaMostra('permissions', false)).toEqual({ conteudo: 'permissions', soLeitura: true, daRedeToda: true })
    expect(oQueAAbaMostra('fichas', false)).toEqual({ conteudo: 'fichas', soLeitura: true, daRedeToda: true })
    expect(oQueAAbaMostra('general', false)).toEqual({ conteudo: 'general', soLeitura: true, daRedeToda: true })
    for (const aba of ['tags', 'integrations', 'documentos', 'importacoes', 'comissoes'] as const) {
      expect(oQueAAbaMostra(aba, false), aba).toEqual({ conteudo: null, soLeitura: false, daRedeToda: true })
    }
  })

  it('controle: a Admin da rede edita, e a aba que é da pessoa abre como sempre', async () => {
    const { oQueAAbaMostra } = await import('@/lib/configuracoes/abas')
    expect(oQueAAbaMostra('permissions', true)).toEqual({ conteudo: 'permissions', soLeitura: false, daRedeToda: false })
    expect(oQueAAbaMostra('fichas', true)).toEqual({ conteudo: 'fichas', soLeitura: false, daRedeToda: false })
    expect(oQueAAbaMostra('unidade', false)).toEqual({ conteudo: 'unidade', soLeitura: false, daRedeToda: false })
    expect(oQueAAbaMostra('lgpd', false)).toEqual({ conteudo: 'lgpd', soLeitura: false, daRedeToda: false })
  })

  it('a tela decide por oQueAAbaMostra e leva o "só para ler" ao editor de cargos e à aba de fichas', () => {
    const tela = fonte('app/_shared/configuracoes.tsx')
    expect(tela).toMatch(/oQueAAbaMostra\(activeTab, mexeNaConfigDaRede\(ctx\)\)/)
    expect(tela).not.toMatch(/daRedeToda && activeTab !== 'general' \? null : activeTab/)
    expect(tela).toMatch(/<RolesEditor[\s\S]*?soLeitura=\{soLeitura\}[\s\S]*?\/>/)
    expect(tela).toMatch(/<AbaDeFichas[\s\S]*?soLeitura=\{soLeitura\}[\s\S]*?\/>/)
  })
})

describe('D1 da 66ª: a aba Cargos para quem só lê', () => {
  it('a lista dos cargos e a matriz do escolhido, sem Novo, Renomear, Duplicar, Excluir nem Salvar', async () => {
    const { RolesEditor } = await import('@/components/admin/roles-editor')
    const html = renderToStaticMarkup(createElement(RolesEditor, {
      roles: CARGOS, permsByRole: MATRIZ, tabsByRole: {}, canSeeTeam: false, soLeitura: true,
    } as Parameters<typeof RolesEditor>[0]))
    expect(html).toContain('Recepção Cagaita')
    expect(html).toContain('Admin da rede')
    expect(html).toContain('data-modulo="agenda"')
    expect(html, 'a matriz travada').toMatch(/<fieldset disabled=""/)
    expect(html).not.toContain('Salvar acessos')
    expect(html).not.toContain('title="Renomear"')
    expect(html).not.toContain('data-duplicar-cargo')
    expect(html).not.toContain('title="Excluir"')
    expect(html).not.toMatch(/<\/svg> ?Novo<\/button>/)
  })

  it('controle: a Admin da rede tem os botões', async () => {
    const { RolesEditor } = await import('@/components/admin/roles-editor')
    const html = renderToStaticMarkup(createElement(RolesEditor, {
      roles: CARGOS, permsByRole: MATRIZ, tabsByRole: {}, canSeeTeam: false,
    }))
    expect(html).toContain('Salvar acessos')
    expect(html).toContain('title="Renomear"')
    expect(html).toContain('data-duplicar-cargo')
    expect(html).not.toMatch(/<fieldset disabled=""/)
  })
})

describe('D1 da 66ª: a aba Fichas para quem só lê', () => {
  const pre = {
    ficha: { id: 'p1', name: 'Ficha de saúde', rows: FICHA.rows }, envio: true, validadeMeses: 12, podePersonalizar: true,
  }

  it('as fichas de atendimento e a ficha de saúde, cada uma com "Ver", sem criar, editar, ativar, excluir nem salvar', async () => {
    const { AbaDeFichas } = await import('@/components/admin/aba-de-fichas')
    const html = renderToStaticMarkup(createElement(AbaDeFichas, {
      preAtendimento: pre, fichas: { forms: [FICHA] }, soLeitura: true,
    } as Parameters<typeof AbaDeFichas>[0]))
    expect(html).toContain('Peeling químico')
    expect(html).toContain('data-ver-ficha')
    expect(html).toContain('data-ver-perguntas')
    expect(html).not.toContain('Nova ficha de atendimento')
    expect(html).not.toContain('data-desativar-ficha')
    expect(html).not.toContain('title="Editar a ficha de atendimento"')
    expect(html).not.toContain('title="Excluir a ficha de atendimento"')
    expect(html).not.toContain('Editar perguntas')
    expect(html).not.toContain('Salvar o envio')
    expect(html, 'o envio só para ler').toMatch(/type="checkbox"[^>]*disabled=""|disabled=""[^>]*type="checkbox"/)
  })

  it('controle: a Admin da rede cria, edita e salva', async () => {
    const { AbaDeFichas } = await import('@/components/admin/aba-de-fichas')
    const html = renderToStaticMarkup(createElement(AbaDeFichas, { preAtendimento: pre, fichas: { forms: [FICHA] } }))
    expect(html).toContain('Nova ficha de atendimento')
    expect(html).toContain('title="Editar a ficha de atendimento"')
    expect(html).toContain('Editar perguntas')
    expect(html).toContain('Salvar o envio')
  })
})
