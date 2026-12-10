import { z } from 'zod'
import { TAXA_MAXIMA_DO_REGISTRO } from '@/lib/financeiro/vezes-do-cartao'
import { LIMITE_DE_VEZES_NO_CARTAO } from '@/lib/acima-do-comum'

/**
 * A configuração de comissões da REDE (Configurações → Comissões) e as taxas
 * da maquininha — decisões do Heitor de 2026-09-30. Puro: a tela e o servidor
 * leem as mesmas definições.
 */

/**
 * Quando a comissão vale (H4, decisão do Heitor, 2026-11-01): só com o
 * pagamento INTEGRAL da cliente — o modo é um só. "No atendimento" e "quando o
 * cliente paga" (proporcional) saíram; as linhas antigas guardam o modo delas
 * e seguem a conta de antes no banco (`private.comissao_conta`).
 */
export const MODOS = ['INTEGRAL'] as const
export const PERIODOS = ['MENSAL', 'QUINZENAL', 'SEMANAL'] as const
export const BASES_COM_PONTOS = ['PRECO', 'VALOR_PAGO'] as const

export type ModoDaComissao = typeof MODOS[number]
export type PeriodoDaComissao = typeof PERIODOS[number]
export type BaseComPontos = typeof BASES_COM_PONTOS[number]

export interface ConfigDeComissao {
  modo:             ModoDaComissao
  desconta_insumos: boolean
  desconta_taxa:    boolean
  base_com_pontos:  BaseComPontos
  periodo:          PeriodoDaComissao
  /**
   * A comissão da VENDA DE PRODUTO (D4, 2026-10-30): % do vendido para quem
   * vendeu, liberada quando a venda é paga. Nulo = sem comissão.
   */
  produto_pct:      number | null
  /**
   * r2-ven-10 (o Heitor: "deixar a clínica decidir, flexibilidade"): TOTAL —
   * uma regra sobre o total da venda (`produto_pct`); POR_PRODUTO — cada
   * produto com a sua (`products.comissao_*`), e o sem regra cai na geral.
   */
  produto_modo:     ModoDaComissaoDoProduto
  /**
   * A comissão da VENDA DO PLANO de tratamento (decisão 4 da 7ª simulação,
   * 2026-11-05): % do vendido para quem vendeu (`treatment_plans.vendido_por`),
   * liberada com o plano pago inteiro. Nulo = sem comissão (princípio 6).
   */
  plano_pct:        number | null
}

export const MODOS_DA_COMISSAO_DO_PRODUTO = ['TOTAL', 'POR_PRODUTO'] as const
export type ModoDaComissaoDoProduto = typeof MODOS_DA_COMISSAO_DO_PRODUTO[number]

export const CONFIG_PADRAO: ConfigDeComissao = {
  modo: 'INTEGRAL', desconta_insumos: false, desconta_taxa: false, base_com_pontos: 'PRECO', periodo: 'MENSAL',
  produto_pct: null, produto_modo: 'TOTAL', plano_pct: null,
}

export const EntradaDaConfigDeComissao = z.object({
  // Opcional (há um só); "ATENDIMENTO" ou "PAGAMENTO" de um chamador antigo é recusado.
  modo:             z.enum(MODOS).optional().default('INTEGRAL'),
  desconta_insumos: z.boolean(),
  desconta_taxa:    z.boolean(),
  base_com_pontos:  z.enum(BASES_COM_PONTOS),
  periodo:          z.enum(PERIODOS),
  // Sem o campo (um chamador antigo), sem comissão de produto.
  produto_pct:      z.number().min(0, 'A comissão não pode ser negativa.').max(100, 'A comissão é de no máximo 100%.').nullable().optional().default(null),
  // Sem o campo (um chamador antigo), uma regra sobre o total.
  produto_modo:     z.enum(MODOS_DA_COMISSAO_DO_PRODUTO).optional().default('TOTAL'),
  // Sem o campo (um chamador antigo), sem comissão de venda do plano.
  plano_pct:        z.number().min(0, 'A comissão não pode ser negativa.').max(100, 'A comissão é de no máximo 100%.').nullable().optional().default(null),
})

/**
 * A comissão de venda de UM produto (r2-ven-10), quando a clínica comissiona
 * por produto: % do vendido do item, ou R$ por unidade vendida. Sem regra
 * (`tipo` nulo), o produto cai na regra geral.
 */
