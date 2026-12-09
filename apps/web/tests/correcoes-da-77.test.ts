import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * As correções da 77ª simulação (2026-12-09). O D1 (a aba de relatório com o cargo na
 * Auditoria) se prova em e2e/auditoria-aba-de-relatorio-do-cargo-da-77.spec.ts.
 */
const raiz = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8')

describe('A1 da 77ª: o "Configurar →" do Meta Ads só para quem muda a configuração da rede (CLAUDE.md §11 e §14, CU-03)', () => {
  it('o painel esconde o link de quem não muda a configuração da rede', () => {
    const v = ler('components/admin/admin-dashboard-view.tsx')
    expect(v).toMatch(/\{mudaAConfigDaRede && <Link href="\/admin\/settings\?tab=integrations"/)
    expect(ler('app/admin/dashboard/page.tsx')).toMatch(/mudaAConfigDaRede=\{mexeNaConfigDaRede\(ctx\)\}/)
  })
})

describe('A2 da 77ª: salvar a automação não apaga a descrição que o editor não manda (princípio 3, AD-21)', () => {
  it('a descrição só muda quando vem no pedido', () => {
    const a = ler('actions/automacoes.ts')
    expect(a).not.toMatch(/descricao: input\.descricao \?\? null,\s*\n\s*grafo:\s*input\.grafo/)
    expect(a).toMatch(/\.\.\.\(input\.descricao !== undefined \? \{ descricao: input\.descricao \} : \{\}\)/)
  })
})
