'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ClipboardCheck, Eye, Pencil } from 'lucide-react'
import { ConstrutorDeFicha, FormPreviewModal } from '@/components/admin/construtor-de-ficha'
import { salvarFichaDePreAtendimento, definirEnvioDoPreAtendimento } from '@/actions/pre-atendimento'
import { TIPOS_FORA_DO_PRE_ATENDIMENTO } from '@/lib/anamnese-geral'
import { PERGUNTAS_DE_INJETAVEIS } from '@/lib/pre-atendimento/modelo-de-injetaveis'
import type { AnamnesisRow } from '@/lib/anamnesis'
import { Dica } from '@/components/shared/dica'
import { avisoDoPrazoDaRede } from '@/lib/configuracoes/prazos-da-rede'

/**
 * Configurações → Fichas → a ficha de pré-atendimento (2026-10-20): UMA por
 * rede, com as perguntas sobre a PESSOA, que a cliente responde ao ser
 * agendada (pelo app ou pelo link) e a equipe vê na sessão. Aqui a rede edita
 * as perguntas e decide se a ficha é mandada e por quanto tempo a resposta vale.
 */
export function SettingsPreAtendimento({ ficha, envio, validadeMeses, podePersonalizar, aoEditar, soLeitura = false }: {
  ficha: { id: string; name: string; rows: AnamnesisRow[] } | null
  envio: boolean
  validadeMeses: number
  /** Personalizar fichas é do plano (`fichas`): fora dele, a ficha fica como está. */
  podePersonalizar: boolean
  /** O editor das perguntas abriu (true) ou fechou (false) — a aba tira as fichas de atendimento da tela (A2 da 34ª). */
  aoEditar?: (aberto: boolean) => void
  /** D1 da 66ª (CG-17): só para ler — as perguntas se veem, o envio fica travado e nada se salva. */
  soLeitura?: boolean
}) {
  const router = useRouter()
  const [vendo, setVendo] = useState(false)
  const idEnvio = useId()
  const idValidade = useId()
  const [editando, setEditandoNaTela] = useState(false)
  const setEditando = (v: boolean) => { setEditandoNaTela(v); aoEditar?.(v) }
  const [ligado, setLigado] = useState(envio)
  const [meses, setMeses] = useState(String(validadeMeses))
  const [salvando, iniciar] = useTransition()
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const perguntas = (ficha?.rows ?? []).reduce((s, r) => s + r.fields.filter(f => f.type !== 'section').length, 0)
  // Acima de 36 meses avisa e salva (o Heitor, 25/11: "Se não for impossível,
  // ainda que improvável, pode ser feito.").
  const acimaDoComum = avisoDoPrazoDaRede('pre_atendimento_validade_meses', meses.trim() ? Number(meses) : Number.NaN)

  function salvarEnvio() {
    setAviso(null)
    iniciar(async () => {
      const r = await definirEnvioDoPreAtendimento({ envio: ligado, validadeMeses: Number(meses) })
      setAviso('error' in r ? { tipo: 'erro', texto: r.error } : { tipo: 'ok', texto: 'Envio salvo.' })
      if (!('error' in r)) router.refresh()
    })
  }

  if (editando && ficha && !soLeitura) {
    return (
      <div className="card" style={{ padding: '20px 11px' }} data-pre-atendimento>
        <ConstrutorDeFicha
          existing={ficha}
          onSaved={() => setAviso({ tipo: 'ok', texto: 'Ficha de saúde salva.' })}
          onDone={() => { setEditando(false); router.refresh() }}
          updateAction={salvarFichaDePreAtendimento}
          tiposFora={TIPOS_FORA_DO_PRE_ATENDIMENTO}
          nomeFixo
          nomeDaFicha="ficha de saúde"
          // A30 da 11ª: o modelo de injetáveis é OPÇÃO — a clínica acrescenta (princípio 6).
          modelos={[{ rotulo: 'Acrescentar as perguntas de injetáveis', rows: PERGUNTAS_DE_INJETAVEIS }]}
        />
      </div>
    )
  }

  return (
    <section className="card pre-atendimento-config" data-pre-atendimento aria-labelledby={`${idEnvio}-titulo`}>
      <div className="pre-atendimento-config-cabeca">
        <span className="pre-atendimento-config-icone" aria-hidden="true"><ClipboardCheck size={18} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* O que é a ficha mora na dica (2026-11-16 — era um parágrafo fixo); fora do <h3>. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h3 id={`${idEnvio}-titulo`} className="pre-atendimento-config-titulo">Ficha de saúde</h3>
            <Dica rotulo="Sobre a ficha de saúde">
              As perguntas sobre a cliente — alergias, medicamentos, condições de saúde —, iguais para qualquer
              atendimento. Ela responde antes de chegar, pelo app ou por um link, e a equipe confere na sessão.
            </Dica>
          </div>
          <p className="pre-atendimento-config-texto" style={{ marginTop: 4 }}>
            {perguntas === 1 ? '1 pergunta' : `${perguntas} perguntas`}
          </p>
        </div>
        {soLeitura ? ficha && (
          <button type="button" className="btn-secondary" data-ver-perguntas onClick={() => setVendo(true)}>
            <Eye size={14} /> Ver perguntas
          </button>
        ) : podePersonalizar && ficha && (
          <button type="button" className="btn-secondary" onClick={() => setEditando(true)}>
            <Pencil size={14} /> Editar perguntas
          </button>
        )}
      </div>
      {vendo && ficha && <FormPreviewModal name={ficha.name} rows={ficha.rows} onClose={() => setVendo(false)} />}

      {/* D1 da 66ª: quem só lê vê o envio e a validade como estão, travados. */}
      <fieldset disabled={soLeitura} className="pre-atendimento-config-envio" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <label htmlFor={idEnvio} className="pre-atendimento-config-opcao">
          <input id={idEnvio} type="checkbox" disabled={soLeitura} checked={ligado} onChange={e => setLigado(e.target.checked)} />
          <span>Mandar a ficha quando a cliente for agendada</span>
        </label>
        <div className="pre-atendimento-config-validade">
          {/* O que a validade faz mora na dica ao lado do rótulo (2026-11-16 — era uma linha embaixo do campo). */}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)' }}>
            <label htmlFor={idValidade} className="field-label">Validade das respostas (meses)</label>
            <Dica rotulo="Sobre a validade das respostas">
              Dentro da validade, a cliente só confirma se algo mudou; depois dela, responde a ficha inteira.
            </Dica>
          </span>
          <input id={idValidade} className="field" type="number" disabled={soLeitura} inputMode="numeric" min={1} step={1}
            value={meses} onChange={e => setMeses(e.target.value)} />
          {acimaDoComum && (
            <span role="status" data-acima-do-comum="pre_atendimento_validade_meses" style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
              {acimaDoComum}
            </span>
          )}
        </div>
        {!soLeitura && <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary" disabled={salvando} onClick={salvarEnvio}>
            {salvando ? 'Salvando…' : 'Salvar o envio'}
          </button>
          {aviso && (
            <span role="status" style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-semibold)', color: aviso.tipo === 'ok' ? 'var(--success)' : 'var(--danger)' }}>
              {aviso.texto}
            </span>
          )}
        </div>}
      </fieldset>
    </section>
  )
}