export interface ComissaoDoProduto {
  productId: string
  nome:      string
  preco:     number
  tipo:      TipoDeRegra | null
  valor:     number | null
}

/**
 * A comissão de UM produto como o CADASTRO dele a manda (o Heitor, 03/11: "em
 * cada produto se possa registrar uma comissão diferente"): o tipo e o valor,
 * ou os dois nulos — sem regra própria, o produto cai na geral.
 */
export const EntradaDaComissaoDoProduto = z.object({
  tipo:      z.enum(['PERCENTAGE', 'FIXED_AMOUNT']).nullable(),
  valor:     z.number({ message: 'Informe o valor da comissão.' }).min(0, 'A comissão não pode ser negativa.').nullable(),
}).refine(r => (r.tipo === null) === (r.valor === null), 'Diga o tipo e o valor da comissão do produto.')
  .refine(r => r.tipo !== 'PERCENTAGE' || (r.valor ?? 0) <= 100, 'A comissão é de no máximo 100%.')
  // O R$ por unidade vai ao lançamento da comissão (`commissions.rule_value`, numeric(10,4)): o limite do registro.
  .refine(r => r.tipo !== 'FIXED_AMOUNT' || recusaDoValorDaComissao('FIXED_AMOUNT', r.valor ?? 0) === null, 'No máximo R$ 999.999,99 (o limite do registro).')

/** O que o cadastro do produto mostra da comissão dele (nulo: quem abre não muda comissão). */
export interface ComissaoNoCadastroDoProduto {
  /** Como a clínica comissiona a venda de produto. */
  modo:     ModoDaComissaoDoProduto
  /** A regra geral (%), ou nulo: sem ela. */
  geralPct: number | null
  tipo:     TipoDeRegra | null
  valor:    number | null
}

/** Uma linha do banco (ou nenhuma) → a configuração, com os padrões no que faltar. */
export function configDaLinha(linha: Partial<Record<keyof ConfigDeComissao, unknown>> | null | undefined): ConfigDeComissao {
  const l = linha ?? {}
  return {
    modo:             'INTEGRAL',
    desconta_insumos: l.desconta_insumos === true,
    desconta_taxa:    l.desconta_taxa === true,
    base_com_pontos:  l.base_com_pontos === 'VALOR_PAGO' ? 'VALOR_PAGO' : 'PRECO',
    periodo:          l.periodo === 'QUINZENAL' || l.periodo === 'SEMANAL' ? l.periodo : 'MENSAL',
    produto_pct:      l.produto_pct == null || !(Number(l.produto_pct) > 0) ? null : Number(l.produto_pct),
    produto_modo:     l.produto_modo === 'POR_PRODUTO' ? 'POR_PRODUTO' : 'TOTAL',
    plano_pct:        l.plano_pct == null || !(Number(l.plano_pct) > 0) ? null : Number(l.plano_pct),
  }
}

/**
 * A escolha da rede sobre os pontos e o voucher na comissão
 * (`commission_configs.base_com_pontos`), como Configurações → Comissões a
 * explica. Vale em TODA comissão — o atendimento, as sessões de pacote e de
 * plano e as vendas (item 10 das correções da auditoria, decisão do Claude
 * pelos princípios 2 e 3, 2026-11-18: no pacote, no plano e nas vendas os
 * pontos nunca saíam da base, nem com a rede em "Sobre o valor pago").
 */
export const OPCOES_DA_BASE_COM_PONTOS = {
  PRECO:      { label: 'Sobre o preço', explicacao: 'Quando a cliente usa pontos ou voucher, a comissão continua sobre o preço. O desconto é custo da rede. Vale no atendimento, nas sessões de pacote e de plano e nas vendas.' },
  VALOR_PAGO: { label: 'Sobre o valor pago', explicacao: 'Quando a cliente usa pontos ou voucher, a comissão cai na mesma proporção. Quem atende e quem vende dividem o custo do programa. Vale no atendimento, nas sessões de pacote e de plano e nas vendas.' },
} as const satisfies Record<BaseComPontos, { label: string; explicacao: string }>

