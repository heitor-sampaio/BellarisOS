import type { Metadata, Viewport } from 'next'
import '@estetica-os/nucleo/estilos/globals.css'
import './site.css'
import { SCRIPT_DO_MOVIMENTO } from '@/lib/movimento'
import { lerDiasDeTeste, prazoDoTeste } from '@/lib/teste-gratis'

const TITULO = 'BellarisOS — o sistema operacional da clínica de estética'
/** A descrição (até 160 caracteres) com o prazo do teste do sistema; sem ele, sem prazo. */
const descricao = (prazo: string | null) =>
  `Sistema para clínica de estética: agenda, prontuário, WhatsApp, financeiro e marketing num lugar só, fácil de usar. Teste grátis${prazo ? ` por ${prazo}` : ''}, sem cartão.`

export async function generateMetadata(): Promise<Metadata> {
  const site = (process.env.SITE_URL || 'https://bellarisos.com').replace(/\/$/, '')
  const DESCRICAO = descricao(prazoDoTeste(await lerDiasDeTeste()))
  return {
    metadataBase: new URL(site),
    title: TITULO,
    description: DESCRICAO,
    alternates: { canonical: '/' },
    openGraph: { type: 'website', locale: 'pt_BR', url: '/', siteName: 'BellarisOS', title: TITULO, description: DESCRICAO },
    twitter: { card: 'summary_large_image', title: TITULO, description: DESCRICAO },
    robots: { index: true, follow: true },
  }
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f8f8f8' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        {/* Liga o movimento ANTES de pintar (sem piscar), e o desliga sozinho se a página não carregar. */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DO_MOVIMENTO }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
