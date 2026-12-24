import { textoDaOrigem, type OrigemDoCadastro } from '@estetica-os/nucleo/lib/cadastro/origem'
import { etapaDaRede, type EtapaDaRede, type FatosDoCadastro } from './funil-do-cadastro'
import {
  diaNoFuso, diasEntreDias, diasDoTeste, textoDoFimDoTeste,
} from '@estetica-os/nucleo/lib/redes/dias-do-teste'

/**
 * O acompanhamento das redes em teste grátis (o Heitor, 02/12/2026: "uma
 * espécie de CRM pra saber exatamente quem entrou em periodo de testes, quanto
 * tempo está no periodo de testes, quando foi o ultimo login, se criou uma
 * unidade, em fim, dados para que eu possa acompanhar esse periodo de testes e
 * fazer um followup nesse cliente se necessário").
 *
 * Puro: o banco entrega os fatos (`plataforma_redes_em_teste` e as anotações de
 * `platform_trial_notes`) e TODO número da tela sai daqui — o dia do teste, o
 * que falta, o último acesso, o próximo contato e o resumo do topo.
 *
 * Os dias são de CALENDÁRIO em Brasília, o relógio do fim do teste
 * (`diasDoTeste`): a hora do dia não muda a conta.
 */

/** Uma linha de `plataforma_redes_em_teste()`. */
export interface RedeEmTesteDoBanco {
  id: string
  nome: string
  email: string | null
  telefone: string | null
  entrou_em: string
  fim_do_teste: string | null
  responsavel_nome: string | null
  responsavel_email: string | null
  responsavel_telefone: string | null
  email_confirmado: boolean
  ultimo_acesso: string | null
  unidades: number
  membros: number
  clientes: number
  agendamentos: number
  /** `tenants.plan_status`. Em teste = 'trial' e ligada; o resto saiu do teste. */
  situacao: string | null
  /** `tenants.is_active` (desligada à mão pela plataforma = false). */
  ativa: boolean
  /** O primeiro pagamento confirmado da assinatura, se houve. */
  pagou_em: string | null
  /** Quando cada etapa do funil aconteceu pela primeira vez (`funil-do-cadastro.ts`). */
  rede_em?: string | null
  unidade_em?: string | null
  cliente_em?: string | null
  agendamento_em?: string | null
  pelo_sistema?: boolean
  /** A campanha do link em que a pessoa clicou; nula quando a visita não foi registrada. */
  origem?: Partial<OrigemDoCadastro> | null
}

/** Uma anotação de `platform_trial_notes`, com o nome de quem anotou. */
export interface AnotacaoDoBanco {
  id: string
  tenant_id: string
  nota: string
  proximo_contato: string | null
  created_at: string
  /** Quando foi editada pela última vez (nunca editada: nulo). */
  updated_at?: string | null
  autor: string | null
}

export type SituacaoDoContato = 'atrasado' | 'hoje' | 'marcado'

export interface RedeEmTeste {
  id: string
  nome: string
  email: string | null
  telefone: string | null
  responsavel: { nome: string | null; email: string | null; telefone: string | null; emailConfirmado: boolean }
  entrouEm: string
  fimDoTeste: string | null
  diaDoTeste: number
  /** Quantos dias o teste tem, do dia da entrada ao último (`null` sem prazo). */
  duracaoDoTeste: number | null
  /** Dias até o último dia (0 = hoje); `null` sem prazo ou já terminado. */
  faltam: number | null
  textoDoDia: string
  textoDoFim: string
  ultimoAcesso: string | null
  textoDoUltimoAcesso: string
  unidades: number
  membros: number
  clientes: number
  agendamentos: number
  /** Da mais nova para a mais antiga. */
  anotacoes: AnotacaoDoBanco[]
  /** O da anotação mais nova ('AAAA-MM-DD'); sem data nela, nenhum. */
  proximoContato: string | null
  contato: SituacaoDoContato | null
  situacao: string | null
  ativa: boolean
  pagouEm: string | null
  etapa: EtapaDaRede
  origem: string | null
}