/**
 * O que sai da base da comissão, em palavras (J-46, 2026-10-30): a dona achou
 * que a comissão descontava taxa e insumo, e o padrão é a base CHEIA. A
 * configuração e o extrato dizem a mesma frase.
 */
export function rotuloDaBase(c: {
  desconta_taxa: boolean; desconta_insumos: boolean; base_com_pontos?: BaseComPontos | null
  /** O tipo da regra da linha (o extrato): no R$ fixo, a taxa e os insumos não saem da base (CB-03). */
  regra_tipo?: string | null
}): string {
  // A10 da 7ª simulação: a frase também diz o que acontece com os PONTOS (e o
  // voucher), pela regra `base_com_pontos` — a Tânia lia R$ 480 (40% de 1.200)
  // sobre R$ 1.180 pagos e achava erro. Sem a regra (um chamador de antes), a
  // frase de sempre.
  const pontos = c.base_com_pontos
  const saemOsPontos = pontos === 'VALOR_PAGO'
  // D11 da 31ª (CB-03/CB-04; decisão do Claude, 26/11): "Na regra em valor
  // fixo, só os pontos e o voucher a reduzem, na proporção; taxa, insumo e
  // desconto não". O extrato do fixo dizia "base sem a taxa da maquininha" —
  // a configuração da rede, que só vale no percentual. No fixo, a frase é a de
  // quem não desconta taxa nem insumo (o "R$ 90,00 fixo" vem na regra, ao lado).
  if (c.regra_tipo === 'FIXED_AMOUNT') {
    if (saemOsPontos) return 'base sem os pontos e o voucher usados (sem taxa nem insumo descontados)'
    return `sobre o valor inteiro (sem tirar a taxa nem o insumo${pontos === 'PRECO' ? '; os pontos e o voucher usados não saem dele' : ''})`
  }
  if (c.desconta_taxa && c.desconta_insumos) {
    if (saemOsPontos) return 'base sem a taxa da maquininha, sem os insumos e sem os pontos e o voucher usados'
    return `base sem a taxa da maquininha e sem os insumos${pontos === 'PRECO' ? ' (os pontos e o voucher usados não saem dela)' : ''}`
  }
  if (c.desconta_taxa) {
    if (saemOsPontos) return 'base sem a taxa da maquininha e sem os pontos e o voucher usados'
    return `base sem a taxa da maquininha${pontos === 'PRECO' ? ' (os pontos e o voucher usados não saem dela)' : ''}`
  }
  if (c.desconta_insumos) {
    if (saemOsPontos) return 'base sem o custo dos insumos e sem os pontos e o voucher usados'
    return `base sem o custo dos insumos${pontos === 'PRECO' ? ' (os pontos e o voucher usados não saem dela)' : ''}`
  }
  if (saemOsPontos) return 'base sem os pontos e o voucher usados (sem taxa nem insumo descontados)'
  return `sobre o valor inteiro (sem tirar a taxa nem o insumo${pontos === 'PRECO' ? '; os pontos e o voucher usados não saem dele' : ''})`
}

/**
 * "sobre a base sem a taxa…" ou "sobre o valor inteiro (…)" — o rótulo da base com o "sobre" uma vez só (D7 da 49ª;
 * CB-01): desde a R55 (o Heitor, 29/11: "Troca os nomes") a base cheia já começa por "sobre", e a configuração
 * antepunha "sobre a" a ela ("a comissão é sobre a sobre o valor inteiro").
 */
export function comissaoSobreABase(c: Parameters<typeof rotuloDaBase>[0]): string {
  const rotulo = rotuloDaBase(c)
  return rotulo.startsWith('sobre ') ? rotulo : `sobre a ${rotulo}`
}

/**
 * A base que vale na frase da configuração das comissões (D3 da 80ª, fidelidade:PG-02): com a fidelidade desligada,
 * nada de pontos nem de voucher — a escolha do bloco "Quando a cliente usa pontos ou voucher" fica guardada para quando
 * o programa ligar (Decisão 7 da 80ª), e a frase diz o que vale hoje.
 */
export function baseQueValeNaConfiguracao(c: Parameters<typeof rotuloDaBase>[0], fidelidadeLigada: boolean): Parameters<typeof rotuloDaBase>[0] {
  return fidelidadeLigada ? c : { ...c, base_com_pontos: null }
}

