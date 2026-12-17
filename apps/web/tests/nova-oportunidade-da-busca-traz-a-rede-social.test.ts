import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

vi.mock('server-only', () => ({}))

/**
 * A "Nova oportunidade" aberta pela busca do topo (a pessoa do CRM sem
 * oportunidade, `?contato=`) vinha com o telefone e o e-mail, sem a rede
 * social que o contato tem (Conferência 2, CR6). Traz, como a aberta pelo
 * inbox (o Heitor, 17/12, fora da lista: "Corrigir").
 */

const contato = { id: 'k1', name: 'Bia', phone: '5548999990000', email: 'bia@x.com', social_media: '@bia.estetica' }
function consulta(tabela: string) {
  let colunas = '*'
  const cadeia: Record<string, unknown> = {}
  const devolve = () => cadeia
  for (const m of ['eq', 'is', 'limit', 'order']) cadeia[m] = devolve
  cadeia.select = (c: string) => { colunas = c; return cadeia }
  cadeia.maybeSingle = devolve
  cadeia.then = (ok: (r: unknown) => unknown) => {
    if (tabela === 'leads') return ok({ data: null, error: null, count: 0 })
    const pedidas = colunas.split(',').map(s => s.trim())
    return ok({ data: Object.fromEntries(Object.entries(contato).filter(([k]) => pedidas.includes(k))), error: null })
  }
  return cadeia
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => consulta(t) }) }))

describe('a "Nova oportunidade" da busca traz a rede social do contato', () => {
  it('a pessoa do novo card leva a rede social dela', async () => {
    const { pessoaParaNovoLead } = await import('@/lib/crm/pessoa-para-novo-lead')
    const p = await pessoaParaNovoLead('t', 'k1')
    expect(p).toMatchObject({ nome: 'Bia', telefone: '5548999990000', email: 'bia@x.com', social: '@bia.estetica' })
  })

  it('o formulário abre com ela no campo "Rede social"', () => {
    const fonte = readFileSync(path.join(__dirname, '..', 'components/branch/crm-lead-modal.tsx'), 'utf8')
    expect(fonte).toMatch(/defaultValue=\{existing\?\.social_media \?\? pessoa\?\.social \?\? ''\}/)
  })
})
