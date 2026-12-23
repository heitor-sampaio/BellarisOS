'use client'

import { useEffect, useState, useTransition } from 'react'
import { definirMinhaPreferencia, definirPreferencia, perguntaDasCampanhas, preferenciaDaFicha } from '@/actions/preferencia-de-campanha'
import type { Preferencia, SituacaoDaPreferencia } from '@/lib/campanhas/preferencia'

const ORIGEM: Record<Preferencia['origem'], string> = {
  ficha: 'pela ficha', cadastro: 'no cadastro', portal: 'pelo app', importacao: 'pela planilha', resposta: 'respondendo à campanha', meta: 'pelo WhatsApp',
}
const quando = (p: Preferencia) =>
  `${p.situacao === 'SAIU' ? 'Saiu' : 'Aceitou'} em ${new Date(p.em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}, ${ORIGEM[p.origem]}${p.por_nome && p.origem !== 'portal' ? ` (${p.por_nome})` : ''}`

function Escolha({ preferencia, rotulos, desligado, aoEscolher, detalhe }: {
  preferencia: Preferencia | null; rotulos: Record<SituacaoDaPreferencia, string>; desligado?: boolean; detalhe?: boolean
  aoEscolher: (s: SituacaoDaPreferencia) => Promise<{ error?: string; preferencia?: Preferencia | null }>
}) {
  const [atual, setAtual] = useState(preferencia)
  const [erro, setErro] = useState<string | null>(null)
  const [indo, startTransition] = useTransition()
  const escolher = (s: SituacaoDaPreferencia) => startTransition(async () => {
    const r = await aoEscolher(s)
    setErro(r.error ?? null)
    if (!r.error) setAtual(r.preferencia ?? null)
  })
  return (
    <div data-campanhas-por-whatsapp>
      <p className="overline" style={{ marginBottom: 10 }}>Campanhas por WhatsApp</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['ACEITOU', 'SAIU'] as const).map(s => (
          <button key={s} type="button" disabled={desligado || indo} aria-pressed={atual?.situacao === s}
            className={atual?.situacao === s ? 'chip-filtro is-ativo' : 'chip-filtro'} onClick={() => escolher(s)}>{rotulos[s]}</button>
        ))}
      </div>
      {detalhe && <p style={{ marginTop: 6, fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>{atual ? quando(atual) : 'Sem registro'}</p>}
      {erro && <p role="alert" style={{ marginTop: 6, fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>{erro}</p>}
    </div>
  )
}

/** Na aba Dados. Vale para o celular; por isso lê de novo quando o telefone da ficha muda. */
export function CampanhasNaFicha({ clientId, telefone, podeEditar }: { clientId: string; telefone: string | null; podeEditar: boolean }) {
  const [lida, setLida] = useState<{ chave: string; r: Awaited<ReturnType<typeof preferenciaDaFicha>> } | null>(null)
  const chave = `${clientId}|${telefone ?? ''}`
  useEffect(() => {
    let vale = true
    preferenciaDaFicha(clientId).then(r => { if (vale) setLida({ chave, r }) }).catch(() => {})
    return () => { vale = false }
  }, [clientId, chave])
  if (!lida?.r?.temTelefone || lida.chave !== chave) return null
  return <Escolha key={chave} preferencia={lida.r.preferencia} rotulos={{ ACEITOU: 'Recebe', SAIU: 'Não recebe' }} desligado={!podeEditar} detalhe aoEscolher={s => definirPreferencia(clientId, s)} />
}

export function CampanhasNoPortal({ preferencia }: { preferencia: Preferencia | null }) {
  return <Escolha preferencia={preferencia} rotulos={{ ACEITOU: 'Quero receber', SAIU: 'Não quero receber' }} aoEscolher={s => definirMinhaPreferencia(s === 'ACEITOU')} />
}

/** No Novo cliente: marcada, grava que ela aceitou. */
export function AceitaCampanhasNoCadastro() {
  const [mostra, setMostra] = useState(false)
  useEffect(() => { perguntaDasCampanhas().then(setMostra).catch(() => {}) }, [])
  if (!mostra) return null
  return (
    <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 'var(--text-xs-sz)', color: 'var(--text)', fontWeight: 'var(--weight-bold)' }}>
      <input type="checkbox" name="_campanhas" style={{ accentColor: 'var(--brand)' }} />
      Aceita campanhas por WhatsApp
    </label>
  )
}
