import { formatBRL } from '@estetica-os/utils'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { diaDoVencimento } from '@/lib/financeiro/vencimentos'
import type { PagamentoEmParte } from '@/lib/pacotes/cancelamento'

/** Um lançamento em aberto ou pago da venda de produto (o estorno é da venda inteira). */
export interface LancamentoDaVendaDoEstorno {
  valor: number; pago: boolean; metodo: string | null; vezes: number | null
  /** A ordem do estorno (o mais recente primeiro), quando parte do pago já voltou em crédito interno. */
  id?: string; pagoEm?: string | null; criadoEm?: string
  /** O que a janela diz do cartão pego em parte (R102). */
  descricao?: string; bandeira?: string | null
}

/**
 * A13 da 23ª simulação (princípio 3): a janela dizia "2× Sérum facial · R$
 * 100,00" — o valor da linha clicada — e "Estorna a venda inteira", que era de
 * R$ 300. O valor é o da VENDA, com as formas do pago e o que estava a receber.
 *
 * PR-08 ("o estorno da venda, que devolve só o que restou"; Conferência 1,
 * 10/12): o pago que já voltou em CRÉDITO INTERNO numa devolução de parte
 * (`creditoJaDevolvido`; o pagamento ficou como estava) não volta de novo. Volta
 * o pago menos ele, do pagamento mais recente para trás — a conta de
 * `produto_estornar_venda`.
 *
 * R102 (o Heitor, 10/12: "A janela pede a forma do que fica (a proposta)"): o
 * pagamento pego em parte no CARTÃO (`cartaoEmParte`) não tem estorno parcial
 * (EX-06): volta inteiro, e o que fica se lança de novo na forma escolhida.
 * Nos outros, nulo.
 */
export function vendaDoEstornoEmTexto(
  linhas: readonly LancamentoDaVendaDoEstorno[], creditoJaDevolvido = 0,
): { total: number; texto: string; cartaoEmParte: PagamentoEmParte | null } {
  const centavos = (v: number) => Math.round(v * 100)
  const pagas = linhas.filter(x => x.pago).sort((a, b) =>
    (b.pagoEm ?? b.criadoEm ?? '').localeCompare(a.pagoEm ?? a.criadoEm ?? '')
    || (b.criadoEm ?? '').localeCompare(a.criadoEm ?? '') || (b.id ?? '').localeCompare(a.id ?? ''))
  let resto = Math.max(0, pagas.reduce((s, l) => s + centavos(l.valor), 0) - centavos(creditoJaDevolvido))
  const volta = new Map<LancamentoDaVendaDoEstorno, number>()
  let cartaoEmParte: PagamentoEmParte | null = null
  for (const l of pagas) {
    const aqui = Math.min(resto, centavos(l.valor))
    volta.set(l, aqui)
    resto -= aqui
    if (aqui > 0 && aqui < centavos(l.valor) && (l.metodo === 'CREDIT_CARD' || l.metodo === 'DEBIT_CARD')) {
      cartaoEmParte = {
        id: l.id ?? '', descricao: l.descricao ?? '', metodo: l.metodo, vezes: l.vezes, bandeira: l.bandeira ?? null,
        valor: l.valor, volta: aqui / 100, fica: (centavos(l.valor) - aqui) / 100, cartao: true,
      }
    }
  }
  const total = linhas.reduce((s, l) => s + (l.pago ? volta.get(l) ?? 0 : centavos(l.valor)), 0) / 100
  const porForma = new Map<string, number>()
  for (const l of linhas.filter(x => x.pago)) {
    const aqui = volta.get(l) ?? 0
    if (aqui <= 0 && creditoJaDevolvido > 0) continue
    const forma = rotuloDaForma(l.metodo, l.vezes)
    porForma.set(forma, (porForma.get(forma) ?? 0) + aqui)
  }
  const aReceber = linhas.filter(l => !l.pago).reduce((s, l) => s + centavos(l.valor), 0) / 100
  const formas = [...porForma.entries()].map(([f, c]) => `${f} ${formatBRL(c / 100)}`)
  const partes = [formas.length ? emLista(formas) : null, aReceber > 0 ? `${formatBRL(aReceber)} a receber` : null].filter(Boolean)
  return { total, texto: `A venda inteira: ${formatBRL(total)}${partes.length ? ` (${partes.join('; ')})` : ''}.`, cartaoEmParte }
}

