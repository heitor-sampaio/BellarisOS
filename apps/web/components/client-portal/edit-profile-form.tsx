'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import { useRouter } from 'next/navigation'
import { updateClientSelf } from '@/actions/clients'
import { Pencil, X, Check } from 'lucide-react'
import { fetchCep } from '@/lib/cep'
import { maskPhone } from '@estetica-os/utils'

/** 00000-000 enquanto digita. */
function mascaraDoCep(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

type Client = {
  phone:              string | null
  email:              string | null
  zip_code:           string | null
  address:            string | null
  address_number:     string | null
  address_complement: string | null
  neighborhood:       string | null
  city:               string | null
  state:              string | null
}

interface Props {
  client: Client
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label style={{
      fontSize: 'var(--text-overline)',
      fontWeight:    700,
      color:         'var(--text-muted)',
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      display:       'block',
      marginBottom:  4,
    }}>
      {children}
    </label>
  )
}

export function EditProfileForm({ client }: Props) {
  const [editing, setEditing] = useState(false)
  const [state, action, pending] = useActionState(updateClientSelf, undefined)
  const formRef = useRef<HTMLFormElement>(null)

  // O CEP com máscara, e o endereço preenchido pelo ViaCEP (2026-10-21; a
  // simulação viu o portal sem nenhum dos dois). Só preenche: ela corrige.
  async function aoDigitarCep(e: React.ChangeEvent<HTMLInputElement>) {
    e.target.value = mascaraDoCep(e.target.value)
    if (e.target.value.replace(/\D/g, '').length !== 8) return
    const r = await fetchCep(e.target.value)
    const form = formRef.current
    if (!r || !form) return
    const preencher = (nome: string, valor: string) => {
      const campo = form.elements.namedItem(nome) as HTMLInputElement | HTMLSelectElement | null
      if (campo && valor) campo.value = valor
    }
    preencher('address', r.street)
    preencher('neighborhood', r.neighborhood)
    preencher('city', r.city)
    preencher('state', r.uf)
  }

  // D5 da 36ª (CL-04): a máscara da equipe — o de outro país ("+33 …") fica como foi escrito.
  const fmtPhone = (p: string | null) => (p ? maskPhone(p) : '—')

  // After success, close edit mode
  if (state?.success && editing) {
    setEditing(false)
  }
  // E pede a página nova: o cartão mostra o `client` do servidor, e o que
  // acabou de ser salvo só aparecia ao recarregar (simulação de 2026-10-20).
  const router = useRouter()
  useEffect(() => { if (state?.success) router.refresh() }, [state, router])

  return (
    <div>
      {/* Section header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <p style={{
          fontSize: 'var(--text-2xs)',
          fontWeight:    700,
          color:         'var(--text-muted)',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}>
          Contato e endereço
        </p>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            style={{
              display:     'flex',
              alignItems:  'center',
              gap:         5,
              padding:     '6px 12px',
              borderRadius: 8,
              border:      '1px solid var(--border)',
              background:  'var(--surface)',
              color:       'var(--text-muted)',
              fontSize: 'var(--text-sm-sz)',
              fontWeight:  600,
              cursor:      'pointer',
            }}
          >
            <Pencil size={12} />
            Editar
          </button>
        )}
      </div>

      {/* -- Read mode --------------------------------------------- */}
      {!editing && (
        <div className="card" style={{ padding: '4px 22px' }}>
          <Row label="Telefone"     value={fmtPhone(client.phone)} />
          <Row label="E-mail"       value={client.email ?? '—'} />
          {(client.address || client.city) && (
            <Row
              label="Endereço"
              value={[
                client.address,
                client.address_number,
                client.address_complement,
                client.neighborhood,
                client.city,
                client.state,
              ].filter(Boolean).join(', ')}
            />
          )}
          {client.zip_code && (
            <Row label="CEP" value={client.zip_code.replace(/(\d{5})(\d{3})/, '$1-$2')} />
          )}
        </div>
      )}

      {/* -- Edit mode --------------------------------------------- */}
      {editing && (
        <form ref={formRef} action={action} onSubmit={enviarSemLimpar(action)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-2col">
            <div>
              <Label>Telefone</Label>
              <input
                name="phone"
                type="tel"
                className="field"
                defaultValue={client.phone ?? ''}
                placeholder="(00) 00000-0000"
              />
            </div>
            <div>
              <Label>E-mail</Label>
              <input
                name="email"
                type="email"
                className="field"
                defaultValue={client.email ?? ''}
                placeholder="seu@email.com"
              />
            </div>
          </div>

          <div>
            <Label>CEP</Label>
            <input
              name="zip_code"
              type="text"
              className="field"
              defaultValue={client.zip_code ? mascaraDoCep(client.zip_code) : ''}
              onChange={aoDigitarCep}
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="00000-000"
              maxLength={9}
              style={{ maxWidth: 140 }}
            />
          </div>

          <div>
            <Label>Endereço (rua/avenida)</Label>
            <input
              name="address"
              type="text"
              className="field"
              defaultValue={client.address ?? ''}
              placeholder="Rua das Flores"
            />
          </div>

          <div className="form-2col">
            <div>
              <Label>Número</Label>
              <input
                name="address_number"
                type="text"
                className="field"
                defaultValue={client.address_number ?? ''}
                placeholder="123"
              />
            </div>
            <div>
              <Label>Complemento</Label>
              <input
                name="address_complement"
                type="text"
                className="field"
                defaultValue={client.address_complement ?? ''}
                placeholder="Apto 10"
              />
            </div>
          </div>

          <div className="form-2col">
            <div>
              <Label>Bairro</Label>
              <input
                name="neighborhood"
                type="text"
                className="field"
                defaultValue={client.neighborhood ?? ''}
                placeholder="Centro"
              />
            </div>
            <div>
              <Label>Cidade</Label>
              <input
                name="city"
                type="text"
                className="field"
                defaultValue={client.city ?? ''}
                placeholder="Nome da cidade"
              />
            </div>
          </div>

          <div>
            <Label>Estado (UF)</Label>
            <select name="state" className="field" defaultValue={client.state ?? ''} style={{ maxWidth: 100 }}>
              <option value="">—</option>
              {['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
                'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].map(uf => (
                <option key={uf} value={uf}>{uf}</option>
              ))}
            </select>
          </div>

          {state?.error && (
            <p style={{
              color:        'var(--warning)',
              background:   'var(--warning-soft)',
              borderRadius: 8,
              padding:      '8px 12px',
              fontSize: 'var(--text-sm-sz)',
              fontWeight:   700,
            }}>
              {state.error}
            </p>
          )}

          {state?.success && (
            <p style={{
              color:        'var(--success)',
              background:   'color-mix(in srgb, var(--success) 9%, transparent)',
              borderRadius: 8,
              padding:      '8px 12px',
              fontSize: 'var(--text-sm-sz)',
              fontWeight:   700,
            }}>
              Dados atualizados com sucesso!
            </p>
          )}

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={pending}
              style={{
                display:     'flex',
                alignItems:  'center',
                gap:         5,
                padding:     '9px 16px',
                borderRadius: 10,
                border:      '1px solid var(--border)',
                background:  'var(--surface)',
                color:       'var(--text-muted)',
                fontWeight:  600,
                fontSize: 'var(--text-base-sz)',
                cursor:      'pointer',
              }}
            >
              <X size={13} />
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending}
              style={{
                display:    'flex',
                alignItems: 'center',
                gap:        5,
                padding:    '9px 18px',
                borderRadius: 10,
                border:     'none',
                background: 'var(--brand)',
                color:      'var(--on-brand)',
                fontWeight: 700,
                fontSize: 'var(--text-base-sz)',
                cursor:     'pointer',
                boxShadow: 'var(--shadow-brand-btn)',
              }}
            >
              <Check size={13} />
              {pending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{
      display:       'flex',
      flexDirection: 'column',
      padding:       '13px 0',
      borderBottom:  '1px solid var(--hairline)',
    }}>
      <span style={{
        fontSize: 'var(--text-overline)',
        fontWeight:    700,
        color:         'var(--text-muted)',
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        marginBottom:  3,
      }}>
        {label}
      </span>
      <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 600, color: 'var(--text)' }}>{value}</span>
    </div>
  )
}
