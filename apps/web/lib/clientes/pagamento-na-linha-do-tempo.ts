/**
 * A linha de baixo do "Pagamento: …" na linha do tempo da ficha (unidade e
 * rede): a forma e, quando houve, o desconto com o motivo (VD-10; D2 da 64ª).
 * O texto do desconto é o de `descontosDosLancamentos`, o mesmo do Financeiro
 * e do app da cliente ("Desconto R$ 20,00 · cliente fiel"). A parcela recebida
 * em mais de uma forma diz as formas, como a lista do Financeiro (CR-07).
 */
export function subtituloDoPagamento(
  tx: { formas?: { texto: string } | null; desconto?: string | null },
  /** A forma da linha comum (o meio pelo nome). */
  formaSozinha: string | null,
): string | null {
  const partes = [tx.formas?.texto ?? formaSozinha, tx.desconto].filter((p): p is string => !!p)
  return partes.length ? partes.join(' · ') : null
}

/**
 * O desconto da linha da ficha (já juntada por `juntarAsFormasDaParcela`), a
 * partir dos textos de `descontosDosLancamentos`: o da própria linha ou o de
 * uma das formas dela. O estornado e o estorno não levam desconto (como no app
 * da cliente).
 */
export function descontoDaLinhaDaFicha(
  l: { id: string; notes?: string | null; category?: string | null; formasDaParcela?: readonly { id: string }[] | null },
  textos: Readonly<Record<string, string>>,
): string | null {
  if (l.notes === 'Estornada' || l.category === 'Estorno') return null
  return textos[l.id] ?? l.formasDaParcela?.map(f => textos[f.id]).find(Boolean) ?? null
}
