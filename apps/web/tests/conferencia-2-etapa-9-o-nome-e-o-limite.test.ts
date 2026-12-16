import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { TenantContext } from '@estetica-os/types'
import type { RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * Conferência 2, etapa 9 (16/12/2026):
 * - AD-18: tirado o item da comanda, o nome do produto se lê pelo `product_id`
 *   que a auditoria guarda (a linha viva já não existe).
 * - AD-13: "Remarcar vencimento" de uma RECEITA saía "do lançamento", sem o
 *   nome; só a despesa o dizia.
 * - PN-11: duas criações de membro ao mesmo tempo na última vaga: a que o banco
 *   barra (`limite_do_plano`) dizia "Erro ao salvar membro. Tente novamente.".
 * - XS-03: `/admin/injetaveis/<uuid que não existe>` mostrava a lista.
 */
const PRODUTO = '11111111-1111-4111-8111-111111111111'
const RECEITA = '22222222-2222-4222-8222-222222222222'
const ITEM = '33333333-3333-4333-8333-333333333333'
let registros: RegistroDaAuditoria[] = []

function consulta(tabela: string) {
  let ids: unknown[] | null = null
  const p: unknown = new Proxy({}, {
    get(_, prop: string) {
      if (prop === 'then') {
        return (ok: (v: unknown) => void) => {
          let data: unknown[] = []
          if (tabela === 'auditoria') data = registros
          else if (tabela === 'branches' && !ids) data = [{ id: 'b1', name: 'Matriz', fuso: 'America/Sao_Paulo' }]
          else if (tabela === 'products' && ids?.includes(PRODUTO)) data = [{ id: PRODUTO, name: 'Sérum', unit: 'un' }]
          else if (tabela === 'financial_transactions' && ids?.includes(RECEITA)) {
            data = [{ id: RECEITA, type: 'INCOME', amount: 300, description: 'Aluguel da sala', category: 'Outros' }]
          }
          ok({ data, error: null })
        }
      }
      return (...args: unknown[]) => { if (prop === 'in') ids = args[1] as unknown[]; return p }
    },
  })
  return p
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: consulta, rpc: () => consulta('rpc') }) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDoRecorte: async () => 'America/Sao_Paulo' }))

const admin = { isNetworkAdmin: true, permissions: { audit: 'MANAGE' }, tenantId: 't1', branchId: null, unidades: null, internalUserId: 'u9' } as unknown as TenantContext
const registro = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: 1, criado_em: '2026-12-16T18:00:00.000Z', branch_id: null, client_id: null, tabela: 'comanda_itens', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: null, ator_nome: 'Iraci', ator_tipo: 'membro', incompleto: false, ...x,
})
async function frases(r: RegistroDaAuditoria): Promise<string> {
  registros = [r]
  const { lerAuditoria } = await import('@/lib/auditoria/leitura')
  const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
  const pagina = await lerAuditoria(admin, { period: 'month' }, { porPagina: 50 })
  return fraseDoGrupo(pagina.registros, pagina.nomes)
}
const fonte = (rel: string) => readFileSync(path.join(__dirname, '..', rel), 'utf8')

describe('AD-18 e AD-13: a leitura traz o nome', () => {
  it('o produto que saiu da comanda, com a linha já apagada', async () => {
    expect(await frases(registro({ registro_id: ITEM, operacao: 'apagou', antes: { product_id: PRODUTO, quantidade: 1 } })))
      .toBe('Tirou Sérum da comanda')
  })

  it('a receita com o vencimento remarcado', async () => {
    expect(await frases(registro({
      tabela: 'financial_transactions', registro_id: RECEITA, operacao: 'editou', colunas: ['due_date', 'vencimentos_anteriores'],
      antes: { due_date: '2026-12-30' }, depois: { due_date: '2027-01-10' },
    }))).toBe('Remarcou o vencimento da receita Aluguel da sala: 30/12/2026 → 10/01/2027')
  })
})

describe('PN-11: a última vaga disputada diz o limite', () => {
  it('a criação barrada pelo gatilho do banco responde com a frase do limite', () => {
    const f = fonte('actions/team.ts')
    const corpo = f.slice(f.indexOf('export async function createTeamMember'), f.indexOf('\nexport ', f.indexOf('export async function createTeamMember') + 10))
    expect(corpo).toMatch(/insertError\?\.hint === DIGEST_LIMITE_DO_PLANO/)
    expect(corpo).toMatch(/if \(!novo\) return \{ error: noLimite \? [^\n]*conferirLimite\(ctx\.tenantId!, 'membros'\)/)
  })
})

describe('XS-03: o planejamento que não existe dá "não encontrado"', () => {
  it('o detalhe confere o planejamento antes de desenhar', () => {
    expect(fonte('app/_shared/detalhe-de-injetavel.tsx')).toMatch(/if \(!\(await mapaDoTenant\([^)]*\)[^)]*\)\)\) notFound\(\)/)
  })
})
