import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

/**
 * D1 da 9ª simulação (2026-11-07): a "Reativação 60 dias" gravava
 * `max_days_since_visit: 60`, e nem a prévia nem o disparo o passavam ao
 * banco: ativada, iria a TODA cliente. A conta é uma só, usada pela prévia, pelo
 * disparo e pelo cron. Desde 18/12 (o Heitor: "criar esses publicos
 * personalizados para os disparos") essa conta é a do público salvo
 * (lib/publicos/ler.ts, `publico_clientes` no banco), não mais
 * `filtrosDaCampanha`. O resultado regra a regra está em
 * `e2e/campanha-cada-filtro-chega.spec.ts` e `e2e/publicos-migracao.spec.ts`.
 */
const fonte = (arquivo: string) => fs.readFileSync(path.resolve(__dirname, '..', arquivo), 'utf8')

describe('a prévia, o disparo e o cron contam o mesmo público', () => {
  it('o cron decide a data pelo gatilho-de-hoje e manda pelo disparo da campanha', () => {
    // O cron decide a data de todo ano por lib/notifications/gatilho-de-hoje
    // (D10 da 12ª: a mesma conta do "Quem receberia hoje" do detalhe) e manda
    // ao público pelo disparo (MK1, 2026-11-14: o gatilho de cada cliente
    // saiu da campanha).
    const cron = fonte('app/api/cron/notification-campaigns/route.ts')
    expect(cron, 'o cron decide a data pelo gatilho-de-hoje').toContain("from '@/lib/notifications/gatilho-de-hoje'")
    expect(cron, 'e manda pelo disparo da campanha').toContain('dispatchCampaignInline(')
  })
  it('os três leem o público por lib/publicos/ler, sem montar filtro à mão', () => {
    for (const arquivo of ['actions/notification-campaigns.ts', 'lib/notifications/disparo-de-campanha.ts', 'lib/notifications/gatilho-de-hoje.ts']) {
      expect(fonte(arquivo), arquivo).toContain("from '@/lib/publicos/ler'")
      expect(fonte(arquivo), arquivo).not.toMatch(/clientes_do_publico|lib\/clientes\/publico|genders:/)
    }
    // A campanha que ainda guarda as regras nela é traduzida, nunca tomada por "todas".
    for (const arquivo of ['lib/notifications/disparo-de-campanha.ts', 'lib/notifications/gatilho-de-hoje.ts']) {
      expect(fonte(arquivo), arquivo).toContain('publicoDaCampanha(')
    }
  })
})
