import { MAXIMO_DE_TENTATIVAS, TOTAL_DE_EMAILS } from '@estetica-os/nucleo/lib/redes/emails-do-teste'
import { diaNoFuso, FUSO_DO_TESTE } from '@estetica-os/nucleo/lib/redes/dias-do-teste'

/** Uma linha de `emails_do_teste_fila()`: a rede em teste e o que ela já recebeu. */
export type RedeNaFila = {
  tenant_id: string; auth_id: string; nome: string | null; email: string
  entrou_em: string; fim_do_teste: string; tem_unidade: boolean
  ultimo_numero: number; ultimo_enviado_em: string | null
  pendente: number | null; pendente_situacao: string | null; tentativas: number
}

/** O plano grátis do Resend dá 100 por dia, divididos com os e-mails de acesso. */
export const TETO_POR_DIA = 60
const HORA_DE_COMECAR = 9

const hora = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO_DO_TESTE, hour: '2-digit', hour12: false })

/** O número do e-mail que a rede recebe agora; `null` se não é a vez. */
export function numeroDaVez(rede: RedeNaFila, agora: Date): number | null {
  if (rede.pendente_situacao === 'recusado' || rede.tentativas >= MAXIMO_DE_TENTATIVAS) return null
  const numero = rede.ultimo_numero + 1
  if (numero > TOTAL_DE_EMAILS) return null
  if (numero === 1) return 1
  if (Number(hora.format(agora)) % 24 < HORA_DE_COMECAR) return null
  if (rede.ultimo_enviado_em && diaNoFuso(rede.ultimo_enviado_em) >= diaNoFuso(agora)) return null
  return numero
}
