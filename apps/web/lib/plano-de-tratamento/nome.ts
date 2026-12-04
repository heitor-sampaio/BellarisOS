import { formatBRL } from '@estetica-os/utils'

/**
 * O nome de uma sessão (ou de um plano) pelos procedimentos dela (A36 da 6ª
 * simulação, 2026-11-04): a sessão Botox + Preenchimento aparecia só "Botox"
 * (o procedimento do agendamento é um só) e o plano se chamava "Botox + 1
 * mais". Na ordem, sem repetir; até três nomes, depois "+ N mais".
 *
 * Puro: o servidor e o navegador dizem o mesmo.
 */
export function nomeDosProcedimentos(nomes: (string | null | undefined)[], ate = 3): string | null {
  const unicos = [...new Set(nomes.map(n => (n ?? '').trim()).filter(Boolean))]
  if (!unicos.length) return null
  if (unicos.length <= ate) return unicos.join(' + ')
  return `${unicos.slice(0, ate).join(' + ')} + ${unicos.length - ate} mais`
}

type ProcDaSessao = { sort_order?: number | null; procedures: { name: string | null } | null }

/** Os procedimentos de UMA sessão do plano, na ordem dela. */
export function nomeDaSessao(procs: ProcDaSessao[] | null | undefined): string | null {
  return nomeDosProcedimentos([...(procs ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map(p => p.procedures?.name))
}

/**
 * O título do plano no app da cliente (A55 da 12ª simulação, 2026-11-11;
 * princípio 3): o cartão do Início e o Financeiro diziam só "Plano de
 * tratamento", e a Marina não reconhecia o "Manchas — laser" que a clínica
 * combinou com ela. O nome que a clínica deu; sem ele, o de sempre.
 */
export function nomeDoPlanoNoApp(nome: string | null | undefined, procedimentos?: (string | null | undefined)[]): string {
  // A5 da 67ª (PL-19, princípio 3): com os procedimentos, a régua da equipe e do
  // PDV (`nomeDoPlano`): o plano sem nome dado pela rede se chama por eles.
  if (procedimentos) return nomeDoPlano(nome, procedimentos)
  return (nome ?? '').trim() || 'Plano de tratamento'
}

/**
 * O nome do plano nas listas da equipe (A10 da 52ª; PL-19, CQ-13 das
 * Comissões): o plano criado sem nome nasce "Plano de tratamento"
 * (`createTreatmentPlan`), e Tratamentos e o extrato ("Venda do plano Plano de
 * tratamento") não diziam qual. Sem um nome dado pela rede, os procedimentos
 * dele, na ordem (a régua de `nomeDosProcedimentos`). O banco diz o mesmo em
 * `private.nome_do_plano`. Puro.
 */
export const NOME_GENERICO_DO_PLANO = 'Plano de tratamento'
export function nomeDoPlano(nome: string | null | undefined, procedimentos: (string | null | undefined)[]): string {
  const dado = (nome ?? '').trim()
  if (dado && dado !== NOME_GENERICO_DO_PLANO) return dado
  return nomeDosProcedimentos(procedimentos) ?? NOME_GENERICO_DO_PLANO
}

/**
 * O nome que a REDE deu ao plano, ou nulo (o vazio e o "Plano de tratamento"
 * com que o plano sem nome nasce). A linha do tempo da ficha diz qual plano foi
 * proposto e aceito (D4 da 68ª; PL-19).
 */
export function nomeDadoAoPlano(nome: string | null | undefined): string | null {
  const dado = (nome ?? '').trim()
  return dado && dado !== NOME_GENERICO_DO_PLANO ? dado : null
}

/**
 * O título do plano no "Receber o plano" do PDV (D4 da 68ª; PL-19: "O título é
 * o nome que a rede deu ao plano"; princípio 3): dizia "Plano de tratamento —
 * 3 sessões" com a comanda e o app dizendo o nome. O nome pela régua de
 * `nomeDoPlano` e quantas sessões.
 */
export function tituloDoPlanoNoReceber(nome: string | null | undefined, sessoes: readonly { procedures: readonly { name: string | null }[] }[]): string {
  const n = sessoes.length
  return `${nomeDoPlano(nome, sessoes.flatMap(s => s.procedures.map(p => p.name)))} · ${n} ${n === 1 ? 'sessão' : 'sessões'}`
}

/** "Com desconto de R$ 70,00" — só quando o plano teve desconto. */
export function descontoDoPlanoNoApp(desconto: number | string | null | undefined): string | null {
  const v = Number(desconto ?? 0)
  if (!(v > 0)) return null
  return `Com desconto de ${formatBRL(v)}`
}

/**
 * Os nomes dos procedimentos do plano na ordem dele (a sessão, depois o
 * procedimento): o que `nomeDoPlano` e `nomeDoPlanoNoApp` recebem (A5 da 67ª).
 */
export function procedimentosDoPlanoEmOrdem(sessoes: readonly {
  sort_order?: number | null
  treatment_plan_session_procedures?: readonly ProcDaSessao[] | null
}[] | null | undefined): (string | null)[] {
  return [...(sessoes ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .flatMap(s => [...(s.treatment_plan_session_procedures ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map(p => p.procedures?.name ?? null))
}
