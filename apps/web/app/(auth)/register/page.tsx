'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { registerAction } from '@/actions/auth'
import { registrarVisitaDoCadastro } from '@/actions/visita-do-cadastro'
import Link from 'next/link'
import { maskTelefoneDigitando, temDigitosDeMais } from '@estetica-os/utils'
import { AvisoDosDigitosAMais } from '@/components/shared/aviso-dos-digitos-a-mais'

const CHAVE_DA_VISITA = 'bellaris:cadastro:visita'

export default function RegisterPage() {
  const [state, action, pending] = useActionState(registerAction, undefined)
  const router = useRouter()
  const avisado = useRef(false)
  const [nome, setNome] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [digitosAMais, setDigitosAMais] = useState(false)
  const visita = useRef<HTMLInputElement>(null)

  // Quem abriu o cadastro, e de qual anúncio (o funil da aba "Em teste" do
  // sistema). O número vale nesta aba: recarregar não conta de novo.
  useEffect(() => {
    let id: string | null = null
    try { id = sessionStorage.getItem(CHAVE_DA_VISITA) } catch { /* armazenamento bloqueado */ }
    if (!id) {
      id = crypto.randomUUID()
      try { sessionStorage.setItem(CHAVE_DA_VISITA, id) } catch { /* idem */ }
      registrarVisitaDoCadastro(id, location.search, document.referrer).catch(() => {})
    }
    if (visita.current) visita.current.value = id
  }, [])

  // O cadastro concluído vai ao GTM (o código que o Heitor mandou em
  // 2026-12-07; a tag mora em ./layout.tsx). Concluído é a rede criada, com a
  // sessão já aberta, e então segue ao /setup. Todo cadastro por aqui nasce em teste grátis.
  const concluido = !!state && 'concluido' in state
  useEffect(() => {
    if (!concluido || avisado.current) return
    avisado.current = true
    try { sessionStorage.removeItem(CHAVE_DA_VISITA) } catch { /* armazenamento bloqueado */ }
    const w = window as unknown as { dataLayer?: unknown[] }
    w.dataLayer = w.dataLayer || []
    w.dataLayer.push({
      event: 'form_submit',
      form_id: 'bellarisos-signup',
      form_name: 'Cadastro - Trial',
    })
    if (state && 'concluido' in state) router.replace('/setup')
  }, [concluido, state, router])

  if (state && 'concluido' in state) {
    return (
      <div className="card" style={{ textAlign: 'center' }}>
        <Link href="/setup" className="btn-primary" style={{ display: 'inline-flex' }}>
          Continuar
        </Link>
      </div>
    )
  }

  return (
    <div className="card">
      <h1 style={{
        fontSize: 'var(--text-title)',
        fontWeight: 'var(--weight-extrabold)',
        letterSpacing: 'var(--tracking-tight)',
        color: 'var(--text)',
        marginBottom: 6,
      }}>
        Criar conta
      </h1>
      <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginBottom: 28 }}>
        Comece agora — é grátis para testar
      </p>

      <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <input type="hidden" name="visita" ref={visita} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="nome" className="overline">Seu nome</label>
          <input
            id="nome"
            name="nome"
            type="text"
            autoComplete="name"
            required
            maxLength={100}
            className="field"
            placeholder="Nome e sobrenome"
            value={nome}
            onChange={e => setNome(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="email" className="overline">E-mail</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="field"
            placeholder="seu@email.com"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="whatsapp" className="overline">WhatsApp</label>
          <input
            id="whatsapp"
            name="whatsapp"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            className="field"
            placeholder="(00) 00000-0000"
            value={whatsapp}
            onChange={e => { setDigitosAMais(temDigitosDeMais(e.target.value)); setWhatsapp(maskTelefoneDigitando(e.target.value)) }}
          />
          {digitosAMais && <AvisoDosDigitosAMais ficou={whatsapp} />}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="password" className="overline">Senha</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            className="field"
            placeholder="Mínimo 8 caracteres"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="confirmPassword" className="overline">Confirmar senha</label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            className="field"
            placeholder="Repita a senha"
          />
        </div>

        {state && 'error' in state && state.error && (
          <p style={{
            color: 'var(--warning)',
            background: 'var(--warning-soft)',
            borderRadius: 'var(--radius-field-token)',
            padding: '8px 12px',
            fontSize: 'var(--text-xs-sz)',
            fontWeight: 'var(--weight-semibold)',
          }}>
            {state.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="btn-primary"
          style={{ justifyContent: 'center', marginTop: 4 }}
        >
          {pending ? 'Criando conta…' : 'Criar conta'}
        </button>
      </form>

      <p style={{
        textAlign: 'center',
        marginTop: 20,
        fontSize: 'var(--text-xs-sz)',
        color: 'var(--text-muted)',
      }}>
        Já tem conta?{' '}
        <Link href="/login" style={{ color: 'var(--brand)', fontWeight: 'var(--weight-semibold)' }}>
          Entrar
        </Link>
      </p>
    </div>
  )
}
