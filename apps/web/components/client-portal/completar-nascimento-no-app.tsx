'use client'

import { useActionState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { completarMeuNascimento } from '@/actions/documentos-portal'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'

/**
 * O campo da data de nascimento no documento do app que espera por ela (o
 * Heitor, 17/12, fora da lista: "Corrigir"). Salva, a página lê de novo: o
 * documento já montado fica pronto para assinar.
 */
export function CompletarNascimentoNoApp() {
  const [estado, acao, enviando] = useActionState(completarMeuNascimento, undefined)
  const router = useRouter()
  useEffect(() => { if (estado?.success) router.refresh() }, [estado, router])

  return (
    <form action={acao} onSubmit={enviarSemLimpar(acao)} data-completar-nascimento style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label htmlFor="nascimento-no-app" className="field-label">Sua data de nascimento</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input id="nascimento-no-app" name="birth_date" type="date" required className="field" style={{ maxWidth: 200 }} />
        <button type="submit" className="btn-primary" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar'}</button>
      </div>
      {estado?.error && (
        <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{estado.error}</p>
      )}
    </form>
  )
}
