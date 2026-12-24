/**
 * Para onde o site leva (2026-10-17): a CLÍNICA é outro app, em outro host
 * (`CLINICA_URL`, o mesmo nome dos outros serviços — docs/regras/infra.md).
 * Lido a cada pedido: no build do Docker as variáveis não existem.
 *
 * `origem` é o que o link do anúncio trouxe (`buscaParaOCadastro`): segue só no
 * link do cadastro, para o sistema saber de qual anúncio a rede veio.
 */
export function linksDaClinica(origem = '') {
  const base = (process.env.CLINICA_URL || 'https://app.bellarisos.com').replace(/\/$/, '')
  return {
    comecar:     `${base}/register${origem}`,
    entrar:      `${base}/login`,
    privacidade: `${base}/privacidade`,
  }
}

/** O endereço do próprio site (canonical, sitemap, imagem de compartilhamento). */
export function enderecoDoSite() {
  return (process.env.SITE_URL || 'https://bellarisos.com').replace(/\/$/, '')
}
