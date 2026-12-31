import { textoDoFimDoTeste, diasDoTeste } from '@estetica-os/nucleo/lib/redes/dias-do-teste'
import {
  listaDeTrabalho, type ContatoCombinado, type FaturaDaRede, type RedeDaLista, type TipoDoMotivo, type WhatsappParado,
} from '@/lib/redes/lista-de-trabalho'
import { textoDoUltimoAcesso } from '@/lib/redes/em-teste'

/**
 * "Precisam de atenção" agrupada por motivo (o Heitor, 31/12/2026: "ta estranho uma
 * lista grande"). Os motivos de cada rede vêm de `listaDeTrabalho`; a rede com dois
 * está nos dois grupos.
 */
export interface ChamadoAberto { id: string; numero: number; tenant_id: string; last_message_at: string }
export interface EntradaDaAtencao {
  redes: RedeDaLista[]; contatos: ContatoCombinado[]; parados: WhatsappParado[]
  faturas: FaturaDaRede[]; chamados: ChamadoAberto[]; agora: Date
}
export type ChaveDoGrupo = TipoDoMotivo | 'chamado'
/** `rede`: a que a linha abre. `id`: o da rede; no grupo dos chamados, o do chamado. */
export interface LinhaDoGrupo { id: string; rede: string; nome: string; texto: string }
export interface GrupoDeAtencao { chave: ChaveDoGrupo; titulo: string; nota: string | null; linhas: LinhaDoGrupo[] }

/** Na ordem da tela. `sempre`: aparece também zerado. */
const GRUPOS: { chave: ChaveDoGrupo; um: string; varios: string; sempre: boolean }[] = [
  { chave: 'contato', um: 'contato para hoje', varios: 'contatos para hoje', sempre: true },
  { chave: 'teste-acabando', um: 'teste acabando', varios: 'testes acabando', sempre: true },
  { chave: 'teste-acabou', um: 'teste acabou sem assinar', varios: 'testes acabaram sem assinar', sempre: true },
  { chave: 'fatura', um: 'rede com fatura vencida', varios: 'redes com fatura vencida', sempre: true },
  { chave: 'chamado', um: 'chamado esperando resposta', varios: 'chamados esperando resposta', sempre: true },
  { chave: 'atraso', um: 'em atraso ou suspensa', varios: 'em atraso ou suspensas', sempre: false },
  { chave: 'whatsapp', um: 'com o WhatsApp parado', varios: 'com o WhatsApp parado', sempre: false },
  { chave: 'desligada', um: 'desligada à mão', varios: 'desligadas à mão', sempre: false },
]

export function gruposDeAtencao({ redes, contatos, parados, faturas, chamados, agora }: EntradaDaAtencao): GrupoDeAtencao[] {
  const daRede = new Map(redes.map(r => [r.id, r]))
  const motivos = listaDeTrabalho(redes, contatos, agora, parados, faturas)
    .flatMap(l => l.motivos.map(m => ({ id: l.id, nome: l.nome, ...m })))

  const linhasDe = (chave: ChaveDoGrupo): LinhaDoGrupo[] => {
    if (chave === 'chamado') {
      return chamados.filter(c => daRede.has(c.tenant_id))
        .sort((a, b) => a.last_message_at.localeCompare(b.last_message_at))
        .map(c => ({ id: c.id, rede: c.tenant_id, nome: daRede.get(c.tenant_id)!.name, texto: `Chamado nº ${c.numero}, ${textoDoUltimoAcesso(c.last_message_at, agora)}` }))
    }
    return motivos.filter(m => m.tipo === chave)
      .sort((a, b) => a.dia.localeCompare(b.dia) || a.nome.localeCompare(b.nome, 'pt-BR'))
      .map(({ id, nome, texto }) => ({ id, rede: id, nome, texto }))
  }

  const notaDe = (chave: ChaveDoGrupo, linhas: LinhaDoGrupo[]): string | null => {
    if (!linhas.length) return null
    const suspensas = linhas.filter(l => daRede.get(l.id)?.plan_status === 'suspended').length
    if (chave === 'teste-acabando') {
      const faltam = diasDoTeste(daRede.get(linhas[0]!.id)!.trial_ends_at, agora)
      return faltam === null ? null : `o primeiro ${textoDoFimDoTeste(faltam)}`
    }
    if (chave === 'teste-acabou') return linhas.length > suspensas ? `${linhas.length - suspensas} ainda com acesso` : null
    if (chave === 'fatura') return suspensas ? `${suspensas} ${suspensas === 1 ? 'suspensa' : 'suspensas'}` : null
    return null
  }

  const todos = GRUPOS.map(g => {
    const linhas = linhasDe(g.chave)
    return { sempre: g.sempre, chave: g.chave, titulo: linhas.length === 1 ? g.um : g.varios, nota: notaDe(g.chave, linhas), linhas }
  })
  return [...todos.filter(g => g.linhas.length), ...todos.filter(g => !g.linhas.length && g.sempre)]
    .map(({ chave, titulo, nota, linhas }) => ({ chave, titulo, nota, linhas }))
}