const SEM_ORIGEM: OrigemDoCadastro = {
  fonte: null, meio: null, campanha: null, anuncio: null, termo: null, clique: null, veio_de: null,
}

export const fatosDoCadastro = (r: RedeEmTesteDoBanco): FatosDoCadastro => ({
  entrou_em: r.entrou_em, rede_em: r.rede_em ?? null, unidade_em: r.unidade_em ?? null,
  cliente_em: r.cliente_em ?? null, agendamento_em: r.agendamento_em ?? null,
  pagou_em: r.pagou_em, situacao: r.situacao, pelo_sistema: r.pelo_sistema ?? false,
})

export interface ResumoDosTestes {
  emTeste: number
  terminamEm7Dias: number
  nuncaAcessaram: number
  contatoParaHoje: number
}

/** "hoje", "ontem", "há 7 dias", "Nunca". */
export function textoDoUltimoAcesso(ultimo: string | null, agora: Date): string {
  if (!ultimo) return 'Nunca'
  const dias = diasEntreDias(diaNoFuso(ultimo), diaNoFuso(agora))
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  return `há ${dias} dias`
}

function situacaoDoContato(dia: string | null, hoje: string): SituacaoDoContato | null {
  if (!dia) return null
  if (dia < hoje) return 'atrasado'
  if (dia === hoje) return 'hoje'
  return 'marcado'
}

const maisNovaPrimeiro = (a: AnotacaoDoBanco, b: AnotacaoDoBanco) =>
  b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)

/** Em teste = 'trial' e ligada; o resto (assinou, atraso, suspensa, cancelada, desligada) saiu. */
export const estaEmTeste = (r: { situacao: string | null; ativa: boolean }) => r.situacao === 'trial' && r.ativa

/**
 * `redes`: as que estão em teste. `saidas`: as que saíram do teste (o banco
 * manda só as dos últimos 30 dias — o Heitor, 02/12, sim a acompanhar quem
 * acabou de sair). O resumo do topo é das redes em teste; o "contato para
 * hoje" conta as duas listas, porque é a lista de quem ligar.
 */
