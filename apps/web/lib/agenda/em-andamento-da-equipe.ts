import { fimDaOcupacao } from '@/lib/appointments/ocupacao'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { dayKeyTZ, BUSINESS_TZ } from '@/lib/datetime'
import { relogioDaColuna } from '@/lib/agenda/relogio-da-grade'
import { FUSO_PADRAO, fusoValido } from '@/lib/unidades/fuso'

/**
 * O "Em andamento" nas telas da EQUIPE (o Heitor, 25/11: "Acho que seria mais
 * útil para rede/clínica. A cliente vai estar sendo atendida não vai ficar
 * vendo o app durante o atendimento, mas pode manter lá."). A proposta que ele
 * aprovou: cada bloco mostra quem está sendo atendido, por quem, em qual sala,
 * desde quando e até quando; só aparece quando houver algo; segue a
 * abrangência e a permissão da Agenda (na Minha agenda, só os dela).
 *
 * O que conta (o Heitor, 17/12, fora da lista: "Corrigir"): só o atendimento
 * INICIADO e não concluído (`IN_PROGRESS`), também depois do horário previsto.
 * O check-in e o horário que passou sem iniciar não estão em andamento. O app
 * da cliente segue com a regra dele (`emAndamento`, lib/agenda/em-andamento.ts).
 *
 * Puro (roda no servidor e no navegador). A leitura do banco é `lerEmAndamento`
 * (lib/agenda/ler-em-andamento.ts).
 */

/** O status que está em andamento nas telas da equipe: o iniciado, até concluir. */
export const STATUS_EM_ANDAMENTO_DA_EQUIPE = 'IN_PROGRESS'

export function emAndamentoNaEquipe(a: { status: string }): boolean {
  return a.status === STATUS_EM_ANDAMENTO_DA_EQUIPE
}

/** A linha como o servidor a lê (o agendamento com os nomes). */
export interface LinhaDoEmAndamento {
  id: string
  status: string
  scheduled_at: string
  duration_min: number | null
  clients: { name: string } | null
  procedures: { name: string } | null
  users: { name: string } | null
  rooms: { name: string } | null
  branches: { name: string; fuso: string | null } | null
}

/** Uma linha do bloco: tudo o que a tela mostra, já com os nomes. */
export interface EmAndamentoNaTela {
  id: string
  status: string
  /** O início real (instante do banco). */
  scheduledAt: string
  durationMin: number | null
  cliente: string
  quemAtende: string
  procedimento: string
  sala: string | null
  unidade: string | null
  /** O fuso da unidade: as horas se escrevem no relógio dela. */
  fuso: string
  /** O fim da ocupação (instante, ISO). */
  ate: string
}

/**
 * Os que estão em andamento, do início mais antigo ao mais novo. O relógio
 * não tira ninguém: sai quem a equipe conclui (`agora` fica pela assinatura).
 */
export function osEmAndamento<T extends { status: string; scheduledAt: string; durationMin: number | null }>(itens: readonly T[], _agora: Date): T[] {
  return itens.filter(emAndamentoNaEquipe)
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
}

/** As linhas lidas viram as do bloco — só as em andamento (`emAndamentoNaEquipe`). */
export function paraOEmAndamento(linhas: readonly LinhaDoEmAndamento[], agora: Date): EmAndamentoNaTela[] {
  return osEmAndamento(linhas.map(l => ({
    id: l.id,
    status: l.status,
    scheduledAt: l.scheduled_at,
    durationMin: l.duration_min,
    cliente: l.clients?.name ?? '—',
    quemAtende: l.users?.name ?? '—',
    procedimento: l.procedures?.name ?? '—',
    sala: l.rooms?.name ?? null,
    unidade: l.branches?.name ?? null,
    fuso: l.branches?.fuso || BUSINESS_TZ,
    ate: new Date(fimDaOcupacao({ scheduled_at: l.scheduled_at, duration_min: l.duration_min })).toISOString(),
  })), agora)
}

/**
 * "desde 14:00" e "até 15:00", no relógio da unidade; o que é de outro dia
 * leva a data ("desde 09/12 10:00", "até 11/12 08:00") — o longo que começou
 * antes diz de quando vem.
 */
export function quandoDoEmAndamento(item: Pick<EmAndamentoNaTela, 'scheduledAt' | 'ate' | 'fuso'>, agora: Date): { desde: string; ate: string } {
  const hoje = dayKeyTZ(agora, item.fuso)
  const hora = (iso: string) => formatarNoFuso(iso, dayKeyTZ(iso, item.fuso) === hoje ? 'HH:mm' : 'dd/MM HH:mm', item.fuso)
  return { desde: `desde ${hora(item.scheduledAt)}`, ate: `até ${hora(item.ate)}` }
}

/**
 * D7 da 68ª (FU-04: "Vale em toda tela que mostra hora"; AG-70): o bloco dizia
 * "desde 17:30 · até 18:15" no relógio de Campo Grande sem dizer qual. A régua
 * da grade da rede (R16, o Heitor, 26/11: "Cada coluna no relógio da sua
 * unidade, dizendo qual é"): um relógio só fora de Brasília, a nota no título;
 * relógios diferentes, cada linha diz o dela; em Brasília, nada.
 *
 * `relogioDaTela`: o relógio que a página JÁ disse (a `NotaDoFuso` do painel e
 * da Agenda da unidade, a nota da grade da rede). O mesmo dado não aparece
 * duas vezes: a nota do bloco só sai quando o relógio dele é outro. Sem ele, a
 * régua de Brasília (o painel da rede, que não diz relógio).
 */
export function relogioDoEmAndamento(
  itens: readonly Pick<EmAndamentoNaTela, 'unidade' | 'fuso'>[], relogioDaTela: string = FUSO_PADRAO,
): { nota: string | null; porLinha: boolean } {
  const fusos = new Set(itens.map(i => fusoValido(i.fuso)))
  if (fusos.size > 1) return { nota: null, porLinha: true }
  const unico = [...fusos][0] ?? fusoValido(relogioDaTela)
  return { nota: unico === fusoValido(relogioDaTela) ? null : relogioDaColuna(unico), porLinha: false }
}
