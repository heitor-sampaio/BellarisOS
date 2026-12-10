'use client'

import { useState } from 'react'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { SEM_VENCIMENTO } from '@/lib/financeiro/vencimentos'
import { formatDia } from '@estetica-os/utils'
import Link from 'next/link'
import { FileText, Download, CheckCircle2, Clock3, Star, ChevronRight } from 'lucide-react'
import type { ProcedimentoItem, PagamentoItem, DeAntesDoSistema } from '@/app/[slug]/cliente/historico/page'
import { useFuso } from '@/components/shared/fuso'
import { tituloDoArquivoNoApp, miniaturaNoApp, ROTULO_DOS_ARQUIVOS_NO_APP } from '@/lib/clientes/textos-do-app'

// -- Types ----------------------------------------------------------
type ClientDoc = {
  id:         string
  name:       string
  category:   string
  /** O momento da foto do atendimento (A10 da 18ª: "Uma foto do seu atendimento (depois)"). */
  momento?:   string | null
  file_url:   string
  created_at: string
}

type ConsentDoc = {
  id:         string
  title:      string
  signed_at:  string
  signed_via: string | null
  kind:       'consent'
}

interface Props {
  slug:           string
  procedimentos:  ProcedimentoItem[]
  /** O que veio do sistema de antes (A42 da 10ª): as sessões dos pacotes trazidos e a última visita. */
  deAntes?:       DeAntesDoSistema
  pagamentos:     PagamentoItem[]
  documentos:     ClientDoc[]
  consentimentos: ConsentDoc[]
  /** A aba que abre (A13 da 21ª: o aviso "Foto nova" abre a de Documentos). */
  abaInicial?:    Tab
}

// Estrelas somente-leitura para exibir uma nota já dada. A54 da 8ª: as
// estrelas desenhadas não se liam (o histórico parecia ter só o comentário):
// a nota vai em texto ("4/5") e o grupo se anuncia ("Atendimento: 4 de 5 estrelas").
function MiniStars({ label, value }: { label: string; value: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', fontWeight: 600 }}>{label}</span>
      <span role="img" aria-label={`${label}: ${value} de 5 estrelas`} style={{ display: 'inline-flex', gap: 1 }}>
        {[1, 2, 3, 4, 5].map(n => (
          <Star
            key={n}
            size={12}
            strokeWidth={2}
            color={n <= value ? 'var(--brand)' : 'var(--text-faint)'}
            fill={n <= value ? 'var(--brand)' : 'none'}
            aria-hidden="true"
          />
        ))}
      </span>
      <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text)', fontWeight: 700 }}>{value}/5</span>
    </span>
  )
}

type Tab = 'procedimentos' | 'pagamentos' | 'documentos'

/** Uma parte da linha do procedimento (quem atendeu, unidade, dia): não encolhe ao lado das outras; só quebra se for maior que a linha. */
const PARTE_INTEIRA = { flexShrink: 0, maxWidth: '100%' } as const

const DOC_CATEGORY: Record<string, string> = {
  anamnese:  'Ficha de saúde',
  contrato:  'Contrato',
  foto:      'Foto',
  // A8 da 17ª: a foto do atendimento enviada à cliente saía "Documento".
  foto_clinica: 'Foto',
  laudo:     'Laudo',
  rg:        'RG',
  comprovante: 'Comprovante',
  outro:     'Documento',
}

