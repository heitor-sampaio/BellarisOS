import { dayKeyTZ } from '@/lib/datetime'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { FUSO_PADRAO, fusoValido } from '@/lib/unidades/fuso'
import { relogioSeOutro } from '@/lib/unidades/hora-da-unidade'

/**
 * Cada linha do aviso dos agendamentos de dias anteriores (AG-25). Puro: roda
 * no servidor e no navegador.
 */
interface LinhaDoAviso { id: string; scheduledAt: string; fuso: string | null; branchId: string }

/**
 * D1 da 71ª (FU-02, FU-04): "07/12 13:15" no relógio da unidade do
 * agendamento; quando não é o relógio da tela, diz qual é. A tela da unidade
 * passa o dela (a `NotaDoFuso` do cabeçalho já o diz); o painel da rede, que
 * não diz relógio, fica na régua de Brasília.
 */
export function quandoDoAbertoDeAntes(a: Pick<LinhaDoAviso, 'scheduledAt' | 'fuso'>, relogioDaTela: string = FUSO_PADRAO): string {
  const quando = formatarNoFuso(a.scheduledAt, 'dd/MM HH:mm', fusoValido(a.fuso))
  const outro = relogioSeOutro(a.fuso, relogioDaTela)
  return outro ? `${quando} (${outro})` : quando
}

/**
 * A1 da 71ª (CLAUDE.md §14): quem tem a Agenda e não o Atendimento abre o
 * agendamento na agenda, no dia dele (no relógio da unidade dele) e com a
 * janela aberta — o caminho da busca (`?agendamento=`, D5 da 29ª). Com o
 * Atendimento, a tela do atendimento.
 */
export function destinoDoAbertoDeAntes(
  base: string, a: LinhaDoAviso, opcoes: { abreNaAgenda: boolean; naRede: boolean },
): string {
  if (!opcoes.abreNaAgenda) return `${base}/${a.id}`
  const q = new URLSearchParams()
  q.set('date', dayKeyTZ(a.scheduledAt, fusoValido(a.fuso)))
  if (opcoes.naRede) q.set('unidade', a.branchId)
  q.set('agendamento', a.id)
  return `${base}?${q.toString()}`
}
