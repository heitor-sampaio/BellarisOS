'use client'

import { prazoDeResposta } from '@/lib/lgpd/prazo'
import { CONTEUDO_DO_PRONTUARIO, oQueOPedidoLeva, rotuloDoProntuarioNoApp } from '@/lib/lgpd/situacao-do-prontuario'
import { oQueOPacoteTrazNoApp } from '@/lib/lgpd/fidelidade-no-pacote'
import { useActionState, useState, useTransition } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import { requestDataExport, getExportDownloadUrls, type LgpdRequestRow } from '@/actions/lgpd'
import { ShieldCheck, Download, FileText, FileJson, Loader2 } from 'lucide-react'
import { Dica } from '@/components/shared/dica'
import { useFalaDaRede, useNomeDaRede } from '@/components/client-portal/rede-do-portal'

interface Props {
  requests: LgpdRequestRow[]
  /**
   * D2 da 72ª (FU-05: a LGPD é da rede e usa o fuso da rede): o pedido, o prazo e o "Disponível até"
   * no relógio da REDE, como o PDF e a ficha. O do portal (a unidade do endereço) dava outro dia na virada.
   */
  fusoDaRede: string
  /** D1 da 75ª (PG-02): com a fidelidade desligada, o cartão não fala dos pontos. */
  fidelidadeLigada: boolean
}

const STATUS_CHIP: Record<string, { label: string; color: string; bg: string }> = {
  pending:    { label: 'Em preparo',  color: 'var(--warning)',    bg: 'var(--warning-soft)' },
  processing: { label: 'Em preparo',  color: 'var(--warning)',    bg: 'var(--warning-soft)' },
  completed:  { label: 'Pronto',      color: 'var(--success)',    bg: 'var(--success-soft)' },
  failed:     { label: 'Falhou',      color: 'var(--danger)',           bg: 'var(--danger-soft)' },
}

// D9 da 44ª (LG-07): o rótulo vem de `rotuloDoProntuarioNoApp`, com as palavras do pacote (o negado diz por quê).
const MEDICAL_CHIP: Record<string, { label: string; color: string; bg: string }> = {
  pending:  { label: rotuloDoProntuarioNoApp('pending')!,  color: 'var(--warning)',    bg: 'var(--warning-soft)' },
  approved: { label: rotuloDoProntuarioNoApp('approved')!, color: 'var(--success)',    bg: 'var(--success-soft)' },
  denied:   { label: rotuloDoProntuarioNoApp('denied')!,   color: 'var(--text-muted)', bg: 'var(--hairline)' },
}

function Chip({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <span style={{
      fontSize: 'var(--text-overline)', fontWeight: 700, padding: '5px 10px',
      borderRadius: 'var(--radius-chip-token)', color, background: bg, whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}

/**
 * O prazo da rede para responder sobre o prontuário (A60): a conta de `lib/lgpd/prazo`,
 * com o ano (D12; crm-inbox:LG-05, DD/MM/AAAA — como a aba LGPD da rede).
 */
const prazoDaRede = (iso: string, fuso?: string) => prazoDeResposta(iso, true, fuso)

function fmt(iso: string | null, fuso = 'America/Sao_Paulo') {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: fuso })
}

function DownloadRow({ request, fuso }: { request: LgpdRequestRow; fuso: string }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function open(kind: 'pdf' | 'json') {
    setError(null)
    start(async () => {
      const res = await getExportDownloadUrls(request.id)
      if (res.error) { setError(res.error); return }
      const url = kind === 'pdf' ? res.pdf : res.json
      // A11 da 67ª (o Heitor, 03/12, à R89): o endereço é do sistema, que confere
      // de novo e redireciona para o link assinado gerado na hora. O link baixa
      // (Content-Disposition): navegar não sai da tela. No app Android, o link
      // de fora abre no navegador do aparelho, que baixa.
      if (url) window.location.href = url
      else setError('Arquivo indisponível.')
    })
  }

  const btn = {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '9px 14px', borderRadius: 'var(--radius-field-token)',
    border: '1px solid var(--border)', background: 'var(--surface)',
    color: 'var(--text)', fontWeight: 700, fontSize: 'var(--text-sm-sz)', cursor: 'pointer',
  } as const

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => open('pdf')} disabled={pending} style={btn}>
          {pending ? <Loader2 size={14} /> : <FileText size={14} />} Baixar relatório (PDF)
        </button>
        <button type="button" onClick={() => open('json')} disabled={pending} style={btn}>
          <FileJson size={14} /> Baixar dados (JSON)
        </button>
      </div>
      {request.expires_at && (
        <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', margin: 0 }}>
          Disponível até {fmt(request.expires_at, fuso)}.
        </p>
      )}
      {error && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', margin: 0 }}>{error}</p>}
    </div>
  )
}

