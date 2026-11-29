import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { haAvisosNoDashboard } from '@/lib/dashboard/avisos'

/**
 * D8 da 48ª simulação (princípio 3): o dashboard dizia "Tudo em ordem" junto
 * do aviso vermelho da parcela vencida — o selo olhava só os planos pendentes
 * e o estoque baixo. Ele conta todo aviso que a tela mostra: as parcelas
 * vencidas, os atendimentos de dias anteriores ainda abertos (e os sem
 * chegada), os lotes vencendo, os planos e o estoque baixo.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const nada = { planosPendentes: 0, estoqueBaixo: 0, lotesVencendo: 0, parcelasVencidas: 0, abertosDeAntes: 0, semChegada: 0 }

describe('o "Tudo em ordem" só sem aviso nenhum na tela', () => {
  it('sem aviso, está em ordem', () => {
    expect(haAvisosNoDashboard(nada)).toBe(false)
  })
  it('cada aviso que a tela mostra tira o "Tudo em ordem"', () => {
    for (const k of Object.keys(nada) as (keyof typeof nada)[]) {
      expect(haAvisosNoDashboard({ ...nada, [k]: 1 }), k).toBe(true)
    }
  })
  it('a página passa as parcelas vencidas e os abertos de antes à tela, e a tela usa a regra', () => {
    const pagina = fonte('app/admin/dashboard/page.tsx')
    expect(pagina).toMatch(/avisosDoTopo=\{\{/)
    expect(pagina).toMatch(/parcelasVencidas: vencidasDoRecorte\?\.quantidade \?\? 0/)
    const tela = fonte('components/admin/admin-dashboard-view.tsx')
    expect(tela).toMatch(/haAvisosNoDashboard\(/)
    expect(tela).not.toMatch(/const hasAlerts = pendingPlans\.length > 0 \|\| lowStockItems\.length > 0\s*$/m)
  })
})
