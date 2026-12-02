/**
 * A nota do movimento sem o nome da cliente (D2 da 60ª simulação; ES-25):
 * o banco grava a cliente na nota da venda ("Venda — <cliente>"), da devolução
 * ("Devolução — estorno da venda — <cliente>") e do brinde da fidelidade
 * ("Entrega de recompensa: <recompensa> — <cliente>"). No Histórico do produto,
 * o nome segue a regra do "Aplicado em": só com as Clientes em Ver. Sem elas, a
 * nota diz o que é, sem a cliente. Decisão do Claude, 02/12.
 *
 * Só as notas que o banco escreve com a cliente mudam (a referência diz quais:
 * `venda:` e `voucher:`); a da entrada, da perda e do ajuste fica como foi digitada.
 */
export interface NotaDoMovimento { type: string; reference: string | null; notes: string | null }

/** O que vem antes de " — <cliente>" nas notas da venda e da devolução (o mais longo primeiro). */
const ANTES_DA_CLIENTE_NA_VENDA = ['Devolução — estorno da venda', 'Devolução de parte da venda', 'Devolução', 'Venda'] as const

export function notaSemACliente(m: NotaDoMovimento, nomeDaRecompensa?: string | null): string | null {
  const nota = m.notes?.trim() || null
  if (!nota) return null
  const ref = m.reference ?? ''
  if (ref.startsWith('venda:')) {
    const antes = ANTES_DA_CLIENTE_NA_VENDA.find(p => nota === p || nota.startsWith(`${p} — `))
    // "Venda" repete o título da linha; a nota fora do modelo pode trazer o nome.
    return !antes || antes === 'Venda' ? null : antes
  }
  if (ref.startsWith('voucher:')) {
    const recompensa = nomeDaRecompensa?.trim()
    return recompensa ? `Entrega de recompensa: ${recompensa}` : 'Entrega de recompensa'
  }
  return nota
}
