/**
 * O HTML dos e-mails do teste. Tabelas e estilo em cada tag, com as cores do
 * Rosé Vivo escritas por extenso: programa de e-mail não lê folha de estilo nem
 * `var(--token)`.
 */
type Foto = { url: string; alt: string }
export type PartesDoEmail = {
  assunto: string
  dia: string
  abertura: string
  tela: Foto
  passos: { titulo: string; lista: [string, string][] }
  detalhe: { titulo: string; texto: string; foto: Foto }
  convite: string
  botoes: { rotulo: string; url: string }[]
  amanha: string | null
  sair: string
}

const AUTOMATICO = 'Este e-mail é automático e não recebe respostas.'
const SAIR = 'Não quero mais receber estes e-mails'

const F = "font-family:'Hanken Grotesk',Arial,Helvetica,sans-serif;"
const TABELA = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const foto = (f: Foto) =>
  `<img src="${esc(f.url)}" alt="${esc(f.alt)}" width="536" style="display:block;width:100%;height:auto;border:1px solid #f0e6e3;border-radius:10px;${F}font-size:14px;color:#6b5d61;">`

const passo = ([titulo, texto]: [string, string], i: number) => `<tr data-passo>
<td width="40" valign="top" style="padding:0 0 18px 0;"><div style="width:28px;height:28px;line-height:28px;border-radius:14px;background-color:#fbe7eb;color:#c34d6b;text-align:center;${F}font-size:14px;font-weight:800;">${i + 1}</div></td>
<td valign="top" style="padding:2px 0 18px 0;${F}font-size:15px;line-height:1.55;color:#6b5d61;"><strong style="color:#221619;">${esc(titulo)}</strong><br>${esc(texto)}</td></tr>`

const botao = (b: { rotulo: string; url: string }, i: number) =>
  `<a href="${esc(b.url)}" style="display:inline-block;margin:0 8px 8px 0;padding:13px 27px;border:1px solid #c34d6b;border-radius:10px;background-color:${i ? '#ffffff' : '#c34d6b'};${F}font-size:15px;font-weight:700;color:${i ? '#c34d6b' : '#ffffff'};text-decoration:none;">${esc(b.rotulo)}</a>`

const titulo2 = (t: string, margem: string) =>
  `<h2 style="margin:${margem};${F}font-size:19px;line-height:1.3;font-weight:800;letter-spacing:-0.3px;color:#221619;">${esc(t)}</h2>`

export function paginaDoEmail(p: PartesDoEmail): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(p.assunto)}</title>
<style>@media (max-width:480px){.miolo{padding:22px 18px !important}.titulo{font-size:24px !important}}</style></head>
<body style="margin:0;padding:0;background-color:#f8f8f8;">
<table ${TABELA}><tr><td align="center" style="padding:32px 12px;">
<table ${TABELA} style="max-width:600px;">
<tr><td style="padding:0 4px 18px 4px;${F}font-size:22px;font-weight:800;letter-spacing:-0.5px;color:#c34d6b;">BellarisOS &#10022;</td>
<td align="right" style="padding:0 4px 18px 4px;${F}font-size:13px;color:#6b5d61;">${esc(p.dia)}</td></tr>
<tr><td colspan="2" class="miolo" style="background-color:#ffffff;border:1px solid #f0e6e3;border-radius:12px;padding:32px;">
<h1 class="titulo" style="margin:0 0 12px 0;${F}font-size:28px;line-height:1.2;font-weight:800;letter-spacing:-0.7px;color:#221619;">${esc(p.assunto)}</h1>
<p style="margin:0 0 24px 0;${F}font-size:16px;line-height:1.6;color:#6b5d61;">${esc(p.abertura)}</p>
${foto(p.tela)}
${titulo2(p.passos.titulo, '32px 0 16px 0')}
<table ${TABELA}>${p.passos.lista.map(passo).join('')}</table>
${titulo2(p.detalhe.titulo, '14px 0 8px 0')}
<p style="margin:0 0 16px 0;${F}font-size:15px;line-height:1.6;color:#6b5d61;">${esc(p.detalhe.texto)}</p>
${foto(p.detalhe.foto)}
<table ${TABELA} style="margin-top:32px;"><tr><td style="background-color:#fdf3f5;border-radius:10px;padding:24px 24px 16px 24px;">
<p style="margin:0 0 16px 0;${F}font-size:16px;line-height:1.5;color:#221619;">${esc(p.convite)}</p>
${p.botoes.map(botao).join('')}</td></tr></table>
</td></tr>
<tr><td colspan="2" align="center" style="padding:22px 8px 0 8px;${F}font-size:13px;line-height:1.7;color:#6b5d61;">${p.amanha ? `${esc(p.amanha)}<br>` : ''}${AUTOMATICO}<br><a href="${esc(p.sair)}" style="color:#6b5d61;">${SAIR}</a></td></tr>
</table></td></tr></table></body></html>`
}

/** A versão sem HTML: quem lê só texto recebe tudo, e o e-mail pesa menos como propaganda. */
export function textoDoEmail(p: PartesDoEmail): string {
  return [
    p.assunto, p.abertura,
    p.passos.titulo, p.passos.lista.map(([t, x], i) => `${i + 1}. ${t}. ${x}`).join('\n'),
    p.detalhe.titulo, p.detalhe.texto,
    p.convite, p.botoes.map(b => `${b.rotulo}: ${b.url}`).join('\n'),
    p.amanha, AUTOMATICO, `${SAIR}: ${p.sair}`,
  ].filter(Boolean).join('\n\n')
}
