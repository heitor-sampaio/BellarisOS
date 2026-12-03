import { Suspense } from 'react'
import { NovaSenha } from './nova-senha'
import { ExcluirMinhaConta } from '@/components/shared/excluir-minha-conta'
import { exclusaoDaEquipe } from '@/lib/conta/quem-exclui'

/**
 * A troca de senha ("Trocar senha" da barra lateral da equipe e do perfil da
 * cliente; a volta do link de recuperação). Para o membro da equipe, embaixo,
 * o "Excluir minha conta" (R86, o Heitor, 2026-12-03). A cliente exclui pelo
 * perfil do app. Fora da troca inicial (`primeiro=1`) e do link vencido.
 */
export default async function UpdatePasswordPage({ searchParams }: {
  searchParams: Promise<{ primeiro?: string; erro?: string }>
}) {
  const { primeiro, erro } = await searchParams
  const exclusao = primeiro === '1' || erro === 'link' ? null : await exclusaoDaEquipe()
  return (
    <>
      {/* useSearchParams pede Suspense. */}
      <Suspense><NovaSenha /></Suspense>
      {exclusao && (
        <div style={{ marginTop: 16 }}>
          <ExcluirMinhaConta quem="equipe" ultimaAdmin={exclusao.ultimaAdmin} />
        </div>
      )}
    </>
  )
}
