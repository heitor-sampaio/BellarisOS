import { formatBRL } from '@estetica-os/utils'

/**
 * O que fica numa unidade quando ela sai do ar (H6 em `plataforma.md`, o
 * Heitor: "mostra o que fica e oferece resolver, sem impedir"; C67 da F70 e
 * D2/A32 da 14ª simulação, F72). Puro: a leitura do banco é
 * `oQueFicaNaUnidade` (`lib/unidades/desativar.ts`).
 *
 * - `fixos`: quem da equipe tem a abrangência só nela, sem outra unidade ativa
 *   (sem ela, não entra; `soDestaUnidade`);
 * - `agendamentos`: os futuros ainda marcados (o primeiro, para o link da agenda);
 * - `estoque`: os produtos com saldo e o valor (`metrics_valor_em_estoque`);
 * - `aReceber`: o a receber em aberto (`metrics_a_receber_em_aberto`);
 * - `atendimentosSemPagamento`: as comandas abertas (o atendimento concluído
 *   sem pagamento se recebe no PDV desde 16/11 — "1 comanda aberta no PDV", o
 *   Heitor, 25/11: "ok"; era "atendimento concluído sem pagamento", com o
 *   caminho do a receber do Financeiro, que não o recebe);
 * - `aReceberDaOperadora`: o que a operadora do cartão ainda deposita (o "em
 *   aberto" da operadora no Financeiro; A15 da 30ª, UN-10);
 * - `comissaoAPagar`: a comissão liberada que ainda não foi fechada.
 */
export interface OQueFicaNaUnidade {
  fixos:        { id: string; nome: string }[]
  agendamentos: number
  /** O primeiro agendamento futuro (ISO) — o "Ver os agendamentos" abre no dia dele. */
  primeiroAgendamento: string | null
  /** O dia dele (AAAA-MM-DD) no relógio da unidade — o `&date=` do link da agenda. */
  diaDoPrimeiro: string | null
  /** D11 da 32ª: o dia do ÚLTIMO (AAAA-MM-DD), no relógio da unidade — em outro dia, a agenda abre na semana. */
  diaDoUltimo?: string | null
  estoque:      { itens: number; valor: number }
  aReceber:     number
  /** A15 da 30ª (UN-10): os cartões a cair — o em aberto da operadora, líquido, como no Financeiro. */
  aReceberDaOperadora: number
  atendimentosSemPagamento: { n: number; valor: number }
  comissaoAPagar: number
}

export const NADA_FICA: OQueFicaNaUnidade = {
  fixos: [], agendamentos: 0, primeiroAgendamento: null, diaDoPrimeiro: null, diaDoUltimo: null, estoque: { itens: 0, valor: 0 }, aReceber: 0, aReceberDaOperadora: 0,
  atendimentosSemPagamento: { n: 0, valor: 0 }, comissaoAPagar: 0,
}

/**
 * A unidade (desativada) ainda tem movimento a resolver: agenda, saldo,
 * dinheiro a receber ou a pagar. A equipe fixa não entra aqui: ela se resolve
 * na Equipe, e não é número de tela nenhuma.
 */
export function temOQueFicou(o: OQueFicaNaUnidade): boolean {
  return o.agendamentos > 0 || o.estoque.itens > 0 || o.estoque.valor > 0 || o.aReceber > 0 || o.aReceberDaOperadora > 0
    || o.atendimentosSemPagamento.n > 0 || o.comissaoAPagar > 0
}

/** As unidades de um membro, como estão em `users` (null = "A rede inteira"). */
export interface UnidadesDoMembroGravadas { branch_id: string | null; outras_unidades?: string[] | null }

const delas = (m: UnidadesDoMembroGravadas): string[] | null =>
  m.branch_id === null ? null : [m.branch_id, ...(m.outras_unidades ?? []).filter(u => u && u !== m.branch_id)]

/**
 * A pessoa é "só desta unidade": tem a unidade e nenhuma OUTRA ativa (o Heitor,
 * 28/11, à R51: "Só quem tem só ela vai junto; quem tem outra fica, e a
 * próxima vira a principal (a proposta)"). É quem a janela lista e quem o
 * "Mudar a equipe de unidade" leva. A outra só desativada não conta (decisão
 * do Claude, 28/11: com esta fora do ar, ela fica sem onde entrar, UN-15).
 */
