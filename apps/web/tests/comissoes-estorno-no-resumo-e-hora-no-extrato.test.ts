import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * As comissões no Financeiro (comissoes:CF-02, CF-13 e CF-14; princípios 3 e 7).
 *
 * - CF-14: o card de comissões do Financeiro → Resumo dizia "A pagar"/"Paga" na
 *   linha de ESTORNO (a Telma −52,50 e a Salomé −160); o extrato diz "A descontar"
 *   e "Descontada" — a situação do estorno é a do extrato (`situacaoDoLancamento`).
 * - CF-02: a linha do estorno diz "desfaz a comissão das 09:07", e a linha do
 *   extrato só dizia o dia — quem lê não achava a das 09:07. Cada linha diz a hora,
 *   no relógio da unidade dela (o mesmo da hora citada).
 * - CF-13: a prévia do "Fechar e pagar" explicava a tela num parágrafo ("Vira uma
 *   despesa paga… Desmarque o que fica para depois…"). Quem diz o efeito são as
 *   caixas marcadas e o "Pagar agora (1 lançamento fica a pagar)"; fica a frase do
 *   período em curso (CF-12).
 */
const WEB = join(__dirname, '..')
const fonte = (rel: string) => readFileSync(join(WEB, rel), 'utf8')

describe('CF-14: o estorno no card do Resumo diz a situação do extrato', () => {
  it('a leitura do período traz o tipo do lançamento', () => {
    const q = fonte('lib/metrics/queries.ts')
    const corpo = q.slice(q.indexOf('export async function getCommissionsDetail('), q.indexOf('export type Retention'))
    expect(corpo).toMatch(/kind:\s+r\.kind === 'ESTORNO'/)
    expect(fonte('app/[slug]/financeiro/page.tsx')).toMatch(/kind:\s+c\.kind/)
  })
  it('o banco devolve o kind em metrics_commissions_detail', () => {
    const pasta = join(WEB, '..', '..', 'supabase', 'migrations')
    const ultima = readdirSync(pasta).filter(n => n.endsWith('.sql')).sort()
      .map(n => readFileSync(join(pasta, n), 'utf8'))
      .filter(sql => /create\s+(or\s+replace\s+)?function\s+public\.metrics_commissions_detail\s*\(/i.test(sql)).at(-1) ?? ''
    expect(ultima).toMatch(/returns table\([^)]*kind text\)/i)
    expect(ultima).toMatch(/c\.kind/)
    expect(ultima).toMatch(/revoke execute on function public\.metrics_commissions_detail\(uuid, uuid\[\], timestamptz, timestamptz\) from public, anon, authenticated/)
    expect(ultima).toMatch(/grant execute on function public\.metrics_commissions_detail\(uuid, uuid\[\], timestamptz, timestamptz\) to service_role/)
    expect(ultima).toMatch(/notify pgrst, 'reload schema'/)
  })
  it('a linha de estorno do card escreve pela situação do extrato', () => {
    const hub = fonte('components/branch/financial-hub.tsx')
    const card = hub.slice(hub.indexOf('function CommissionsCard('), hub.indexOf('// --- Main Hub'))
    expect(card).toMatch(/item\.kind === 'ESTORNO'/)
    expect(card).toMatch(/situacaoDoLancamento\(\{ kind: 'ESTORNO', status: item\.isPaid \? 'PAID' : 'OPEN' \}\)/)
  })
  it('a situação do estorno: "A descontar" aberto, "Descontada no pagamento" pago', async () => {
    const { situacaoDoLancamento } = await import('@/lib/comissoes/extrato-texto')
    expect(situacaoDoLancamento({ kind: 'ESTORNO', status: 'OPEN' })).toBe('A descontar')
    expect(situacaoDoLancamento({ kind: 'ESTORNO', status: 'PAID' })).toBe('Descontada no pagamento')
  })
})

describe('CF-02: a linha do extrato diz a hora citada no estorno', () => {
  it('o dia e a hora, no relógio dado', async () => {
    const { quandoFoiLancado } = await import('@/lib/comissoes/extrato-texto')
    expect(quandoFoiLancado('2026-11-29T12:07:00Z', 'America/Sao_Paulo')).toBe('29/11/2026 às 09:07')
    // Xapuri (UTC−5): o relógio da unidade.
    expect(quandoFoiLancado('2026-11-29T12:07:00Z', 'America/Rio_Branco')).toBe('29/11/2026 às 07:07')
  })
  it('a tela do extrato e a prévia escrevem a linha com a hora', () => {
    const tela = fonte('components/shared/financeiro-comissoes.tsx')
    const extrato = tela.slice(tela.indexOf('function Extrato('), tela.indexOf('function LinhaDeFechamento('))
    expect(extrato).toContain('quandoFoiLancado(l.releasedAt, fusoDe(l))')
    const fechar = tela.slice(tela.indexOf('function Fechar('), tela.indexOf('function Extrato('))
    expect(fechar).toContain('quandoFoiLancado(l.releasedAt, fusoDe(l))')
  })
})

describe('CF-13: a prévia do fechamento não explica a tela num parágrafo', () => {
  const tela = fonte('components/shared/financeiro-comissoes.tsx')
  const fechar = tela.slice(tela.indexOf('function Fechar('), tela.indexOf('function Extrato('))
  it('saiu o parágrafo que explicava', () => {
    expect(fechar).not.toContain('Vira uma despesa paga no financeiro da unidade.')
    expect(fechar).not.toContain('Desmarque o que fica para depois')
  })
  it('ficam a frase do período em curso (CF-12), as caixas e o "Pagar agora"', () => {
    expect(fechar).toContain('ainda está em curso')
    expect(fechar).toContain('data-lancamentos-do-fechamento')
    expect(fechar).toContain('data-pagar-agora')
  })
})
