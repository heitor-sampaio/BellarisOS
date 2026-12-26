import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { lerRailway, rodar } from '../../../scripts/custos-railway.mjs'

/**
 * O serviço Custos Cron: o ÚNICO lugar com a chave da Railway, que também
 * altera e apaga serviços. Lê o consumo e entrega ao Sistema só os números.
 */
const RAIZ = path.resolve(__dirname, '../../..')
const ENV = { RAILWAY_API_TOKEN: 'chave-secreta', CUSTOS_WORKSPACE_ID: 'ws', CUSTOS_PROJETO_ID: 'nosso', SISTEMA_URL: 'https://sis.test/', CRON_SECRET: 'segredo' }
const AGORA = new Date('2026-12-26T06:00:00Z')
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status })

function falso({ usos, sistema = 200 }: { usos?: (v: { startDate: string }) => unknown; sistema?: number } = {}) {
  return vi.fn(async (url: string, init: RequestInit) => {
    if (url.startsWith('https://sis.test')) return json({ ok: sistema === 200 }, sistema)
    const { query, variables } = JSON.parse(String(init.body))
    expect(query).not.toMatch(/mutation/i)
    if (query.includes('billingPeriod')) return json({ data: { workspace: { customer: {
      billingPeriod: { start: '2026-11-27T14:29:59.000Z', end: '2026-12-27T14:29:59.000Z' },
      invoices: [{ periodStart: '2026-10-27T14:29:59.000Z', periodEnd: '2026-11-27T14:29:59.000Z', total: 1086, status: 'paid' }],
    } } } })
    return json({ data: { usage: usos ? usos(variables) : [
      { measurement: 'CPU_USAGE', value: 10, tags: { projectId: 'nosso' } },
      { measurement: 'CPU_USAGE', value: 5, tags: { projectId: 'outro' } },
      { measurement: 'MEMORY_USAGE_GB', value: 7, tags: { projectId: 'nosso' } },
    ] } })
  })
}

describe('a leitura', () => {
  it('o ciclo aberto e os dois fechados, o projeto e a conta, com a fatura de cada um', async () => {
    const ciclos = await lerRailway(ENV, falso() as never, AGORA)
    expect(ciclos.map(c => [c.inicio.slice(0, 10), c.fim.slice(0, 10), c.fechado, c.faturaCentavos])).toEqual([
      ['2026-11-27', '2026-12-27', false, null], ['2026-10-27', '2026-11-27', true, 1086], ['2026-09-27', '2026-10-27', true, null],
    ])
    expect(ciclos[0]).toMatchObject({ projeto: { CPU_USAGE: 10, MEMORY_USAGE_GB: 7 }, conta: { CPU_USAGE: 15, MEMORY_USAGE_GB: 7 } })
  })
  it('o ciclo sem consumo guardado fica fora do envio', async () => {
    const ciclos = await lerRailway(ENV, falso({ usos: v => v.startDate.startsWith('2026-11') ? [{ measurement: 'CPU_USAGE', value: 1, tags: { projectId: 'nosso' } }] : [] }) as never, AGORA)
    expect(ciclos).toHaveLength(1)
  })
  it('o ciclo que começou há mais de 90 dias não é pedido (a Railway recusa)', async () => {
    const ciclos = await lerRailway(ENV, falso() as never, new Date('2026-12-27T06:00:00Z'))
    expect(ciclos.map(c => c.inicio.slice(0, 10))).toEqual(['2026-11-27', '2026-10-27'])
  })
  it('um ciclo fechado que falha não derruba os outros; o projeto sem consumo fica fora', async () => {
    const f = falso({ usos: v => {
      if (v.startDate.startsWith('2026-10')) throw new Error('fora')
      return [{ measurement: 'CPU_USAGE', value: 1, tags: { projectId: v.startDate.startsWith('2026-11') ? 'nosso' : 'outro' } }]
    } })
    expect((await lerRailway(ENV, f as never, AGORA)).map(c => c.inicio.slice(0, 10))).toEqual(['2026-11-27'])
  })
  it('erro da API sobe sem a chave no texto', async () => {
    const f = vi.fn(async () => json({ errors: [{ message: 'Not Authorized chave-secreta' }] }))
    await expect(lerRailway(ENV, f as never, AGORA)).rejects.toThrow(/Not Authorized/)
    await expect(lerRailway(ENV, f as never, AGORA)).rejects.not.toThrow(/chave-secreta/)
  })
})

describe('a entrega ao Sistema', () => {
  const log = { log: vi.fn(), error: vi.fn() }
  it('manda só os números, com o segredo do cron, e nunca a chave', async () => {
    const f = falso()
    expect(await rodar(ENV, f as never, log, AGORA)).toBe(0)
    const [url, init] = f.mock.calls.at(-1)!
    expect(url).toBe('https://sis.test/api/cron/custos-railway')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer segredo')
    expect(JSON.stringify(init)).not.toContain('chave-secreta')
  })
  it('falha com código 1: sem variável, sem a API e com o Sistema recusando', async () => {
    expect(await rodar({ ...ENV, RAILWAY_API_TOKEN: '' }, falso() as never, log, AGORA)).toBe(1)
    expect(await rodar(ENV, vi.fn(async () => { throw new Error('rede chave-secreta') }) as never, log, AGORA)).toBe(1)
    expect(await rodar(ENV, falso({ sistema: 400 }) as never, log, AGORA)).toBe(1)
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('chave-secreta')
  })
})

describe('onde a chave mora', () => {
  it('nada em apps/ nem em packages/ lê RAILWAY_API_TOKEN', () => {
    const achados: string[] = []
    const andar = (dir: string) => {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.next', 'tests', 'e2e', 'test-results'].includes(d.name) || d.name.startsWith('.')) continue
        const p = path.join(dir, d.name)
        if (d.isDirectory()) andar(p)
        else if (/\.(ts|tsx|mjs|js)$/.test(d.name) && readFileSync(p, 'utf8').includes('RAILWAY_API_TOKEN')) achados.push(p)
      }
    }
    for (const d of ['apps', 'packages']) andar(path.join(RAIZ, d))
    expect(achados).toEqual([])
  })
  it('a imagem leva o script', () => {
    expect(readFileSync(path.join(RAIZ, 'Dockerfile'), 'utf8')).toMatch(/COPY scripts\/custos-railway\.mjs \/app\/custos-railway\.mjs/)
  })
})
