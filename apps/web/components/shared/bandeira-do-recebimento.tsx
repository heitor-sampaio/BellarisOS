'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { BANDEIRAS, rotuloDaBandeira } from '@/lib/financeiro/bandeiras'
import { informarBandeiraDoCartao } from '@/actions/financial'

/**
 * O campo "Bandeira" na linha do recebimento no cartão, nas Movimentações (o
 * Heitor, 28/11, à R49: "Informa depois, nas Movimentações (a proposta)"). A
 * tela o desenha só a quem tem o Financeiro em Gerenciar e só na linha em que
 * vale (`bandeira_editavel`: nenhuma parcela da operadora paga); a action
 * confere de novo. Escolher grava, e o banco refaz a taxa e o prazo.
 */
export function BandeiraDoRecebimento({ lancamentoId, bandeira }: { lancamentoId: string; bandeira: string | null | undefined }) {
  const router = useRouter()
  const [valor, setValor] = useState(bandeira ?? '')
  const [gravando, iniciar] = useTransition()

  function trocar(nova: string) {
    const antes = valor
    setValor(nova)
    iniciar(async () => {
      const r = await informarBandeiraDoCartao(lancamentoId, nova || null)
      if (r.error) { setValor(antes); toast.error(r.error); return }
      toast.success(`Bandeira: ${rotuloDaBandeira(nova) ?? 'Não informada'}.`)
      router.refresh()
    })
  }

  return (
    <select className="filtro-select" aria-label="Bandeira" data-bandeira-do-recebimento={lancamentoId}
      value={valor} disabled={gravando} onChange={e => trocar(e.target.value)}>
      <option value="">Não informada</option>
      {BANDEIRAS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
    </select>
  )
}
