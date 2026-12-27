import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas, gravar } from '@/lib/db'
import { montarEmail } from './conteudo'
import { enviarPeloResend } from './resend'
import { tokenDeSaida } from './saida'
import { numeroDaVez, TETO_POR_DIA, type RedeNaFila } from './vez'

/** Quanto o cron espera por uma rede que acabou de nascer. */
const CARENCIA_MS = 10 * 60_000

/**
 * Manda o e-mail do dia a cada rede em teste (o Heitor, 27/12/2026). Chamado
 * pelo cadastro, só para a rede que nasceu, e pelo cron de hora em hora.
 *
 * Faltando a chave, o endereço das respostas ou o do app, nada sai e nada se
 * reserva: é assim que a sequência fica desligada.
 */
export async function enviarEmailsDoTeste({ tenantId, agora = new Date(), pausa = 200 }: {
  tenantId?: string
  agora?: Date
  /** Entre um e outro: o limite do Resend é por segundo e vale para a conta toda. */
  pausa?: number
} = {}): Promise<{ enviados: number; falhas: number }> {
  const conta = { enviados: 0, falhas: 0 }
  const responderPara = process.env.EMAILS_DO_TESTE_RESPONDER_PARA
  const base = process.env.CLINICA_URL?.replace(/\/$/, '')
  if (!process.env.RESEND_API_KEY || !responderPara || !base) return conta

  const admin = createAdminClient()
  const fila = await lerTodas<RedeNaFila>((de, ate) => {
    const q = admin.rpc('emails_do_teste_fila')
    return (tenantId ? q.eq('tenant_id', tenantId) : q).range(de, ate)
  }, 'ler a fila dos e-mails do teste')

  for (const rede of fila) {
    // A do "Nova rede" ganha a marca no fim da criação, e a do site já recebe pelo cadastro.
    if (!tenantId && agora.getTime() - Date.parse(rede.entrou_em) < CARENCIA_MS) continue
    const numero = numeroDaVez(rede, agora)
    if (!numero) continue
    // Uma rede com problema não tira o e-mail das outras.
    try {
      // A reserva confere tudo de novo e devolve falso se outro já pegou, se a rede saiu do teste ou se o dia encheu.
      const reservou = await ler(admin.rpc('emails_do_teste_reservar', { p_tenant: rede.tenant_id, p_numero: numero, p_teto: TETO_POR_DIA }), 'reservar o e-mail do teste')
      if (!reservou) continue
      const t = tokenDeSaida(rede.auth_id)
      const email = montarEmail(numero, {
        nome: rede.nome, temUnidade: rede.tem_unidade, fimDoTeste: rede.fim_do_teste, agora, base, sair: `${base}/emails/sair?t=${t}`,
      })
      const envio = await enviarPeloResend({
        para: rede.email, responderPara, ...email, cancelar: `${base}/api/emails/sair?t=${t}`, chave: `teste/${rede.tenant_id}/${numero}`,
      })
      await gravar(admin.from('platform_emails_do_teste').update(envio.ok
        ? { situacao: 'enviado', enviado_em: new Date().toISOString(), erro: null }
        : { situacao: envio.definitivo ? 'recusado' : 'falhou', erro: envio.erro },
      ).eq('tenant_id', rede.tenant_id).eq('numero', numero), 'gravar o envio do e-mail do teste')
      if (envio.ok) conta.enviados++
      else { conta.falhas++; console.error(`[emails-do-teste] rede ${rede.tenant_id}, e-mail ${numero}: ${envio.erro}`) }
    } catch (e) {
      conta.falhas++
      console.error(`[emails-do-teste] rede ${rede.tenant_id}:`, e instanceof Error ? e.message : e)
    }
    if (pausa) await new Promise(ok => setTimeout(ok, pausa))
  }
  return conta
}
