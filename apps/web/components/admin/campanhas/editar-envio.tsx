'use client'

import { useState, useTransition } from 'react'
import { continuarEnvio } from '@/actions/campanha-whatsapp'
import { JanelaModal } from '@/components/shared/janela-modal'
import type { OpcoesDoWhatsapp } from '@/lib/campanhas/opcoes'
import type { Rodada } from '@/lib/campanhas/rodada'
import { CamposDoWhatsapp } from './campos-do-whatsapp'
import { estadoInicial, faltaNoWhatsapp, paraConfig } from './estado'

/** Pausado: troca o número, a mensagem ou o ritmo, e continua com quem falta. */
export function EditarEnvio({ rodada, opcoes, onFechar }: { rodada: Rodada; opcoes: OpcoesDoWhatsapp; onFechar: () => void }) {
  const [estado, setEstado] = useState(() => estadoInicial(opcoes, rodada.config))
  const [erro, setErro] = useState<string | null>(null)
  const [indo, startTransition] = useTransition()
  return (
    <JanelaModal onFechar={onFechar} rotulo="Editar envio" largura={620} fechaNoFundo={false} travado={indo}>
      <div style={{ padding: 'var(--card-pad)' }}>
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', marginBottom: 16 }}>Editar envio</h2>
        <CamposDoWhatsapp estado={estado} mudar={setEstado} opcoes={opcoes} quemRecebeFixo />
        {erro && <p role="alert" style={{ color: 'var(--danger)', fontWeight: 700, marginTop: 12 }}>{erro}</p>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 20 }}>
          <button type="button" className="btn-ghost" disabled={indo} onClick={onFechar}>Voltar</button>
          <button type="button" className="btn-primary" disabled={indo || !!faltaNoWhatsapp(estado, opcoes)} onClick={() => startTransition(async () => {
            const r = await continuarEnvio(rodada.id, paraConfig(estado)).catch(() => ({ error: 'Não consegui agora. Tente de novo.' }))
            if (r.error) setErro(r.error)
            else onFechar()
          })}>Continuar envio</button>
        </div>
      </div>
    </JanelaModal>
  )
}
