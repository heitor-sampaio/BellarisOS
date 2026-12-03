'use client'

import { AlertTriangle, Clock } from 'lucide-react'
import type { AvisoDaAssinatura as Aviso } from '@/lib/redes/aviso'
import { textoDoFimDoTeste } from '@/lib/redes/dias-do-teste'
import { useNoApp } from '@/lib/app-nativo/no-app'

/**
 * O aviso da assinatura no topo (só quem administra a rede o recebe):
 * teste acabando, ou pagamento em atraso com a data da suspensão e o link
 * da fatura. No app, o atraso não abre a fatura (o Heitor, 2026-12-03: "No
 * app, os links de pagar somem"): o servidor já tira o link do pedido com a
 * marca, e aqui se confere o Capacitor, para a versão que não manda a marca.
 */
const dia = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

export function AvisoDaAssinatura({ aviso, rotaDaAba }: { aviso: Aviso; rotaDaAba: string }) {
  const noApp = useNoApp(false)
  if (aviso.tipo === 'teste') {
    return (
      <a href={rotaDaAba} className="aviso-assinatura" data-tom="info">
        <Clock size={14} aria-hidden />
        {/* A30 da 25ª: o mesmo texto da aba Assinatura ("termina amanhã" no penúltimo dia). */}
        O teste {textoDoFimDoTeste(aviso.dias)}
      </a>
    )
  }
  const url = noApp ? null : aviso.url
  return (
    <a href={url ?? rotaDaAba} target={url ? '_blank' : undefined} rel={url ? 'noreferrer' : undefined}
      className="aviso-assinatura" data-tom="atraso">
      <AlertTriangle size={14} aria-hidden />
      Pagamento em atraso{aviso.suspendeEm ? ` — regularize até ${dia(aviso.suspendeEm)}` : ''}
    </a>
  )
}
