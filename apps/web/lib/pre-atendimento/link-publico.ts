import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { hashDoToken, tokenValido, soDigitos, dataIso } from '@/lib/documentos/link'
import { ipEAparelho } from '@/lib/documentos/assinar'
import {
  paraAnamneseGeral, respostasDaFicha, oQueFaltaNaFicha, anamneseRespondida,
  type FichaDePreAtendimento, type RespostaDaAnamnese,
} from '@/lib/anamnese-geral'
import { gravarAnamneseGeral, preAtendimentoPendente, preAtendimentoDoLink, expirarAFichaDaCliente } from './ficha'
import { modoDaFichaPeloLink, modoDoPendentePelaFichaAtual } from './modo-da-ficha'

/**
 * O link do pré-atendimento, do lado de quem o ABRE — sem sessão (2026-10-20).
 *
 * O molde é o link de assinatura (`lib/documentos/link-publico.ts`): a
 * identidade (CPF, ou nascimento) é conferida pelo banco em
 * `pre_atendimento_link_abrir`, com o link travado — é lá que as tentativas
 * contam. Responder confere TUDO de novo: a rota de responder é tão pública
 * quanto a de abrir, e não pode confiar que quem chega nela passou pela outra.
 */

/**
 * `conferir` (A52 da 7ª simulação, 2026-11-05): a equipe preencheu a ficha na
 * clínica, o link ainda vale, e a cliente a CONFERE (e completa o que faltou)
 * em vez de ler "Ficha já respondida". A que ela mesma respondeu segue `usado`.
 */
export type EstadoDoLinkDaFicha = 'valido' | 'conferir' | 'invalido' | 'usado' | 'revogado' | 'vencido' | 'indisponivel'

export const MENSAGEM_DO_LINK_DA_FICHA: Record<Exclude<EstadoDoLinkDaFicha, 'valido' | 'conferir'>, string> = {
  invalido:     'Este link não existe. Confira se ele foi copiado inteiro, ou peça um novo à equipe.',
  usado:        'Tudo certo: a sua ficha já chegou à equipe.',
  revogado:     'Este link não vale mais. Peça um novo à equipe.',
  vencido:      'Este link venceu. Peça um novo à equipe.',
  indisponivel: 'Esta ficha não está mais esperando resposta. Fale com a equipe.',
}

/** A frase do estado com o remetente que a página mostra (CA1), como `mensagemDoEstado` do link de assinatura. */
export function mensagemDoLinkDaFicha(estado: Exclude<EstadoDoLinkDaFicha, 'valido' | 'conferir'>, remetente: string | null): string {
  const m = MENSAGEM_DO_LINK_DA_FICHA[estado]
  return remetente ? m.replace('Fale com a equipe.', `Fale com ${remetente}.`) : m
}

export interface EspiadaDaFicha {
  estado:  EstadoDoLinkDaFicha
  remetente: string | null
  /** O telefone da unidade (para quem precisa corrigir a ficha), se houver. */
  telefone: string | null
  pede:    'CPF' | 'NASCIMENTO'
}

/** O que a página mostra antes da identidade: a clínica, e o que vai pedir. */
export async function espiarLinkDaFicha(token: string): Promise<EspiadaDaFicha> {
  if (!tokenValido(token)) return { estado: 'invalido', remetente: null, telefone: null, pede: 'CPF' }
  const admin = createAdminClient()
  const r = await ler(admin.rpc('pre_atendimento_link_espiar', { p_token_hash: hashDoToken(token) }), 'abrir o link da ficha') as
    { estado: EstadoDoLinkDaFicha; conferir?: boolean; clinica?: string | null; telefone?: string | null; pede?: 'CPF' | 'NASCIMENTO' }
  // O banco diz 'usado' com `conferir` (a função serve também ao código de antes do A52).
  return { estado: r.conferir ? 'conferir' : r.estado, remetente: r.clinica ?? null, telefone: r.telefone ?? null, pede: r.pede ?? 'CPF' }
}

export interface IdentidadeDaFicha { token: unknown; cpf?: unknown; nascimento?: unknown }

type Conferida =
  | { ok: true; pre: string; tenant: string; cliente: string; link: string; conferir: boolean }
  | { ok: false; erro: string; status: number }

const ERRO: Record<string, string> = {
  ...MENSAGEM_DO_LINK_DA_FICHA,
  limite:         'Muitas tentativas a partir desta conexão. Tente de novo em uma hora.',
  sem_identidade: 'Não foi possível conferir a sua identidade por este link. Fale com a equipe.',
}
const STATUS: Record<string, number> = { invalido: 404, usado: 410, revogado: 410, vencido: 410, indisponivel: 410, limite: 429 }

async function conferir(input: IdentidadeDaFicha): Promise<Conferida> {
  if (!tokenValido(input.token)) return { ok: false, erro: ERRO.invalido!, status: 404 }
  const cpf = soDigitos(input.cpf)
  const nascimento = dataIso(input.nascimento)
  if (!cpf && !nascimento) return { ok: false, erro: 'Informe o dado pedido para continuar.', status: 400 }
  const { ip } = await ipEAparelho()
  const admin = createAdminClient()
  const r = await gravar(admin.rpc('pre_atendimento_link_abrir', {
    p_token_hash: hashDoToken(input.token), p_cpf: cpf, p_nascimento: nascimento, p_ip: ip,
  }), 'conferir a identidade') as { ok?: true; erro?: string; restantes?: number; pre?: string; tenant?: string; cliente?: string; link?: string; conferir?: boolean }
  if (r.ok) return { ok: true, pre: r.pre!, tenant: r.tenant!, cliente: r.cliente!, link: r.link!, conferir: !!r.conferir }
  if (r.erro === 'identidade') {
    const n = r.restantes ?? 0
    return { ok: false, erro: `Os dados não conferem com o cadastro. ${n === 1 ? 'Resta 1 tentativa' : `Restam ${n} tentativas`} antes de o link ser bloqueado.`, status: 403 }
  }
  return { ok: false, erro: ERRO[r.erro ?? 'invalido'] ?? ERRO.invalido!, status: STATUS[r.erro ?? 'invalido'] ?? 403 }
}

