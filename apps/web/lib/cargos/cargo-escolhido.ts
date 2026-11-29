/**
 * O cargo que a tela de Cargos abre escolhido (A18 da 20ª simulação;
 * princípio 3): recarregada a tela, a matriz voltava ao primeiro cargo ("O que
 * Financeiro acessa"), e o cargo recém-criado ficava só na lista ao lado. O
 * escolhido mora no endereço (`?cargo=`); o que não existe mais (excluído)
 * cai no primeiro editável. Puro, para a tela e o teste.
 */
export function cargoEscolhido(roles: readonly { id: string; is_system: boolean }[], pedido: string | null | undefined): string | null {
  if (pedido && roles.some(r => r.id === pedido)) return pedido
  const editaveis = roles.filter(r => !r.is_system)
  return editaveis[0]?.id ?? roles[0]?.id ?? null
}

/**
 * A lista de cargos da tela com os recém-criados (D5 da 27ª simulação;
 * princípio 3): depois do "Criar", o editor esperava a lista do servidor para
 * abrir o cargo novo — e, no Instituto Helicônia, o painel seguiu no
 * "Financeiro" (o primeiro editável), que recebeu os níveis pensados para o
 * "Comercial". O cargo que a action devolveu vale na lista até o servidor
 * mandá-la com ele; daí, vale a do servidor. Puro.
 */
export function comOsCriados<T extends { id: string }>(doServidor: readonly T[], criados: readonly T[]): T[] {
  const ja = new Set(doServidor.map(r => r.id))
  return [...doServidor, ...criados.filter(r => !ja.has(r.id))]
}

/**
 * O cargo que o endereço (`?cargo=`) pede e a tela ainda não abriu (A10 da 31ª
 * simulação; princípio 7). Montada a tela sem o cargo pedido na lista (o criado
 * ou o duplicado, antes de a lista do servidor chegar com ele), `cargoEscolhido`
 * cai no primeiro editável — e foi nele, o "Financeiro", que os níveis pensados
 * para o cargo novo se gravaram (24/11 e 25/11). O pedido fica esperando, e
 * abre quando a lista o traz. Não troca com alteração por salvar (o "Descartar
 * alterações?" decide) nem quando já está nele. Puro.
 */
export function cargoPedidoPeloEndereco({ roles, esperando, selecionado, ocupado, escritoNestaTela }: {
  roles: readonly { id: string }[]
  esperando: string | null
  selecionado: string | null
  ocupado: boolean
  /**
   * D2 da 48ª (princípios 3 e 7): o último cargo que ESTA tela escreveu no
   * endereço (`undefined` = ela ainda não escreveu nada). Depois de escrever, a
   * tela só segue o que ela escreveu: o roteador reescrevia `?cargo=` com o
   * endereço de antes do pedido, e a tela voltava sozinha ao cargo de antes —
   * foi no "Financeiro" que os níveis do cargo novo se gravaram. O
   * `replaceState` não cria entrada no histórico: nenhum voltar/avançar da
   * pessoa muda o `?cargo=` desta tela.
   */
  escritoNestaTela?: string | null
}): string | null {
  if (!esperando || ocupado || esperando === selecionado) return null
  if (escritoNestaTela !== undefined && esperando !== escritoNestaTela) return null
  return roles.some(r => r.id === esperando) ? esperando : null
}

// ─── O que a tela de Cargos lembra enquanto a página está aberta (D2 da 48ª) ──
//
// A tela que remonta (a resposta da action descartada pelo roteador e a página
// refeita) perdia o cargo criado — ele vivia só no estado do componente — e a
// lista remontada, ainda sem ele, abria no primeiro editável. O criado e o
// último cargo escrito no endereço ficam aqui, no módulo: valem até a página
// recarregar (a lista do servidor, quando o traz, vale por cima — `comOsCriados`),
// e o excluído nesta tela sai (`esquecerCargoCriado`).

let criadosLembrados: { id: string }[] = []
let escritas = 0
let ultimoEscrito: string | null = null

/** O cargo que o criar ou o duplicar acabou de gravar. */
export function lembrarCargoCriado<T extends { id: string }>(role: T): void {
  criadosLembrados = [...criadosLembrados.filter(r => r.id !== role.id), role]
}

/** Os criados que o servidor ainda não trouxe. */
export function cargosCriadosLembrados<T extends { id: string }>(): T[] {
  return [...criadosLembrados] as T[]
}

/** O cargo excluído nesta tela: não volta à lista (`comOsCriados` só junta o que o servidor não tem). */
export function esquecerCargoCriado(id: string): void {
  criadosLembrados = criadosLembrados.filter(r => r.id !== id)
  if (ultimoEscrito === id) ultimoEscrito = null
}

/** Anota o cargo que a tela escreveu no endereço (`escreverCargoNoEndereco`). */
export function anotarCargoEscrito(id: string | null): void {
  escritas += 1
  ultimoEscrito = id
}

/** Quantas vezes a tela escreveu e o último cargo escrito. */
export function escritaDoCargo(): { escritas: number; ultimoEscrito: string | null } {
  return { escritas, ultimoEscrito }
}

/** O último cargo que a tela escreveu no endereço — o escolhido quando o endereço não diz. */
export function cargoLembrado(): string | null {
  return ultimoEscrito
}

/**
 * O cargo em que a tela abre ao montar: o endereço (A18 da 20ª) — menos quando
 * o último que esta página escreveu é um cargo que ela acabou de CRIAR: aí ele,
 * mesmo que o endereço tenha voltado ao de antes (o endereço que volta e a tela
 * que remonta juntos, D2 da 48ª). Sem `?cargo=`, o último escrito.
 */
export function cargoDaMontagem(pedido: string | null): string | null {
  if (ultimoEscrito && criadosLembrados.some(r => r.id === ultimoEscrito)) return ultimoEscrito
  return pedido ?? ultimoEscrito
}

/** Para o teste: a página que recarrega começa sem nada lembrado. */
export function esquecerOsCargosDaTela(): void {
  criadosLembrados = []
  escritas = 0
  ultimoEscrito = null
}
