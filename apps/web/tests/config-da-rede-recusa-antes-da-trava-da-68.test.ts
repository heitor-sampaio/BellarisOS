import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { TenantContext } from '@estetica-os/types'

vi.setConfig({ testTimeout: 60_000 })

/**
 * D2 da 68ª (plataforma CU-03; CLAUDE.md §14: "a action devolve { error } em
 * vez de lançar dentro do useActionState"). Quem tem Procedimentos em
 * Gerenciar, sem o Financeiro, chamava a comissão do procedimento e recebia
 * "Você não tem acesso a esta ação.": a trava do módulo vinha antes da recusa
 * da configuração da rede. É o padrão da D8 da 67ª (Cargos e Fichas), que
 * vale para toda action da configuração da rede: a recusa da rede vem antes
 * da trava do módulo, como { error }, e a trava continua depois dela, para a
 * Admin da rede.
 */

const raiz = path.join(__dirname, '..')

/** O corpo de cada export de um arquivo de actions. */
function exportsDe(arquivo: string): { nome: string; corpo: string }[] {
  const f = readFileSync(path.join(raiz, arquivo), 'utf8')
  const partes = f.split(/\nexport (?:async )?function /).slice(1)
  return partes.map(p => ({ nome: p.slice(0, p.indexOf('(')), corpo: p }))
}

/**
 * O corpo do export com as funções LOCAIS do arquivo que ele chama abertas no
 * lugar da chamada (revisão da 68ª: `travaDaConfig()` das maquininhas fazia a
 * trava do módulo antes da recusa da rede, e o export só via a chamada).
 */
function exportsAbertosDe(arquivo: string): { nome: string; corpo: string }[] {
  const f = readFileSync(path.join(raiz, arquivo), 'utf8')
  const locais = new Map<string, string>()
  for (const p of f.split(/\n(?:export )?(?:async )?function /).slice(1)) {
    // Só o corpo da função: até o "}" sozinho na linha, sem as funções locais que vêm depois.
    const corpo = p.slice(p.indexOf('('))
    const fim = corpo.search(/\n\}\r?(?:\n|$)/)
    locais.set(p.slice(0, p.indexOf('(')), fim < 0 ? corpo : corpo.slice(0, fim + 2))
  }
  const abrir = (corpo: string, fundo: number): string => {
    if (fundo === 0) return corpo
    return corpo.replace(/(?<![\w$.])([A-Za-z_$][\w$]*)\(/g, (todo, nome: string) => {
      const local = locais.get(nome)
      return local ? `${todo}/*abre*/${abrir(local, fundo - 1)}/*fecha*/` : todo
    })
  }
  return exportsDe(arquivo).map(e => ({ nome: e.nome, corpo: abrir(locais.get(e.nome) ?? e.corpo, 3) }))
}

const RECUSA_DA_REDE = /recusaDaConfigDaRede\(ctx\)|!mexeNaConfigDaRede\(ctx\)\)/
const TRAVA_DO_MODULO = /assertPermission\(|assertAnyPermission\(/

describe('D2 da 68ª: em toda action da configuração da rede, a recusa da rede vem antes da trava do módulo', () => {
  it('nenhuma action lança a trava do módulo antes de dizer que a configuração é da Admin da rede', () => {
    const fora: string[] = []
    for (const nome of readdirSync(path.join(raiz, 'actions')).filter(n => n.endsWith('.ts'))) {
      for (const fn of exportsAbertosDe(`actions/${nome}`)) {
        const rede = fn.corpo.search(RECUSA_DA_REDE)
        if (rede < 0) continue
        const trava = fn.corpo.search(TRAVA_DO_MODULO)
        if (trava >= 0 && trava < rede) fora.push(`actions/${nome}: ${fn.nome}`)
      }
    }
    expect(fora).toEqual([])
  })

  it('abrir unidade devolve a recusa, sem lançar (o formulário é do useActionState)', () => {
    const criar = exportsDe('actions/branches.ts').find(f => f.nome === 'createBranch')!.corpo
    expect(criar).not.toMatch(/mexeNaConfigDaRede\(ctx\)\) throw/)
  })
})

/** Lindalva: Procedimentos em Gerenciar, sem o Financeiro, sem ser a Admin da rede. */
const quemNaoEAdmin = {
  isNetworkAdmin: false, isClient: false, tenantId: 't1', branchId: null, unidades: null,
  internalUserId: 'u1', userId: 'a1', userName: 'Lindalva', roleLabel: 'Procedimentos', role: 'BRANCH_ADMIN',
  roleId: 'r1', clientId: null, reportTabs: [], providesServices: false, plano: null,
  permissions: { procedures: 'MANAGE', crm: 'VIEW' },
} as unknown as TenantContext

let gravou = false
const banco = new Proxy({}, { get: () => () => { gravou = true; throw new Error('não devia chegar ao banco') } })

let ctxDaVez = quemNaoEAdmin
vi.mock('@/lib/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getTenantContext: async () => ctxDaVez,
}))
vi.mock('@/lib/unidades/uma-so', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/unidades/uma-so')>()),
  falaDaRede: async (_rede: string | null | undefined, texto: string) => texto,
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => banco }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => banco }))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }))

