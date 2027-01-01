'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { conversarComARede } from '@/actions/conversas'

/** Abre a conversa da rede. Nada sai até alguém escrever. */
export function BotaoConversar({ rede }: { rede: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  return (
    <button type="button" className="btn-secondary" disabled={pendente} onClick={() => iniciar(async () => {
      const r = await conversarComARede(rede)
      if (r.ok) router.push(`/conversas?c=${r.conversa}`)
      else toast.error(r.error)
    })}>
      <MessageCircle size={14} /> {pendente ? 'Abrindo…' : 'Conversar'}
    </button>
  )
}
