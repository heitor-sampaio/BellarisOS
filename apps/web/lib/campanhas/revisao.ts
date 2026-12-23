import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { getNumero } from '@/lib/whatsapp/factory'
import { limiteDoNumero } from '@/lib/whatsapp/limite'
import { categoriaDoTemplate, precoDaCategoria } from '@/lib/whatsapp/cobranca'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { lerClientesDoPublico } from '@/lib/publicos/ler'
import type { Publico } from '@/lib/publicos/tipos'
import { categoriaDe } from './opcoes'
import { enviadasHoje } from './motor'
import { preverTermino } from './ritmo'
import type { Classificada, ConfigDoWhatsapp, MotivoDePular } from './tipos'

export interface RevisaoDoWhatsapp {
  total: number; recebem: number
  motivos: Partial<Record<MotivoDePular, number>>
  /** Na oficial, com texto livre: quantas podem recebê-lo agora. Nulo = não se aplica. */
  janelaAberta: number | null
  /** Quando a última sai, pelo ritmo médio. Nulo = ninguém recebe. */
  termina: string | null
  /** Reais estimados dos templates. Nulo = a conta não se faz (WhatsApp Web, texto livre). */
  custo: number | null
  limite: { limite: number; usadas: number; consultado: boolean; dias: number } | null
}

/** A mesma conta da rodada (`campanha_classificar`), antes de disparar. */
export async function revisar(tenantId: string, publico: Publico, config: ConfigDoWhatsapp): Promise<RevisaoDoWhatsapp> {
  const admin = createAdminClient()
  const agora = new Date()
  const [clientes, numero, fuso] = await Promise.all([lerClientesDoPublico(tenantId, publico), getNumero(config.numeroId), fusoDaRede(tenantId)])
  const lista = await ler(admin.rpc('campanha_classificar', {
    p_tenant: tenantId, p_numero: config.numeroId, p_clientes: clientes.map(c => c.id), p_quem: config.quemRecebe,
  }), 'conferir quem recebe') as Classificada[]

  const oficial = numero?.provider === 'official'
  const m = config.mensagem
  const modelo = m.tipo === 'modelo' ? m.modelo : oficial ? m.foraDaJanela : null
  const motivos: RevisaoDoWhatsapp['motivos'] = {}
  let recebem = 0, abertas = 0, porTemplate = 0
  for (const c of lista) {
    const fora = oficial && m.tipo === 'texto' && !c.janela_aberta
    const motivo = c.motivo ?? (fora && !modelo ? 'fora_da_janela' : null)
    if (!c.motivo && c.janela_aberta) abertas += 1
    if (motivo) { motivos[motivo] = (motivos[motivo] ?? 0) + 1; continue }
    recebem += 1
    if (oficial && modelo && (m.tipo === 'modelo' || fora)) porTemplate += 1
  }

  const [limite, categoria, hoje] = await Promise.all([
    porTemplate ? limiteDoNumero(config.numeroId, { reler: true }) : null,
    porTemplate ? categoriaDe(tenantId, modelo!.templateId) : null,
    enviadasHoje(admin, config.numeroId, agora, fuso),
  ])
  // O máximo da rede e o limite da Meta contam coisas diferentes: vale o que sobra menos.
  const teto = limite && limite.limite >= 0 ? limite.limite : null
  const resta = Math.min(config.maxPorDia === null ? Infinity : config.maxPorDia - hoje, teto === null ? Infinity : teto - limite!.usadas)
  const cabe = Math.min(config.maxPorDia ?? Infinity, teto ?? Infinity)
  return {
    total: clientes.length, recebem, motivos,
    janelaAberta: oficial && m.tipo === 'texto' ? abertas : null,
    termina: recebem ? preverTermino({ faltam: recebem, intervaloMin: config.intervaloMin, intervaloMax: config.intervaloMax,
      horaInicio: config.horaInicio, horaFim: config.horaFim, maxPorDia: config.maxPorDia, limiteEm24h: teto,
      enviadasHoje: Number.isFinite(cabe) ? cabe - Math.max(0, resta) : 0, agora, fuso }).toISOString() : null,
    custo: categoria ? porTemplate * precoDaCategoria(categoriaDoTemplate(categoria)) : null,
    limite: limite ? { limite: limite.limite, usadas: limite.usadas, consultado: limite.consultado, dias: teto ? Math.ceil(porTemplate / teto) : 1 } : null,
  }
}
