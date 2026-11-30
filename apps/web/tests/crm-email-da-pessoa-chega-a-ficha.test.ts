import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A9 da 51ª (princípio 3: o dado que a rede já deu não some no caminho). O
 * e-mail é da PESSOA (`contacts.email`; o card tem a sua cópia, `leads.email`
 * — crm-inbox.md §9.2.1). A planilha completou o e-mail do contato (a 2ª linha
 * do mesmo telefone), e o card, nascido da 1ª linha, ficou sem: o "Cadastrar
 * como cliente" do card abria sem o e-mail, e a ficha que o "Agendar" do card
 * cria nascia sem ele. Os dois seguem a regra do "Cadastrar como cliente" do
 * inbox (A16 da 5ª): o e-mail da pessoa e, sem ele, o da oportunidade.
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

type Resp = { data: unknown; error: null }
function adminFalso(porTabela: Record<string, unknown>) {
  const pedidas: string[] = []
  return {
    pedidas,
    admin: {
      from: (tabela: string) => {
        pedidas.push(tabela)
        const b: Record<string, unknown> = {}
        for (const op of ['select', 'eq', 'maybeSingle']) b[op] = () => b
        b.then = (ok: (r: Resp) => unknown) => Promise.resolve({ data: porTabela[tabela] ?? null, error: null }).then(ok)
        return b
      },
    } as never,
  }
}

describe('A9 da 51ª: o e-mail da pessoa chega à ficha', () => {
  it('emailParaAFicha: o da pessoa; sem ele, a cópia do card', async () => {
    const { emailParaAFicha } = await import('@/lib/contatos/email-da-pessoa')
    expect(emailParaAFicha('Ana@X.com ', 'velho@x.com')).toBe('ana@x.com')
    expect(emailParaAFicha(null, 'card@x.com')).toBe('card@x.com')
    expect(emailParaAFicha('  ', null)).toBeNull()
  })

  it('o "Agendar" do card acha o e-mail do contato da oportunidade', async () => {
    const { emailDaPessoaDoAgendar } = await import('@/lib/contatos/email-da-pessoa')
    const { admin } = adminFalso({ leads: { email: null, pessoa: { email: 'd09@x.com' } } })
    expect(await emailDaPessoaDoAgendar(admin, 't', { leadId: 'l', conversationId: null })).toBe('d09@x.com')
    const sem = adminFalso({ leads: { email: 'card@x.com', pessoa: { email: null } } })
    expect(await emailDaPessoaDoAgendar(sem.admin, 't', { leadId: 'l', conversationId: null })).toBe('card@x.com')
    const daConversa = adminFalso({ conversations: { pessoa: { email: 'conv@x.com' } } })
    expect(await emailDaPessoaDoAgendar(daConversa.admin, 't', { leadId: null, conversationId: 'c' })).toBe('conv@x.com')
  })

  it('o agendar do CRM passa o e-mail à ficha que NASCE (a que já existe fica como está)', () => {
    const acao = fonte('actions/crm-scheduling.ts')
    expect(acao).toMatch(/emailAoNascer: await emailDaPessoaDoAgendar\(admin, ctx\.tenantId!, \{ leadId: input\.leadId \|\| null, conversationId \}\)/)
    const rapido = fonte('lib/clients/cliente-rapido.ts')
    const insert = rapido.slice(rapido.indexOf(".from('clients')\n    .insert("), rapido.indexOf(".select('id')\n    .single()"))
    expect(insert).toMatch(/input\.emailAoNascer/)
  })

  it('o "Cadastrar como cliente" do card vem com o e-mail da pessoa', () => {
    const quadro = fonte('components/branch/crm-board.tsx')
    expect(quadro).toMatch(/email: emailParaAFicha\(lead\.email_da_pessoa, lead\.email\) \?\? undefined/)
    for (const p of ['app/[slug]/oportunidades/page.tsx', 'app/admin/oportunidades/page.tsx']) {
      const f = fonte(p)
      expect(f, p).toMatch(/emailsDasPessoas\(/)
      expect(f, p).toMatch(/email_da_pessoa:/)
    }
  })
})
