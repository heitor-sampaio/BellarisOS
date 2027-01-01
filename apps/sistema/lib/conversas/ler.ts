import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { contar, ler } from '@estetica-os/nucleo/lib/db'
import { maskPhone } from '@estetica-os/utils'
import { rotuloDaRede } from '@estetica-os/nucleo/lib/redes/situacao'
import { textoDoUltimoAcesso } from '@/lib/redes/em-teste'
import { emDias, hora, horaDaLista, resumoDaUltima, situacaoNaTela, type Situacao } from './texto'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ehUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

export interface ConversaDaLista { id: string; titulo: string; rede: string | null; resumo: string; quando: string; naoLidas: number }
export interface MensagemDaTela {
  id: string; saiu: boolean; texto: string; tipo: string; arquivo: string | null; temArquivo: boolean
  hora: string; situacao: Situacao; erro: string | null; autor: string | null; citada: string | null
}
export interface RedeDaConversa { id: string; nome: string; situacao: string; fimDoTeste: string | null; ultimoAcesso: string; responsavel: string | null }
export interface ConversaAberta {
  id: string; titulo: string; telefone: string | null; naoLidas: number; rede: RedeDaConversa | null
  dias: { titulo: string; mensagens: MensagemDaTela[] }[]; temAnteriores: boolean
}

/** O telefone de quem escreveu: o brasileiro com a máscara, o de fora com o "+". */
export const telefoneDaTela = (t: string) => t.startsWith('55') && (t.length === 12 || t.length === 13) ? maskPhone(t) : `+${t}`
const tituloDe = (c: { nome: string | null; telefone: string | null }) => c.nome ?? (c.telefone ? telefoneDaTela(c.telefone) : 'Sem nome')

export async function conversasNaoLidas(): Promise<number> {
  return contar(createAdminClient().from('platform_chat_conversas').select('id', { count: 'exact', head: true }).gt('nao_lidas', 0), 'contar as conversas não lidas')
}

export async function listarConversas(busca: string, limite: number, aberta: string | null): Promise<{ conversas: ConversaDaLista[]; temMais: boolean }> {
  const agora = new Date()
  const linhas = await ler(createAdminClient().rpc('chat_lista', { p_busca: busca, p_limite: limite + 1, p_aberta: aberta }), 'listar as conversas') as unknown as {
    id: string; nome: string | null; telefone: string | null; rede: string | null; nao_lidas: number
    ultima_em: string | null; ultima_texto: string | null; ultima_tipo: string | null; ultima_saiu: boolean | null
  }[]
  return {
    temMais: linhas.length > limite,
    conversas: linhas.slice(0, limite).map(c => ({
      id: c.id, titulo: tituloDe(c), rede: c.rede, naoLidas: c.nao_lidas,
      resumo: resumoDaUltima({ texto: c.ultima_texto, tipo: c.ultima_tipo, saiu: c.ultima_saiu }),
      quando: c.ultima_em ? horaDaLista(c.ultima_em, agora) : '',
    })),
  }
}

export interface RedeDoBanco {
  id: string; nome: string; ativa: boolean; situacao: string | null; fim_do_teste: string | null; telefone: string | null
  responsavel_nome: string | null; responsavel_telefone: string | null; ultimo_acesso: string | null
}
export async function lerRede(id: string): Promise<RedeDoBanco | null> {
  return ler(createAdminClient().rpc('chat_rede', { p_tenant: id }).maybeSingle<RedeDoBanco>(), 'ler a rede da conversa')
}

function redeDaTela(r: RedeDoBanco, agora: Date): RedeDaConversa {
  const dias = r.fim_do_teste ? Math.ceil((new Date(r.fim_do_teste).getTime() - agora.getTime()) / 86_400_000) : null
  return {
    id: r.id, nome: r.nome, situacao: rotuloDaRede({ ativa: r.ativa, planStatus: r.situacao }), responsavel: r.responsavel_nome,
    fimDoTeste: r.situacao !== 'trial' || dias === null ? null : dias <= 0 ? 'terminou' : dias === 1 ? 'falta 1 dia' : `faltam ${dias} dias`,
    ultimoAcesso: textoDoUltimoAcesso(r.ultimo_acesso, agora),
  }
}

export async function lerConversa(pedida: string, limite: number): Promise<ConversaAberta | null> {
  const admin = createAdminClient()
  const buscar = () => admin.from('platform_chat_conversas').select('id, nome, telefone, nao_lidas, tenant_id')
  type Linha = { id: string; nome: string | null; telefone: string | null; nao_lidas: number; tenant_id: string | null }
  // A que foi unida a outra abre a que ficou: o endereço antigo continua valendo.
  const c = await ler(buscar().eq('id', pedida).maybeSingle<Linha>(), 'ler a conversa')
    ?? await ler(buscar().contains('absorvidas', [pedida]).limit(1).maybeSingle<Linha>(), 'ler a conversa unida')
  if (!c) return null
  const id = c.id
  const [linhas, rede] = await Promise.all([
    ler(admin.from('platform_chat_mensagens')
      .select('id, saiu, texto, tipo, midia_path, midia_nome, situacao, erro, externo_id, responde_a, staff_nome, em')
      .eq('conversa_id', id).order('em', { ascending: false }).order('id', { ascending: false }).limit(limite + 1), 'ler as mensagens') as unknown as Promise<{
        id: string; saiu: boolean; texto: string; tipo: string; midia_path: string | null; midia_nome: string | null
        situacao: Situacao; erro: string | null; externo_id: string | null; responde_a: string | null; staff_nome: string | null; em: string
      }[]>,
    c.tenant_id ? lerRede(c.tenant_id) : null,
  ])
  const agora = new Date()
  const visiveis = linhas.slice(0, limite).reverse()
  const pelaExterna = new Map(visiveis.map(m => [m.externo_id, m]))
  const dias = emDias(visiveis, agora).map(d => ({
    titulo: d.titulo,
    mensagens: d.mensagens.map((m): MensagemDaTela => {
      const citada = m.responde_a ? pelaExterna.get(m.responde_a) : undefined
      const situacao = situacaoNaTela(m.situacao, m.em, agora)
      return {
        id: m.id, saiu: m.saiu, texto: m.texto, tipo: m.tipo, arquivo: m.midia_nome, temArquivo: !!m.midia_path, hora: hora(m.em),
        situacao, erro: situacao === 'falhou' ? m.erro ?? 'A mensagem não foi entregue.' : null, autor: m.staff_nome,
        citada: citada ? resumoDaUltima({ texto: citada.texto, tipo: citada.tipo, saiu: citada.saiu }) : null,
      }
    }),
  }))
  return {
    id, titulo: tituloDe(c), telefone: c.telefone && telefoneDaTela(c.telefone), naoLidas: c.nao_lidas,
    rede: rede && redeDaTela(rede, agora), dias, temAnteriores: linhas.length > limite,
  }
}
