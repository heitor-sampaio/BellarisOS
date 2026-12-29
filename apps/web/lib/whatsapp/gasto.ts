import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { dayKeyTZ, startOfMonthTZ } from '@/lib/datetime'
import { getGastoDoWhatsapp } from '@/lib/metrics/whatsapp'
import { avisarAdminsDaRede } from '@/lib/notifications/avisar-admins'
import { formatBRL } from '@estetica-os/utils'
import { faixaDoGasto } from './saude-regras'
import { ABA_DAS_INTEGRACOES } from './saude'

/** O limite mensal de aviso do gasto (o Heitor, 28/12: "um controle de custo baseado no que foi enviado"). Só avisa. */
export async function lerLimiteDeGasto(tenantId: string): Promise<number | null> {
  const l = await ler(createAdminClient().from('whatsapp_gasto_limites').select('limite_centavos').eq('tenant_id', tenantId).maybeSingle(), 'ler o limite de gasto') as { limite_centavos: number } | null
  return l ? Number(l.limite_centavos) / 100 : null
}

/** O quadro da aba de Integrações. Quem chama já conferiu a trava da aba (só a Admin da rede). */
export async function lerGastoNaTela(tenantId: string) {
  const [gasto, limite] = await Promise.all([getGastoDoWhatsapp(tenantId), lerLimiteDeGasto(tenantId)])
  return { ...gasto, limite }
}

/** Nulo tira o limite. Outro valor recomeça os avisos; o mesmo valor, não. */
export async function gravarLimiteDeGasto(tenantId: string, reais: number | null): Promise<void> {
  const tabela = () => createAdminClient().from('whatsapp_gasto_limites')
  if (reais === null) { await gravar(tabela().delete().eq('tenant_id', tenantId), 'tirar o limite de gasto'); return }
  if (await lerLimiteDeGasto(tenantId) === reais) return
  await gravar(tabela().upsert({ tenant_id: tenantId, limite_centavos: Math.round(reais * 100), mes: null, faixa: 0, atualizado_em: new Date().toISOString() },
    { onConflict: 'tenant_id' }), 'gravar o limite de gasto')
}

/** Avisa ao alcançar 80% e 100%, uma vez cada por mês: quem marca a faixa no banco é quem avisa. */
export async function avisarGasto(tenantId: string, agora = new Date()): Promise<boolean> {
  const limite = await lerLimiteDeGasto(tenantId)
  if (limite === null) return false
  const { mes: { total } } = await getGastoDoWhatsapp(tenantId, agora)
  const faixa = faixaDoGasto(Math.round(total * 100), Math.round(limite * 100))
  if (!faixa) return false
  const mes = dayKeyTZ(startOfMonthTZ(agora))
  const marcou = await ler(createAdminClient().from('whatsapp_gasto_limites').update({ mes, faixa })
    .eq('tenant_id', tenantId).eq('limite_centavos', Math.round(limite * 100))
    .or(`mes.is.null,mes.lt.${mes},and(mes.eq.${mes},faixa.lt.${faixa})`).select('tenant_id'), 'marcar o aviso do gasto') as unknown[] | null
  if (!marcou?.length) return false
  await avisarAdminsDaRede(tenantId, {
    type: 'whatsapp.gasto',
    title: faixa === 100 ? 'O gasto com o WhatsApp passou do limite' : 'O gasto com o WhatsApp passou de 80% do limite',
    body: `Cerca de ${formatBRL(total)} neste mês, de um limite de ${formatBRL(limite)}. Os envios continuam.`,
    data: { caminho: ABA_DAS_INTEGRACOES },
  })
  return true
}
