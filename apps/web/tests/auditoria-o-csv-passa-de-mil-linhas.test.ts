import { describe, it, expect, vi } from 'vitest'
import type { TenantContext } from '@estetica-os/types'
import type { RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 60_000 })

/**
 * D2 da 63ª simulação (plataforma AD-29: "O CSV não parte uma gravação e avisa
 * quando chega ao limite de linhas"; CLAUDE.md §14: o PostgREST corta em 1000
 * em silêncio). Numa rede com mais de 1.190 linhas de Auditoria, o CSV de hoje,
 * do mês e de tudo terminava na mesma linha, sem a nota "Parou em…". A leitura
 * pedia 1.001 linhas (`.range(inicio, inicio + porPagina)`) para saber se havia
 * a próxima página; o PostgREST devolve no máximo 1.000, o "tem mais" saía
 * falso na primeira página e o laço do CSV parava ali.
 *
 * O banco falso abaixo corta toda resposta em 1.000 linhas, como o PostgREST.
 */

const MAXIMO_DO_POSTGREST = 1000
let registros: RegistroDaAuditoria[] = []

function construtor(tabela: string) {
  const estado: { menorQue?: number; limite?: number; de?: number; ate?: number } = {}
  const p: unknown = new Proxy({}, {
    get(_, prop: string) {
      if (prop === 'then') {
        return (ok: (v: unknown) => void) => {
          let data: unknown[] = []
          if (tabela === 'auditoria') {
            const base = registros.filter(r => estado.menorQue === undefined || r.id < estado.menorQue)
            const pedidas = estado.de !== undefined
              ? base.slice(estado.de, (estado.ate ?? base.length) + 1)
              : base.slice(0, estado.limite ?? base.length)
            data = pedidas.slice(0, MAXIMO_DO_POSTGREST)
          } else if (tabela === 'branches') {
            data = [{ id: 'b0000000-0000-4000-8000-000000000001', name: 'Mangaba', fuso: 'America/Sao_Paulo' }]
          }
          ok({ data, error: null })
        }
      }
      return (...args: unknown[]) => {
        if (prop === 'limit') estado.limite = Number(args[0])
        if (prop === 'lt') estado.menorQue = Number(args[1])
        if (prop === 'range') { estado.de = Number(args[0]); estado.ate = Number(args[1]) }
        return p
      }
    },
  })
  return p
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor, rpc: () => construtor('rpc') }) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDoRecorte: async () => 'America/Sao_Paulo' }))

const daAdmin = {
  isNetworkAdmin: true, isClient: false, permissions: { audit: 'MANAGE' },
  tenantId: 't1', branchId: null, unidades: null, internalUserId: 'u9',
} as unknown as TenantContext

vi.mock('@/lib/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getTenantContext: async () => daAdmin,
}))

/** N linhas, cada uma uma gravação (um instante seu), da mais nova à mais antiga. */
function linhas(n: number): RegistroDaAuditoria[] {
  return Array.from({ length: n }, (_, i) => ({
    id: 5_000_000 - i, criado_em: new Date(Date.UTC(2026, 11, 2, 12, 0, 0) - i * 1000).toISOString(),
    branch_id: null, client_id: null, tabela: 'tags', operacao: 'criou' as const, registro_id: `r${i}`,
    colunas: [], antes: {}, depois: { name: `Volume ${String(i).padStart(4, '0')}` },
    ator_user_id: null, ator_nome: 'Conceição', ator_tipo: 'membro' as const, incompleto: false,
  }))
}

describe('D2 da 63ª: a leitura do CSV sabe que há mais, com o corte do PostgREST', () => {
  it('1.190 linhas: a primeira página de 1.000 diz que há mais, e a segunda traz as 190', async () => {
    registros = linhas(1190)
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    const p1 = await lerAuditoria(daAdmin, { period: 'month', pagina: '1' }, { porPagina: 1000 })
    expect(p1.registros).toHaveLength(1000)
    expect(p1.temMais, 'há 190 linhas depois da primeira página').toBe(true)
    const p2 = await lerAuditoria(daAdmin, { period: 'month', pagina: '2' }, { porPagina: 1000 })
    expect(p2.registros).toHaveLength(190)
    expect(p2.temMais).toBe(false)
  })

  it('exatamente 1.000 linhas: uma página só, sem "tem mais"', async () => {
    registros = linhas(1000)
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    const p1 = await lerAuditoria(daAdmin, { period: 'month', pagina: '1' }, { porPagina: 1000 })
    expect(p1.registros).toHaveLength(1000)
    expect(p1.temMais).toBe(false)
  })
})

async function baixarCsv(): Promise<string[]> {
  const { GET } = await import('@/app/api/auditoria/csv/route')
  const { NextRequest } = await import('next/server')
  const resposta = await GET(new NextRequest('http://localhost/api/auditoria/csv?period=month'))
  expect(resposta.status).toBe(200)
  return (await resposta.text()).replace(/^﻿/, '').split('\r\n').filter(Boolean)
}

describe('D2 da 63ª: o CSV inteiro, e a nota quando chega ao limite', () => {
  it('1.190 linhas: o arquivo traz as 1.190 (mais o cabeçalho), sem nota de corte', async () => {
    registros = linhas(1190)
    const csv = await baixarCsv()
    expect(csv).toHaveLength(1 + 1190)
    expect(csv.some(l => l.startsWith('Parou em'))).toBe(false)
  })

  it('mais que o teto: o arquivo para no teto e diz "Parou em…"', async () => {
    registros = linhas(20_500)
    const csv = await baixarCsv()
    expect(csv.at(-1)).toBe('Parou em 20000 linhas: escolha um período menor para ver o resto.')
    expect(csv).toHaveLength(1 + 20_000 + 1)
  })
})
