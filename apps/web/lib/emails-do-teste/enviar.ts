import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas, gravar } from '@/lib/db'
import { textosEmVigor, enderecoDasImagens } from '@estetica-os/nucleo/lib/emails-do-teste/textos'
import { montarEmail, ORIGINAIS, type TextoDoEmail } from './conteudo'
import { randomUUID } from 'node:crypto'
import { enviarPeloResend, podeReceber } from './resend'
import { tokenDeSaida } from './saida'
import { numeroDaVez, TETO_POR_DIA, type RedeNaFila } from './vez'

const baseDoApp = () => process.env.CLINICA_URL?.replace(/\/$/, '')
const imagens = () => enderecoDasImagens(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
const textosDoBanco = async () => textosEmVigor(await ler(createAdminClient().from('platform_emails_textos')
  .select('numero, conteudo'), 'ler os textos dos e-mails do teste') as { numero: number; conteudo: unknown }[] | null)

/** Quanto o cron espera por uma rede que acabou de nascer. */
const CARENCIA_MS = 10 * 60_000

/**
 * Manda o e-mail do dia a cada rede em teste (o Heitor, 27/12/2026). Chamado
 * pelo cadastro, só para a rede que nasceu, e pelo cron de hora em hora.
 *
 * Desligada na aba E-mails do Sistema, ou faltando a chave ou o endereço do app, nada sai e nada se
 * reserva.
 */
export async function enviarEmailsDoTeste({ tenantId, agora = new Date(), pausa = 200 }: {
  tenantId?: string
  agora?: Date
  /** Entre um e outro: o limite do Resend é por segundo e vale para a conta toda. */
  pausa?: number
} = {}): Promise<{ enviados: number; falhas: number }> {
  const conta = { enviados: 0, falhas: 0 }
  const base = baseDoApp()
  if (!process.env.RESEND_API_KEY || !base) return conta

  const admin = createAdminClient()
  const cfg = await ler(admin.from('platform_settings').select('emails_do_teste_ligados').eq('id', 1)
    .single<{ emails_do_teste_ligados: boolean }>(), 'ler se os e-mails do teste estão ligados')
  if (!cfg?.emails_do_teste_ligados) return conta
  const textos = await textosDoBanco()
  const fila = await lerTodas<RedeNaFila>((de, ate) => {
    const q = admin.rpc('emails_do_teste_fila')
    return (tenantId ? q.eq('tenant_id', tenantId) : q).range(de, ate)
  }, 'ler a fila dos e-mails do teste')

  for (const rede of fila) {
    if (!podeReceber(rede.email)) continue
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
        nome: rede.nome, temUnidade: rede.tem_unidade, fimDoTeste: rede.fim_do_teste, agora, base, imagens: imagens(), sair: `${base}/emails/sair?t=${t}`,
      }, textos)
      const envio = await enviarPeloResend({
        para: rede.email, ...email, cancelar: `${base}/api/emails/sair?t=${t}`, chave: `teste/${rede.tenant_id}/${numero}`,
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

/**
 * O "Enviar um teste para mim" da aba E-mails do Sistema: o que está na tela, a
 * quem pediu, mesmo com a sequência desligada. Devolve o motivo, se não saiu.
 */
export async function enviarProva({ numero, para, nome, authId, temUnidade, texto, agora = new Date() }: {
  numero: number; para: string; nome: string; authId: string; temUnidade: boolean; texto: TextoDoEmail; agora?: Date
}): Promise<string | null> {
  if (!process.env.RESEND_API_KEY) return 'Falta a chave do Resend no serviço BellarisOS.'
  const base = baseDoApp()
  if (!base) return 'Falta a CLINICA_URL no serviço BellarisOS.'
  const t = tokenDeSaida(authId)
  const email = montarEmail(numero, {
    nome, temUnidade, fimDoTeste: new Date(agora.getTime() + 86_400_000).toISOString(), agora, base, imagens: imagens(), sair: `${base}/emails/sair?t=${t}`,
  }, { ...await textosDoBanco(), [numero]: { ...texto, destino: ORIGINAIS[numero]!.destino } })
  const envio = await enviarPeloResend({
    para, ...email, assunto: `[Teste] ${email.assunto}`, cancelar: `${base}/api/emails/sair?t=${t}`, chave: `prova/${randomUUID()}`,
  })
  return envio.ok ? null : `O Resend recusou: ${envio.erro}`
}
