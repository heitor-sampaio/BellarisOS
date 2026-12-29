'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { marcarRedeInterna } from '@/actions/uso'
import { Dica } from '@estetica-os/nucleo/components/dica'

/** A rede é nossa (teste, demonstração): fica fora da conta do Uso. */
export function RedeInterna({ tenantId, interna }: { tenantId: string; interna: boolean }) {
  const [marcada, setMarcada] = useState(interna)
  const [pendente, iniciar] = useTransition()
  function mudar(nova: boolean) {
    setMarcada(nova)
    iniciar(async () => {
      const r = await marcarRedeInterna(tenantId, nova)
      if (!r.ok) { setMarcada(!nova); toast.error(r.error); return }
      toast.success(nova ? 'Fora da conta do Uso.' : 'De volta à conta do Uso.')
    })
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <label className="ajuda-check">
        <input type="checkbox" checked={marcada} disabled={pendente} onChange={e => mudar(e.target.checked)} /> <span>Rede interna</span>
      </label>
      <Dica rotulo="O que é a rede interna">Uma rede nossa, de teste ou demonstração. Fica fora da conta do Uso.</Dica>
    </div>
  )
}