export function DataRequestCard({ requests, fusoDaRede: fuso, fidelidadeLigada }: Props) {
  const oQueTraz = oQueOPacoteTrazNoApp(fidelidadeLigada)
  const [state, action, pending] = useActionState(requestDataExport, null)
  // D13 (CA1): a liberação do prontuário é da rede, pelo nome; A23: a quem pedir para apagar os dados.
  const fala = useFalaDaRede()
  const nomeDaRede = useNomeDaRede()
  const daRede = nomeDaRede ? `de ${nomeDaRede}` : 'da rede'

  const openRequest = requests.find(r => r.status === 'pending' || r.status === 'processing')
  const latestDone  = requests.find(r => r.status === 'completed' && r.has_files)
  // Pronto o pacote GERAL e o prontuário ainda em análise (J-65): o pedido
  // continua em andamento — quando a clínica decidir, o MESMO pacote é
  // refeito. Não é "Pronto", e pedir de novo não cabe.
  const prontuarioEmAnalise = !!latestDone && latestDone.include_medical && latestDone.medical_status === 'pending'
  const emAndamento = !!openRequest || prontuarioEmAnalise

  return (
    <div className="card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>

      <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: 'var(--text-muted)' }}>
        <ShieldCheck size={17} style={{ color: 'var(--brand)' }} />
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, letterSpacing: '-0.02em', margin: 0, color: 'var(--text)' }}>
          Meus dados pessoais
        </h2>
        {/* A apresentação mora na dica (docs/regras/design.md, "A explicação mora na dica"). */}
        <Dica rotulo="Sobre a cópia dos seus dados">
          Você pode pedir uma cópia de tudo o que guardamos sobre você — {oQueTraz.dica}. Preparamos o arquivo e
          avisamos aqui quando estiver pronto.
        </Dica>
      </div>

      {openRequest ? (
        <div data-pedido-lgpd="em-preparo" style={{
          display: 'flex', flexDirection: 'column', gap: 8,
          padding: '14px 16px', borderRadius: 'var(--radius-field-token)',
          background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Chip {...STATUS_CHIP[openRequest.status]!} />
            {openRequest.include_medical && MEDICAL_CHIP[openRequest.medical_status] && (
              <Chip {...MEDICAL_CHIP[openRequest.medical_status]!} />
            )}
          </div>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', margin: 0, lineHeight: 1.5 }}>
            {/* A34 da 26ª: com dois pedidos na tela, cada um diz o que é. */}
            Pedido de {fmt(openRequest.requested_at, fuso)}, {oQueOPedidoLeva(openRequest.include_medical)}. Estamos reunindo seus dados: costuma ficar
            pronto em poucos minutos, e os arquivos aparecem aqui.
            {openRequest.include_medical && openRequest.medical_status === 'pending'
              ? ` A parte do prontuário depende da liberação ${daRede}, que responde até ${prazoDaRede(openRequest.requested_at, fuso)} (15 dias do pedido).`
              : ''}
          </p>
        </div>
      ) : prontuarioEmAnalise ? null : (
        <form action={action} onSubmit={enviarSemLimpar(action)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* O porquê da espera mora na dica, ao lado — fora do <label>, que não leva botão dentro. */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, color: 'var(--text-muted)' }}>
            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: 9,
              fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 1.5, cursor: 'pointer',
            }}>
              <input
                type="checkbox"
                name="include_medical"
                style={{ marginTop: 2, accentColor: 'var(--brand)', width: 15, height: 15 }}
              />
              <span>
                Incluir também meu prontuário: {CONTEUDO_DO_PRONTUARIO}.
              </span>
            </label>
            <Dica rotulo="Sobre o prontuário no pedido">
              Esta parte passa por liberação da equipe antes de ser enviada.
            </Dica>
          </div>

          <button
            type="submit"
            disabled={pending}
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              padding: '13px 16px', borderRadius: 'var(--radius-field-token)', border: 'none',
              background: 'var(--brand)', color: 'var(--surface)',
              fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: pending ? 'default' : 'pointer',
              boxShadow: 'var(--shadow-brand-btn)',
              opacity: pending ? 0.7 : 1,
            }}
          >
            <Download size={15} />
            {pending ? 'Registrando…' : 'Solicitar meus dados'}
          </button>

          {state?.error   && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', margin: 0 }}>{state.error}</p>}
          {state?.success && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', margin: 0 }}>
              Solicitação registrada. Avisaremos aqui assim que o arquivo estiver pronto.
            </p>
          )}
        </form>
      )}

      {latestDone && (
        <div data-pedido-lgpd="pronto" style={{ borderTop: '1px solid var(--hairline)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {prontuarioEmAnalise
              ? <Chip label="Parte geral pronta" color="var(--success)" bg="var(--success-soft)" />
              : <Chip {...STATUS_CHIP.completed!} />}
            {latestDone.include_medical && MEDICAL_CHIP[latestDone.medical_status] && (
              <Chip {...MEDICAL_CHIP[latestDone.medical_status]!} />
            )}
            <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
              Pedido de {fmt(latestDone.requested_at, fuso)}, {oQueOPedidoLeva(latestDone.include_medical)}
            </span>
          </div>
          {prontuarioEmAnalise && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', margin: 0, lineHeight: 1.5 }}>
              Você já pode baixar {oQueTraz.jaPode}. O prontuário depende da liberação {daRede}, que responde até {prazoDaRede(latestDone.requested_at, fuso)} (15 dias do pedido): quando ela decidir, o arquivo é refeito aqui.
            </p>
          )}
          <DownloadRow request={latestDone} fuso={fuso} />
        </div>
      )}

      {requests.some(r => r.status === 'failed') && !emAndamento && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0 }}>
          A última tentativa não foi concluída. Você pode solicitar novamente.
        </p>
      )}

      {/* A23 (LG-01, LG-03; decisão do Claude, 25/11): apagar os dados e retirar o consentimento
          não se pedem pelo app — a linha diz a quem pedir, pelo nome da rede. */}
      <p data-lgpd-a-rede style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
        Para apagar os seus dados ou retirar o seu consentimento, {fala.faleCom}.
      </p>
    </div>
  )
}
