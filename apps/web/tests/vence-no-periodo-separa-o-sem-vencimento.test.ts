import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * R105 (o Heitor, 10/12, na página de perguntas): "A nota separa o sem
 * vencimento (a proposta)". O "Vence no período" do cartão "A receber · em
 * aberto" somava o a receber sem vencimento, contado pelo dia em que foi criado
 * (FN-09): na reprodução da R101, a nota dizia "Vence no período: R$ 250,00" e a
 * única linha do mês dizia "Sem vencimento". Agora a nota separa os dois:
 * "Vence no período: R$ 0,00 · sem vencimento: R$ 250,00". O total em aberto e
 * o resto do Financeiro não mudam.
 */

const rpc = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }))

const raiz = join(__dirname, '..')
const fonte = (arquivo: string) => readFileSync(join(raiz, arquivo), 'utf8')
const texto = (html: string) => html.replace(/<[^>]+>/g, '').replace(/ /g, ' ')

describe('R105: a nota do A receber separa o sem vencimento', () => {
  it('a nota diz o que vence e, à parte, o sem vencimento', async () => {
    const { NotaDoVencimento } = await import('@/components/shared/nota-do-vencimento')
    const html = renderToStaticMarkup(createElement(NotaDoVencimento, {
      noTopoOEmAberto: true, valor: 250, venceNoPeriodo: 0, semVencimento: 250, proximo: null, emAbertoTotal: 250,
    }))
    expect(texto(html)).toContain('Vence no período: R$ 0,00 · sem vencimento: R$ 250,00')
  })

  it('sem o a receber sem vencimento, a nota fica como era', async () => {
    const { NotaDoVencimento } = await import('@/components/shared/nota-do-vencimento')
    const html = renderToStaticMarkup(createElement(NotaDoVencimento, {
      noTopoOEmAberto: true, valor: 100, venceNoPeriodo: 100, semVencimento: 0, proximo: null, emAbertoTotal: 450,
    }))
    expect(texto(html)).toContain('Vence no período: R$ 100,00')
    expect(texto(html)).not.toContain('sem vencimento')
  })

  it('o banco devolve as duas partes, e getEmAberto as passa adiante', async () => {
    const sql = readdirSync(join(raiz, '../../supabase/migrations'))
      .filter(f => f.endsWith('.sql')).sort()
      .map(f => readFileSync(join(raiz, '../../supabase/migrations', f), 'utf8'))
      .filter(s => /function public\.metrics_em_aberto\(/.test(s)).at(-1) ?? ''
    expect(sql).toMatch(/a_receber_vence numeric/)
    expect(sql).toMatch(/a_receber_sem_vencimento numeric/)
    expect(sql).toMatch(/due_date is null/)

    rpc.mockResolvedValueOnce({ data: [{ a_receber: 250, a_pagar: 0, a_receber_vence: 0, a_receber_sem_vencimento: 250 }], error: null })
    const { getEmAberto } = await import('@/lib/metrics/queries')
    const r = await getEmAberto({ tenantId: 't1', branchIds: null, from: new Date(), to: new Date() })
    expect(r).toMatchObject({ aReceber: 250, aReceberVence: 0, aReceberSemVencimento: 250 })
  })

  it('os dois Financeiros passam as partes à nota', () => {
    expect(fonte('components/branch/financial-hub.tsx'))
      .toMatch(/venceNoPeriodo=\{emAberto\.aReceberVence\} semVencimento=\{emAberto\.aReceberSemVencimento\}/)
    expect(fonte('components/admin/admin-financial-view.tsx'))
      .toMatch(/venceNoPeriodo=\{aReceberVence\} semVencimento=\{aReceberSemVencimento\}/)
  })
})
