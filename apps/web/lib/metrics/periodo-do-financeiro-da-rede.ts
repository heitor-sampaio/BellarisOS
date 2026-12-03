import 'server-only'
import { fusoDoRecorte } from '@/lib/unidades/fuso-da-unidade'
import { resolvePeriod, type ResolvedPeriod } from './period'

/**
 * O período do Financeiro da rede (`/admin/financeiro`): a unidade do
 * `?unidade=<id|slug>`, o fuso da janela (F62, FU-03) e a janela com o anterior
 * de mesma duração decorrida (PI-01), de que `rotuloDoAnterior` tira o rótulo.
 */
export async function periodoDoFinanceiroDaRede(args: {
  tenantId: string
  /** As unidades da tela (as de leitura), com o endereço. */
  unidades: readonly { id: string; slug: string }[]
  /** O `?unidade=` da URL (o id ou o endereço). */
  pedida?: string | null
  period: string
  from?: string
  to?: string
  agora: Date
}): Promise<{ unidadeDoRecorte: string | null; fuso: string; periodo: ResolvedPeriod }> {
  const unidadeDoRecorte = args.unidades.find(b => b.id === args.pedida || b.slug === args.pedida)?.id ?? null
  // F62 e FU-03: no fuso do recorte — o comum das unidades na tela; com fusos
  // diferentes, o de Brasília. Recortada numa unidade (`?unidade=`), o dela,
  // como no dashboard da rede (D1 da 65ª: Noronha comparava "até 03:25", a
  // hora de Brasília, sem dizer o relógio).
  const fuso = await fusoDoRecorte(args.tenantId, unidadeDoRecorte ? [unidadeDoRecorte] : args.unidades.map(b => b.id))
  const periodo = resolvePeriod(args.period, args.from, args.to, args.agora, fuso)
  return { unidadeDoRecorte, fuso, periodo }
}
