import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { nomeDoPlano } from '@/lib/plano-de-tratamento/nome'

const WEB = join(__dirname, '..')
const ler = (p: string) => readFileSync(join(WEB, p), 'utf8')
const MIGRATIONS = join(WEB, '..', '..', 'supabase', 'migrations')

/**
 * PL-19: o título do plano é o nome que a rede deu a ele; CQ-13 (Comissões):
 * o extrato diz "Venda do plano X". A10 da 52ª: o plano criado sem nome nasce
 * "Plano de tratamento" (`createTreatmentPlan`), e Tratamentos listava vários
 * "Plano de tratamento" e o extrato dizia "Venda do plano Plano de tratamento".
 * Sem um nome dado pela rede, o plano se chama pelos procedimentos dele
 * (`nomeDosProcedimentos`, a régua da sessão: até três, depois "+ N mais").
 */
describe('o plano sem nome se chama pelos procedimentos (A10)', () => {
  it('o nome dado vale; o genérico ou vazio vira os procedimentos', () => {
    expect(nomeDoPlano('Manchas — laser', ['Laser'])).toBe('Manchas — laser')
    expect(nomeDoPlano('Plano de tratamento', ['Limpeza de pele', 'Peeling', 'Limpeza de pele'])).toBe('Limpeza de pele + Peeling')
    expect(nomeDoPlano(null, ['A', 'B', 'C', 'D'])).toBe('A + B + C + 1 mais')
    expect(nomeDoPlano('  ', [])).toBe('Plano de tratamento')
  })
  it('Tratamentos usa o nome pelos procedimentos', () => {
    const t = ler('actions/treatment-plans.ts')
    const i = t.indexOf('export async function listarPlanejamentos(')
    const corpo = t.slice(i, t.indexOf('\nexport ', i + 10))
    expect(corpo).toMatch(/nomeDoPlano\(/)
    expect(corpo).toMatch(/procedures\(name\)/)
  })
  it('o extrato das comissões também (a migration troca o tp.name pelo nome do plano)', () => {
    const arq = readdirSync(MIGRATIONS).find(f => /^202612313\d{5}_nome_do_plano_pelos_procedimentos\.sql$/.test(f))
    expect(arq, 'a migration do nome do plano').toBeTruthy()
    const sql = readFileSync(join(MIGRATIONS, arq!), 'utf8')
    expect(sql).toMatch(/create or replace function private\.nome_do_plano\(p_plano uuid, p_nome text\)/)
    expect(sql).toMatch(/'Plano de tratamento'/)
    expect(sql).toMatch(/comissoes_extrato_com_regra/)
    expect(sql).toMatch(/private\.nome_do_plano\(tp\.id, tp\.name\)/)
    expect(sql).toMatch(/revoke execute on function private\.nome_do_plano\(uuid, text\) from public, anon, authenticated/)
    expect(sql.trim()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