/** R102: o que fica pago no estorno da venda com o cartão pego em parte, e em que forma (sem ela ainda, só o valor). */
export function textoDoQueFicaNoEstorno(fica: number, metodo: string, vezes: number): string {
  return `Fica pago: ${formatBRL(fica)}${metodo ? ` (${rotuloDaForma(metodo, metodo === 'CREDIT_CARD' ? vezes : undefined)})` : ''}.`
}

/**
 * O que o estorno do pagamento do pacote reabre, dito antes de estornar (C39;
 * A6 da 19ª simulação, 2026-11-16; princípio 3). O estorno devolve o dinheiro
 * e o pacote volta a ter o valor a receber — e as sessões já feitas seguem
 * feitas: a janela dizia só o dinheiro, e o pacote com 4 das 5 sessões
 * surpreendia. Agora diz quantas foram feitas e quantas restam.
 */
export function textoDaReaberturaDoPacote(valor: number, usadas: number, total: number, onde: OndeSeCancela = 'na ficha', vencimento: string | null = null, semDinheiro = false): string {
  const feitas = Math.max(0, Math.min(usadas, total))
  const restam = total - feitas
  const sessoes = feitas <= 0 || total <= 0 ? ''
    : restam === 0 ? ` As ${total} sessões já foram feitas.`
    : ` ${feitas} das ${total} sessões já ${feitas === 1 ? 'foi feita' : 'foram feitas'}, e o pacote segue com ${restam === 1 ? 'a 1 que resta' : `as ${restam} que restam`}.`
  return `${oQueVolta(semDinheiro)} pacote volta a ter ${formatBRL(valor)} a receber${comOVencimento(vencimento)}.${sessoes}${paraDesfazer('use “Cancelar pacote” na ficha', onde)}`
}

/**
 * D1 da 35ª (DP-08; decisão do Claude, 27/11): quem tem só o Financeiro em
 * Gerenciar não abre a ficha (o Clientes) nem a página do plano (o
 * Atendimento), e a janela mandava cancelar "na ficha". Com o botão do
 * cancelamento na própria janela (`'aqui'`), a frase termina nele.
 */
export type OndeSeCancela = 'na ficha' | 'aqui'

/** Conferência 2 (A23 da 10ª): pago todo com os pontos ou o voucher, nenhum dinheiro volta. */
const oQueVolta = (semDinheiro: boolean) => semDinheiro ? 'O' : 'O dinheiro volta à cliente, e o'

const paraDesfazer = (naFicha: string, onde: OndeSeCancela) =>
  onde === 'aqui' ? ' Para desfazer a venda:' : ` Para desfazer a venda, ${naFicha}.`

/**
 * EX-08 ("reabre aquele valor como 'a receber' da mesma venda, com o mesmo
 * vencimento; a janela diz isso antes"). A11 da 44ª: a janela não dizia o
 * vencimento. `vencimento` é o do pagamento estornado — o que `estornar_e_reabrir`
 * copia para a parcela que volta; sem ele (o à vista), nada a dizer.
 */
const comOVencimento = (vencimento: string | null) => vencimento ? `, com o mesmo vencimento (${diaDoVencimento(vencimento)})` : ''

export function textoDaReaberturaDoPlano(valor: number, onde: OndeSeCancela = 'na ficha', vencimento: string | null = null, semDinheiro = false): string {
  return `${oQueVolta(semDinheiro)} plano volta a ter ${formatBRL(valor)} a receber${comOVencimento(vencimento)}.${paraDesfazer('use “Cancelar plano” na ficha', onde)}`
}

export function textoDaReaberturaDoPrePago(valor: number, onde: OndeSeCancela = 'na ficha', vencimento: string | null = null, semDinheiro = false): string {
  return `${oQueVolta(semDinheiro)} pré-pago volta a ter ${formatBRL(valor)} a receber${comOVencimento(vencimento)}.${paraDesfazer('cancele a sessão pré-paga na ficha', onde)}`
}

