import { diaNoFuso, diasEntreDias, FUSO_DO_TESTE } from '@estetica-os/nucleo/lib/redes/dias-do-teste'
import { TOTAL_DE_EMAILS } from '@estetica-os/nucleo/lib/redes/emails-do-teste'

/** Uma linha de `emails_do_teste_resumo()`: só as redes nascidas no cadastro do site. */
export type EmailsDaRede = { enviados: number; ultimo_em: string | null; falhou: boolean; saiu: boolean }

const relogio = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DO_TESTE, hour: '2-digit', minute: '2-digit', hour12: false })

/** "hoje às 9h", "ontem às 22h30", "em 27/12 às 9h". */
function quando(iso: string, agora: Date): string {
  const [h, m] = relogio.format(new Date(iso)).split(':')
  const dia = diaNoFuso(iso)
  const ha = diasEntreDias(dia, diaNoFuso(agora))
  const [, mes, d] = dia.split('-')
  return `${ha === 0 ? 'hoje' : ha === 1 ? 'ontem' : `em ${d}/${mes}`} às ${Number(h)}h${m === '00' ? '' : m}`
}

export function textoDosEmails(e: EmailsDaRede, agora: Date): string {
  const base = e.enviados && e.ultimo_em ? `${e.enviados} de ${TOTAL_DE_EMAILS}, o último ${quando(e.ultimo_em, agora)}` : 'nenhum ainda'
  return `${base}${e.saiu ? ', saiu da lista' : e.falhou ? ', o envio falhou' : ''}`
}
