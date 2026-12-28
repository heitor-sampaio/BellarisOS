import { ORIGINAIS, type ConteudoDoEmail, type TextoDoEmail } from './conteudo'

/**
 * A edição dos e-mails do teste, na aba E-mails do Sistema. O original mora no
 * código; o banco guarda só o que foi editado (`platform_emails_textos`). A tela
 * que o botão abre (`destino`) não se edita.
 */
export const BUCKET_DOS_EMAILS = 'emails-do-teste'
/** A imagem trocada: um nome novo a cada troca, para o e-mail já entregue seguir com a dele. */
export const IMAGEM_TROCADA = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/
export const enderecoDasImagens = (supabase: string) => `${supabase.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET_DOS_EMAILS}`

export const LIMITES = { assunto: 120, curto: 80, botao: 40, longo: 600, alt: 200 } as const

type Resultado = { ok: true; texto: TextoDoEmail } | { ok: false; error: string }
class Recusa extends Error {}
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})

function campo(v: unknown, nome: string, max: number): string {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  if (!s) throw new Recusa(`Preencha ${nome}.`)
  if (s.length > max) throw new Recusa(`${nome.charAt(0).toUpperCase()}${nome.slice(1)} passa de ${max} letras.`)
  return s
}
function imagem(v: unknown, original: string, qual: string) {
  const { arquivo, alt } = objeto(v)
  if (typeof arquivo !== 'string' || (arquivo !== original && !IMAGEM_TROCADA.test(arquivo))) throw new Recusa('A imagem não vale. Escolha de novo.')
  return { arquivo, alt: campo(alt, `a descrição da ${qual} imagem`, LIMITES.alt) }
}

export function validarTexto(numero: number, entrada: unknown): Resultado {
  const original = ORIGINAIS[numero]
  if (!original) return { ok: false, error: 'E-mail não encontrado.' }
  const e = objeto(entrada), p = objeto(e.passos), d = objeto(e.detalhe)
  try {
    const lista = Array.isArray(p.lista) ? p.lista as unknown[] : []
    return { ok: true, texto: {
      assunto: campo(e.assunto, 'o assunto', LIMITES.assunto),
      abertura: campo(e.abertura, 'a abertura', LIMITES.longo),
      tela: imagem(e.tela, original.tela.arquivo, 'primeira'),
      passos: {
        titulo: campo(p.titulo, 'o título dos passos', LIMITES.curto),
        lista: tres(lista).map((l, i) => {
          const [t, x] = Array.isArray(l) ? l as unknown[] : []
          return [campo(t, `o título do passo ${i + 1}`, LIMITES.curto), campo(x, `o texto do passo ${i + 1}`, LIMITES.longo)] as [string, string]
        }),
      },
      detalhe: {
        titulo: campo(d.titulo, 'o título do detalhe', LIMITES.curto),
        texto: campo(d.texto, 'o texto do detalhe', LIMITES.longo),
        foto: imagem(d.foto, original.detalhe.foto.arquivo, 'segunda'),
      },
      convite: campo(e.convite, 'o final de quem tem a unidade', LIMITES.longo),
      botao: campo(e.botao, 'o texto do botão', LIMITES.botao),
      falta: campo(e.falta, 'o final de quem não tem a unidade', LIMITES.longo),
    } }
  } catch (r) {
    if (r instanceof Recusa) return { ok: false, error: r.message }
    throw r
  }
}
function tres(lista: unknown[]): unknown[] {
  if (lista.length !== 3) throw new Recusa('São três passos.')
  return lista
}

/** Os sete como saem hoje: a edição que serve, ou o original. */
export function textosEmVigor(linhas: { numero: number; conteudo: unknown }[] | null): Record<number, ConteudoDoEmail> {
  const textos = { ...ORIGINAIS }
  for (const l of linhas ?? []) {
    const r = validarTexto(l.numero, l.conteudo)
    if (r.ok) textos[l.numero] = { ...r.texto, destino: ORIGINAIS[l.numero]!.destino }
    else console.error(`[emails-do-teste] o texto gravado do e-mail ${l.numero} não serve: ${r.error}`)
  }
  return textos
}
