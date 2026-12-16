'use client'

import { useActionState, useState } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import { updateBranch } from '@/actions/branches'
import { Save, Loader2 } from 'lucide-react'
import { EditorDeHorario } from '@/components/shared/editor-de-horario'
import { normalizarHorario } from '@/lib/agenda/horario'
import { maskPhoneDigitando, passaDaMascaraDoTelefone, maskCEPDigitando } from '@estetica-os/utils'
import { AvisoDosDigitosAMais } from '@/components/shared/aviso-dos-digitos-a-mais'
import { fetchCep, avisoDoBairroDoCep, avisoDoEnderecoQueFalta, CEP_NAO_ENCONTRADO, mudouOCep } from '@/lib/cep'
import { CampoDoFuso } from '@/components/shared/campo-do-fuso'
import { separarNumero } from '@/lib/unidades/endereco-com-numero'
import { Dica } from '@/components/shared/dica'

const ESTADOS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
  'MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN',
  'RS','RO','RR','SC','SP','SE','TO',
]

interface BranchData {
  id:                 string
  name:               string
  document:           string | null
  state_registration: string | null
  email:              string | null
  phone:              string | null
  address:            string | null
  city:               string | null
  state:              string | null
  zip_code:           string | null
  horario?:           unknown
  fuso?:              string | null
}

interface Props {
  branch: BranchData
}

