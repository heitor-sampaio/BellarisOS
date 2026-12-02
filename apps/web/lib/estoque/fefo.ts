import { loteVencido, validadeNaTela } from './validade'
import { formatarDose } from '@/lib/injetaveis/dose'
import { medidaNoPlural } from './medidas'

/**
 * De qual lote sai o insumo do atendimento (A11 da 9ª simulação, 2026-11-07):
 * o FEFO estava certo, mas só o Estoque dizia de qual frasco saiu. A baixa é
 * do GATILHO (`trg_lote_do_movimento`, a regra fica — CLAUDE.md §9.5); esta é a
 * MESMA ordem dele, para a tela dizer antes de finalizar: os lotes com saldo,
 * os vencidos por último, o que vence primeiro antes, o sem validade depois dos
 * com validade e, no empate, o que chegou antes. Puro: a tela e os testes.
 *
 * A quantidade do lote é em EMBALAGENS (como no banco); a dose e o que sai de
 * cada lote, na unidade de CONSUMO (× o fator — o rendimento da embalagem).
 */
export interface LoteParaBaixa { id: string; numero: string | null; validade: string | null; recebidoEm: string | null; quantidade: number }
export interface ParteDaBaixa { id: string; numero: string | null; validade: string | null; quantidade: number }

const arred = (n: number) => Math.round(n * 1000) / 1000

export function lotesDaBaixa(lotes: LoteParaBaixa[], dose: number, fator: number, hoje: Date = new Date(), fuso?: string): ParteDaBaixa[] {
  const f = fator > 0 ? fator : 1
  const ordem = [...lotes].filter(l => l.quantidade > 0).sort((a, b) => {
    // Vencido pelo dia da unidade (F62b), como o gatilho do banco.
    const va = loteVencido(a.validade, hoje, fuso) ? 1 : 0, vb = loteVencido(b.validade, hoje, fuso) ? 1 : 0
    if (va !== vb) return va - vb
    if (a.validade !== b.validade) {
      if (!a.validade) return 1
      if (!b.validade) return -1
      return a.validade < b.validade ? -1 : 1
    }
    return (a.recebidoEm ?? '').localeCompare(b.recebidoEm ?? '')
  })
  let falta = dose
  const saida: ParteDaBaixa[] = []
  for (const l of ordem) {
    if (falta <= 0.0005) break
    const tira = Math.min(arred(l.quantidade * f), falta)
    saida.push({ id: l.id, numero: l.numero, validade: l.validade, quantidade: arred(tira) })
    falta = arred(falta - tira)
  }
  return saida
}

/**
 * O que a tela sabe além dos lotes (D4 da 54ª simulação): o dia de hoje DA
 * UNIDADE (com ele, o lote vencido diz "venceu" — ES-24) e o saldo do produto
 * na unidade, na unidade de consumo (com ele, o que nem o saldo cobre diz
 * "falta N no estoque" — AT-15). Sem eles, o texto é o de antes.
 */
export interface AvisoDaBaixa { hoje?: Date; fuso?: string; saldo?: number | null }

const nomeDoLote = (p: ParteDaBaixa, a: AvisoDaBaixa = {}) => {
  if (!p.validade) return `lote ${p.numero ?? 'sem número'}`
  const venceu = a.hoje ? loteVencido(p.validade, a.hoje, a.fuso) : false
  return `lote ${p.numero ?? 'sem número'} (${venceu ? 'venceu' : 'vence'} ${validadeNaTela(p.validade)})`
}

/** O que nem os lotes nem o saldo sem lote cobrem; zero sem o saldo. */
function faltaNoEstoque(partes: ParteDaBaixa[], dose: number, saldo: number | null | undefined): number {
  if (saldo == null) return 0
  const coberto = arred(partes.reduce((s, p) => s + p.quantidade, 0))
  return Math.max(0, arred(dose - Math.max(saldo, coberto)))
}

/** A baixa tira de lote vencido, ou falta insumo: a linha do lote se destaca. */
export function baixaPedeAtencao(partes: ParteDaBaixa[], dose: number, a: AvisoDaBaixa = {}): boolean {
  const vencido = a.hoje ? partes.some(p => loteVencido(p.validade, a.hoje, a.fuso)) : false
  return vencido || faltaNoEstoque(partes, dose, a.saldo) > 0.0005
}

/**
 * "Sai do lote TOX-A1 (vence 26/11/2026)"; com mais de um, a quantidade de
 * cada; o que os lotes não cobrem, "sem lote" (o saldo fica negativo — §10).
 * Sem lote nenhum, nada a dizer. Com `feita` (o atendimento concluído), "Saiu do" — a baixa que houve.
 * Com o aviso (D4 da 54ª): o vencido diz "venceu", e o que nem o saldo cobre, "falta N no estoque".
 */
export function textoDosLotesDaBaixa(partes: ParteDaBaixa[], unidade: string, dose: number, feita = false, aviso: AvisoDaBaixa = {}): string | null {
  const falta = faltaNoEstoque(partes, dose, aviso.saldo)
  const temFalta = falta > 0.0005
  // A2 da 60ª (ES-19): a medida vai ao plural a partir de 2 ("2 frascos sem lote").
  const qtd = (n: number) => `${formatarDose(n)} ${medidaNoPlural(unidade, n)}`
  if (!partes.length) return temFalta ? `Falta ${qtd(falta)} no estoque` : null
  const coberto = arred(partes.reduce((s, p) => s + p.quantidade, 0))
  const semLote = arred(dose - coberto - (temFalta ? falta : 0))
  const sai = feita ? 'Saiu do' : 'Sai do'
  if (partes.length === 1 && semLote <= 0.0005 && !temFalta) return `${sai} ${nomeDoLote(partes[0]!, aviso)}`
  const trechos = partes.map((p, i) => `${i === 0 ? sai : 'e do'} ${nomeDoLote(p, aviso)}: ${qtd(p.quantidade)}`)
  if (semLote > 0.0005) trechos.push(`${qtd(semLote)} sem lote`)
  if (temFalta) trechos.push(`falta ${qtd(falta)} no estoque`)
  return trechos.join('; ')
}