// ─── Taxas da maquininha ─────────────────────────────────────────────────────

export const METODOS_COM_TAXA = ['PIX', 'DEBIT_CARD', 'CREDIT_CARD'] as const
export type MetodoComTaxa = typeof METODOS_COM_TAXA[number]

export interface TaxaDePagamento { metodo: MetodoComTaxa; parcelas: number; taxa_pct: number }

export const EntradaDasTaxas = z.array(z.object({
  metodo:   z.enum(METODOS_COM_TAXA),
  // O Heitor, 25/11: acima de 12 vezes avisa; só o impossível (acima de 1.200, decisão do Claude) se recusa.
  parcelas: z.number().int().min(1).max(LIMITE_DE_VEZES_NO_CARTAO),
  // F16-3 (o Heitor: "não é pra recusar nada"): sem teto — só não negativa (e o limite do registro).
  taxa_pct: z.number().min(0, 'A taxa não pode ser negativa.')
    .max(TAXA_MAXIMA_DO_REGISTRO, 'A taxa vai até 999,99% (o limite do registro).'),
  // Pix e débito à vista e o crédito de 1x a 1.200x: a lista mais longa sem repetir. Passou disso, há repetida.
})).max(LIMITE_DE_VEZES_NO_CARTAO + 2, 'Há taxa repetida para o mesmo meio e parcelas.').refine(
  lista => lista.every(t => t.metodo === 'CREDIT_CARD' || t.parcelas === 1),
  'Só o crédito tem taxa por número de parcelas.',
).refine(
  lista => new Set(lista.map(t => `${t.metodo}/${t.parcelas}`)).size === lista.length,
  'Há taxa repetida para o mesmo meio e parcelas.',
)

// A taxa de um recebimento (a do meio; no crédito, a das vezes EXATAS do
// recebimento, senão 0 — F16-2) é conta do BANCO,
// `private.comissao_taxa_pct`: o recebimento do plano entra por gatilho e
// precisa dela. Uma cópia só.

// ─── Regras por profissional ─────────────────────────────────────────────────

export type TipoDeRegra = 'PERCENTAGE' | 'FIXED_AMOUNT'

export interface RegraDeComissao {
  procedure_id: string | null
  tipo:         TipoDeRegra
  valor:        number
}

/**
 * O maior valor FIXO de uma comissão (o Heitor, 25/11: "Se não for impossível,
 * ainda que improvável, pode ser feito."). O impossível é o registro (decisão
 * do Claude, 25/11): a regra grava em `commission_rules.value` e cada
 * lançamento a copia em `commissions.rule_value`, os dois numeric(10,4) — e o
 * pacote, o responsável e o produto passam pelo mesmo lançamento. Em
 * centavos, R$ 999.999,99. O teto de antes (R$ 1.000.000) já era esse limite
 * (o R$ 1.000.000 em si quebrava no banco): não sobra "comum" a avisar.
 */
export const LIMITE_DA_COMISSAO_FIXA = 999_999.99
const RECUSA_DA_COMISSAO_FIXA = 'No máximo R$ 999.999,99 (o limite do registro).'
const COMISSAO_SEM_VALOR = 'Informe o valor da comissão.'
const COMISSAO_NEGATIVA = 'A comissão não pode ser negativa.'
const PERCENTUAL_ACIMA = 'Percentual acima de 100%.'

/**
 * A recusa do valor de uma regra de comissão, ou nulo: só o impossível —
 * negativo, percentual acima de 100% e o fixo acima do registro. A tela e o
 * servidor leem a mesma. `onde` ("da comissão padrão") entra na frase da tela.
 */
export function recusaDoValorDaComissao(tipo: TipoDeRegra, valor: number, onde?: string): string | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return COMISSAO_SEM_VALOR
  if (valor < 0) return COMISSAO_NEGATIVA
  if (tipo === 'PERCENTAGE') return valor > 100 ? (onde ? `Percentual acima de 100% ${onde}.` : PERCENTUAL_ACIMA) : null
  if (valor <= LIMITE_DA_COMISSAO_FIXA) return null
  return onde ? `No máximo R$ 999.999,99 ${onde} (o limite do registro).` : RECUSA_DA_COMISSAO_FIXA
}

