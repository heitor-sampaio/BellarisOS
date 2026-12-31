import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { origemPublica } from '@estetica-os/nucleo/lib/origem'
import { montarAviso, type Queda } from '@/lib/infra/aviso'
import { SERVICOS, TAREFAS } from '@/lib/infra/servicos'
import { conferirTarefas, type TarefaDoBanco } from '@/lib/infra/situacao'
import { registrarTarefas } from '@/lib/infra/tarefas'

/**
 * O monitoramento da infra, entregue a cada 5 minutos pelo Automations Cron
 * (`scripts/infra.mjs`). Três pedidos: a rodada (`medidas`), que responde com o
 * e-mail a mandar; os avisos que saíram (`avisados`); e o que o cron rodou
 * (`tarefas`). O e-mail sai do script: aqui não há chave do Resend.
 */
export const dynamic = 'force-dynamic'

const MS = z.number().int().min(0).max(600_000)
const MEDIDOS = SERVICOS.map(s => s.chave).filter(c => c !== 'tarefas')
const CORPO = z.union([
  z.object({
    avisa: z.boolean(),
    medidas: z.array(z.object({ servico: z.string().refine(s => MEDIDOS.includes(s)), ok: z.boolean(), ms: MS, erro: z.string().max(100).optional() })).min(1).max(MEDIDOS.length),
  }),
  z.object({ avisados: z.array(z.object({ id: z.string().uuid(), tipo: z.enum(['caiu', 'voltou']) })).min(1).max(200) }),
  z.object({ tarefas: z.array(z.object({ job: z.string().max(60), ok: z.boolean(), ms: MS })).min(1).max(50) }),
])

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') ?? ''
  const secret = process.env.CRON_SECRET
  if (!secret || !iguais(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const lido = CORPO.safeParse(await req.json().catch(() => null))
  if (!lido.success) return NextResponse.json({ error: 'Pedido malformado.' }, { status: 400 })
  const corpo = lido.data
  try {
    const admin = createAdminClient()
    if ('tarefas' in corpo) {
      await registrarTarefas(admin, corpo.tarefas)
      return NextResponse.json({ ok: true })
    }
    if ('avisados' in corpo) {
      const agora = new Date().toISOString()
      for (const [tipo, coluna] of [['caiu', 'avisada_em'], ['voltou', 'volta_avisada_em']] as const) {
        const ids = corpo.avisados.filter(a => a.tipo === tipo).map(a => a.id)
        if (ids.length) await gravar(admin.from('platform_infra_quedas').update({ [coluna]: agora }).in('id', ids), 'marcar o aviso como enviado')
      }
      return NextResponse.json({ ok: true })
    }
    // A tarefa nova entra na lista agora: o prazo dela conta daqui.
    await gravar(admin.from('platform_infra_tarefas').upsert(TAREFAS.map(t => ({ job: t.chave })), { onConflict: 'job', ignoreDuplicates: true }), 'acompanhar as tarefas')
    const tarefas = await ler(admin.from('platform_infra_tarefas').select('job, desde, ultima_em, ok, ms, ultimo_ok_em'), 'ler as tarefas') as TarefaDoBanco[] | null
    const medidas = {
      ...Object.fromEntries(corpo.medidas.map(({ servico, ...m }) => [servico, m])),
      tarefas: conferirTarefas(tarefas ?? [], new Date()),
    }
    const quedas = await ler(admin.rpc('infra_registrar', { p_medidas: medidas, p_avisa: corpo.avisa }), 'registrar a conferência') as Queda[] | null
    return NextResponse.json({ ok: true, aviso: montarAviso(quedas ?? [], origemPublica(req)) })
  } catch (e) {
    console.error('[cron/infra]', mensagemDoErro(e))
    return NextResponse.json({ error: mensagemDoErro(e) }, { status: 500 })
  }
}

/** Compara em tempo constante: o tempo da recusa não diz quanto do segredo bateu. */
function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