const CONFIG_DA_REDE = 'Esta configuração é só da Admin da rede.'
const form = (campos: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.set(k, v); return f }
const PROC = '11111111-1111-4111-8111-111111111111'

describe('D2 da 68ª: quem não é a Admin da rede recebe a recusa da rede, sem lançar', () => {
  it('a comissão do procedimento, por quem tem Procedimentos em Gerenciar sem o Financeiro', async () => {
    const { salvarComissaoDoProcedimento } = await import('@/actions/comissoes')
    const r = await salvarComissaoDoProcedimento(PROC, { modo: 'GERAL', geral: { tipo: 'PERCENTAGE', valor: 10 } })
    expect(r.error).not.toBe('Você não tem acesso a esta ação.')
    expect(r.error).toMatch(/quem muda é a Admin da rede\.$/)
  })

  it('a configuração de comissões e o crediário', async () => {
    const { salvarConfigDeComissao, salvarMaximoDeParcelas } = await import('@/actions/comissoes')
    expect((await salvarConfigDeComissao({})).error).toMatch(/quem muda é a Admin da rede\.$/)
    expect((await salvarMaximoDeParcelas(12)).error).toMatch(/quem muda é a Admin da rede\.$/)
  })

  it('abrir unidade e os dados da rede (useActionState)', async () => {
    const { createBranch } = await import('@/actions/branches')
    await expect(createBranch(undefined, form({ name: 'Nova' }))).resolves.toEqual({ error: CONFIG_DA_REDE })
    const { atualizarDadosDaRede } = await import('@/actions/rede')
    await expect(atualizarDadosDaRede(undefined, form({ name: 'Rede' }))).resolves.toEqual({ error: CONFIG_DA_REDE })
  })

  it('funil e etapa (useActionState) e a tag', async () => {
    const { createFunnel } = await import('@/actions/crm-funnels')
    await expect(createFunnel(undefined, form({ name: 'Funil' }))).resolves.toEqual({ error: CONFIG_DA_REDE })
    const { createStage } = await import('@/actions/crm-stages')
    await expect(createStage(undefined, form({ name: 'Etapa' }))).resolves.toEqual({ error: CONFIG_DA_REDE })
    const { criarTag } = await import('@/actions/tags')
    await expect(criarTag('VIP')).resolves.toEqual({ ok: false, error: CONFIG_DA_REDE })
  })

  it('a taxa do Pix e as maquininhas, por quem tem o Financeiro em Ver (a trava era de um helper local)', async () => {
    ctxDaVez = { ...quemNaoEAdmin, permissions: { financial: 'VIEW' } } as unknown as TenantContext
    try {
      const { salvarTaxaDoPix, salvarMaquininha, arquivarMaquininha } = await import('@/actions/maquininhas')
      await expect(salvarTaxaDoPix(1)).resolves.toEqual({ error: CONFIG_DA_REDE })
      await expect(salvarMaquininha({ nome: 'Stone' })).resolves.toEqual({ error: CONFIG_DA_REDE })
      await expect(arquivarMaquininha(PROC)).resolves.toEqual({ error: CONFIG_DA_REDE })
    } finally {
      ctxDaVez = quemNaoEAdmin
    }
  })

  it('nada chegou ao banco', () => expect(gravou).toBe(false))
})