const TipoDaRegra = z.enum(['PERCENTAGE', 'FIXED_AMOUNT'], { message: 'Escolha se a comissão é em % ou em R$.' })
const ValorDaRegra = z.number({ message: COMISSAO_SEM_VALOR }).min(0, COMISSAO_NEGATIVA)

/** A regra (o tipo e o valor), com a recusa do impossível na mensagem dela. */
function comRecusaDoValor<T extends z.ZodTypeAny>(esquema: T, tipoDe: (r: z.infer<T>) => TipoDeRegra) {
  return esquema.superRefine((r, ctx) => {
    const recusa = recusaDoValorDaComissao(tipoDe(r), (r as { valor: number }).valor)
    if (recusa) ctx.addIssue({ code: z.ZodIssueCode.custom, message: recusa, path: ['valor'] })
  })
}

const Regra = comRecusaDoValor(z.object({ tipo: TipoDaRegra, valor: ValorDaRegra }), r => r.tipo)

const IdDoProcedimento = z.string().uuid('Procedimento não encontrado.')
const IdDoProfissional = z.string().uuid('Profissional não encontrado.')

export const EntradaDasRegras = z.object({
  padrao:   Regra.nullable(),
  // Uma exceção por procedimento: a lista cresce com a rede, e não tem teto (o Heitor, 25/11).
  excecoes: z.array(Regra.and(z.object({ procedure_id: IdDoProcedimento })))
    .refine(l => new Set(l.map(e => e.procedure_id)).size === l.length, 'Há duas exceções para o mesmo procedimento.'),
  /**
   * A17 da 11ª (decidido pelo princípio 1): a comissão de VENDA da pessoa (%),
   * vazia por padrão (nulo). Vale para pacote, plano, pré-pago e produto; a
   * regra do item vence, e sem as duas vale a da clínica. Ausente, não muda.
   */
  vendaPct: z.number().min(0, 'Comissão de venda negativa.').max(100, 'Comissão de venda acima de 100%.').nullable().optional(),
})

// ─── A comissão do procedimento (2026-10-15) ────────────────────────────────

/** A comissão GERAL de um procedimento, a mesma para todos (`commission_rules`
 *  sem profissional), por id do procedimento. */
export type ComissoesGerais = ReadonlyMap<string, Pick<RegraDeComissao, 'tipo' | 'valor'>>

/**
 * "Descontar a taxa da maquininha" no procedimento (o Heitor, 18/11, ao item
 * 11: "ok"): "Como a rede" (o padrão — vale Configurações → Comissões e taxas),
 * "Desconta a taxa" ou "Não desconta". No banco, `procedures.desconta_taxa`
 * (nulo = como a rede), retratado na linha do atendimento quando ela nasce.
 */
export const TAXA_DO_PROCEDIMENTO = [
  { key: 'REDE', label: 'Como a rede' },
  { key: 'SIM',  label: 'Desconta a taxa' },
  { key: 'NAO',  label: 'Não desconta' },
] as const
export type TaxaDoProcedimento = typeof TAXA_DO_PROCEDIMENTO[number]['key']

/** A coluna do procedimento → a escolha da tela. */
export function taxaDoProcedimento(v: boolean | null | undefined): TaxaDoProcedimento {
  return v === true ? 'SIM' : v === false ? 'NAO' : 'REDE'
}

/** A escolha da tela → a coluna do procedimento (nulo = como a rede). */
export function descontaTaxaDaEscolha(e: TaxaDoProcedimento): boolean | null {
  return e === 'SIM' ? true : e === 'NAO' ? false : null
}

/** O que a escolha faz, com a regra da rede de hoje quando é "Como a rede" (princípio 3). */
export function rotuloDaTaxaDoProcedimento(e: TaxaDoProcedimento, redeDescontaTaxa: boolean): string {
  if (e === 'REDE') {
    return redeDescontaTaxa
      ? 'Como a rede: hoje a comissão sai da base sem a taxa da maquininha.'
      : 'Como a rede: hoje a comissão é sobre o valor inteiro, sem descontar a taxa.'
  }
  return e === 'SIM'
    ? 'Neste procedimento a comissão sai da base sem a taxa da maquininha, seja qual for a regra da rede.'
    : 'Neste procedimento a comissão é sobre o valor inteiro, seja qual for a regra da rede.'
}

