/**
 * A oportunidade que a conversa nova leva, entre as do telefone dela
 * (`resolveConversation`, passo 2). Duas pessoas no mesmo telefone, uma com
 * ficha e outra sem: vale a da pessoa com ficha (o Heitor, 17/12, fora da
 * lista: "Corrigir"), como o gatilho que escolhe a pessoa da conversa
 * (migration `20270207500001`). Depois a oportunidade ligada à ficha, depois a
 * mais antiga. Sempre a mesma, nunca a primeira que o banco devolver.
 */
export interface OportunidadeDoTelefone {
  id: string
  name: string | null
  client_id: string | null
  created_at: string
  pessoa: { client_id: string | null } | null
}

export function oportunidadeDoTelefone<T extends OportunidadeDoTelefone>(lista: readonly T[]): T | null {
  const peso = (l: T) => (l.pessoa?.client_id ? 0 : l.client_id ? 1 : 2)
  return [...lista].sort((a, b) =>
    peso(a) - peso(b) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0] ?? null
}
