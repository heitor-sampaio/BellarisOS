'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { XCircle } from 'lucide-react'
import { formatBRL } from '@estetica-os/utils'
import { JanelaModal } from '@/components/shared/janela-modal'
import { cancelarContaAPagar } from '@/actions/financial'

/**
 * "Cancelar" na conta a pagar pendente (o Heitor, 28/11, à R50: "“Cancelar” na
 * conta pendente, e lançar as partes"), com o motivo, numa janela de
 * confirmação. A tela o desenha só a quem tem o Financeiro em Gerenciar e só
 * na despesa em aberto; a action confere de novo.
 */
export function CancelarContaAPagar({ conta }: { conta: { id: string; descricao: string; valor: number } }) {
  const router = useRouter()
  const [aberta, setAberta] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, iniciar] = useTransition()

  function cancelar() {
    setErro(null)
    iniciar(async () => {
      const r = await cancelarContaAPagar(conta.id, motivo)
      if (r.error) { setErro(r.error); return }
      toast.success('Conta cancelada.')
      setAberta(false)
      router.refresh()
    })
  }

  return (
    <>
      <button type="button" onClick={() => { setMotivo(''); setErro(null); setAberta(true) }} data-cancelar-conta-a-pagar style={{
        display: 'inline-flex', alignItems: 'center', gap: 5,
        fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
        border: '1px solid var(--border)', background: 'var(--surface)',
        color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap',
      }}>
        <XCircle size={12} aria-hidden /> Cancelar
      </button>
      {aberta && (
        <JanelaModal rotulo="Cancelar a conta" largura={400} travado={gravando} onFechar={() => setAberta(false)}>
          <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Cancelar a conta</h2>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text)' }}>{conta.descricao}</strong> · {formatBRL(conta.valor)}
            </p>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="field-label">Motivo</span>
              <input className="field" maxLength={300} value={motivo} onChange={e => setMotivo(e.target.value)} disabled={gravando}
                placeholder="Ex.: vou pagar em duas partes" autoFocus />
            </label>
            {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>{erro}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" disabled={gravando} onClick={() => setAberta(false)}>Voltar</button>
              <button type="button" className="btn-primary" disabled={gravando || !motivo.trim()} onClick={cancelar}>
                {gravando ? 'Cancelando…' : 'Cancelar a conta'}
              </button>
            </div>
          </div>
        </JanelaModal>
      )}
    </>
  )
}
