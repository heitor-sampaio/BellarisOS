import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { urlDoAppDaRede } from '@estetica-os/nucleo/lib/plataforma/destino'
import { enderecoDasImagens } from '@estetica-os/nucleo/lib/emails-do-teste/textos'
import { TOTAL_DE_EMAILS } from '@estetica-os/nucleo/lib/redes/emails-do-teste'
import { lerTextosDosEmails } from '@/lib/redes/emails-do-teste-textos'
import { EditarEmail } from '@/components/sistema/editar-email'

/** Um e-mail do teste grátis: os campos à esquerda, o e-mail pronto à direita. */
export default async function EmailPage({ params }: { params: Promise<{ numero: string }> }) {
  const ctx = await getPlatformContext({ verSistema: true })
  const { numero } = await params
  const n = Number(numero)
  if (!/^[1-9]$/.test(numero) || n > TOTAL_DE_EMAILS) notFound()
  const { textos, editados } = await lerTextosDosEmails()
  return (
    <div className="suporte-pilha-larga">
      <div>
        <Link href="/emails" className="suporte-texto-fraco">E-mails do teste grátis</Link>
        <h1 className="suporte-titulo">E-mail {n} de {TOTAL_DE_EMAILS}</h1>
      </div>
      <EditarEmail key={`${n}-${editados[n] ?? ''}`} numero={n} textos={textos} editado={!!editados[n]} podeEditar={ctx.podeEditar}
        base={urlDoAppDaRede()} imagens={enderecoDasImagens(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')} agora={new Date().toISOString()} />
    </div>
  )
}
