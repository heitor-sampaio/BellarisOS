import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { historicoDoCopilot, mesesAte } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { cotacaoDoDolar } from '@estetica-os/nucleo/lib/planos/custo-do-copilot'
import { custoRealDaOpenai } from '@estetica-os/nucleo/lib/planos/custo-real-da-openai'
import { custosDoSupabase } from './ler-supabase'
import { gastoDoCopilotPorMes } from './copilot'
import { mesDoCiclo } from './railway'
import { custoPeloServidor } from './servidor-do-supabase'
import { montarCustos, type Automatico, type Digitado, type MesDeCustos } from './montar'
import type { RelatorioDoBanco } from '@/lib/relatorios/comercial'

/** A leitura dos custos, uma só para a aba Custos e o Início. */
const MESES = 12
export const mesesDosCustos = (atual: string) => mesesAte(atual, MESES)

/** O projeto do BellarisOS no Supabase é o deste banco (`https://<ref>.supabase.co`). */
const projetoDoSupabase = () => new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0]!

type LinhaDaRailway = { ciclo_fim: string; usd: number; origem: Automatico['origem']; lido_em: string }

export async function lerCustos(atual: string, meses = mesesDosCustos(atual)): Promise<{ custos: MesDeCustos[]; cotacao: number }> {
  const admin = createAdminClient()
  const desde = [...meses].sort()[0]!
  const cotacao = cotacaoDoDolar(process.env.COTACAO_DOLAR)

  const [digitados, ciclos, servidor, relatorio, supabase, real, estimado] = await Promise.all([
    ler(admin.from('platform_custos').select('id, mes, servico, centavos, moeda').gte('mes', desde).order('servico'), 'carregar os custos'),
    ler(admin.from('platform_custos_railway').select('ciclo_fim, usd, origem, lido_em').gte('ciclo_fim', desde).order('ciclo_fim'), 'carregar a Railway'),
    // Uma linha por dia, em 13 meses: cabe numa página.
    ler(admin.from('platform_custos_servidor').select('dia, conexoes, lido_em').gte('dia', mesesAte(atual, MESES + 1).sort()[0]!).order('dia'), 'carregar o servidor do Supabase'),
    ler(admin.rpc('plataforma_relatorio_comercial', { p_somente_teste: false, p_grupo: null }), 'contar as redes pagantes'),
    custosDoSupabase(desde, projetoDoSupabase()),
    custoRealDaOpenai(desde),
    // A fatura da OpenAI é de todas as redes, as de teste também.
    historicoDoCopilot(admin, atual, MESES, () => true),
  ])

  const railway: Record<string, Automatico> = {}
  for (const c of (ciclos ?? []) as LinhaDaRailway[]) {
    railway[mesDoCiclo(c.ciclo_fim)] = { usd: Number(c.usd), origem: c.origem, fecha: c.ciclo_fim, lidoEm: c.lido_em }
  }
  const supabaseCalculado = custoPeloServidor(((servidor ?? []) as { dia: string; conexoes: number; lido_em: string }[])
    .map(l => ({ dia: l.dia, conexoes: l.conexoes, lidoEm: l.lido_em })), new Date())
  const openai = gastoDoCopilotPorMes(real, estimado, atual)
  const pagantes = Object.fromEntries(((relatorio as RelatorioDoBanco | null)?.meses ?? []).map(m => [`${m.mes}-01`, m.pagantes_fim]))

  const custos = montarCustos({ meses, cotacao, agora: new Date(), pagantes, railway, supabase, supabaseCalculado, openai, digitados: (digitados ?? []) as Digitado[] })
  return { custos, cotacao }
}
