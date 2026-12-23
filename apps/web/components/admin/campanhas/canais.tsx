'use client'

import { MessageCircle, Smartphone } from 'lucide-react'
import { Dica } from '@/components/shared/dica'
import type { CanalDaCampanha } from '@/lib/campanhas/tipos'

const CANAIS = [
  { canal: 'in_app', nome: 'Aviso no celular', Icone: Smartphone },
  { canal: 'whatsapp', nome: 'WhatsApp', Icone: MessageCircle },
] as const

/** Por onde a campanha sai: um ou os dois (o Heitor, 23/12). */
export function CanaisDaCampanha({ canais, mudar }: { canais: readonly CanalDaCampanha[]; mudar: (c: CanalDaCampanha[]) => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
      <span className="field-label" style={{ marginBottom: 0 }}>Canal</span>
      <div role="group" aria-label="Canais da campanha" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {CANAIS.map(({ canal, nome, Icone }) => {
          const ativo = canais.includes(canal)
          return (
            <button key={canal} type="button" aria-pressed={ativo} className={ativo ? 'chip-filtro is-ativo' : 'chip-filtro'}
              onClick={() => mudar(CANAIS.map(c => c.canal).filter(c => c === canal ? !ativo : canais.includes(c)))}>
              <Icone size={14} aria-hidden /> {nome}
            </button>
          )
        })}
      </div>
      <Dica rotulo="Como a campanha chega">
        O aviso no celular chega a quem tem o app (ou os avisos do navegador ligados) e fica no sino do portal da cliente.
        O WhatsApp chega na conversa dela, pelo número que você escolher.
      </Dica>
    </div>
  )
}
