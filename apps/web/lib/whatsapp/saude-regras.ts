/**
 * A saúde do número oficial (o Heitor, 28/12/2026: "sistema de monitoramento da saúde da conta do
 * whatsapp conectada na api oficial"). Puro: a situação sai da última leitura da Meta e do pagamento
 * recusado (131042), a pior vale, e o que a Meta não deixou ler não vira problema.
 */

export type Situacao = 'ok' | 'atencao' | 'parado' | 'nao_conferido'
/** O campo veio; a Meta recusou mostrá-lo; ela não respondeu agora; ou recusou o token. */
export type Resposta<T> = { tipo: 'valor'; valor: T } | { tipo: 'recusou' } | { tipo: 'sem_resposta' } | { tipo: 'token' }
export interface Bloqueio { entidade: string; situacao: 'LIMITED' | 'BLOCKED'; codigo: number | null; texto: string }
export interface Envio { podeEnviar: 'AVAILABLE' | 'LIMITED' | 'BLOCKED'; bloqueios: Bloqueio[] }
export type Qualidade = 'alta' | 'media' | 'baixa' | 'sem_nota'
export interface Leitura {
  envio: Envio | null; qualidade: Qualidade | null; pagamento: boolean | null; tokenRecusado: boolean
  /** A forma de pagamento já apareceu numa leitura: o token enxerga o campo. */
  viuPagamento?: boolean
}
export type TipoDoMotivo = 'token' | 'bloqueado' | 'sem_pagamento' | 'pagamento_recusado' | 'limitado' | 'qualidade_media' | 'qualidade_baixa'
export type Lugar = 'pagamento' | 'qualidade' | 'conta'
/** `curto` é o do Início do Sistema. */
export interface Motivo { tipo: TipoDoMotivo; curto: string; texto: string; lugar: Lugar | null }

export const ROTULO_DA_SITUACAO: Record<Situacao, string> = {
  ok: 'Tudo certo', atencao: 'Atenção', parado: 'Não está enviando', nao_conferido: 'Não conferido',
}
export const ROTULO_DA_QUALIDADE: Record<Qualidade, string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa', sem_nota: 'Ainda sem nota' }

/** Falhas que passam sozinhas (indisponível, limite de chamadas): não dizem nada sobre o campo. */
const PASSAGEIROS = new Set([1, 2, 4, 17, 32, 613, 80007, 80008])
const TOKEN_RECUSADO = 190
/** Problema na forma de pagamento, dito pelo `health_status`. */
const PAGAMENTO_COM_PROBLEMA = 141006

export function classificarErro(status: number, codigo: number | null): Exclude<Resposta<never>, { tipo: 'valor' }> {
  if (codigo === TOKEN_RECUSADO || status === 401) return { tipo: 'token' }
  if (status >= 500 || status === 429 || (codigo !== null && PASSAGEIROS.has(codigo))) return { tipo: 'sem_resposta' }
  return { tipo: 'recusou' }
}

const objeto = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {}
const lista = (v: unknown): unknown[] => Array.isArray(v) ? v : []

export function lerEnvio(corpo: unknown): Envio | null {
  const saude = objeto(objeto(corpo).health_status)
  const geral = saude.can_send_message
  if (geral !== 'AVAILABLE' && geral !== 'LIMITED' && geral !== 'BLOCKED') return null
  const bloqueios = lista(saude.entities).map(objeto).flatMap((e): Bloqueio[] => {
    const situacao = e.can_send_message
    if (situacao !== 'LIMITED' && situacao !== 'BLOCKED') return []
    const comum = { entidade: String(e.entity_type ?? ''), situacao } as const
    const erros = lista(e.errors).map(objeto).map(x => ({ ...comum, codigo: Number(x.error_code) || null,
      texto: [x.error_description, x.possible_solution].filter(t => typeof t === 'string' && t).join(' ') }))
    const avisos = lista(e.additional_info).filter((t): t is string => typeof t === 'string').map(texto => ({ ...comum, codigo: null, texto }))
    return erros.length || avisos.length ? [...erros, ...avisos] : [{ ...comum, codigo: null, texto: '' }]
  })
  return { podeEnviar: geral, bloqueios }
}

const NOTAS: Record<string, Qualidade> = { GREEN: 'alta', YELLOW: 'media', RED: 'baixa', NA: 'sem_nota', UNKNOWN: 'sem_nota' }
export function lerQualidade(corpo: unknown): Qualidade | null {
  const nota = objeto(corpo).quality_rating
  return typeof nota === 'string' && Object.hasOwn(NOTAS, nota) ? NOTAS[nota]! : null
}

/**
 * A Meta omite o campo na conta sem forma de pagamento e também para o token que não o enxerga. Se ela já
 * cobrou deste número e o campo nunca apareceu, é o token: não se sabe.
 */
export function pagamentoDe(veio: boolean, jaApareceu: boolean, jaCobrou: boolean): boolean | null {
  return veio ? true : jaApareceu || !jaCobrou ? false : null
}

