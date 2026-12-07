import { headers } from 'next/headers'
import Script from 'next/script'

/**
 * A tag do Google Tag Manager que o Heitor mandou para medir a conversão do
 * cadastro (2026-12-07), como ele mandou. Fica SÓ aqui: o resto do app da
 * rede não fala com o Google, e o CSP libera o Google só na /register
 * (`lib/seguranca/csp.ts`). Os dois scripts levam o nonce da requisição: o
 * CSP bloqueia no build o script sem ele.
 */
export default async function RegisterLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <>
      <Script
        id="gtm"
        src="https://www.googletagmanager.com/gtm.js?id=GTM-MP56JFLV"
        strategy="afterInteractive"
        nonce={nonce}
      />
      <Script id="gtm-datalayer" strategy="afterInteractive" nonce={nonce}>
        {`
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
`}
      </Script>
      {children}
    </>
  )
}
