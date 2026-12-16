import { describe, it, expect, vi } from 'vitest'
import { validarLinha, type Referencias } from '@/lib/importacao/normalizar'

// O primeiro import() de um núcleo carrega o Supabase.
vi.setConfig({ testTimeout: 30_000 })

/**
 * Conferência 2, etapa 5 (a importação com oportunidade).
 * - IM-08 e o princípio 3: a origem da LINHA é a origem da oportunidade. Com
 *   "Facebook" na Origem e "google" na UTM, a prévia dizia Meta Ads e a
 *   oportunidade gravava Google Ads.
 * - OP-37: o valor negativo e o acima do limite dizem por que não entram; saíam
 *   como "Valor ilegível".
 */
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/crm/funis', () => ({ seedDefaultFunnel: async () => [{ id: 'f1', is_default: true }], listStages: async () => [{ id: 's1' }] }))
vi.mock('@/lib/lead-events', async orig => ({ ...(await orig<typeof import('@/lib/lead-events')>()), registrarEventoLead: async () => {} }))

const REFS = { origens: undefined } as unknown as Referencias
const avisosDoValor = (v: string) => validarLinha('contatos', ['phone', 'op_valor'], ['48999990000', v], REFS).avisos

describe('o valor da linha que não entra diz por quê', () => {
  it('o negativo', () => {
    expect(avisosDoValor('-50,00')).toEqual(['O valor estimado não pode ser negativo ("-50,00"): a oportunidade entra sem o valor.'])
  })
  it('o acima do limite do registro', () => {
    expect(avisosDoValor('99.999.999.999,00')).toEqual(['No máximo 9.999.999.999,99 reais (o limite do registro) ("99.999.999.999,00"): a oportunidade entra sem o valor.'])
  })
  it('o ilegível segue ilegível', () => {
    expect(avisosDoValor('muito')).toEqual(['Valor ilegível ("muito"): a oportunidade entra sem o valor.'])
  })
})

describe('a origem da linha vale mais que a da UTM', () => {
  async function origemGravada(opcoes: object, origem: string | null) {
    const inseridos: Record<string, unknown>[] = []
    const from = (tabela: string) => {
      const b: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'in', 'is', 'order', 'limit', 'single', 'maybeSingle', 'update', 'upsert', 'delete']) b[op] = () => b
      b.insert = (d: Record<string, unknown>) => { if (tabela === 'leads') inseridos.push(d); return b }
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: { id: 'l1', created_at: '2026-12-15T12:00:00Z' }, error: null }).then(ok)
      return b
    }
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    await criarOportunidadeCore({ from } as never, { tenantId: 't1', internalUserId: 'u1' } as never,
      { nome: 'Ana', telefone: '5548999990000', origem, utmSource: 'google' } as never, { semEventos: true, ...opcoes })
    return inseridos[0]
  }
  it('com a origem da planilha, grava a dela e guarda a UTM', async () => {
    const l = await origemGravada({ origemDaLinha: true }, 'Meta Ads')
    expect(l).toMatchObject({ source: 'Meta Ads', utm_source: 'google' })
  })
  it('sem origem na linha, a UTM diz', async () => {
    expect(await origemGravada({ origemDaLinha: true }, null)).toMatchObject({ source: 'Google Ads' })
  })
  it('fora da importação, a atribuição segue valendo', async () => {
    expect(await origemGravada({}, 'Meta Ads')).toMatchObject({ source: 'Google Ads' })
  })
  it('a importação pede a origem da linha', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('lib/importacao/processar.ts', 'utf8')).toMatch(/origemDaLinha: true/)
  })
})