/** A leitura nova por cima da anterior. `completa`: ninguém ficou sem responder (é o que anda a hora da tela). */
export function juntar(antes: Leitura | null, r: {
  envio: Resposta<Envio | null>; qualidade: Resposta<Qualidade | null>; pagamento: Resposta<boolean | null>
}): { leitura: Leitura; completa: boolean } {
  const base: Leitura = antes ?? { envio: null, qualidade: null, pagamento: null, tokenRecusado: false }
  const todas = [r.envio, r.qualidade, r.pagamento]
  const campo = <T,>(nova: Resposta<T | null>, velho: T | null): T | null =>
    nova.tipo === 'valor' ? nova.valor : nova.tipo === 'recusou' ? null : velho
  return {
    leitura: {
      envio: campo(r.envio, base.envio), qualidade: campo(r.qualidade, base.qualidade), pagamento: campo(r.pagamento, base.pagamento),
      // Só uma resposta boa prova que a conexão voltou.
      tokenRecusado: todas.some(x => x.tipo === 'token') || (base.tokenRecusado && !todas.some(x => x.tipo === 'valor')),
    },
    completa: todas.every(x => x.tipo !== 'sem_resposta'),
  }
}

const SEM_PAGAMENTO = 'Cadastre um cartão na conta do WhatsApp da rede. Até lá os templates não saem; responder dentro da janela de 24 horas continua funcionando.'
const DE_QUEM: Record<string, string> = { PHONE_NUMBER: 'este número', WABA: 'a conta do WhatsApp', BUSINESS: 'a empresa', APP: 'o aplicativo que liga o sistema ao WhatsApp' }
/** O que a Meta escreveu, com quem ela limitou ou bloqueou. */
function dito(b: Bloqueio | undefined, verbo: string): string {
  const quem = DE_QUEM[b?.entidade ?? ''] ?? 'este número'
  return `A Meta ${verbo} ${quem}.${b?.texto ? ` Ela diz: “${b.texto}”` : ''}`
}

export function situacaoDe(leitura: Leitura | null, pagamentoRecusadoEm: string | null): { situacao: Situacao; motivos: Motivo[] } {
  const parado: Motivo[] = []
  const atencao: Motivo[] = []
  const envio = leitura?.envio ?? null

  if (leitura?.tokenRecusado) parado.push({ tipo: 'token', curto: 'a conexão com a Meta venceu', lugar: null,
    texto: 'A Meta não aceita mais a conexão deste número. Conecte de novo.' })

  const doPagamento = envio?.bloqueios.some(b => b.codigo === PAGAMENTO_COM_PROBLEMA && b.situacao === 'BLOCKED')
  const bloqueio = envio?.bloqueios.find(b => b.situacao === 'BLOCKED' && b.codigo !== PAGAMENTO_COM_PROBLEMA)
  if (envio?.podeEnviar === 'BLOCKED' && (bloqueio || !doPagamento)) parado.push({ tipo: 'bloqueado', curto: 'bloqueado pela Meta', lugar: 'conta', texto: dito(bloqueio, 'bloqueou') })

  if (leitura?.pagamento === false) parado.push({ tipo: 'sem_pagamento', curto: 'sem forma de pagamento', lugar: 'pagamento',
    texto: `A conta não tem forma de pagamento. ${SEM_PAGAMENTO}` })
  else if (doPagamento || pagamentoRecusadoEm) parado.push({ tipo: 'pagamento_recusado', curto: 'pagamento recusado', lugar: 'pagamento',
    texto: `A Meta recusou a forma de pagamento da conta. ${SEM_PAGAMENTO}` })

  if (envio?.podeEnviar === 'LIMITED') {
    const limite = envio.bloqueios[0]
    atencao.push({ tipo: 'limitado', curto: 'envio limitado pela Meta', lugar: limite?.codigo === PAGAMENTO_COM_PROBLEMA ? 'pagamento' : 'conta', texto: dito(limite, 'limitou') })
  }
  if (leitura?.qualidade === 'media') atencao.push({ tipo: 'qualidade_media', curto: 'qualidade média', lugar: 'qualidade',
    texto: 'A qualidade do número caiu para média: clientes estão bloqueando ou denunciando as mensagens.' })
  if (leitura?.qualidade === 'baixa') atencao.push({ tipo: 'qualidade_baixa', curto: 'qualidade baixa', lugar: 'qualidade',
    texto: 'A qualidade do número está baixa: muitas clientes bloquearam ou denunciaram as mensagens. A Meta pode limitar os envios.' })

  const situacao: Situacao = parado.length ? 'parado' : atencao.length ? 'atencao' : envio ? 'ok' : 'nao_conferido'
  return { situacao, motivos: [...parado, ...atencao] }
}

const GERENCIADOR = 'https://business.facebook.com/wa/manage'
export function enderecoDoLugar(lugar: Lugar | null, wabaId: string | null): string | null {
  if (!lugar) return null
  const conta = wabaId ? `?waba_id=${encodeURIComponent(wabaId)}` : ''
  return lugar === 'qualidade' ? `${GERENCIADOR}/phone-numbers/${conta}` : `${GERENCIADOR}/home/${conta}`
}

/** A faixa do limite mensal que o gasto já alcançou. */
export function faixaDoGasto(gastoCentavos: number, limiteCentavos: number): 0 | 80 | 100 {
  if (limiteCentavos <= 0) return 0
  return gastoCentavos >= limiteCentavos ? 100 : gastoCentavos * 100 >= limiteCentavos * 80 ? 80 : 0
}
