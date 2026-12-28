import { TOTAL_DE_EMAILS } from '../redes/emails-do-teste'
import { modeloOriginal, type ModeloDoEmail } from './conteudo'
import { doGrupo, NOMES, TRECHOS } from './marcacoes'

export { MARCACOES, preencher } from './marcacoes'

/**
 * A edição dos e-mails do teste, na aba E-mails do Sistema. O original mora no
 * código; o banco guarda só o que foi editado (`platform_emails_textos`), com o
 * assunto e o HTML inteiro.
 */
export const BUCKET_DOS_EMAILS = 'emails-do-teste'
export const enderecoDasImagens = (supabase: string) => `${supabase.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET_DOS_EMAILS}`

/** O Gmail corta o que passa de ~102 KB, e o link de sair é o fim. */
const LIMITE_DO_HTML = 100_000
const LIMITE_DO_ASSUNTO = 150
const LINK_DE_SAIR = /<a\b[^>]*?href\s*=\s*["']\{\{link_sair\}\}["']/i

type Resultado = { ok: true; modelo: ModeloDoEmail } | { ok: false; error: string }

/** Marcação que não existe, sem fechar, ou trecho mal montado. */
function erroNasMarcacoes(texto: string): string | null {
  let aberto: string | null = null
  for (const [inteira, sinal, nome] of texto.matchAll(/\{\{([#/]?)([^{}]*)\}\}/g)) {
    const conhecida = sinal ? (TRECHOS as readonly string[]).includes(nome!) : (NOMES as readonly string[]).includes(nome!)
    if (!conhecida) return `Não conheço a marcação ${inteira}.`
    if (sinal === '#') {
      if (aberto) return 'Um trecho não pode ficar dentro de outro.'
      aberto = nome!
    }
    if (sinal === '/') {
      if (aberto !== nome) return `O trecho ${inteira} não foi aberto.`
      aberto = null
    }
  }
  if (aberto) return `O trecho {{#${aberto}}} não foi fechado.`
  const solta = texto.replace(/\{\{[^{}]*\}\}/g, '').match(/\{\{[^\s<{]{0,30}/)
  return solta ? `Há uma marcação sem fechar: ${solta[0]}.` : null
}

export function validarModelo(numero: number, entrada: unknown): Resultado {
  const recusa = (error: string): Resultado => ({ ok: false, error })
  if (!Number.isInteger(numero) || numero < 1 || numero > TOTAL_DE_EMAILS) return recusa('E-mail não encontrado.')
  const e = (entrada && typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>
  const assunto = typeof e.assunto === 'string' ? e.assunto.replace(/\s+/g, ' ').trim() : ''
  const html = typeof e.html === 'string' ? e.html : ''
  if (!assunto) return recusa('Preencha o assunto.')
  if (assunto.length > LIMITE_DO_ASSUNTO) return recusa(`O assunto passa de ${LIMITE_DO_ASSUNTO} letras.`)
  if (/\{\{[#/]/.test(assunto)) return recusa('No assunto não cabe trecho por grupo.')
  if (!html.trim()) return recusa('O e-mail está vazio.')
  if (html.length > LIMITE_DO_HTML) return recusa('O e-mail passou de 100 mil letras; o Gmail corta o fim.')
  const erro = erroNasMarcacoes(assunto) ?? erroNasMarcacoes(html)
  if (erro) return recusa(erro)
  const visivel = html.replace(/<!--[\s\S]*?-->/g, '')
  if (!LINK_DE_SAIR.test(visivel)) return recusa('Falta o link de sair da lista: um link com href="{{link_sair}}".')
  if (![true, false].every(g => LINK_DE_SAIR.test(doGrupo(visivel, g)))) return recusa('O link de sair precisa aparecer com e sem unidade.')
  return { ok: true, modelo: { assunto, html } }
}

/** Os sete como saem hoje: a edição que serve, ou o original. `base`: o endereço do app da rede. */
export function modelosEmVigor(linhas: { numero: number; conteudo: unknown }[] | null, base: string): Record<number, ModeloDoEmail> {
  const modelos = Object.fromEntries(Array.from({ length: TOTAL_DE_EMAILS }, (_, i) => [i + 1, modeloOriginal(i + 1, base)])) as Record<number, ModeloDoEmail>
  for (const l of linhas ?? []) {
    const r = validarModelo(l.numero, l.conteudo)
    if (r.ok) modelos[l.numero] = r.modelo
    else console.error(`[emails-do-teste] o texto gravado do e-mail ${l.numero} não serve: ${r.error}`)
  }
  return modelos
}
