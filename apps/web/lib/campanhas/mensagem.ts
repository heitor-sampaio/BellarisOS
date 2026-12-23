import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { estadoDaJanela } from '@/lib/channels/window'
import { baixarDoBucket } from '@/lib/inbox/media'
import { enviarMidiaNaConversa, enviarModeloNaConversa, enviarNaConversa, type ResultadoDoEnvio } from '@/lib/inbox/enviar'
import { conversaDoTelefone, conversaNoNumero, telefoneDoWhatsapp } from '@/lib/automacoes/abrir-pelo-padrao'
import type { NumeroDeWhatsApp } from '@/lib/whatsapp/types'
import { codigoDaFalha, efeitoDaFalha, SEM_WHATSAPP, type EfeitoDaFalha } from './falhas'
import { oQueSai, type TemplateDaCampanha } from './o-que-sai'
import type { ConfigDoWhatsapp, MotivoDePular } from './tipos'

export interface EnvioParaCliente {
  tenantId:       string
  clientId:       string
  nome:           string
  telefone:       string | null
  destinatarioId: string
  numero:         NumeroDeWhatsApp
  config:         ConfigDoWhatsapp
  /** O nome da campanha: assina a mensagem no inbox. */
  campanha:       string
}

export type ResultadoNaCliente =
  | { situacao: 'ENVIADA'; conversaId: string }
  | { situacao: 'PULADA'; motivo: MotivoDePular }
  | { situacao: 'FALHOU' | 'INCERTA'; efeito: EfeitoDaFalha; texto: string; codigo: number | null; conversaId: string | null; recusada?: true }

/** A mensagem da campanha para UMA cliente, pela conversa dela naquele número. */
export async function mandarParaACliente(d: EnvioParaCliente): Promise<ResultadoNaCliente> {
  const telefone = telefoneDoWhatsapp(d.telefone)
  if (!telefone) return { situacao: 'PULADA', motivo: 'sem_telefone' }
  const oficial = d.numero.provider === 'official'

  // A janela se confere ANTES de abrir a conversa: quem não vai receber nada
  // não ganha conversa vazia no inbox.
  const atual = await conversaDoTelefone(d.tenantId, d.clientId, d.numero.id, telefone, { peloCelular: true })
  if (atual && 'outraFicha' in atual) return { situacao: 'PULADA', motivo: 'outra_ficha' }
  const janelaAberta = estadoDaJanela('whatsapp', atual?.ultimoInbound ?? null, d.numero.provider).aberta

  const m = d.config.mensagem
  const modelo = m.tipo === 'modelo' ? m.modelo : m.foraDaJanela
  const template = modelo ? await templateDaRede(d.tenantId, modelo.templateId) : null
  const sai = oQueSai(m, { oficial, janelaAberta, nome: d.nome, template })
  if (sai.tipo === 'nada') return { situacao: 'PULADA', motivo: sai.motivo }
  if (m.tipo === 'modelo' && !template) return daCampanha('O template da campanha não existe mais.')

  const aberta = await conversaNoNumero(d.tenantId, d.clientId, { id: d.numero.id, label: d.numero.label, provider: d.numero.provider, wabaId: d.numero.wabaId }, { campanha: true })
  if ('motivo' in aberta) return { situacao: 'PULADA', motivo: aberta.outraFicha ? 'outra_ficha' : 'sem_telefone' }

  const remetente = { id: null, nome: `Campanha · ${d.campanha}` }
  const campanha = { destinatarioId: d.destinatarioId }
  let r: ResultadoDoEnvio
  if (sai.tipo === 'modelo') {
    r = await enviarModeloNaConversa(d.tenantId, aberta.conversaId, sai.templateId, sai.valores, remetente, { userId: null, campanha, imagem: sai.imagem })
  } else if (sai.imagem) {
    const arquivo = await baixarDoBucket(sai.imagem)
    if (!arquivo) return daCampanha('A imagem da campanha não está mais disponível.')
    r = await enviarMidiaNaConversa(d.tenantId, aberta.conversaId, { ...arquivo, path: sai.imagem, legenda: sai.texto }, remetente, { userId: null, campanha })
  } else {
    r = await enviarNaConversa(d.tenantId, aberta.conversaId, sai.texto, remetente, { campanha })
  }

  if (r.ok) return { situacao: 'ENVIADA', conversaId: aberta.conversaId }
  // Recusada antes de tentar (o template deixou de ser aprovado, o canal saiu):
  // seria igual para todas.
  if (!r.falha) return { ...daCampanha(r.error ?? 'Não foi possível enviar.'), conversaId: aberta.conversaId, recusada: true }
  const codigo = codigoDaFalha(r.falha.codigo, r.falha.bruto)
  return {
    situacao: r.falha.incerta ? 'INCERTA' : 'FALHOU',
    efeito: r.falha.incerta ? 'cliente' : efeitoDaFalha(r.falha.codigo, r.falha.bruto, oficial),
    texto: codigo === SEM_WHATSAPP ? 'O número não tem WhatsApp.' : r.falha.texto, codigo, conversaId: aberta.conversaId,
  }
}

const daCampanha = (texto: string) => ({ situacao: 'FALHOU' as const, efeito: 'pausar' as const, texto, codigo: null, conversaId: null })

async function templateDaRede(tenantId: string, id: string): Promise<TemplateDaCampanha | null> {
  return await ler(createAdminClient().from('message_templates').select('id, header_text, body_text, footer_text, header_imagem_path')
    .eq('id', id).eq('tenant_id', tenantId).maybeSingle(), 'buscar o template da campanha') as TemplateDaCampanha | null
}