const EscolhaDaTaxa = z.enum(['REDE', 'SIM', 'NAO'])

/**
 * A comissão de um procedimento, pelo procedimento: a mesma para todos OU um
 * valor para cada profissional (as exceções de sempre; quem fica sem valor
 * segue o padrão dele). `descontaTaxa` ausente: a escolha da taxa não muda.
 */
export const EntradaDaComissaoDoProcedimento = z.discriminatedUnion('modo', [
  z.object({ modo: z.literal('GERAL'), geral: Regra, descontaTaxa: EscolhaDaTaxa.optional() }),
  z.object({
    modo: z.literal('POR_PROFISSIONAL'),
    descontaTaxa: EscolhaDaTaxa.optional(),
    // Um valor por profissional: a lista cresce com a rede, e não tem teto (o Heitor, 25/11).
    profissionais: z.array(Regra.and(z.object({ professional_id: IdDoProfissional })))
      .refine(l => new Set(l.map(e => e.professional_id)).size === l.length, 'Há dois valores para o mesmo profissional.'),
  }),
])

export function rotuloDaComissaoDoProcedimento(geral: Pick<RegraDeComissao, 'tipo' | 'valor'> | null, porProfissional: number): string {
  if (geral) return `${rotuloDaRegra(geral)} para todos`
  return porProfissional > 0 ? `Por profissional · ${porProfissional}` : 'Padrão de cada um'
}

/**
 * A regra que vale para um procedimento: a GERAL dele (a mesma para todos);
 * senão, a exceção do profissional; senão, o padrão do profissional; sem
 * nenhuma, nulo (e o atendimento não gera comissão — a tela avisa quem
 * atende e não tem regra).
 */
export function regraAplicavel(
  regras: RegraDeComissao[], procedureId: string | null, gerais: ComissoesGerais = new Map(),
): RegraDeComissao | null {
  const geral = procedureId ? gerais.get(procedureId) : undefined
  if (geral && procedureId) return { procedure_id: procedureId, tipo: geral.tipo, valor: geral.valor }
  return (procedureId ? regras.find(r => r.procedure_id === procedureId) : undefined)
    ?? regras.find(r => r.procedure_id === null)
    ?? null
}

// ─── A comissão do pacote (2026-10-30) ──────────────────────────────────────

/**
 * A comissão de um pacote, no cadastro dele (decisão do Heitor, 2026-10-30):
 * - de VENDA, para quem vendeu — % do vendido ou valor fixo, liberada à medida
 *   que o pacote é pago (a conta é do banco, `comissao_alvo`);
 * - de EXECUÇÃO, para quem atende cada sessão — a regra do profissional (o de
 *   sempre, e o padrão), % da parte da sessão, valor fixo por sessão ou nenhuma.
 */
export const EXECUCOES_DO_PACOTE = ['REGRA', 'PERCENTAGE', 'FIXED_AMOUNT', 'NENHUMA', 'PACOTE'] as const
export type ExecucaoDoPacote = typeof EXECUCOES_DO_PACOTE[number]

export interface ComissaoDoPacote {
  venda:    Pick<RegraDeComissao, 'tipo' | 'valor'> | null
  /**
   * `PACOTE` (com-04, 2026-11-02): UMA comissão sobre o valor do pacote, para
   * a profissional RESPONSÁVEL escolhida na venda — `valorTipo` diz se é % ou
   * R$ fixo. No banco: `comissao_responsavel_tipo`/`_valor`, com a execução
   * por sessão NENHUMA.
   */
  execucao: { tipo: ExecucaoDoPacote; valor: number | null; valorTipo?: TipoDeRegra }
}

export const COMISSAO_DO_PACOTE_PADRAO: ComissaoDoPacote = { venda: null, execucao: { tipo: 'REGRA', valor: null } }

export const EntradaDaComissaoDoPacote = z.object({
  venda:    Regra.nullable(),
  execucao: z.union([
    z.object({ tipo: z.enum(['REGRA', 'NENHUMA']), valor: z.null().optional().default(null) }),
    comRecusaDoValor(z.object({ tipo: TipoDaRegra, valor: ValorDaRegra }), r => r.tipo),
    comRecusaDoValor(z.object({ tipo: z.literal('PACOTE'), valorTipo: TipoDaRegra, valor: ValorDaRegra }), r => r.valorTipo),
  ]),
})