export interface FichaPeloLink {
  /** CONFERIR: a ficha que a EQUIPE preencheu (A52) — as respostas dela, para confirmar ou corrigir. */
  modo: 'COMPLETO' | 'CONFIRMAR' | 'CONFERIR'
  ficha: FichaDePreAtendimento
  respostasAnteriores: Record<string, RespostaDaAnamnese>
}

/**
 * O pendente conferido — e a anamnese de agora, para o "nada mudou". Na ficha
 * que a equipe já respondeu (A52), o pré-atendimento DO LINK. As perguntas
 * são as da ficha atual da rede (D6 da 54ª, `fichaDoPendente`).
 */
async function pendenteConferido(c: Extract<Conferida, { ok: true }>) {
  const admin = createAdminClient()
  const pendente = c.conferir ? await preAtendimentoDoLink(admin, c.pre, c.cliente) : await preAtendimentoPendente(admin, c.cliente)
  if (!pendente || pendente.id !== c.pre) return null
  const registro = await ler(admin.from('medical_records').select('general_anamnesis')
    .eq('client_id', c.cliente).maybeSingle(), 'buscar a ficha de saúde')
  const atual = paraAnamneseGeral(registro?.general_anamnesis ?? null, pendente.ficha)
  // D7 da 35ª: a obrigatória que a rede acrescentou depois da resposta pede a ficha inteira.
  return { pendente: { ...pendente, modo: modoDoPendentePelaFichaAtual(pendente.modo, pendente.ficha.rows, atual) }, atual }
}

/** Confere a identidade e devolve a ficha para responder. */
export async function abrirFichaPorLink(input: IdentidadeDaFicha): Promise<{ erro?: string; status?: number; ficha?: FichaPeloLink }> {
  const c = await conferir(input)
  if (!c.ok) return { erro: c.erro, status: c.status }
  const p = await pendenteConferido(c)
  if (!p) return { erro: ERRO.indisponivel, status: 410 }
  return {
    ficha: {
      // A ficha da equipe se confere, também pelo link novo (D16 da 33ª, FI-13).
      modo: modoDaFichaPeloLink({ conferir: c.conferir, modoDoPendente: p.pendente.modo, atual: p.atual }),
      ficha: p.pendente.ficha,
      respostasAnteriores: p.atual?.respostas ?? {},
    },
  }
}

/**
 * Responde pelo link: confere de novo e grava pelo núcleo de sempre
 * (`gravarAnamneseGeral`, que fecha o pendente — e o link morre com ele).
 * `nadaMudou` regrava as respostas de agora, como no app.
 */
export async function responderPorLink(input: IdentidadeDaFicha & { respostas?: unknown; nadaMudou?: unknown }): Promise<{ erro?: string; status?: number }> {
  const c = await conferir(input)
  if (!c.ok) return { erro: c.erro, status: c.status }
  const p = await pendenteConferido(c)
  if (!p) return { erro: ERRO.indisponivel, status: 410 }
  const nadaMudou = input.nadaMudou === true
  if (nadaMudou && !anamneseRespondida(p.atual)) return { erro: 'Não há respostas anteriores para confirmar. Responda a ficha.', status: 400 }
  // Vazia, ou com obrigatória em branco, não passa (D2 da simulação de
  // 2026-10-28) — a mesma conta do app.
  const respostas = nadaMudou ? p.atual!.respostas : input.respostas
  const falta = oQueFaltaNaFicha(p.pendente.ficha.rows, respostasDaFicha(p.pendente.ficha.rows, respostas))
  if (falta) return { erro: nadaMudou ? `${falta} Atualize as respostas.` : falta, status: 400 }
  const admin = createAdminClient()
  await gravarAnamneseGeral(admin, {
    tenantId: p.pendente.tenantId, clientId: c.cliente, origem: 'CLIENTE_LINK', porUsuario: null,
    ficha: p.pendente.ficha, preAtendimentoId: p.pendente.id,
    respostas,
  })
  // A ficha que a equipe preencheu (A52): o pré-atendimento do link passa a ser
  // o da cliente (ela conferiu ou corrigiu) — o pendente já estava fechado.
  if (c.conferir) {
    const agora = new Date().toISOString()
    await gravar(admin.from('pre_atendimentos').update({
      respostas: respostasDaFicha(p.pendente.ficha.rows, respostas), respondido_em: agora,
      origem: 'CLIENTE_LINK', respondido_por: null, updated_at: agora,
    }).eq('id', c.pre).eq('client_id', c.cliente).eq('status', 'RESPONDIDO'), 'registrar a conferência da ficha')
  }
  await gravar(admin.from('pre_atendimento_links').update({ used_at: new Date().toISOString() }).eq('id', c.link), 'fechar o link da ficha')
  // D6 da 29ª: a equipe vê na hora o que a cliente respondeu pelo link.
  expirarAFichaDaCliente(c.cliente)
  return {}
}