// -- Component ------------------------------------------------------
export function HistoricoTabs({ slug, procedimentos, deAntes, pagamentos, documentos, consentimentos, abaInicial }: Props) {
  const fuso = useFuso()
  const temDeAntes = !!deAntes && (deAntes.sessoes.length > 0 || !!deAntes.ultimaVisita)
  const [tab, setTab] = useState<Tab>(abaInicial ?? 'procedimentos')

  const TABS: { key: Tab; label: string; count: number }[] = [
    { key: 'procedimentos', label: 'Procedimentos', count: procedimentos.length },
    { key: 'pagamentos',    label: 'Pagamentos',    count: pagamentos.length },
    // A35 da 23ª: "Fotos e arquivos" — "Documentos" é a tela dos termos e contratos.
    { key: 'documentos',    label: ROTULO_DOS_ARQUIVOS_NO_APP, count: documentos.length + consentimentos.length },
  ]

  return (
    <div>
      {/* -- Tab bar ----------------------------------------------- */}
      <div style={{
        display:        'flex',
        borderBottom:   '2px solid var(--hairline)',
        marginBottom:   20,
        gap:            0,
        overflowX:      'auto',
        scrollbarWidth: 'none',
      }}>
        {TABS.map(({ key, label, count }) => {
          const active = tab === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              style={{
                padding:       '10px 16px',
                whiteSpace:    'nowrap',
                fontSize: 'var(--text-base-sz)',
                fontWeight:    active ? 700 : 500,
                color:         active ? 'var(--brand)' : 'var(--text-muted)',
                background:    'transparent',
                border:        'none',
                borderBottom:  active ? '2px solid var(--brand)' : '2px solid transparent',
                marginBottom:  -2,
                cursor:        'pointer',
                display:       'flex',
                alignItems:    'center',
                gap:           6,
              }}
            >
              {label}
              {count > 0 && (
                <span style={{
                  fontSize: 'var(--text-overline)',
                  fontWeight:  700,
                  color:       active ? 'var(--brand)' : 'var(--text-faint)',
                  background:  active ? 'var(--brand-soft)' : 'var(--bg-app)',
                  borderRadius: 10,
                  padding:     '1px 6px',
                }}>
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* -- Procedimentos ------------------------------------------ */}
      {tab === 'procedimentos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {procedimentos.length === 0 && !temDeAntes && (
            <EmptyState message="Nenhum procedimento realizado ainda." />
          )}
          {procedimentos.map(p => {
            const hasRating = p.notas.length > 0 || !!p.feedback
            return (
              <div key={p.id} className="card" style={{ padding: '13px 18px' }}>
                <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)', marginBottom: 3 }}>
                  {p.procedure_name}
                </p>
                {/* Achado 6 da Aurora (01/12): a 390 px as partes se espremiam lado a lado
                    ("Dra. / Ana / Lima"). A linha quebra ENTRE elas, e cada parte fica inteira
                    (só a que não cabe numa linha sozinha quebra dentro dela). */}
                <div data-linha-do-procedimento style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  {p.professional_name && <span data-quem-atendeu style={PARTE_INTEIRA}>{p.professional_name}</span>}
                  {p.unidade && <span data-unidade-do-atendimento style={PARTE_INTEIRA}>{p.unidade}</span>}
                  <span data-dia-do-atendimento style={PARTE_INTEIRA}>
                    {new Date(p.scheduled_at).toLocaleDateString('pt-BR', { timeZone: fuso,
                      day: '2-digit', month: 'short', year: 'numeric',
                    })}
                  </span>
                  {/* D11 da 42ª (AG-24): a hora, e a real do concluído, como a Agenda do app. */}
                  <span data-hora-real={p.horario.includes('concluído') ? '' : undefined}>{p.horario}</span>
                </div>

                {/* Confirmação / avaliação */}
                {!p.confirmed ? (
                  <Link
                    href={`/${slug}/cliente/atendimentos/${p.id}/confirmar`}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 10,
                      fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none',
                      background: 'var(--brand-soft)', padding: '6px 12px', borderRadius: 8,
                    }}
                  >
                    Confirmar e avaliar (opcional) <ChevronRight size={14} />
                  </Link>
                ) : hasRating ? (
                  <div data-avaliacao-dada style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 10 }}>
                    {/* F17-3: a nota do atendimento e a de cada procedimento. */}
                    {p.notas.map(n => <MiniStars key={n.rotulo} label={n.rotulo} value={n.nota} />)}
                    {p.feedback && (
                      <p style={{ flexBasis: '100%', fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        “{p.feedback}”
                      </p>
                    )}
                  </div>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 10, fontSize: 'var(--text-xs-sz)', color: 'var(--success)', fontWeight: 700 }}>
                    <CheckCircle2 size={12} /> Confirmado
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}

          {/* A42 da 10ª: o que veio de antes do sistema, por último (é o mais antigo). */}
          {tab === 'procedimentos' && temDeAntes && (
            <div data-de-antes-do-sistema className="card" style={{ padding: '13px 18px', marginTop: 8, background: 'var(--bg-app)' }}>
              <p className="overline" style={{ marginBottom: 6 }}>Antes do sistema</p>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3, fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                {deAntes!.sessoes.map((s, i) => (
                  <li key={i}>{s.quantas} {s.quantas === 1 ? 'sessão' : 'sessões'} de {s.procedimento}, do pacote que você trouxe</li>
                ))}
                {deAntes!.ultimaVisita && <li>Última visita antes do sistema: {formatDia(deAntes!.ultimaVisita)}</li>}
              </ul>
            </div>
          )}

      {/* -- Pagamentos --------------------------------------------- */}
      {tab === 'pagamentos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pagamentos.length === 0 && (
            <EmptyState message="Nenhum pagamento registrado." />
          )}
          {pagamentos.map(p => (
            <div key={p.id} data-pagamento data-estorno={p.estorno || undefined} className="card" style={{ padding: '13px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)', marginBottom: 2 }}>
                  {p.procedure_name ?? p.description}
                </p>
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  {/* A64: a parcela e o vencimento; o atendimento não pago, "a pagar na clínica". */}
                  {p.parcela && `${p.parcela} · `}
                  {p.paid_at
                    ? new Date(p.paid_at).toLocaleDateString('pt-BR', { timeZone: fuso })
                    : p.aPagarNaUnidade
                      ? 'A pagar na unidade'
                      : p.semVencimento ? SEM_VENCIMENTO
                      : p.vencida && p.vencimento ? `Vencida em ${(formatDia(p.vencimento) ?? "").slice(0, 5)}`
                      : p.vencimento ? `vence em ${formatDia(p.vencimento)}` : 'Pendente'}
                  {/* D6: a parcela do crediário sem meio diz "Com a clínica" (a forma pronta da página). */}
                  {!p.aPagarNaUnidade && (p.forma !== undefined ? (p.forma ? ` · ${p.forma}` : '') : p.payment_method ? ` · ${rotuloDaForma(p.payment_method, p.cartao_vezes)}` : '')}
                </p>
                {p.desconto && (
                  <p data-desconto-do-lancamento style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>{p.desconto}</p>
                )}
                {p.fidelidade && (
                  <p data-pago-com-fidelidade style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>{p.fidelidade}</p>
                )}
                {/* A57 da 12ª e D6 da 41ª: o que voltou do pagamento (devolvido, ou como crédito). */}
                {p.devolvidoEmParte && (
                  <p data-devolvido-em-parte style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>{p.devolvidoEmParte}</p>
                )}
                {/* A46: o pagamento de um pacote cancelado diz isso. */}
                {p.pacoteCancelado && (
                  <p data-pacote-cancelado style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
                    Pacote cancelado em {new Date(p.pacoteCancelado).toLocaleDateString('pt-BR', { timeZone: fuso })}
                  </p>
                )}
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }}>
                  {/* A46: o estorno é dinheiro que voltou a ela, com o sinal. */}
                  {p.estorno ? '− ' : ''}R$ {p.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 3, marginTop: 2 }}>
                  {p.estornado || p.estorno
                    ? null
                    : p.is_paid
                      ? <CheckCircle2 size={11} color="var(--success)" />
                      : <Clock3 size={11} color="var(--warning)" />}
                  {/* O estornado não é "Pago": o dinheiro voltou (como no Financeiro do app). */}
                  <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: p.estornado || p.estorno ? 'var(--text-muted)' : p.is_paid ? 'var(--success)' : p.vencida ? 'var(--danger)' : 'var(--warning)' }}>
                    {p.estorno ? 'Estorno' : p.estornado ? (p.is_paid ? 'Estornado' : 'Cancelada') : p.is_paid ? 'Pago' : p.vencida ? 'Vencida' : 'Pendente'}
                  </span>
                </div>
                {/* r2-ven-13: o recibo do que ela pagou (PDF), também aqui — um por forma (D8 da 36ª, CR-07). */}
                {p.is_paid && !p.estornado && !p.estorno && !p.aPagarNaUnidade && (p.recibos ?? [{ id: p.id, forma: null }]).map(rec => (
                  <a key={rec.id} href={`/api/recibos/${rec.id}`} target="_blank" rel="noopener" data-recibo
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                    <FileText size={11} aria-hidden /> {rec.forma ? `Recibo (${rec.forma})` : 'Recibo'}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* -- Documentos --------------------------------------------- */}
      {tab === 'documentos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {documentos.length === 0 && consentimentos.length === 0 && (
            <EmptyState message="Nenhuma foto ou arquivo por aqui." />
          )}

          {/* Termos de consentimento */}
          {/* A11 da 18ª (princípio 3): o assinado ABRE — o documento da cliente,
              com o PDF assinado (o mesmo do /verificar); a página confere que é dela. */}
          {consentimentos.map(c => (
            <Link key={c.id} href={`/${slug}/cliente/documentos/${c.id}`} data-assinado-no-app className="card"
              style={{ padding: '13px 18px', display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
              <div style={{
                width: 36, height: 36, borderRadius: 10, background: 'var(--brand-soft)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                <FileText size={16} color="var(--brand)" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)', marginBottom: 2 }}>
                  {c.title}
                </p>
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  Assinado em {new Date(c.signed_at).toLocaleDateString('pt-BR', { timeZone: fuso })}
                  {c.signed_via && ` · ${c.signed_via}`}
                </p>
              </div>
              <CheckCircle2 size={16} color="var(--success)" style={{ flexShrink: 0 }} aria-hidden="true" />
              <ChevronRight size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} aria-hidden="true" />
            </Link>
          ))}

          {/* Arquivos enviados pela clínica */}
          {documentos.map(d => {
            // A40 da 22ª: a foto aparece pela miniatura, não pelo ícone de documento.
            const miniatura = miniaturaNoApp(d)
            return (
            <a
              key={d.id}
              href={d.file_url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <div className="card" style={{ padding: '13px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 'var(--radius-field-token)', background: 'var(--bg-app)',
                  border: '1px solid var(--border)', overflow: 'hidden',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  {miniatura
                    // eslint-disable-next-line @next/next/no-img-element -- o endereço assinado do Storage, que vence; o next/image o guardaria
                    ? <img data-miniatura-da-foto src={miniatura} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <FileText size={16} color="var(--text-muted)" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)', marginBottom: 2 }}>
                    {tituloDoArquivoNoApp(d)}
                  </p>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                    {DOC_CATEGORY[d.category] ?? 'Documento'} · {new Date(d.created_at).toLocaleDateString('pt-BR', { timeZone: fuso })}
                  </p>
                </div>
                <Download size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              </div>
            </a>
            )
          })}
        </div>
      )}
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <p style={{ textAlign: 'center', fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)', padding: '40px 0' }}>
      {message}
    </p>
  )
}
