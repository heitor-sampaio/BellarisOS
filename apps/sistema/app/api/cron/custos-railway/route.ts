import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { registrarTarefas } from '@/lib/infra/tarefas'
import { conferirCiclos, valorDoCiclo } from '@/lib/custos/railway'

/**
 * O consumo da Railway, entregue uma vez por dia pelo serviço Custos Cron
 * (`scripts/custos-railway.mjs`, o único com a chave dela). Uma linha por
 * ciclo: a leitura repetida atualiza a mesma. O corpo que não fecha é
 * recusado inteiro, e o último valor bom continua. Anota também o tamanho do
 * servidor do Supabase no dia, a base do custo calculado dele.
 */
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') ?? ''
  const secret = process.env.CRON_SECRET
  if (!secret || !iguais(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const ciclos = conferirCiclos(await req.json().catch(() => null))
  if (!ciclos) return NextResponse.json({ error: 'Consumo malformado.' }, { status: 400 })
  const agora = new Date().toISOString()
  const todas = ciclos.map(c => {
    const v = valorDoCiclo(c)!
    return {
      ciclo_inicio: c.inicio, ciclo_fim: c.fim, medidas: c.projeto, medidas_da_conta: c.conta,
      fatura_centavos: c.faturaCentavos, usd: Number(v.usd.toFixed(4)), origem: v.origem, lido_em: agora,
    }
  })
  try {
    const admin = createAdminClient()
    // O dia sem leitura vale o anterior: a falha aqui não segura a Railway.
    try { await ler(admin.rpc('custos_anotar_servidor'), 'anotar o servidor do Supabase') }
    catch (e) { console.error('[cron/custos-railway]', mensagemDoErro(e)) }
    // O ciclo que já tem a fatura não volta ao calculado quando ela some da resposta.
    const comFatura = (await ler(admin.from('platform_custos_railway').select('ciclo_inicio')
      .eq('origem', 'fatura').in('ciclo_inicio', todas.map(l => l.ciclo_inicio)), 'conferir as faturas')) as { ciclo_inicio: string }[] | null
    const fechadas = new Set((comFatura ?? []).map(l => Date.parse(l.ciclo_inicio)))
    const linhas = todas.filter(l => l.origem === 'fatura' || !fechadas.has(Date.parse(l.ciclo_inicio)))
    if (linhas.length) {
      await gravar(admin.from('platform_custos_railway').upsert(linhas, { onConflict: 'ciclo_inicio' }), 'gravar o consumo da Railway')
    }
    // A leitura já entrou: o registro para a página Infra não a desfaz.
    try { await registrarTarefas(admin, [{ job: 'custos-railway', ok: true, ms: Date.now() - Date.parse(agora) }]) }
    catch (e) { console.error('[cron/custos-railway]', mensagemDoErro(e)) }
    return NextResponse.json({ ok: true, ciclos: linhas.length })
  } catch (e) {
    console.error('[cron/custos-railway]', mensagemDoErro(e))
    return NextResponse.json({ error: mensagemDoErro(e) }, { status: 500 })
  }
}

/** Compara em tempo constante: o tempo da recusa não diz quanto do segredo bateu. */
function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
