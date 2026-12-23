import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { ehCategoriaDeCobranca, estimarCusto } from '@/lib/whatsapp/cobranca'
import { enviadasHoje } from '@/lib/campanhas/motor'
import { preverTermino } from '@/lib/campanhas/ritmo'
import type { Rodada } from '@/lib/campanhas/rodada'
import type { MotivoDePular } from '@/lib/campanhas/tipos'

export interface ResultadoDaRodada {
  total: number; enviadas: number; entregues: number; lidas: number; respondidas: number; sairam: number
  falharam: number; puladas: number; incertas: number; canceladas: number; faltam: number
  puladasPor: Partial<Record<MotivoDePular, number>>
  /** Reais estimados do que a Meta marcou como cobrado. Nulo = nada cobrado (ou WhatsApp Web). */
  custo: number | null
  /** Quando a última sai, pelo ritmo médio. Nulo = não está andando. */
  termina: string | null
}

/** O resultado de um envio, contado no banco (`metrics_campanha_rodada`). */
export async function resultadoDaRodada(r: Rodada, fuso: string): Promise<ResultadoDaRodada> {
  const admin = createAdminClient()
  type DoBanco = Omit<ResultadoDaRodada, 'puladasPor' | 'custo' | 'termina'> & { cobradas: Record<string, number>; puladas_por: ResultadoDaRodada['puladasPor'] }
  const x = await ler(admin.rpc('metrics_campanha_rodada', { p_tenant: r.tenant_id, p_rodada: r.id }), 'contar o resultado do envio') as DoBanco | null
  const { cobradas = {}, puladas_por: puladasPor = {}, ...contas } = x ?? ({
    total: 0, enviadas: 0, entregues: 0, lidas: 0, respondidas: 0, sairam: 0, falharam: 0, puladas: 0, incertas: 0, canceladas: 0, faltam: 0,
  } as DoBanco)
  const linhas = Object.entries(cobradas).flatMap(([c, n]) => ehCategoriaDeCobranca(c) ? [{ categoria: c, cobradas: n }] : [])
  return { ...contas, puladasPor, custo: linhas.length ? estimarCusto(linhas) : null, termina: await termina(admin, r, contas.faltam, fuso) }
}

async function termina(admin: ReturnType<typeof createAdminClient>, r: Rodada, faltam: number, fuso: string): Promise<string | null> {
  if (!faltam || (r.situacao !== 'ENVIANDO' && r.situacao !== 'NA_FILA')) return null
  const { intervaloMin, intervaloMax, horaInicio, horaFim, maxPorDia, mensagem } = r.config
  // O último limite que a Meta informou: abrir a tela não a consulta.
  const porTemplate = mensagem.tipo === 'modelo' || !!mensagem.foraDaJanela
  const n = porTemplate ? await ler(admin.from('whatsapp_numbers').select('provider, meta_limite').eq('id', r.numero_id).single(), 'ler o limite do número') as { provider: string; meta_limite: number | null } : null
  const agora = new Date()
  // Esperando a Meta ou o dia seguinte, a conta começa quando ele volta.
  const comeca = r.espera_ate && new Date(r.espera_ate) > agora ? new Date(r.espera_ate) : agora
  return preverTermino({ faltam, intervaloMin, intervaloMax, horaInicio, horaFim, maxPorDia,
    limiteEm24h: n?.provider === 'official' && n.meta_limite && n.meta_limite > 0 ? n.meta_limite : null,
    enviadasHoje: comeca === agora ? await enviadasHoje(admin, r.numero_id, agora, fuso) : 0, agora: comeca, fuso }).toISOString()
}

/** As enviadas e as lidas por WhatsApp de cada campanha da rede. */
export async function enviadasPorWhatsapp(tenantId: string): Promise<Map<string, { enviadas: number; lidas: number }>> {
  const linhas = await ler(createAdminClient().rpc('metrics_campanhas_whatsapp', { p_tenant: tenantId }), 'contar as enviadas por WhatsApp') as
    { campanha_id: string; enviadas: number | string; lidas: number | string }[] | null
  return new Map((linhas ?? []).map(l => [l.campanha_id, { enviadas: Number(l.enviadas), lidas: Number(l.lidas) }]))
}
