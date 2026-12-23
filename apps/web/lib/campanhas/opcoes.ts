import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { getNumerosDaRede } from '@/lib/whatsapp/factory'
import { urlDaMidia } from '@/lib/inbox/media'
import { extrairVariaveis } from '@/lib/templates/core'
import type { ConfigDoWhatsapp } from './tipos'

export interface NumeroParaEscolher { id: string; nome: string; oficial: boolean; padrao: boolean }
export interface TemplateParaEscolher {
  id: string; nome: string; texto: string; variaveis: string[]; categoria: string
  temImagem: boolean; imagemUrl: string | null
  /** Os números oficiais por onde ele sai como template. */
  numeros: string[]
}
/** O que o formulário da campanha oferece no WhatsApp. */
export interface OpcoesDoWhatsapp {
  numeros: NumeroParaEscolher[]; templates: TemplateParaEscolher[]
  /** As imagens que a campanha já tem, com o link temporário. */
  imagens: Record<string, string>
}

export async function opcoesDoWhatsapp(tenantId: string, config?: ConfigDoWhatsapp | null): Promise<OpcoesDoWhatsapp> {
  const m = config?.mensagem
  const guardadas = (m?.tipo === 'texto' ? [m.imagem, m.foraDaJanela?.imagem] : [m?.modelo.imagem]).filter((i): i is string => !!i)
  const [numeros, linhas, urls] = await Promise.all([
    getNumerosDaRede(tenantId),
    lerTodas<{ id: string; name: string; category: string; status: string; waba_id: string | null; nao_suportado: string | null
      header_text: string | null; body_text: string; footer_text: string | null; header_formato: string; header_imagem_path: string | null }>((de, ate) =>
      createAdminClient().from('message_templates')
        .select('id, name, category, status, waba_id, nao_suportado, header_text, body_text, footer_text, header_formato, header_imagem_path')
        .eq('tenant_id', tenantId).order('name').order('id').range(de, ate), 'listar os templates'),
    Promise.all(guardadas.map(async p => [p, await urlDaMidia(p)] as const)),
  ])
  const ativos = numeros.filter(n => n.isActive)
  return {
    numeros: ativos.map(n => ({ id: n.id, nome: n.label, oficial: n.provider === 'official', padrao: n.isDefault })),
    templates: await Promise.all(linhas.map(async t => ({
      id: t.id, nome: t.name, categoria: t.category,
      texto: [t.header_text, t.body_text, t.footer_text].filter(Boolean).join('\n\n'),
      variaveis: extrairVariaveis(t.header_text, t.body_text),
      temImagem: t.header_formato === 'IMAGE',
      imagemUrl: t.header_imagem_path ? await urlDaMidia(t.header_imagem_path) : null,
      numeros: t.status === 'APPROVED' && !t.nao_suportado ? ativos.filter(n => n.provider === 'official' && n.wabaId === t.waba_id).map(n => n.id) : [],
    }))),
    imagens: Object.fromEntries(urls.filter((u): u is readonly [string, string] => !!u[1])),
  }
}

/** A categoria do template, para o preço da Meta. */
export async function categoriaDe(tenantId: string, templateId: string): Promise<string | null> {
  const t = await ler(createAdminClient().from('message_templates').select('category').eq('id', templateId).eq('tenant_id', tenantId).maybeSingle(), 'ler a categoria do template')
  return (t as { category: string } | null)?.category ?? null
}
