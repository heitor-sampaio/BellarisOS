'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, Trash2, ClipboardList, FileText, Eye } from 'lucide-react'
import { ConstrutorDeFicha, FormPreviewModal, type ExistingForm } from '@/components/admin/construtor-de-ficha'
import { criarFicha, atualizarFicha, apagarFicha, definirFichaAtiva } from '@/actions/fichas'
import type { AnamnesisRow } from '@/lib/anamnesis'
import { Dica } from '@/components/shared/dica'

/**
 * Configurações → Fichas → "Fichas de atendimento" (FC1 do Bloco Fichas, o
 * Heitor, 2026-11-13: as dos procedimentos se chamam "Fichas de atendimento";
 * a da cliente, logo acima, é a "Ficha de saúde").
 *
 * Eram DUAS telas idênticas — "Anamnese" e "Atendimento" —, as duas casca fina
 * em volta do mesmo componente genérico, diferindo só nos rótulos. Quem montava
 * uma ficha tinha de decidir antes de qual tipo ela era, e a escolha não mudava
 * nada. Em 2026-09-25 viraram uma só, e o genérico virou esta tela: com um
 * assunto só, a indireção não tinha mais o que abstrair.
 */
export interface ItemDeFicha {
  id:       string
  name:     string
  rows:     AnamnesisRow[]
  isActive: boolean
}

function fieldCount(rows: AnamnesisRow[]): number {
  return rows.reduce((s, r) => s + r.fields.length, 0)
}

interface Props {
  forms: ItemDeFicha[]
  /** O planejador de injetáveis fora do plano: o construtor não oferece o campo. */
  semInjetaveis?: boolean
  /** O editor abriu (true) ou fechou (false) — a aba tira a ficha de saúde da tela (A2 da 34ª). */
  aoEditar?: (aberto: boolean) => void
  /** D1 da 66ª (CG-17): quem tem as Fichas em Ver lê cada ficha ("Ver"), sem criar, editar, ativar nem excluir. */
  soLeitura?: boolean
}

type View =
  | { mode: 'list' }
  | { mode: 'new' }
  | { mode: 'edit'; form: ExistingForm }

export function SettingsFichas({ forms, semInjetaveis = false, aoEditar, soLeitura = false }: Props) {
  const router = useRouter()
  const [view, setViewDaTela] = useState<View>({ mode: 'list' })
  const [busy, setBusy] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [vendo, setVendo] = useState<ItemDeFicha | null>(null)
  const setView = (v: View) => { setViewDaTela(v); aoEditar?.(v.mode !== 'list') }

  function done() {
    setView({ mode: 'list' })
    router.refresh()
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Excluir a ficha de atendimento "${name}"? Os procedimentos que a usam ficam sem ficha de atendimento.`)) return
    setBusy(id); setErro(null)
    const r = await apagarFicha(id)
    setBusy(null)
    if (r.error) { setErro(r.error); return }
    router.refresh()
  }

  async function toggleActive(f: ItemDeFicha) {
    setBusy(f.id); setErro(null)
    const r = await definirFichaAtiva(f.id, !f.isActive)
    setBusy(null)
    if (r.error) { setErro(r.error); return }
    router.refresh()
  }

  if (view.mode !== 'list' && !soLeitura) {
    return (
      <div className="card" style={{ padding: '20px 11px' }}>
        <ConstrutorDeFicha
          existing={view.mode === 'edit' ? view.form : null}
          onDone={done}
          createAction={criarFicha}
          updateAction={atualizarFicha}
          semInjetaveis={semInjetaveis}
          nomeDaFicha="ficha de atendimento"
        />
      </div>
    )
  }

  return (
    <section data-fichas-de-atendimento aria-labelledby="titulo-fichas-de-atendimento" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        {/* O "onde se liga e quem preenche" mora na dica (2026-11-16 — era um parágrafo fixo); fora do <h3>. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: 560 }}>
          <h3 id="titulo-fichas-de-atendimento" style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>
            Fichas de atendimento
          </h3>
          <Dica rotulo="Sobre as fichas de atendimento">
            Monte a ficha de atendimento e escolha uma em cada procedimento, no campo “Ficha de atendimento”. Quem
            atende a preenche durante o atendimento — se o procedimento for uma avaliação, os campos são os da avaliação.
          </Dica>
        </div>
        {!soLeitura && (
          <button type="button" className="btn-primary" onClick={() => setView({ mode: 'new' })}>
            <Plus size={15} /> Nova ficha de atendimento
          </button>
        )}
      </div>

      {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600 }}>{erro}</p>}

      {forms.length === 0 ? (
        <div className="card" style={{ padding: '40px 24px', textAlign: 'center' }}>
          <div style={{ width: 48, height: 48, borderRadius: 'var(--radius-squircle)', background: 'var(--brand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <ClipboardList size={22} color="var(--brand)" />
          </div>
          <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Nenhuma ficha de atendimento ainda</p>
          {!soLeitura && <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>Crie a primeira e escolha-a no procedimento.</p>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {forms.map(f => (
            <div key={f.id} className="card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--brand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <FileText size={17} color="var(--brand)" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>{f.name}</p>
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  {fieldCount(f.rows)} campo{fieldCount(f.rows) !== 1 ? 's' : ''}
                  {!f.isActive && ' · inativa'}
                </p>
              </div>
              {/* A4 da 47ª (design.md, "O selo não se clica"): o selo diz o estado;
                  desativar e ativar são comandos com nome (um clique no selo desativava a ficha). */}
              <span data-selo-da-ficha className={f.isActive ? 'chip chip-success' : 'chip chip-muted'}>
                {f.isActive ? 'Ativa' : 'Inativa'}
              </span>
              {soLeitura ? (
                <button type="button" data-ver-ficha className="btn-secondary" onClick={() => setVendo(f)}>
                  <Eye size={14} /> Ver
                </button>
              ) : (<>
              <button type="button" data-ativar-ficha={f.isActive ? undefined : ''} data-desativar-ficha={f.isActive ? '' : undefined}
                className={f.isActive ? 'btn-ghost' : 'btn-secondary'} onClick={() => toggleActive(f)} disabled={busy === f.id}>
                {f.isActive ? 'Desativar' : 'Ativar'}
              </button>
              <button
                type="button" title="Editar a ficha de atendimento"
                onClick={() => setView({ mode: 'edit', form: { id: f.id, name: f.name, rows: f.rows } })}
                style={iconBtn}
              >
                <Pencil size={14} />
              </button>
              <button type="button" title="Excluir a ficha de atendimento" onClick={() => handleDelete(f.id, f.name)} disabled={busy === f.id} style={{ ...iconBtn, color: 'var(--danger)' }}>
                <Trash2 size={14} />
              </button>
              </>)}
            </div>
          ))}
        </div>
      )}
      {vendo && <FormPreviewModal name={vendo.name} rows={vendo.rows} onClose={() => setVendo(null)} />}
    </section>
  )
}

const iconBtn: React.CSSProperties = {
  width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text-muted)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
}
