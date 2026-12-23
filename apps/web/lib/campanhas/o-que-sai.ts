import { textoDoEnvio } from '@/lib/templates/core'
import { aplicarNome } from '@/lib/campanhas/nome'
import type { MensagemDaCampanha, ModeloDaCampanha } from './tipos'

export interface TemplateDaCampanha { id: string; header_text: string | null; body_text: string; footer_text: string | null; header_imagem_path?: string | null }

export type OQueSai =
  | { tipo: 'texto'; texto: string; imagem: string | null }
  | { tipo: 'modelo'; templateId: string; valores: Record<string, string>; imagem: string | null }
  | { tipo: 'nada'; motivo: 'fora_da_janela' }

/**
 * O que sai para UMA cliente, na vez dela (o Heitor, 23/12: "permitir escolher
 * texto livre se estiver dentro da janela, ou, template salvo"). Puro.
 *
 * Na oficial, o texto livre só vale com a janela aberta; fora dela, o template
 * que a rede escolheu, ou nada. No WhatsApp Web o template sai como texto.
 */
export function oQueSai(
  m: MensagemDaCampanha, d: { oficial: boolean; janelaAberta: boolean; nome: string; template: TemplateDaCampanha | null },
): OQueSai {
  const modelo = (x: ModeloDaCampanha): OQueSai => {
    const valores = Object.fromEntries(Object.entries(x.valores).map(([k, v]) => [k, aplicarNome(v, d.nome)]))
    const imagem = x.imagem ?? d.template?.header_imagem_path ?? null
    if (d.oficial) return { tipo: 'modelo', templateId: x.templateId, valores, imagem }
    return { tipo: 'texto', texto: d.template ? textoDoEnvio(d.template, valores) : '', imagem }
  }
  if (m.tipo === 'modelo') return modelo(m.modelo)
  if (d.oficial && !d.janelaAberta) return m.foraDaJanela ? modelo(m.foraDaJanela) : { tipo: 'nada', motivo: 'fora_da_janela' }
  return { tipo: 'texto', texto: aplicarNome(m.texto, d.nome), imagem: m.imagem }
}
