import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contaDoAjuste } from '@/lib/estoque/custo-do-ajuste'

/**
 * A2 da 49ª (ES-26: o Ajuste "mostra a conta antes de aplicar"; princípio 3): a
 * janela mostrava a variação ("−4 un", "80 un = 0,8 cx") e não o valor — a sobra
 * do Sérum entrou a R$ 41,00 (o último custo) sem a tela dizer. A linha da
 * variação ganha o custo que o ajuste vai usar, do MESMO lugar que o banco usa:
 * a sobra, o custo do lote escolhido (o novo, o último custo —
 * `estoque_ajuste_com_lote`); a falta, o dos lotes de onde sai
 * (`private.custo_da_saida_do_movimento`, o gatilho antes do insert). A conta é
 * `estoque_custo_do_ajuste`, só do servidor.
 */
const ler = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')
const DIR = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const migration = (nome: RegExp) => {
  const f = readdirSync(DIR).filter(n => n.endsWith('.sql')).find(n => nome.test(n))
  return f ? readFileSync(join(DIR, f), 'utf8') : ''
}

describe('o Ajuste diz o custo antes de aplicar', () => {
  it('"+1 frasco a R$ 41,00": o custo por consumo vira o da unidade da contagem', () => {
    // O Sérum: frasco de 30 ml, último custo R$ 41,00 o frasco.
    expect(contaDoAjuste({ delta: 1, custoPorConsumo: 41 / 30, rende: 30, emConsumo: false, unidade: 'frasco' }))
      .toBe('a R$ 41,00/frasco = R$ 41,00')
    expect(contaDoAjuste({ delta: -15, custoPorConsumo: 41 / 30, rende: 30, emConsumo: true, unidade: 'ml' }))
      .toBe('a R$ 1,3667/ml = R$ 20,50')
    // A luva: sem unidade de consumo.
    expect(contaDoAjuste({ delta: -4, custoPorConsumo: 0.45, rende: null, emConsumo: false, unidade: 'un' }))
      .toBe('a R$ 0,45/un = R$ 1,80')
  })
  it('sem custo (ou sem variação), não diz nada', () => {
    expect(contaDoAjuste({ delta: 1, custoPorConsumo: null, rende: 30, emConsumo: false, unidade: 'frasco' })).toBeNull()
    expect(contaDoAjuste({ delta: 0, custoPorConsumo: 2, rende: null, emConsumo: false, unidade: 'un' })).toBeNull()
  })
  it('a conta é do banco: o lote da sobra (ou o último custo) e os lotes da falta', () => {
    const s = migration(/^202612283\d{5}_estoque_custo_do_ajuste\.sql$/)
    expect(s, 'a migration existe').not.toBe('')
    expect(s).toMatch(/create or replace function public\.estoque_custo_do_ajuste\(p_tenant uuid, p_produto uuid, p_unidade uuid, p_delta numeric, p_lote uuid/)
    expect(s).toContain('public.custo_do_lote(v_lote)')
    expect(s).toContain('private.custo_da_saida_do_movimento(p_produto, p_unidade,')
    expect(s).toContain('coalesce(v_custo, public.custo_de_consumo(v_p))')
    expect(s).toMatch(/revoke all on function public\.estoque_custo_do_ajuste\(uuid, uuid, uuid, numeric, uuid\) from public, anon, authenticated/)
    expect(s).toMatch(/grant execute on function public\.estoque_custo_do_ajuste\(uuid, uuid, uuid, numeric, uuid\) to service_role/)
    expect(s.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
  it('a action confere a permissão e o alcance, e a janela mostra a conta na linha da variação', () => {
    const a = ler('actions/stock.ts')
    expect(a).toMatch(/export async function custoDoAjuste\(/)
    const corpo = a.slice(a.indexOf('export async function custoDoAjuste('))
    expect(corpo).toMatch(/assertPermission\(ctx, 'stock', 'MANAGE'\)/)
    expect(corpo).toMatch(/alcancaUnidade\(ctx, unidadeId\)/)
    expect(corpo).toMatch(/rpc\('estoque_custo_do_ajuste'/)
    const m = ler('components/admin/admin-stock-manage-modal.tsx')
    expect(m).toContain('data-custo-do-ajuste')
    expect(m).toMatch(/custoDoAjuste\(product\.id, branchId,/)
  })
})