export function soDestaUnidade(m: UnidadesDoMembroGravadas, unidade: string, ativas: ReadonlySet<string>): boolean {
  const minhas = delas(m)
  if (minhas === null || !minhas.includes(unidade)) return false
  return !minhas.some(u => u !== unidade && ativas.has(u))
}

/**
 * Ao desativar a unidade que é a PRINCIPAL de quem tem outra ativa: a próxima
 * (a primeira ativa das outras, na ordem gravada — a mesma do login, UN-15)
 * vira a principal, e a desativada continua entre as dela (a pessoa a tem até
 * alguém a desmarcar na Equipe; A5 da 44ª). Nulo = nada muda. `ativas` são as
 * unidades ativas da rede depois de a unidade sair.
 */
export function principalAoDesativar(
  m: UnidadesDoMembroGravadas, unidade: string, ativas: ReadonlySet<string>,
): { branch_id: string; outras_unidades: string[] } | null {
  if (m.branch_id !== unidade) return null
  const outras = (m.outras_unidades ?? []).filter(u => u && u !== unidade)
  const proxima = outras.find(u => ativas.has(u))
  if (!proxima) return null
  return { branch_id: proxima, outras_unidades: [...outras.filter(u => u !== proxima), unidade] }
}

/**
 * "Mudar a equipe de unidade" (UN-11): quem é só da unidade que sai passa à de
 * destino (a principal), sem a que sai; as outras dela (só desativadas, por
 * `soDestaUnidade`) ficam como estavam.
 */
export function unidadesAoMudar(
  m: UnidadesDoMembroGravadas, origem: string, destino: string,
): { branch_id: string; outras_unidades: string[] } {
  const resto = (delas(m) ?? []).filter(u => u !== origem && u !== destino)
  return { branch_id: destino, outras_unidades: resto }
}

const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`)

/** "A unidade X tem 2 pessoas da equipe só nela, 3 agendamentos marcados, R$ 894,80 em estoque (4 itens)… e R$ 39,00 de comissão a pagar." (null = nada fica). */
export function resumoDoQueFica(nome: string, o: OQueFicaNaUnidade): string | null {
  const partes: string[] = []
  if (o.fixos.length) partes.push(plural(o.fixos.length, 'pessoa da equipe só nela', 'pessoas da equipe só nela'))
  if (o.agendamentos) partes.push(plural(o.agendamentos, 'agendamento marcado', 'agendamentos marcados'))
  if (o.estoque.itens || o.estoque.valor) partes.push(`${formatBRL(o.estoque.valor)} em estoque (${plural(o.estoque.itens, 'item', 'itens')})`)
  if (o.aReceber) partes.push(`${formatBRL(o.aReceber)} a receber`)
  if (o.aReceberDaOperadora) partes.push(`${formatBRL(o.aReceberDaOperadora)} a receber da operadora (os cartões a cair)`)
  if (o.atendimentosSemPagamento.n) {
    partes.push(`${plural(o.atendimentosSemPagamento.n, 'comanda aberta no PDV', 'comandas abertas no PDV')} (${formatBRL(o.atendimentosSemPagamento.valor)})`)
  }
  if (o.comissaoAPagar) partes.push(`${formatBRL(o.comissaoAPagar)} de comissão a pagar`)
  if (!partes.length) return null
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`
  return `A unidade ${nome} tem ${lista}.`
}

/** O selo da unidade desativada, onde ela aparece (seletor, linha, cabeçalho). */
export const SELO_DESATIVADA = 'Unidade desativada'

/** O nome da unidade na tela: a desativada diz que é ("Pampulha (unidade desativada)"). */
export function nomeNaTela(u: { name: string; ativa: boolean }): string {
  return u.ativa ? u.name : `${u.name} (unidade desativada)`
}

/** As unidades de LEITURA: as ativas e as desativadas que ainda têm o que ficou ou movimento no período. */
export function escolherUnidadesDeLeitura<T extends { id: string; ativa: boolean }>(todas: T[], comAlgo: Set<string>): T[] {
  return todas.filter(u => u.ativa || comAlgo.has(u.id))
}