export function acompanharTestes(
  redes: RedeEmTesteDoBanco[], anotacoes: AnotacaoDoBanco[], agora: Date,
): { redes: RedeEmTeste[]; saidas: RedeEmTeste[]; resumo: ResumoDosTestes } {
  const hoje = diaNoFuso(agora)
  const porRede = new Map<string, AnotacaoDoBanco[]>()
  for (const a of anotacoes) porRede.set(a.tenant_id, [...(porRede.get(a.tenant_id) ?? []), a])

  const lista = redes.map((r): RedeEmTeste => {
    const entrada = diaNoFuso(r.entrou_em)
    const diaDoTeste = diasEntreDias(entrada, hoje) + 1
    const duracaoDoTeste = r.fim_do_teste ? diasEntreDias(entrada, diaNoFuso(r.fim_do_teste)) + 1 : null
    const faltam = diasDoTeste(r.fim_do_teste, agora)
    const doTeste = (porRede.get(r.id) ?? []).sort(maisNovaPrimeiro)
    const proximoContato = doTeste[0]?.proximo_contato ?? null
    return {
      id: r.id, nome: r.nome, email: r.email, telefone: r.telefone,
      responsavel: {
        nome: r.responsavel_nome, email: r.responsavel_email, telefone: r.responsavel_telefone,
        emailConfirmado: r.email_confirmado,
      },
      entrouEm: r.entrou_em, fimDoTeste: r.fim_do_teste,
      diaDoTeste, duracaoDoTeste, faltam,
      textoDoDia: duracaoDoTeste === null ? `Dia ${diaDoTeste}` : `Dia ${diaDoTeste} de ${duracaoDoTeste}`,
      textoDoFim: faltam !== null ? textoDoFimDoTeste(faltam) : r.fim_do_teste ? 'terminou' : 'sem prazo',
      ultimoAcesso: r.ultimo_acesso, textoDoUltimoAcesso: textoDoUltimoAcesso(r.ultimo_acesso, agora),
      unidades: r.unidades, membros: r.membros, clientes: r.clientes, agendamentos: r.agendamentos,
      anotacoes: doTeste, proximoContato, contato: situacaoDoContato(proximoContato, hoje),
      situacao: r.situacao, ativa: r.ativa, pagouEm: r.pagou_em,
      etapa: etapaDaRede(fatosDoCadastro(r), agora),
      origem: textoDaOrigem(r.origem ? { ...SEM_ORIGEM, ...r.origem } : null),
    }
  })

  // Primeiro quem é para contatar hoje (o mais atrasado antes); depois, em
  // teste, o que termina antes (sem prazo por último); das que saíram, a que
  // saiu mais recentemente (o fim do teste mais novo).
  const paraHoje = (r: RedeEmTeste) => r.contato === 'atrasado' || r.contato === 'hoje'
  const contatoPrimeiro = (a: RedeEmTeste, b: RedeEmTeste) => {
    if (paraHoje(a) !== paraHoje(b)) return paraHoje(a) ? -1 : 1
    if (paraHoje(a) && paraHoje(b) && a.proximoContato !== b.proximoContato) {
      return a.proximoContato! < b.proximoContato! ? -1 : 1
    }
    return 0
  }
  const emTeste = lista.filter(estaEmTeste).sort((a, b) => {
    const c = contatoPrimeiro(a, b)
    if (c) return c
    const fa = a.faltam ?? Number.POSITIVE_INFINITY
    const fb = b.faltam ?? Number.POSITIVE_INFINITY
    if (fa !== fb) return fa - fb
    return a.nome.localeCompare(b.nome, 'pt-BR')
  })
  const fim = (r: RedeEmTeste) => (r.fimDoTeste ? Date.parse(r.fimDoTeste) : Number.NEGATIVE_INFINITY)
  const saidas = lista.filter(r => !estaEmTeste(r)).sort((a, b) =>
    contatoPrimeiro(a, b) || fim(b) - fim(a) || a.nome.localeCompare(b.nome, 'pt-BR'))

  return {
    redes: emTeste,
    saidas,
    resumo: {
      emTeste: emTeste.length,
      terminamEm7Dias: emTeste.filter(r => r.faltam !== null && r.faltam <= 7).length,
      nuncaAcessaram: emTeste.filter(r => !r.ultimoAcesso).length,
      contatoParaHoje: lista.filter(paraHoje).length,
    },
  }
}

export const MAXIMO_DA_ANOTACAO = 2000

export type AnotacaoValidada =
  | { ok: true; nota: string; proximoContato: string | null }
  | { ok: false; error: string }

/** A anotação que chega do formulário: a nota obrigatória, a data opcional. */
export function validarAnotacao(nota: unknown, proximoContato: unknown): AnotacaoValidada {
  const texto = typeof nota === 'string' ? nota.trim() : ''
  if (!texto) return { ok: false, error: 'Escreva a anotação.' }
  if (texto.length > MAXIMO_DA_ANOTACAO) return { ok: false, error: `A anotação passa de ${MAXIMO_DA_ANOTACAO} caracteres.` }
  const dia = typeof proximoContato === 'string' ? proximoContato.trim() : ''
  if (!dia) return { ok: true, nota: texto, proximoContato: null }
  const instante = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? new Date(`${dia}T12:00:00Z`) : null
  const valida = !!instante && !Number.isNaN(instante.getTime()) && instante.toISOString().slice(0, 10) === dia
  if (!valida) return { ok: false, error: 'A data do próximo contato não existe.' }
  return { ok: true, nota: texto, proximoContato: dia }
}
