import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * D10 da 47ª (vendas:PR-08 — depois da devolução de parte, a venda "passa a
 * valer o vendido menos o devolvido (no valor, nas unidades e no custo), em
 * tudo o que a usa"; indicadores:VE-07 — "A venda de produto mostra a
 * quantidade em embalagens"): a Divina levou 3 produtos e devolveu parte; a
 * venda já valia R$ 108,00 e as unidades de agora, mas a descrição seguia
 * "1× Hidratante + … + 2× Máscara" — a de antes da devolução.
 *
 * A descrição GRAVADA (`product_sales.descricao`) não muda: é o retrato do que
 * se vendeu, como o preço e a quantidade, que também ficam (o devolvido soma à
 * parte). Onde a venda aparece pelo que vale AGORA — Relatórios → Vendas (e o
 * CSV) e a janela "Devolver parte da venda" — a descrição se monta na hora,
 * com o que ficou de cada item. A comanda do PDV e o extrato da comissão
 * seguem dizendo o vendido, com a linha do devolvido e o ajuste à parte (D9 da
 * 29ª).
 */

const raiz = path.join(__dirname, '..')
const migrations = path.join(raiz, '..', '..', 'supabase', 'migrations')
const fonte = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')
const lerMig = (f: string) => readFileSync(path.join(migrations, f), 'utf8')

const CRIA = /function\s+public\.metrics_vendas\s*\(/i
const TROCA = /'public\.metrics_vendas\(uuid,uuid\[\],timestamp(?:tz| with time zone),timestamp(?:tz| with time zone),uuid\)'::regprocedure/i

/** O corpo vigente de metrics_vendas: o da última criação, com as trocas das migrations seguintes. */
function corpoVigente(): { arquivos: string[]; corpo: string } {
  const todas = readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()
  const criacoes = todas.filter(f => CRIA.test(lerMig(f)))
  const ultima = criacoes[criacoes.length - 1]!
  const texto = lerMig(ultima)
  const inicio = texto.search(CRIA)
  let corpo = texto.slice(inicio, texto.indexOf('$function$;', inicio))
  const depois = todas.filter(f => f > ultima && TROCA.test(lerMig(f)))
  for (const f of depois) {
    const t = lerMig(f)
    const chamada = t.slice(t.search(TROCA))
    const arrays = [...chamada.matchAll(/array\[([\s\S]*?)\]\s*[,)]/g)].slice(0, 2)
      .map(m => [...m[1]!.matchAll(/\$t\$([\s\S]*?)\$t\$/g)].map(x => x[1]!))
    const [de, para] = arrays as [string[], string[]]
    de.forEach((d, i) => { corpo = corpo.split(d).join(para[i]!) })
  }
  return { arquivos: [ultima, ...depois], corpo }
}

describe('a descrição da venda depois da devolução de parte', () => {
  it('diz o que ficou de cada item, na ordem da venda; o item que voltou inteiro sai', async () => {
    const { descricaoDoQueFicou } = await import('@/lib/vendas/descricao-do-que-ficou')
    const gravada = '1× Hidratante + 1× Sérum + 2× Máscara'
    expect(descricaoDoQueFicou(gravada, [
      { produto: 'Hidratante', quantidade: 1, devolvidas: 1 },
      { produto: 'Sérum', quantidade: 1, devolvidas: 0 },
      { produto: 'Máscara', quantidade: 2, devolvidas: 1 },
    ])).toBe('1× Sérum + 1× Máscara')
  })

  it('sem devolução, a gravada; e a venda de um produto só (sem descrição gravada) segue sem ela', async () => {
    const { descricaoDoQueFicou } = await import('@/lib/vendas/descricao-do-que-ficou')
    const itens = [{ produto: 'Sérum', quantidade: 2, devolvidas: 0 }, { produto: 'Protetor', quantidade: 1, devolvidas: 0 }]
    expect(descricaoDoQueFicou('2× Sérum + 1× Protetor', itens)).toBe('2× Sérum + 1× Protetor')
    expect(descricaoDoQueFicou(null, [{ produto: 'Sérum', quantidade: 2, devolvidas: 1 }])).toBeNull()
  })

  it('a janela "Devolver parte da venda" mostra a descrição do que ficou', () => {
    const f = fonte('actions/devolucao-de-produto.ts')
    expect(f).toMatch(/descricao: descricaoDoQueFicou\(venda\.gravada, /)
  })

  it('Relatórios → Vendas: metrics_vendas monta a descrição do produto pelo que ficou (public.descricao_que_ficou)', () => {
    const { arquivos, corpo } = corpoVigente()
    expect(corpo, arquivos.join(' + ')).not.toMatch(/coalesce\(ps\.descricao, p\.name\)/)
    expect(corpo, arquivos.join(' + ')).toMatch(/coalesce\(public\.descricao_que_ficou\(ps\.id, ps\.descricao\), p\.name\)/)
  })

  it('a função do banco monta como a venda grava ("2× Sérum + 1× Protetor"), só o servidor a chama', () => {
    const todas = readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()
    const com = todas.filter(f => /function\s+public\.descricao_que_ficou\s*\(/i.test(lerMig(f)))
    expect(com.length, 'a migration da função').toBeGreaterThan(0)
    const t = lerMig(com[com.length - 1]!)
    expect(t).toMatch(/string_agg\(\(i\.quantity - i\.devolvidas\) \|\| '× ' \|\| p\.name, ' \+ ' order by i\.sort_order, i\.id\)/)
    expect(t).toMatch(/where i\.sale_id = p_venda and i\.quantity - i\.devolvidas > 0/)
    expect(t).toMatch(/revoke execute on function public\.descricao_que_ficou\(uuid, text\) from public, anon, authenticated/)
    expect(t).toMatch(/grant execute on function public\.descricao_que_ficou\(uuid, text\) to service_role/)
    expect(t.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
