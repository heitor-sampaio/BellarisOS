import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { diasDaValidadeDoPlano } from '@/lib/plano-de-tratamento/validade'

const WEB = join(__dirname, '..')
const ler = (p: string) => readFileSync(join(WEB, p), 'utf8')
const MIGRATIONS = join(WEB, '..', '..', 'supabase', 'migrations')

/**
 * PL-23 (catálogo do Atendimento): o plano proposto mostra a validade da
 * proposta. D3 da 52ª (decisão do Claude, 30/11, por analogia com SA-05 e
 * MQ-02, e pelo princípio 3): a validade era recalculada pela configuração do
 * MOMENTO — a cliente viu 15/12, depois 04/01/2028, depois 30/12, conforme a
 * rede mexia em Configurações → Geral. A proposta guarda os dias de quando foi
 * proposta (`treatment_plans.validade_dias`); a configuração nova vale das
 * próximas propostas em diante.
 */
describe('a validade do plano proposto é a de quando foi proposto (D3)', () => {
  it('os dias gravados no plano vencem a configuração de agora', () => {
    expect(diasDaValidadeDoPlano(15, 400)).toBe(15)
    expect(diasDaValidadeDoPlano('15', 30)).toBe(15)
  })
  it('o plano sem os dias gravados (de antes) segue a da rede', () => {
    expect(diasDaValidadeDoPlano(null, 30)).toBe(30)
    expect(diasDaValidadeDoPlano(undefined, 45)).toBe(45)
  })

  it('a migration grava os dias da rede quando o plano vira PROPOSTO, e só então', () => {
    const arq = readdirSync(MIGRATIONS).find(f => /^202612313\d{5}_plano_guarda_a_validade_da_proposta\.sql$/.test(f))
    expect(arq, 'a migration da validade gravada').toBeTruthy()
    const sql = readFileSync(join(MIGRATIONS, arq!), 'utf8')
    expect(sql).toMatch(/alter table public\.treatment_plans\s+add column if not exists validade_dias integer/)
    // Ao entrar em PROPOSTO (no insert ou na troca de status), os dias da rede do plano.
    expect(sql).toMatch(/new\.status = 'PROPOSED'/)
    expect(sql).toMatch(/old\.status is distinct from 'PROPOSED'/)
    expect(sql).toMatch(/plano_validade_dias/)
    expect(sql).toMatch(/before insert or update of status on public\.treatment_plans/)
    // Os propostos de antes ficam com a validade que mostravam.
    expect(sql).toMatch(/update public\.treatment_plans[\s\S]*where tp\.status = 'PROPOSED'/)
    expect(sql.trim()).toMatch(/notify pgrst, 'reload schema';$/)
  })

  it('as três telas leem os dias do plano (a equipe, o Início do app e a página do plano no app)', () => {
    for (const arq of ['actions/treatment-plans.ts', 'app/[slug]/cliente/home/page.tsx', 'app/[slug]/cliente/planos/[id]/page.tsx']) {
      const t = ler(arq)
      expect(t, arq).toMatch(/validade_dias/)
      expect(t, arq).toMatch(/diasDaValidadeDoPlano\(/)
    }
  })
})