/** As colunas do banco (`service_packages` ou o retrato em `client_packages`) → a comissão do pacote. */
export function comissaoDoPacoteDaLinha(l: {
  comissao_venda_tipo?: unknown; comissao_venda_valor?: unknown; comissao_execucao?: unknown; comissao_execucao_valor?: unknown
  comissao_responsavel_tipo?: unknown; comissao_responsavel_valor?: unknown
} | null | undefined): ComissaoDoPacote {
  const tipoV = l?.comissao_venda_tipo
  const venda = (tipoV === 'PERCENTAGE' || tipoV === 'FIXED_AMOUNT') && l?.comissao_venda_valor != null
    ? { tipo: tipoV as TipoDeRegra, valor: Number(l.comissao_venda_valor) } : null
  const tipoR = l?.comissao_responsavel_tipo
  if ((tipoR === 'PERCENTAGE' || tipoR === 'FIXED_AMOUNT') && l?.comissao_responsavel_valor != null) {
    return { venda, execucao: { tipo: 'PACOTE', valorTipo: tipoR as TipoDeRegra, valor: Number(l.comissao_responsavel_valor) } }
  }
  const tipoE = EXECUCOES_DO_PACOTE.includes(l?.comissao_execucao as ExecucaoDoPacote) && l?.comissao_execucao !== 'PACOTE'
    ? l!.comissao_execucao as ExecucaoDoPacote : 'REGRA'
  const comValor = tipoE === 'PERCENTAGE' || tipoE === 'FIXED_AMOUNT'
  if (comValor && l?.comissao_execucao_valor == null) return { venda, execucao: { tipo: 'REGRA', valor: null } }
  return { venda, execucao: { tipo: tipoE, valor: comValor ? Number(l!.comissao_execucao_valor) : null } }
}

/** "Venda: 10% · Execução: R$ 25,00 fixo por sessão". */
export function rotuloDaComissaoDoPacote(c: ComissaoDoPacote): string {
  // A4 da 25ª: o mesmo nome da opção do pacote ("A de quem vendeu").
  const venda = c.venda ? rotuloDaRegra(c.venda) : 'a de quem vendeu'
  const e = c.execucao
  const execucao = e.tipo === 'REGRA' ? 'regra de cada profissional'
    : e.tipo === 'NENHUMA' ? 'nenhuma'
    : e.tipo === 'PACOTE' ? `${rotuloDaRegra({ tipo: e.valorTipo ?? 'PERCENTAGE', valor: e.valor ?? 0 })} do pacote, para a pessoa responsável`
    : e.tipo === 'PERCENTAGE' ? `${rotuloDaRegra({ tipo: 'PERCENTAGE', valor: e.valor ?? 0 })} da sessão`
    : `${rotuloDaRegra({ tipo: 'FIXED_AMOUNT', valor: e.valor ?? 0 })} por sessão`
  return `Venda: ${venda} · Execução: ${execucao}`
}

/**
 * A regra da EXECUÇÃO de uma sessão de pacote: a do pacote, quando ele diz
 * uma; "nenhuma" é sem comissão (nulo); "regra do profissional", a de sempre.
 */
export function regraDaSessaoDePacote(
  execucao: ComissaoDoPacote['execucao'], regras: RegraDeComissao[], procedureId: string | null, gerais: ComissoesGerais = new Map(),
): RegraDeComissao | null {
  // "Valor do pacote" (com-04): a comissão é UMA linha da venda, da responsável — a sessão não gera.
  if (execucao.tipo === 'NENHUMA' || execucao.tipo === 'PACOTE') return null
  if (execucao.tipo === 'REGRA' || execucao.valor == null) return regraAplicavel(regras, procedureId, gerais)
  return { procedure_id: procedureId, tipo: execucao.tipo, valor: execucao.valor }
}

// ─── As linhas de um atendimento ─────────────────────────────────────────────

export type OrigemDaComissao = 'AVULSO' | 'PLANO' | 'PACOTE' | 'PACOTE_VENDA' | 'PRE_PAGO' | 'PRODUTO'

/** Um procedimento executado e o preço que serve de base à comissão dele. */
export interface ItemExecutado { procedure_id: string | null; preco: number }

