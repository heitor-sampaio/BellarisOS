/**
 * As marcações do HTML dos e-mails do teste, editado na aba E-mails do Sistema
 * (o Heitor, 28/12/2026: "quero que ele seja um editor html"): o que muda de uma
 * clínica para outra. O resto do HTML é de quem edita.
 */
export type Valores = {
  saudacao: string
  nome: string
  fim_do_teste: string
  link_do_botao: string
  link_sair: string
  assunto_de_amanha: string
}
export const NOMES: readonly (keyof Valores)[] = ['saudacao', 'nome', 'fim_do_teste', 'link_do_botao', 'link_sair', 'assunto_de_amanha']
export const TRECHOS = ['com_unidade', 'sem_unidade'] as const

/** O menu "Inserir marcação"; com `depois`, ela envolve o que está selecionado. */
export const MARCACOES: { rotulo: string; antes: string; depois?: string }[] = [
  { rotulo: 'Saudação com o nome ("Oi, Helena.")', antes: '{{saudacao}}' },
  { rotulo: 'Só o nome', antes: '{{nome}}' },
  { rotulo: 'Quando o teste acaba ("termina em 2 dias, em 03/01/2027")', antes: '{{fim_do_teste}}' },
  { rotulo: 'Endereço do botão', antes: '{{link_do_botao}}' },
  { rotulo: 'Endereço de sair da lista', antes: '{{link_sair}}' },
  { rotulo: 'Assunto do próximo e-mail', antes: '{{assunto_de_amanha}}' },
  { rotulo: 'Trecho só para quem tem unidade', antes: '{{#com_unidade}}', depois: '{{/com_unidade}}' },
  { rotulo: 'Trecho só para quem não tem unidade', antes: '{{#sem_unidade}}', depois: '{{/sem_unidade}}' },
]

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Deixa só os trechos do grupo. */
export const doGrupo = (html: string, temUnidade: boolean) => html
  .replace(/\{\{#(com|sem)_unidade\}\}([\s\S]*?)\{\{\/\1_unidade\}\}/g, (_, grupo: string, dentro: string) => ((grupo === 'com') === temUnidade ? dentro : ''))

/** Troca as marcações. `escapar` fica ligado no HTML e desligado no assunto, que é texto. */
export function preencher(modelo: string, valores: Valores, temUnidade: boolean, escapar = true): string {
  return doGrupo(modelo, temUnidade).replace(/\{\{(\w+)\}\}/g, (inteiro, nome: string) => {
    const v = (NOMES as readonly string[]).includes(nome) ? valores[nome as keyof Valores] : inteiro
    return escapar ? esc(v) : v
  })
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** A versão sem HTML: quem lê só texto recebe tudo, e o e-mail pesa menos como propaganda. */
export function emTexto(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->|<(head|style|script|title)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/<a\b[^>]*?href\s*=\s*["']([^"']*)["'][^>]*>(.*?)<\/a>/gi, (_, url: string, dentro: string) => {
      const rotulo = dentro.replace(/<[^>]+>/g, ' ').trim()
      return rotulo ? ` ${rotulo}: ${url}<br>` : ''
    })
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<\/(p|h[1-6]|div|tr|table|li|ul|ol)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#\d+|\w+);/g, (inteiro, e: string) => (e[0] === '#' ? String.fromCodePoint(Math.min(Number(e.slice(1)), 0x10ffff)) : ENTIDADES[e] ?? inteiro))
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