/** O que a janela do estorno oferece cancelar (D1 da 35ª): a mesma janela de cada um. */
export type CancelarPeloEstorno =
  | { tipo: 'PACOTE'; id: string }
  | { tipo: 'PLANO'; id: string }
  | { tipo: 'PRE_PAGO'; sessoes: { id: string; numero: number }[] }

const emLista = (itens: string[]) => itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`

/**
 * O que o estorno faz com a comissão e a taxa, dito antes de estornar (A7 da
 * 20ª simulação; princípio 3): a conta estava certa (a comissão liberada
 * voltava, a taxa do 2x sumia), mas a janela não dizia.
 * - `comissoes`: a comissão que este pagamento deixou liberada, por pessoa;
 *   'OCULTA' quando há, mas quem estorna não vê quanto cada um ganha.
 * - `produto`: a venda de produto estornada inteira — a comissão sai junto.
 * - `pagas`: a parte dessa comissão que JÁ FOI PAGA num fechamento (CF-16,
 *   comissoes.md: "Fechamento não se reabre: estorno depois dele vira
 *   lançamento negativo no próximo") — o estorno a desconta no próximo
 *   fechamento; fora da venda de produto, ela volta a aguardar o pagamento
 *   (D5 da 31ª: a janela dizia só "volta a aguardar", e o banco fazia −90).
 * - `cartao`: o pagamento no cartão — a taxa da maquininha dele sai da conta.
 * - `pix`: o pagamento no Pix COM taxa (MQ-08: o Pix tem taxa própria, e o
 *   padrão é 0%) — a taxa dele sai da conta, sem o valor (D3 da 66ª; DC10,
 *   decisão do Claude: a janela avisa a taxa de qualquer forma que a teve).
 * Nada a dizer: nulo.
 */
export function textoDaComissaoETaxaDoEstorno(e: {
  cartao: boolean
  comissoes: { nome: string; valor: number }[] | 'OCULTA'
  pagas?: { nome: string; valor: number }[] | 'OCULTA'
  produto: boolean
  pix?: boolean
}): string | null {
  const partes: string[] = []
  const destino = e.produto ? 'sai junto' : 'volta a aguardar o pagamento'
  if (e.comissoes === 'OCULTA') partes.push(`A comissão que este pagamento liberou ${destino}.`)
  else if (e.comissoes.length) partes.push(`A comissão de ${emLista(e.comissoes.map(c => `${c.nome} (${formatBRL(c.valor)})`))} ${destino}.`)
  const depois = e.produto ? '' : ', e ela volta a aguardar o pagamento'
  if (e.pagas === 'OCULTA') partes.push(`A comissão que este pagamento liberou já foi paga: o estorno a desconta no próximo fechamento${depois}.`)
  else if (e.pagas?.length) {
    const total = e.pagas.reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100
    partes.push(`A comissão de ${emLista(e.pagas.map(c => `${c.nome} (${formatBRL(c.valor)})`))} já foi paga: o estorno a desconta no próximo fechamento (−${formatBRL(total)})${depois}.`)
  }
  const taxa = textoDaTaxaDoEstorno(e.cartao ? 'CARTAO' : e.pix ? 'PIX' : null)
  if (taxa) partes.push(taxa)
  return partes.length ? partes.join(' ') : null
}

/** A taxa que o pagamento teve: a da maquininha (o cartão) ou a do Pix com taxa (MQ-08). Sem taxa, nulo. */
export type TaxaDoEstorno = 'CARTAO' | 'PIX' | null

/**
 * A frase da taxa no estorno (EX-05), sem o valor. `parte`: o estorno PARCIAL
 * (o pagamento fica com o usado, e um "Estorno parcial" leva o resto — CI-06,
 * PA-18): a conta da taxa é proporcional ao valor (`private.taxa_gravada_do_cartao`),
 * então sai só a da parte que volta (D5 da 67ª; decisão do Claude, 03/12, pelo
 * princípio 3). O cartão não tem estorno parcial (EX-06).
 */
export function textoDaTaxaDoEstorno(taxa: TaxaDoEstorno, parte = false): string | null {
  if (taxa === 'CARTAO') return 'A taxa da maquininha deste pagamento sai da conta.'
  if (taxa === 'PIX') return parte ? 'A taxa do Pix da parte que volta sai da conta.' : 'A taxa do Pix deste pagamento sai da conta.'
  return null
}
