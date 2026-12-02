import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * D3 da 61ª simulação (vendas-financeiro: PP-03, "a venda passa a valer o vendido menos as sessões canceladas";
 * CI-06; PA-17/PA-20, o pacote guarda o valor cancelado; princípio 3; a régua do PR-08, D9 da 29ª): a lista do PDV
 * mostrava a venda do pré-pago com uma sessão cancelada e o estorno parcial pelo valor de ANTES (R$ 600,00 em vez
 * de R$ 450,00), e a venda de crédito estornada em parte também (R$ 300,00). `pdv_comandas` somava os lançamentos
 * pelo `valor_antes_do_estorno`; a D9 da 29ª trocou só a venda de produto. Decisão do Claude, 02/12 (61ª): a
 * comanda vale o que ficou em toda venda desfeita em parte — o pré-pago (vendido menos as sessões canceladas), o
 * crédito (vendido menos o devolvido), o pacote e o plano (o preço menos o valor cancelado) —, e a comanda mostra o
 * item pelo vendido com a linha do que saiu, como a do produto devolvido. A venda estornada inteira segue com o
 * valor e "Estornada" (o estornado sem reaberto segue no valor, D1 da 19ª).
 */
const WEB = path.join(__dirname, '..')
const MIGRATIONS = path.join(WEB, '..', '..', 'supabase', 'migrations')
const ler = (caminho: string) => readFileSync(path.join(WEB, caminho), 'utf8')

function ultimaMigrationQueMexeEm(funcao: string): string {
  const com = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))
    .filter(s => s.includes(`public.${funcao}(`))
  return com[com.length - 1] ?? ''
}

describe('D3 da 61ª: o banco dá à comanda o valor que ficou', () => {
  const sql = ultimaMigrationQueMexeEm('pdv_comandas')

  it('o pré-pago vale o vendido menos as sessões canceladas', () => {
    expect(sql).toMatch(/ps\.price - x\.cancelado/)
    expect(sql).toMatch(/u\.status = 'CANCELADA'/)
  })
  it('o crédito vale o vendido menos o devolvido; o pacote e o plano, menos o cancelado', () => {
    expect(sql).toContain('cv.valor - cv.valor_devolvido')
    expect(sql).toContain('cp.price - cp.valor_cancelado')
    expect(sql).toContain('tp.valor_cancelado')
  })
  it('a venda estornada inteira e a comanda cancelada seguem com o valor de antes', () => {
    expect(sql).toContain('not coalesce(s.v_estornada, false) and s.cancelada_em is null')
  })
  it('troca de trecho no corpo vivo, conferida, e termina recarregando o esquema', () => {
    expect(sql).toContain('create or replace function pg_temp.trocar_no_corpo')
    expect(sql).toContain("'public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure")
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
})

describe('D3 da 61ª: a comanda mostra o item pelo vendido e a linha do que saiu', () => {
  it('o pré-pago com sessão cancelada: "Cancelado: 1 sessão"', async () => {
    const { linhaDaComanda, rotuloDoDevolvido } = await import('@/lib/pdv/linha-da-comanda')
    const l = linhaDaComanda({ tipo: 'PRE_PAGO', quantidade: 4, precoUnitario: 150, total: 600,
      devolvido: { valor: 150, itens: '1 sessão', rotulo: 'Cancelado' } })
    expect(l.devolvido).toEqual({ valor: 150, itens: '1 sessão', rotulo: 'Cancelado' })
    expect(rotuloDoDevolvido(l.devolvido!)).toBe('Cancelado: 1 sessão')
    // O produto segue "Devolvido: …".
    expect(rotuloDoDevolvido({ valor: 130, itens: '1× Sérum' })).toBe('Devolvido: 1× Sérum')
    expect(rotuloDoDevolvido({ valor: 130, itens: null })).toBe('Devolvido')
  })
  it('o crédito, o pacote e o plano também levam o que saiu', async () => {
    const { linhaDaComanda } = await import('@/lib/pdv/linha-da-comanda')
    expect(linhaDaComanda({ tipo: 'CREDITO', devolvido: { valor: 120, itens: null } }).devolvido).toEqual({ valor: 120, itens: null })
    expect(linhaDaComanda({ tipo: 'PACOTE', desconto: 0, devolvido: { valor: 400, itens: null, rotulo: 'Cancelado' } }).devolvido)
      .toEqual({ valor: 400, itens: null, rotulo: 'Cancelado' })
    expect(linhaDaComanda({ tipo: 'PLANO', sessoes: [{ procedimentos: ['Limpeza'] }], devolvido: { valor: 200, itens: null, rotulo: 'Cancelado' } }).devolvido)
      .toEqual({ valor: 200, itens: null, rotulo: 'Cancelado' })
    expect(linhaDaComanda({ tipo: 'CREDITO' }).devolvido).toBeUndefined()
  })
  it('a venda estornada inteira ou cancelada não tem a linha (o valor é o de antes); o produto devolvido sempre tem', async () => {
    const { devolvidoDaComanda } = await import('@/lib/pdv/linha-da-comanda')
    const linha = { quantidade: 4, detalhe: null, devolvido: { valor: 150, itens: '1 sessão', rotulo: 'Cancelado' as const } }
    const c = { origem: 'VENDA', estornada: false, canceladaEm: null }
    expect(devolvidoDaComanda(c, linha)).toEqual(linha.devolvido)
    expect(devolvidoDaComanda({ ...c, origem: 'PLANO' }, linha)).toEqual(linha.devolvido)
    expect(devolvidoDaComanda({ ...c, estornada: true }, linha)).toBeNull()
    expect(devolvidoDaComanda({ ...c, canceladaEm: '2026-12-02T12:00:00Z' }, linha)).toBeNull()
    expect(devolvidoDaComanda({ ...c, origem: 'ATENDIMENTO' }, linha)).toBeNull()
    const produto = { quantidade: 2, detalhe: null, devolvido: { valor: 130, itens: '1× Sérum' } }
    expect(devolvidoDaComanda({ ...c, estornada: true }, produto)).toEqual(produto.devolvido)
  })
  it('a leitura traz as sessões canceladas, o devolvido do crédito e o cancelado do pacote e do plano', () => {
    const t = ler('lib/pdv/linha-da-comanda-leitura.ts')
    expect(t).toContain("from('procedure_sale_units')")
    expect(t).toContain('credito_vendido_id')
    expect(t).toMatch(/creditos_vendidos'\)\.select\('valor_devolvido'\)/)
    expect(t).toMatch(/client_packages'\)\.select\('desconto, valor_cancelado'\)/)
    expect(t).toMatch(/treatment_plans'\)\.select\('valor_cancelado'\)/)
  })
  it('a tela usa a mesma régua e o mesmo rótulo', () => {
    const t = ler('components/shared/pdv/pdv-tela.tsx')
    expect(t).toContain('devolvidoDaComanda(c, e.linha)')
    expect(t).toContain('rotuloDoDevolvido(devolvido)')
  })
})