export function BranchEditForm({ branch }: Props) {
  const boundAction = updateBranch.bind(null, branch.id)
  const [formState, action, pending] = useActionState(boundAction, undefined)

  // A2 da 64ª: a máscara guarda 11 dígitos; o campo diz o que ficou (null: nada a avisar).
  const [telefoneCortado, setTelefoneCortado] = useState<string | null>(null)
  // O Número à parte, como na unidade nova (D9 da 13ª, F70): o endereço gravado
  // é "Logradouro, 123 — Bairro", e se separa para editar.
  const [address, setAddress] = useState(() => separarNumero(branch.address).endereco)
  const [numero,  setNumero]  = useState(() => separarNumero(branch.address).numero)
  const [city,    setCity]    = useState(branch.city    ?? '')
  const [uf,      setUf]      = useState(branch.state   ?? '')
  const [zipCode, setZipCode] = useState(branch.zip_code ? maskCEPDigitando(branch.zip_code) : '')
  const [cepLoading, setCepLoading] = useState(false)
  const [cepError,   setCepError]   = useState<string | null>(null)

  // UN-07: o bairro que entrou no logradouro pela busca do CEP, até a pessoa mexer no campo.
  const [bairroDoCep, setBairroDoCep] = useState<string | null>(null)

  // Busca o endereço assim que o CEP chega a 8 dígitos, sem esperar sair do
  // campo (J-5) — como o setup. O mesmo CEP não busca duas vezes.
  const [cepBuscado, setCepBuscado] = useState('')
  // D2 da 75ª (UN-08): o CEP buscado não foi achado; redigitado, o aviso volta (a busca não se repete).
  const [cepNaoAchou, setCepNaoAchou] = useState(false)
  async function buscarCep(valor: string) {
    const digits = valor.replace(/\D/g, '')
    if (digits.length !== 8 || digits === cepBuscado) return
    setCepBuscado(digits)
    setCepLoading(true)
    setCepError(null)
    const result = await fetchCep(valor)
    setCepLoading(false)
    setCepNaoAchou(!result)
    if (!result) {
      setCepError(CEP_NAO_ENCONTRADO)
      return
    }
    if (result.address) setAddress(result.address)
    setBairroDoCep(result.address ? result.neighborhood : null)
    setCity(result.city)
    setUf(result.uf)
  }

  return (
    <form action={action} onSubmit={enviarSemLimpar(action)} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

      {/* -- Identificação -- */}
      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p className="overline" style={{ marginBottom: 4 }}>Identificação</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <label className="overline" htmlFor="be-name">Nome da unidade *</label>
          <input
            id="be-name" name="name" type="text" required className="field"
            defaultValue={branch.name}
            placeholder="Ex: BellarisOS Pinheiros"
          />
        </div>

        <div className="form-2col">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-phone">Telefone</label>
            <input id="be-phone" name="phone" type="tel" className="field"
              defaultValue={branch.phone ? maskPhoneDigitando(branch.phone) : ''}
              onChange={e => { const ficou = maskPhoneDigitando(e.target.value); setTelefoneCortado(passaDaMascaraDoTelefone(e.target.value) ? ficou : null); e.target.value = ficou }}
              placeholder="(00) 00000-0000" />
            {telefoneCortado && <AvisoDosDigitosAMais ficou={telefoneCortado} />}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-email">E-mail</label>
            <input id="be-email" name="email" type="email" className="field"
              defaultValue={branch.email ?? ''}
              placeholder="contato@bellaris.com" />
          </div>
        </div>
      </section>

      {/* -- Documentos fiscais -- */}
      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p className="overline" style={{ marginBottom: 4 }}>Documentos fiscais</p>

        <div className="form-2col">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-doc">CNPJ</label>
            <input id="be-doc" name="document" type="text" className="field"
              defaultValue={branch.document ?? ''}
              placeholder="00.000.000/0001-00" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-ie">Inscrição Estadual (opcional)</label>
            <input id="be-ie" name="state_registration" type="text" className="field"
              defaultValue={branch.state_registration ?? ''}
              placeholder="000.000.000.000" />
          </div>
        </div>
      </section>

      {/* -- Endereço -- */}
      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p className="overline" style={{ marginBottom: 4 }}>Endereço</p>

        {/* Inputs hidden — garantem que o FormData carrega os valores do estado React */}
        <input type="hidden" name="zip_code" value={zipCode} />
        <input type="hidden" name="address"  value={address} />
        <input type="hidden" name="city"     value={city} />
        <input type="hidden" name="state"    value={uf} />

        {/* CEP — busca primeiro */}
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 16, alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-zip">
              CEP
              {cepLoading && (
                <Loader2 size={11} style={{ marginLeft: 6, display: 'inline', animation: 'spin 1s linear infinite', verticalAlign: 'middle' }} />
              )}
            </label>
            <input
              id="be-zip" type="text" className="field"
              value={zipCode}
              inputMode="numeric"
              onChange={e => { const v = maskCEPDigitando(e.target.value); setZipCode(v); if (mudouOCep(v, cepBuscado)) setCepError(null); else if (cepNaoAchou) setCepError(CEP_NAO_ENCONTRADO); void buscarCep(v) }}
              onBlur={() => void buscarCep(zipCode)}
              placeholder="00000-000"
              maxLength={9}
            />
          </div>
          {cepError && (
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', marginBottom: 2 }}>
              {cepError}
            </p>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-address">Logradouro</label>
            <input id="be-address" type="text" className="field"
              value={address}
              onChange={e => { setAddress(e.target.value); setBairroDoCep(null) }}
              placeholder="Rua das Flores — Bairro"
              aria-describedby={avisoDoBairroDoCep(bairroDoCep) ? 'be-address-confira' : undefined} />
            {avisoDoBairroDoCep(bairroDoCep) && (
              <p id="be-address-confira" data-confira-o-bairro style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                {avisoDoBairroDoCep(bairroDoCep)}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-number">Número</label>
            <input id="be-number" name="address_number" type="text" className="field" inputMode="numeric" placeholder="123"
              value={numero} onChange={e => setNumero(e.target.value)} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-city">Cidade</label>
            <input id="be-city" type="text" className="field"
              value={city}
              onChange={e => setCity(e.target.value)}
              placeholder="Nome da cidade" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label className="overline" htmlFor="be-state">UF</label>
            <select id="be-state" className="field"
              value={uf}
              onChange={e => setUf(e.target.value)}
            >
              <option value="">—</option>
              {ESTADOS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        {/* A21 da 20ª (princípio 2): sem a UF a unidade salva, e a tela avisa. A28 da 22ª: e o CEP sem cidade pede a cidade e a UF. */}
        {/* A2 da 75ª (princípio 7): com o "CEP não encontrado" à vista, um aviso só. */}
        {(cepError ? null : avisoDoEnderecoQueFalta({ cep: zipCode, cidade: city, uf })) && (
          <p data-uf-que-falta role="status" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)', margin: 0 }}>
            {avisoDoEnderecoQueFalta({ cep: zipCode, cidade: city, uf })}
          </p>
        )}
        {/* F62: o fuso da unidade; o estado do CEP só SUGERE (nada se move sozinho). */}
        <CampoDoFuso id="be-fuso" modo="sugere" valorInicial={branch.fuso} uf={uf} cidade={city} />
      </section>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* O "para que serve" mora na dica ao lado do título (2026-11-16). */}
        <p className="overline" style={{ marginBottom: 4, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>Horário de funcionamento</span>
          <Dica rotulo="Sobre o horário de funcionamento">
            Os horários livres da agenda e do app da cliente, e a ocupação, seguem este horário.
          </Dica>
        </p>
        <EditorDeHorario nome="horario" valor={normalizarHorario(branch.horario)} />
      </section>

      {/* Feedback + Submit */}
      {formState && 'error' in formState && (
        <p style={{
          color: 'var(--warning)', background: 'var(--warning-soft)',
          borderRadius: 'var(--radius-field-token)', padding: '8px 12px',
          fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
        }}>
          {formState.error}
        </p>
      )}

      {formState && 'success' in formState && formState.success && (
        <p style={{
          color: 'var(--success)', background: 'var(--success-soft)',
          borderRadius: 'var(--radius-field-token)', padding: '8px 12px',
          fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
        }}>
          Dados salvos com sucesso.
        </p>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" disabled={pending} className="btn-primary" style={{ gap: 7 }}>
          <Save size={14} />
          {pending ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </div>
    </form>
  )
}
