import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

/**
 * A12 da 52ª simulação (CP-09: "A campanha se ativa, se pausa e se arquiva";
 * princípio 7): a campanha Concluída (a imediata que já saiu, a agendada que
 * passou) não tinha "Arquivar" — nem na lista, nem no detalhe —, e ficava na
 * lista para sempre. Só a já arquivada não se arquiva de novo.
 */

const fonte = (arquivo: string) => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8')

describe('quem se arquiva', () => {
  it('a concluída se arquiva; a arquivada, não', async () => {
    const { campanhaSeArquiva } = await import('@/lib/notifications/acoes-da-campanha')
    expect(campanhaSeArquiva('COMPLETED')).toBe(true)
    expect(campanhaSeArquiva('ARCHIVED')).toBe(false)
    for (const s of ['DRAFT', 'ACTIVE', 'PAUSED']) expect(campanhaSeArquiva(s)).toBe(true)
  })
  it('a lista e o detalhe decidem por ela', () => {
    for (const arquivo of ['components/admin/notification-campaigns-list.tsx', 'app/admin/notificacoes/[id]/page.tsx']) {
      const f = fonte(arquivo)
      expect(f, arquivo).toMatch(/campanhaSeArquiva\(/)
      expect(f, arquivo).not.toMatch(/!\['ARCHIVED', 'COMPLETED'\]\.includes\((c|campaign)\.status\) && \(\s*(<IconBtn|<form action=\{async \(\) => \{ 'use server'; await archiveCampaign)/)
    }
  })
})
