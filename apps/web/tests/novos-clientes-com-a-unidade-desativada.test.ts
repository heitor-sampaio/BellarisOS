import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D3 da 50ª simulação (UN-13: a unidade desativada com o que ficou — ou com
 * movimento no período — continua contada, e "com dado dela, a rede de uma
 * unidade ativa não é 'uma unidade só' nos números"; CC-02, o Heitor, 18/11:
 * "Só na rede"). Com a Tiradentes desativada (e com dado), o recorte da São
 * João virava "a rede": `recorte_e_a_clinica` contava só as unidades ATIVAS
 * fora do recorte, e os Novos clientes (14) apareciam no recorte de uma
 * unidade. A régua é a de `unidadesParaLer` (lib/unidades/da-tela): a
 * desativada conta quando tem o que ficou (`oQueFicaNaUnidade`/`temOQueFicou`)
 * ou movimento no período (`movimentoNoPeriodo`).
 */
const pasta = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const migration = () => {
  const nome = readdirSync(pasta).find(n => /^2026122920\d{4}_.*\.sql$/.test(n) && /desativada/.test(n))
  expect(nome, 'a migration da área I (20261229200001…) sobre a unidade desativada').toBeTruthy()
  return readFileSync(join(pasta, nome!), 'utf8').replace(/\r/g, '')
}

describe('o recorte só é a rede quando nenhuma unidade CONTADA fica fora dele', () => {
  it('a desativada lida: o que ficou ou o movimento no período, como unidadesParaLer', () => {
    const m = migration()
    const fn = m.slice(m.indexOf('function public.unidade_desativada_e_lida('))
    expect(fn, 'a função existe').toMatch(/^function public\.unidade_desativada_e_lida\(p_tenant uuid, p_branch uuid, p_from timestamptz, p_to timestamptz\)/)
    // movimentoNoPeriodo: dinheiro pago ou agendamento no período
    expect(fn).toMatch(/t\.is_paid and t\.paid_at between p_from and p_to/)
    expect(fn).toMatch(/a\.scheduled_at between p_from and p_to/)
    // temOQueFicou: agenda futura, estoque com saldo, a receber, operadora, sem pagamento, comissão a pagar
    expect(fn).toMatch(/a\.status in \('SCHEDULED', 'CONFIRMED'\) and a\.scheduled_at >= now\(\)/)
    expect(fn).toMatch(/current_stock > 0 or s\.current_rendimento > 0/)
    expect(fn).toMatch(/public\.metrics_a_receber_em_aberto\(p_tenant, array\[p_branch\]\)/)
    expect(fn).toMatch(/public\.metrics_a_receber_da_operadora\(p_tenant, array\[p_branch\], now\(\), now\(\)\)/)
    expect(fn).toMatch(/public\.atendimentos_a_receber\(p_tenant, p_branch\)/)
    expect(fn).toMatch(/public\.comissoes_resumo\(p_tenant, array\[p_branch\], 'epoch'::timestamptz, now\(\), null\)/)
  })

  it('recorte_e_a_clinica com o período: fora do recorte, a ativa OU a desativada lida', () => {
    const m = migration()
    expect(m).toMatch(/function public\.recorte_e_a_clinica\(p_tenant uuid, p_branch_ids uuid\[\], p_from timestamptz, p_to timestamptz\)/)
    expect(m).toMatch(/and \(b\.is_active or public\.unidade_desativada_e_lida\(p_tenant, b\.id, p_from, p_to\)\)/)
    // As funções novas, só o servidor.
    for (const f of ['unidade_desativada_e_lida(uuid, uuid, timestamptz, timestamptz)', 'recorte_e_a_clinica(uuid, uuid[], timestamptz, timestamptz)']) {
      expect(m).toContain(`revoke execute on function public.${f} from public, anon, authenticated;`)
      expect(m).toContain(`grant execute on function public.${f} to service_role;`)
    }
    expect(m.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })

  it('o núcleo, a série dos novos e o "Por unidade" passam o período', () => {
    const m = migration()
    expect(m).toMatch(/pg_temp\.trocar_no_corpo\(\s*'public\.metrics_core\(uuid, uuid\[\], timestamptz, timestamptz, uuid, text\[\]\)'::regprocedure,\s*array\[\$t\$public\.recorte_e_a_clinica\(p_tenant, p_branch_ids\)\$t\$\],\s*array\[\$t\$public\.recorte_e_a_clinica\(p_tenant, p_branch_ids, p_from, p_to\)\$t\$\],\s*array\[1\]/)
    expect(m).toMatch(/pg_temp\.trocar_no_corpo\(\s*'public\.metrics_new_clients_series\(uuid, uuid\[\], timestamptz, timestamptz, text, uuid, text\[\]\)'::regprocedure,\s*array\[\$t\$public\.recorte_e_a_clinica\(p_tenant, p_branch_ids\)\$t\$\],\s*array\[\$t\$public\.recorte_e_a_clinica\(p_tenant, p_branch_ids, p_from, p_to\)\$t\$\],\s*array\[1\]/)
    expect(m).toMatch(/pg_temp\.trocar_no_corpo\(\s*'public\.metrics_by_branch\(uuid, timestamptz, timestamptz\)'::regprocedure,\s*array\[\$t\$public\.recorte_e_a_clinica\(p_tenant, array\[b\.id\]\)\$t\$\],\s*array\[\$t\$public\.recorte_e_a_clinica\(p_tenant, array\[b\.id\], p_from, p_to\)\$t\$\],\s*array\[1\]/)
  })
})