/** O que `concluir_atendimento` recebe por procedimento. O VALOR não vai: é
 *  conta do banco (`comissao_alvo`), a mesma que o pagamento do plano usa. */
export interface LinhaDeComissao {
  procedure_id:      string | null
  origem:            OrigemDaComissao
  treatment_plan_id: string | null
  regra_tipo:        TipoDeRegra
  regra_valor:       number
  preco:             number
}

/**
 * Uma linha por procedimento executado que tenha regra (a geral do
 * procedimento, senão a exceção do profissional, senão o padrão dele).
 * Procedimento sem regra não gera linha — o aviso de "sem comissão" é da
 * tela de configuração.
 */
export function linhasDaComissao(
  itens: ItemExecutado[], regras: RegraDeComissao[], origem: OrigemDaComissao, planoId: string | null,
  gerais: ComissoesGerais = new Map(),
): LinhaDeComissao[] {
  const linhas: LinhaDeComissao[] = []
  for (const item of itens) {
    const regra = regraAplicavel(regras, item.procedure_id, gerais)
    if (!regra) continue
    linhas.push({
      procedure_id: item.procedure_id, origem, treatment_plan_id: origem === 'PLANO' ? planoId : null,
      regra_tipo: regra.tipo, regra_valor: regra.valor,
      preco: Math.max(0, Math.round(item.preco * 100) / 100),
    })
  }
  return linhas
}

/** A base de uma sessão de pacote: o preço do pacote dividido pelas sessões. */
export function precoDaSessaoDePacote(precoDoPacote: number, sessoes: number): number {
  if (!(sessoes > 0)) return 0
  return Math.round(precoDoPacote / sessoes * 100) / 100
}

export function rotuloDaRegra(regra: Pick<RegraDeComissao, 'tipo' | 'valor'> | null): string {
  if (!regra) return 'Sem comissão'
  return regra.tipo === 'PERCENTAGE'
    ? `${String(regra.valor).replace('.', ',')}%`
    : `R$ ${regra.valor.toFixed(2).replace('.', ',')} fixo`
}

/**
 * CA-04 (comissoes.md, "Com o aviso"; princípio 3; D12 da 31ª): a regra geral
 * nova ("a mesma para todos") vence o padrão e as exceções — também os da Admin
 * da rede que atende. Quando ela muda o que uma Admin ganha neste procedimento,
 * a janela diz antes de salvar: "A mesma para todos: 30%. Vale também para
 * Lúcia (Admin da rede), que hoje recebe 50% pelo padrão." O que ela ganha hoje:
 * a geral de agora, senão o valor próprio no procedimento, senão o padrão. A
 * frase não flexiona o gênero (a equipe não tem gênero gravado). Nulo quando
 * nenhuma Admin muda.
 */
export function avisoDaGeralParaAsAdmins(
  nova: Pick<RegraDeComissao, 'tipo' | 'valor'>,
  d: {
    geral: Pick<RegraDeComissao, 'tipo' | 'valor'> | null
    porProfissional: { professional_id: string; tipo: TipoDeRegra; valor: number }[]
    profissionais: { id: string; nome: string; padrao: Pick<RegraDeComissao, 'tipo' | 'valor'> | null; admin?: boolean }[]
  },
): string | null {
  const igual = (a: Pick<RegraDeComissao, 'tipo' | 'valor'> | null) => !!a && a.tipo === nova.tipo && Number(a.valor) === Number(nova.valor)
  const frases: string[] = []
  for (const p of d.profissionais.filter(x => x.admin)) {
    const propria = d.porProfissional.find(r => r.professional_id === p.id) ?? null
    const hoje = d.geral ?? propria ?? p.padrao
    if (igual(hoje)) continue
    const como = d.geral ? `recebe ${rotuloDaRegra(d.geral)} pela comissão geral deste procedimento`
      : propria ? `recebe ${rotuloDaRegra(propria)} pelo valor próprio neste procedimento`
      : p.padrao ? `recebe ${rotuloDaRegra(p.padrao)} pelo padrão`
      : 'não recebe comissão neste procedimento'
    frases.push(`${p.nome} (Admin da rede), que hoje ${como}`)
  }
  if (!frases.length) return null
  return `A mesma para todos: ${rotuloDaRegra(nova)}. Vale também para ${frases.join('; e para ')}.`
}
