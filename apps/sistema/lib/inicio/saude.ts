import { faltaDe, type MesDeCustos } from '@/lib/custos/montar'

/** A saúde do sistema no Início: verde quando está certo, e o problema por extenso quando não está. */
export interface Saude { texto: string; tom: 'bom' | 'aviso' | 'perigo' | 'neutro' }

const falhas = (n: number): Saude => ({ texto: `${n} ${n === 1 ? 'falhou' : 'falharam'} em 7 dias`, tom: 'perigo' })

export function saudeDosEmails(e: { ligados: boolean; enviados: number; falhas: number }): Saude {
  if (e.falhas) return falhas(e.falhas)
  return e.ligados ? { texto: `${e.enviados} em 7 dias`, tom: 'bom' } : { texto: 'desligados', tom: 'neutro' }
}

export function saudeDosWebhooks(w: { ligados: number; falhas: number }): Saude {
  if (w.falhas) return falhas(w.falhas)
  return w.ligados ? { texto: 'sem falha em 7 dias', tom: 'bom' } : { texto: 'nenhum ligado', tom: 'neutro' }
}

/** A situação de cada número oficial ligado (`whatsapp_saude`); nula ou `nao_conferido`: ainda sem leitura. */
export function saudeDoWhatsapp(situacoes: (string | null)[]): Saude {
  const n = (s: string) => situacoes.filter(x => x === s).length
  const atencao = n('atencao')
  const bons = n('ok')
  if (!situacoes.length) return { texto: 'nenhum conectado', tom: 'neutro' }
  if (n('parado')) return { texto: `${n('parado')} ${n('parado') === 1 ? 'parado' : 'parados'}`, tom: 'perigo' }
  if (atencao) return { texto: `${atencao} ${atencao === 1 ? 'pede' : 'pedem'} atenção`, tom: 'aviso' }
  if (bons < situacoes.length) return { texto: `${situacoes.length - bons} sem conferir`, tom: 'neutro' }
  return { texto: `${bons} funcionando`, tom: 'bom' }
}

/** `null`: a leitura inteira falhou. */
export function saudeDosCustos(mes: Pick<MesDeCustos, 'faltando' | 'linhas'> | null): Saude {
  if (!mes) return { texto: 'não consegui ler', tom: 'perigo' }
  const falta = faltaDe(mes.faltando)
  if (falta) return { texto: falta, tom: 'aviso' }
  if (mes.linhas.some(l => l.antiga)) return { texto: 'parada há mais de 2 dias', tom: 'aviso' }
  return { texto: 'em dia', tom: 'bom' }
}
