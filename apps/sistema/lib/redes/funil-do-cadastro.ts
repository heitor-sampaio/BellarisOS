import { diaNoFuso, diasEntreDias } from '@estetica-os/nucleo/lib/redes/dias-do-teste'

/**
 * O funil do cadastro (o Heitor, 23/12/2026: "a maioria deles nao criou rede e
 * eu nao consigo saber onde estamos perdendo eles"; 24/12: "faz o funil na aba
 * Em teste"). Puro: o banco diz QUANDO cada coisa aconteceu, e a etapa, as
 * contas e os textos saem daqui.
 */
export interface FatosDoCadastro {
  entrou_em: string
  /** A primeira vez que alguém da rede gravou os dados dela. */
  rede_em: string | null
  unidade_em: string | null
  cliente_em: string | null
  agendamento_em: string | null
  pagou_em: string | null
  situacao: string | null
  /** Criada pelo "Nova rede" do sistema: não passou pelo cadastro. */
  pelo_sistema: boolean
}

export const ETAPAS = [
  { chave: 'abriu', nome: 'Abriram o cadastro', texto: 'Abriu o cadastro' },
  { chave: 'cadastro', nome: 'Se cadastraram', texto: 'Só se cadastrou' },
  { chave: 'rede', nome: 'Preencheram os dados da rede', texto: 'Preencheu os dados da rede' },
  { chave: 'unidade', nome: 'Criaram a unidade', texto: 'Criou a unidade' },
  { chave: 'cliente', nome: 'Cadastraram um cliente', texto: 'Cadastrou um cliente' },
  { chave: 'agendamento', nome: 'Fizeram um agendamento', texto: 'Fez um agendamento' },
  { chave: 'assinou', nome: 'Assinaram', texto: 'Assinou' },
] as const
export type ChaveDaEtapa = (typeof ETAPAS)[number]['chave']

/** Os cadastros que o funil conta: os dos últimos 30 dias. */
export const DIAS_DO_FUNIL = 30

/** Em atraso sem nunca ter pago é o teste que acabou sem assinar, não uma assinatura. */
const assinou = (r: FatosDoCadastro) => !!r.pagou_em || r.situacao === 'active'

/** A última etapa cumprida. Quem pulou uma (o cliente antes da unidade) conta pela mais adiantada. */
function ondeParou(r: FatosDoCadastro): { chave: ChaveDaEtapa; em: string | null } {
  if (assinou(r)) return { chave: 'assinou', em: r.pagou_em }
  if (r.agendamento_em) return { chave: 'agendamento', em: r.agendamento_em }
  if (r.cliente_em) return { chave: 'cliente', em: r.cliente_em }
  if (r.unidade_em) return { chave: 'unidade', em: r.unidade_em }
  if (r.rede_em) return { chave: 'rede', em: r.rede_em }
  return { chave: 'cadastro', em: r.entrou_em }
}

function haQuanto(em: string, agora: Date): string {
  const dias = diasEntreDias(diaNoFuso(em), diaNoFuso(agora))
  return dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`
}

export interface EtapaDaRede { chave: ChaveDaEtapa; texto: string; ha: string | null }

export function etapaDaRede(r: FatosDoCadastro, agora: Date): EtapaDaRede {
  const { chave, em } = ondeParou(r)
  return { chave, texto: ETAPAS.find(e => e.chave === chave)!.texto, ha: em ? haQuanto(em, agora) : null }
}

export interface EtapaDoFunil {
  chave: ChaveDaEtapa
  nome: string
  chegaram: number
  /** Chegaram aqui e ainda não na seguinte. */
  pararam: number
  /** "3 pararam aqui"; quem já agenda está usando: "3 ainda não assinaram". */
  textoDosQuePararam: string | null
  /** Dos que entraram no funil, a parte que chegou aqui (0 a 1). */
  parte: number
  maiorPerda: boolean
}

function textoDosQuePararam(chave: ChaveDaEtapa, n: number): string | null {
  if (!n) return null
  if (chave === 'agendamento') return `${n} ainda não ${n === 1 ? 'assinou' : 'assinaram'}`
  return `${n} ${n === 1 ? 'parou' : 'pararam'} aqui`
}

/** `desistiram`: quantos abriram o cadastro no período e não o enviaram. */
export function funilDoCadastro(redes: readonly FatosDoCadastro[], desistiram: number, agora: Date): EtapaDoFunil[] {
  const desde = inicioDoFunil(agora).getTime()
  const paradas = redes.filter(r => !r.pelo_sistema && Date.parse(r.entrou_em) >= desde).map(r => ondeParou(r).chave)
  const pararamEm = ETAPAS.map(e => (e.chave === 'abriu' ? desistiram : paradas.filter(p => p === e.chave).length))
  const chegaram = ETAPAS.map((_, i) => pararamEm.slice(i).reduce((a, b) => a + b, 0))
  // Quem assinou chegou ao fim: não é perda.
  const perdas = pararamEm.map((n, i) => (i === ETAPAS.length - 1 ? 0 : n))
  // Quem já agenda está usando o teste: ainda não assinou, mas não se perdeu.
  const candidatas = perdas.map((n, i) => (ETAPAS[i]!.chave === 'agendamento' ? 0 : n))
  const maior = Math.max(...candidatas)
  const daMaior = maior > 0 ? candidatas.indexOf(maior) : -1
  return ETAPAS.map((e, i) => ({
    chave: e.chave, nome: e.nome, chegaram: chegaram[i]!, pararam: perdas[i]!,
    textoDosQuePararam: textoDosQuePararam(e.chave, perdas[i]!),
    parte: chegaram[0] ? chegaram[i]! / chegaram[0] : 0, maiorPerda: i === daMaior,
  }))
}

export const inicioDoFunil = (agora: Date) => new Date(agora.getTime() - DIAS_DO_FUNIL * 86_400_000)
