/**
 * De onde veio quem abriu o cadastro (o funil da aba "Em teste", o Heitor,
 * 2026-12-24). O link do anúncio cai no site, o site leva as marcas dele no
 * endereço do /register, e o cadastro as lê. Sem cookie: nada fica no aparelho
 * além da aba.
 *
 * O código do clique (gclid e afins) segue no endereço, porque é do Google e
 * da Meta, mas não se guarda: basta saber de que rede de anúncio ele é.
 */
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const
const CLIQUES = {
  gclid: 'google', gbraid: 'google', wbraid: 'google', fbclid: 'meta', ttclid: 'tiktok',
} as const
const DAS_CAMPANHAS = [...UTM, ...Object.keys(CLIQUES)]

export interface OrigemDoCadastro {
  fonte: string | null
  meio: string | null
  campanha: string | null
  anuncio: string | null
  termo: string | null
  clique: 'google' | 'meta' | 'tiktok' | null
  /** O site de onde a pessoa veio, quando o link não diz a campanha. */
  veio_de: string | null
}

const TAMANHO = 120
const limpo = (v: string | null | undefined) => v?.trim().slice(0, TAMANHO) || null

/** O host de fora, sem o "www."; o próprio BellarisOS não é origem. */
function siteDeFora(referrer: string | null | undefined): string | null {
  if (!referrer) return null
  let host: string
  try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '') } catch { return null }
  if (!host || host === 'localhost' || host === '127.0.0.1') return null
  return host === 'bellarisos.com' || host.endsWith('.bellarisos.com') ? null : host.slice(0, TAMANHO)
}

/** O que o site acrescenta ao link do cadastro ("?utm_source=…"), ou nada. */
export function buscaParaOCadastro(
  params: Record<string, string | string[] | undefined>, referrer: string | null,
): string {
  const q = new URLSearchParams()
  for (const chave of DAS_CAMPANHAS) {
    const v = params[chave]
    const um = (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 500)
    if (um) q.set(chave, um)
  }
  const site = q.size ? null : siteDeFora(referrer)
  if (site) q.set('veio_de', site)
  return q.size ? `?${q}` : ''
}

/** A origem no endereço do cadastro; `null` quando a pessoa veio direto. */
export function origemDoCadastro(q: URLSearchParams, referrer: string | null): OrigemDoCadastro | null {
  const clique = (Object.keys(CLIQUES) as (keyof typeof CLIQUES)[]).find(c => limpo(q.get(c)))
  const o: OrigemDoCadastro = {
    fonte: limpo(q.get('utm_source')), meio: limpo(q.get('utm_medium')), campanha: limpo(q.get('utm_campaign')),
    anuncio: limpo(q.get('utm_content')), termo: limpo(q.get('utm_term')),
    clique: clique ? CLIQUES[clique] : null,
    veio_de: limpo(q.get('veio_de')) ?? siteDeFora(referrer),
  }
  return Object.values(o).some(Boolean) ? o : null
}

const FONTES: Record<string, string> = {
  google: 'Google', fb: 'Facebook', facebook: 'Facebook', ig: 'Instagram', instagram: 'Instagram',
  meta: 'Facebook ou Instagram', tiktok: 'TikTok', youtube: 'YouTube', whatsapp: 'WhatsApp',
}

/** "Google Ads · Campanha · Anúncio", para a tela. Sem registro da visita, nada. */
export function textoDaOrigem(o: OrigemDoCadastro | null): string | null {
  if (!o) return null
  const fonte = o.fonte ? FONTES[o.fonte.toLowerCase()] ?? o.fonte : null
  // O gclid só existe em anúncio; o fbclid o Facebook põe em todo link.
  const deOnde = o.clique === 'google' ? 'Google Ads'
    : fonte ?? (o.clique === 'meta' ? 'Facebook ou Instagram' : o.clique === 'tiktok' ? 'TikTok' : o.veio_de)
  return [deOnde, o.campanha, o.anuncio].filter(Boolean).join(' · ') || 'Direto'
}