/**
 * Os caminhos para resolver o que ficou (F72; D2/A32 da 14ª): cada um leva à
 * tela que JÁ existe, no recorte da unidade — a agenda no dia do primeiro
 * agendamento, o estoque dela (a transferência abre com ela de origem), o a
 * receber dela, o PDV dela (as comandas abertas) e as comissões dela. Nenhum repasse em lote novo (regra 3).
 */
export function caminhosDoQueFica(branchId: string, o: OQueFicaNaUnidade): { chave: string; texto: string; rotulo: string; href: string }[] {
  const c: { chave: string; texto: string; rotulo: string; href: string }[] = []
  if (o.agendamentos > 0) {
    // D11 da 32ª (UN-10, princípio 3): eram 27 e 28/11, e o link abria só o 27.
    // Em dias diferentes, a semana do primeiro; o texto diz os dias.
    const ultimo = o.diaDoUltimo && o.diaDoPrimeiro && o.diaDoUltimo !== o.diaDoPrimeiro ? o.diaDoUltimo : null
    const dias = !o.diaDoPrimeiro ? '' : ultimo ? ` (de ${diaCurto(o.diaDoPrimeiro)} a ${diaCurto(ultimo)})` : ` (em ${diaCurto(o.diaDoPrimeiro)})`
    const outraSemana = !!ultimo && segundaDe(ultimo) !== segundaDe(o.diaDoPrimeiro!)
    c.push({
      chave: 'agenda',
      texto: `${o.agendamentos === 1 ? 'O agendamento continua marcado' : `Os ${o.agendamentos} agendamentos continuam marcados`}${dias}: remarque para outra unidade ou cancele na agenda.${outraSemana ? ' A agenda abre na semana do primeiro: avance a semana para ver os outros.' : ''}`,
      rotulo: 'Ver os agendamentos',
      href: `/admin/agenda?unidade=${branchId}${o.diaDoPrimeiro ? `&date=${o.diaDoPrimeiro}` : ''}${ultimo ? '&view=week' : ''}`,
    })
  }
  if (o.estoque.itens > 0 || o.estoque.valor > 0) c.push({
    chave: 'estoque',
    texto: `${formatBRL(o.estoque.valor)} em estoque (${plural(o.estoque.itens, 'item', 'itens')}) continua contado no total: transfira para outra unidade, ou registre a perda.`,
    rotulo: 'Transferir o estoque',
    href: `/admin/estoque?unidade=${branchId}`,
  })
  // A comanda aberta se recebe no PDV da unidade — que, desativada, não vende mais e segue recebendo o que ficou.
  if (o.atendimentosSemPagamento.n > 0) c.push({
    chave: 'pdv',
    texto: o.atendimentosSemPagamento.n === 1
      ? 'A comanda aberta continua no PDV da unidade, para receber.'
      : `As ${o.atendimentosSemPagamento.n} comandas abertas continuam no PDV da unidade, para receber.`,
    rotulo: 'Receber no PDV',
    href: `/admin/pdv?unidade=${branchId}`,
  })
  if (o.aReceber > 0 || o.aReceberDaOperadora > 0) c.push({
    chave: 'a-receber',
    texto: 'O a receber continua no Financeiro, para dar baixa quando o dinheiro entrar.',
    rotulo: 'Ver o a receber',
    href: `/admin/financeiro?aba=a-receber&unidade=${branchId}`,
  })
  if (o.comissaoAPagar > 0) c.push({
    chave: 'comissoes',
    texto: `${formatBRL(o.comissaoAPagar)} de comissão a pagar: feche e pague nas Comissões.`,
    rotulo: 'Fechar as comissões',
    href: `/admin/financeiro/comissoes?unidade=${branchId}`,
  })
  return c
}

/** "2026-11-27" → "27/11". */
function diaCurto(dia: string): string {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

/** A segunda-feira da semana do dia (a semana da agenda), "AAAA-MM-DD". */
function segundaDe(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`)
  const dow = d.getUTCDay()
  d.setUTCDate(d.getUTCDate() + (dow === 0 ? -6 : 1 - dow))
  return d.toISOString().slice(0, 10)
}
