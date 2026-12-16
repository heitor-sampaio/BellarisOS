'use client'

import { useRef, useCallback, useActionState, useEffect, useState, useMemo, isValidElement } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import { X, TrendingUp, TrendingDown, Tag, CalendarClock } from 'lucide-react'
import { createTransactionAdvanced } from '@/actions/financial'
import { useEnvioUnico } from '@/lib/use-envio-unico'
import { dayKeyTZ } from '@/lib/datetime'
import { useFuso } from '@/components/shared/fuso'
import { CATEGORIAS_DE_RECEITA, CATEGORIAS_DE_DESPESA } from '@/lib/financeiro/categorias'
import { CampoDaBandeira, useFaltaAMaquininha } from '@/components/shared/campo-da-bandeira'
import { AvisoDaTaxa } from '@/components/shared/aviso-da-taxa'
import { DicaDasVezes } from '@/components/shared/resumo-das-vezes'
import { Dica } from '@/components/shared/dica'
import { parseDinheiro, formatDinheiroCampo, DINHEIRO_INVALIDO } from '@estetica-os/utils'
import { useOpcoesDeVezes } from '@/components/shared/use-maximo-de-vezes'
import { LIMITE_DA_DESPESA_AGENDADA, avisoDasParcelasDaDespesa, avisoDasRepeticoesDaDespesa, limiteDasRepeticoes } from '@/lib/financeiro/despesa-agendada'
import type { FrequenciaRecorrente } from '@/lib/financeiro/vencimentos'

interface Props {
  branchId?:  string
  slug?:      string
  /** Modo admin: lista de unidades para o seletor (com o fuso de cada uma, FU-02). */
  branches?:  { id: string; name: string; slug: string; fuso?: string | null }[]
  trigger?:   React.ReactNode
}

type TxType = 'INCOME' | 'EXPENSE'

// As listas são as do lançamento (lib/financeiro/categorias), com a "Compra de
// estoque": fica no caixa e fora do lucro (2026-10-29).
const INCOME_CATEGORIES:  readonly string[] = CATEGORIAS_DE_RECEITA
const EXPENSE_CATEGORIES: readonly string[] = CATEGORIAS_DE_DESPESA

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH:            'Dinheiro',
  PIX:             'PIX',
  DEBIT_CARD:      'Cartão de débito',
  CREDIT_CARD:     'Cartão de crédito',
  INTERNAL_CREDIT: 'Crédito interno',
  // A14 da 9ª: o Boleto, só na despesa (a luz, o aluguel).
  BOLETO:          'Boleto',
}

/** `htmlFor` liga o rótulo ao campo (2026-10-21: soltos, o leitor de tela não os ligava). */
function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} style={{
      fontSize: 'var(--text-xs-sz)', fontWeight: 700,
      color: 'var(--text-muted)', letterSpacing: '0.04em',
    }}>
      {children}
    </label>
  )
}

type DiscountType = 'percent' | 'fixed'

/**
 * Dinheiro no campo se escreve e se mostra com os centavos (XF-03), como no procedimento: o que não se lê
 * sem adivinhar fica como foi escrito, com o aviso, e não lança.
 */
const soDinheiro = (v: string) => v.replace(/[^\d.,]/g, '')
const fechaDinheiro = (v: string) => {
  const n = parseDinheiro(v)
  return Number.isFinite(n) ? formatDinheiroCampo(n) : v.trim()
}
const naoSeLe = (v: string) => v.trim() !== '' && !Number.isFinite(parseDinheiro(v))
const emReais = (v: string) => (v.trim() === '' || naoSeLe(v) ? 0 : parseDinheiro(v))

function AvisoDoDinheiro({ valor }: { valor: string }) {
  if (!naoSeLe(valor)) return null
  return (
    <p role="alert" style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>
      {DINHEIRO_INVALIDO}
    </p>
  )
}

export function FinancialTransactionModal({ branchId, slug, branches, trigger }: Props) {
  const isAdminMode = !!branches && branches.length > 0
  // Uma unidade só: ela já vem escolhida, e a pergunta some (F8).
  const unica = branches?.length === 1 ? branches[0]! : null
  const [selectedBranchId,   setSelectedBranchId]   = useState(branchId ?? unica?.id ?? '')
  const [selectedBranchSlug, setSelectedBranchSlug] = useState(slug ?? unica?.slug ?? '')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const formRef   = useRef<HTMLFormElement>(null)

  const [type,           setType]           = useState<TxType>('INCOME')
  const [isPaid,         setIsPaid]         = useState(true)
  const [rawAmount,      setRawAmount]      = useState('')
  const [discountType,   setDiscountType]   = useState<DiscountType>('percent')
  const [discountVal,    setDiscountVal]    = useState('')
  const [scheduleMode,   setScheduleMode]   = useState<'single' | 'installments' | 'recurring'>('single')
  const [installCount,   setInstallCount]   = useState('2')
  const [recurringFreq,  setRecurringFreq]  = useState<FrequenciaRecorrente>('monthly')
  const [recurringCount, setRecurringCount] = useState('6')
  const [firstDueDate,   setFirstDueDate]   = useState('')
  // r4-f15-02: a forma (para saber se é cartão) e a bandeira, opcional.
  const [formaDePagamento, setFormaDePagamento] = useState('')
  const [bandeira,         setBandeira]         = useState('')
  // F16-5: as vezes no crédito da receita paga (até o limite da clínica, D-15).
  const [vezesNoCartao,    setVezesNoCartao]    = useState(1)
  // C75: "Qual maquininha?" — só com mais de uma na rede.
  const [maquininha,       setMaquininha]       = useState('')
  const opcoesDeVezes = useOpcoesDeVezes(maquininha)
  const creditoPago = type === 'INCOME' && isPaid && formaDePagamento === 'CREDIT_CARD'
  const faltaAMaquininha = useFaltaAMaquininha(type === 'INCOME' && isPaid ? formaDePagamento : null, maquininha)
  // FP-02 (o Heitor, 13/11: "não existe pagamento sem forma de pagamento"): a receita paga espera a forma.
  const faltaAForma = type === 'INCOME' && isPaid && !formaDePagamento

  const [state, formAction, pending] = useActionState(createTransactionAdvanced, undefined)
  // A chave do envio (D10): o duplo clique lança uma vez só.
  const envio = useEnvioUnico()
  // O "hoje" da UNIDADE do lançamento (FU-02, FN-15; D2 da 59ª: era o de
  // Brasília, e às 22:30 de Rio Branco o padrão era amanhã, que o servidor
  // recusa). O "agora" é lido ao abrir (muda entre aberturas); o fuso é o da
  // unidade escolhida na rede, e no portal da unidade o da tela.
  const fusoDaTela = useFuso()
  const fusoDoLancamento = branches?.find(b => b.id === selectedBranchId)?.fuso ?? fusoDaTela
  const [abertoEm, setAbertoEm] = useState(() => Date.now())
  const hojeNaUnidade = dayKeyTZ(new Date(abertoEm), fusoDoLancamento)

  const grossAmount    = emReais(rawAmount)
  const discountNumber = emReais(discountVal)
  const dinheiroIlegivel = naoSeLe(rawAmount) || (type === 'INCOME' && naoSeLe(discountVal))

  // Desconto é de VENDA: a despesa é o que se pagou (J-50, 2026-10-30), e o
  // desconto digitado na receita não vaza quando a pessoa troca o tipo.
  const { discountAmt, finalAmount } = useMemo(() => {
    if (type === 'EXPENSE' || discountNumber <= 0 || grossAmount <= 0) return { discountAmt: 0, finalAmount: grossAmount }
    const disc = discountType === 'percent'
      ? grossAmount * (discountNumber / 100)
      : discountNumber
    const discAmt = Math.min(disc, grossAmount)
    return { discountAmt: discAmt, finalAmount: Math.max(0, grossAmount - discAmt) }
  }, [grossAmount, discountNumber, discountType, type])

  const hasDiscount = discountAmt > 0

  const open = useCallback(() => {
    formRef.current?.reset()
    setAbertoEm(Date.now())
    setType('INCOME')
    setIsPaid(true)
    setRawAmount('')
    setDiscountType('percent')
    setDiscountVal('')
    setScheduleMode('single')
    setInstallCount('2')
    setRecurringFreq('monthly')
    setRecurringCount('6')
    setFirstDueDate('')
    setFormaDePagamento('')
    setBandeira('')
    setVezesNoCartao(1)
    setMaquininha('')
    if (!isAdminMode) {
      setSelectedBranchId(branchId ?? '')
      setSelectedBranchSlug(slug ?? '')
    } else {
      // Uma unidade só: a pergunta some (F8), e a unidade continua escolhida.
      // Zerar aqui deixava o lançamento sem unidade ("Unidade não identificada.").
      setSelectedBranchId(unica?.id ?? '')
      setSelectedBranchSlug(unica?.slug ?? '')
    }
    dialogRef.current?.showModal()
  }, [isAdminMode, branchId, slug, unica])
  const close = useCallback(() => dialogRef.current?.close(), [])

  // D3 da 28ª: a cada resposta da action (um objeto novo a cada envio), não só
  // quando o "deu certo" muda — na segunda despesa seguida ele já era `true`, e o
  // modal ficava aberto com o valor ainda lá.
  useEffect(() => {
    if (state?.success) { envio.renovar(); close() }
  }, [state, close, envio])

  const lancar = (fd: FormData) => { if (dinheiroIlegivel) return; fd.set('_envio', envio.chave()); formAction(fd) }

  const categories = type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES

  const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  return (
    <>
      {/* O clique no gatilho sobe até aqui. `display: contents` tira a caixa do
          invólucro do layout: o botão continua filho direto do flex da barra. */}
      {trigger && isValidElement(trigger) && (
        <span style={{ display: 'contents' }} onClick={open}>{trigger}</span>
      )}

      <dialog
        ref={dialogRef} className="modal"
        onClick={e => { if (e.target === dialogRef.current) close() }}
      >
        <div style={{
          position: 'sticky', top: 0, zIndex: 1,
          background: 'var(--surface)', borderBottom: '1px solid var(--hairline)',
          padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>
              Novo lançamento
            </h2>
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
              Receita ou despesa manual
            </p>
          </div>
          <button type="button" onClick={close} style={{
            width: 32, height: 32, borderRadius: 10, cursor: 'pointer', flexShrink: 0,
            border: '1px solid var(--border)', background: 'var(--bg-app)',
            color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <X size={15} />
          </button>
        </div>

        <div style={{ padding: '24px 24px 28px' }}>
          <form ref={formRef} action={lancar} onSubmit={enviarSemLimpar(lancar)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <input type="hidden" name="_branchId" value={selectedBranchId} />
            <input type="hidden" name="_slug"     value={selectedBranchSlug} />

            {/* Seletor de unidade — apenas no modo admin */}
            {isAdminMode && !unica && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor="lanc-unidade">Unidade *</Label>
                <select
                  id="lanc-unidade"
                  required
                  className="field"
                  value={selectedBranchId}
                  onChange={e => {
                    const branch = branches!.find(b => b.id === e.target.value)
                    setSelectedBranchId(branch?.id ?? '')
                    setSelectedBranchSlug(branch?.slug ?? '')
                  }}
                >
                  <option value="">Selecione a unidade…</option>
                  {branches!.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
            <input type="hidden" name="is_paid"   value={String(isPaid)} />

            {/* Tipo */}
            <div className="form-2col" role="group" aria-label="Tipo">
              {(['INCOME', 'EXPENSE'] as TxType[]).map(t => {
                const active = type === t
                const cfg = {
                  INCOME:  { label: 'Receita',  icon: <TrendingUp  size={15} />, color: 'var(--success)', soft: 'var(--success-bg)', border: 'var(--success-border)' },
                  EXPENSE: { label: 'Despesa',   icon: <TrendingDown size={15} />, color: 'var(--danger)', soft: 'var(--danger-soft)', border: 'var(--danger-border)' },
                }[t]
                return (
                  <button key={t} type="button" aria-pressed={active} onClick={() => setType(t)} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    padding: '10px 0', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 'var(--text-base-sz)',
                    transition: 'all 120ms',
                    border: active ? `1.5px solid ${cfg.color}` : '1px solid var(--border)',
                    background: active ? cfg.soft : 'var(--surface)',
                    color: active ? cfg.color : 'var(--text-muted)',
                  }}>
                    {cfg.icon}
                    {cfg.label}
                  </button>
                )
              })}
            </div>

            <input type="hidden" name="type" value={type} />

            {/* Descrição */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <Label htmlFor="lanc-descricao">Descrição *</Label>
              <input id="lanc-descricao" name="description" type="text" required className="field"
                placeholder={type === 'INCOME' ? 'Ex: Venda de produto — cliente Maria' : 'Ex: Pagamento de aluguel — maio'} />
            </div>

            {/* Categoria + Valor bruto */}
            <div className="form-2col">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor="lanc-categoria">Categoria *</Label>
                <select id="lanc-categoria" name="category" required className="field" key={type}>
                  <option value="">Selecione…</option>
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor="lanc-valor">{type === 'INCOME' ? 'Valor bruto (R$) *' : 'Valor (R$) *'}</Label>
                <input
                  id="lanc-valor" type="text" inputMode="decimal" required className="field"
                  placeholder="0,00"
                  value={rawAmount}
                  onChange={e => setRawAmount(soDinheiro(e.target.value))}
                  onBlur={e => setRawAmount(fechaDinheiro(e.target.value))}
                />
                <AvisoDoDinheiro valor={rawAmount} />
              </div>
            </div>

            {/* Desconto — só na receita: na despesa não há o que descontar (J-50). */}
            {type === 'INCOME' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Tag size={12} style={{ color: 'var(--text-muted)' }} />
                <Label htmlFor="lanc-desconto">Desconto</Label>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {/* Toggle % / R$ */}
                <div role="group" aria-label="Desconto em" style={{
                  display: 'flex', borderRadius: 9, overflow: 'hidden',
                  border: '1px solid var(--border)', flexShrink: 0,
                }}>
                  {(['percent', 'fixed'] as DiscountType[]).map(dt => (
                    <button
                      key={dt} type="button"
                      aria-pressed={discountType === dt}
                      onClick={() => setDiscountType(dt)}
                      style={{
                        padding: '8px 12px', fontSize: 'var(--text-sm-sz)', fontWeight: 800,
                        cursor: 'pointer', border: 'none', transition: 'all 80ms',
                        background: discountType === dt ? 'var(--brand)' : 'var(--surface)',
                        color:      discountType === dt ? 'var(--on-brand)' : 'var(--text-muted)',
                      }}
                    >
                      {dt === 'percent' ? '%' : 'R$'}
                    </button>
                  ))}
                </div>
                {/* Valor do desconto */}
                <input
                  id="lanc-desconto" type="text" inputMode="decimal" className="field"
                  placeholder={discountType === 'percent' ? 'Ex: 10' : 'Ex: 25,00'}
                  value={discountVal}
                  onChange={e => setDiscountVal(soDinheiro(e.target.value))}
                  onBlur={e => { if (discountType === 'fixed') setDiscountVal(fechaDinheiro(e.target.value)) }}
                  style={{ flex: 1 }}
                />
              </div>
              <AvisoDoDinheiro valor={discountVal} />
            </div>
            )}

            {/* Preview valor final */}
            {grossAmount > 0 && (
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                background: hasDiscount ? 'var(--brand-soft)' : 'var(--bg-app)',
                border: `1px solid ${hasDiscount ? 'var(--brand)30' : 'var(--hairline)'}`,
                borderRadius: 10, padding: '10px 14px',
                transition: 'all 200ms',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text-muted)' }}>Valor final</span>
                  {hasDiscount && (
                    <span style={{
                      fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)',
                      textDecoration: 'line-through',
                    }}>
                      {fmtBRL(grossAmount)}
                    </span>
                  )}
                </div>
                <span style={{
                  fontSize: 'var(--text-card-title)', fontWeight: 800, letterSpacing: '-0.02em',
                  color: hasDiscount ? 'var(--brand)' : 'var(--text)',
                }}>
                  {fmtBRL(finalAmount)}
                  {hasDiscount && (
                    <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--brand)', marginLeft: 6, opacity: 0.8 }}>
                      − {fmtBRL(discountAmt)}
                    </span>
                  )}
                </span>
              </div>
            )}

            {/* Hidden amount com valor final calculado */}
            <input type="hidden" name="amount" value={finalAmount > 0 ? finalAmount.toFixed(2) : ''} />

            {/* Forma de pagamento — também na despesa (2026-10-21: a
                simulação não tinha onde dizer como pagou o fornecedor). */}
            {(
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor="lanc-forma">Forma de pagamento</Label>
                <select id="lanc-forma" name="payment_method" className="field"
                  value={formaDePagamento} onChange={e => setFormaDePagamento(e.target.value)}>
                  <option value="">Não informado</option>
                  {Object.entries(PAYMENT_METHOD_LABELS).filter(([v]) => v !== 'BOLETO' || type === 'EXPENSE').map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
            )}

            {/* r4-f15-02 (o Heitor, revisão das decisões da F15): a receita paga no
                cartão diz a bandeira, opcional — o mesmo campo dos outros lugares,
                com o mesmo efeito no prazo e na taxa. Vazia, a regra geral. Em
                aberto, a bandeira é perguntada na baixa ("Receber no cartão"). */}
            {type === 'INCOME' && isPaid && (
              <CampoDaBandeira metodo={formaDePagamento} valor={bandeira} aoMudar={setBandeira} name="cartao_bandeira" gap={5}
                maquininha={maquininha} aoMudarMaquininha={v => { setMaquininha(v); setVezesNoCartao(1) }} nameDaMaquininha="maquininha_id"
                rotuloComoLabel="" estiloDoRotulo={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }} />
            )}

            {/* F16-5 (o Heitor: "ajuste isso para permitir escolher parcelas"): a
                receita PAGA no crédito escolhe as vezes, até o limite da clínica.
                É UM pagamento — a cliente pagou tudo agora — que a OPERADORA
                deposita em N parcelas, com o prazo e a taxa da bandeira; não é o
                "Parcelado" da despesa nem o crediário da clínica. Débito, 1x; o
                pendente diz as vezes na baixa. */}
            {creditoPago && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {/* O "um pagamento só" mora na dica, ao lado do rótulo (2026-11-16). */}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Label htmlFor="lanc-vezes">Vezes no cartão</Label>
                  {vezesNoCartao > 1 && (
                    <Dica rotulo="Sobre o crédito em vezes">
                      <span data-credito-em-vezes>
                        Um pagamento só: a cliente pagou tudo agora, e a operadora deposita em {vezesNoCartao} parcelas
                        (no “A receber da operadora”). Não é o crediário da cliente.
                      </span>
                    </Dica>
                  )}
                </div>
                <select id="lanc-vezes" name="cartao_vezes" className="field"
                  value={String(vezesNoCartao)} onChange={e => setVezesNoCartao(Number(e.target.value))}>
                  {opcoesDeVezes.map(n => <option key={n} value={String(n)}>{n === 1 ? 'À vista' : `${n}x`}</option>)}
                </select>
                <DicaDasVezes total={finalAmount} vezes={vezesNoCartao} opcoes={opcoesDeVezes} />
                <AvisoDaTaxa vezes={vezesNoCartao} bandeira={bandeira} total={finalAmount} maquininha={maquininha} />
              </div>
            )}

            {/* Pago? + Vencimento */}
            <div className="form-2col">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label>Situação</Label>
                <div role="group" aria-label="Situação" style={{ display: 'flex', gap: 6 }}>
                  {[true, false].map(v => (
                    <button key={String(v)} type="button" aria-pressed={isPaid === v} onClick={() => setIsPaid(v)} style={{
                      flex: 1, padding: '8px 0', borderRadius: 8, cursor: 'pointer',
                      fontSize: 'var(--text-sm-sz)', fontWeight: 700, transition: 'all 100ms',
                      border: isPaid === v ? (v ? '1.5px solid var(--success)' : '1.5px solid var(--warning)') : '1px solid var(--border)',
                      background: isPaid === v ? (v ? 'var(--success-bg)' : 'var(--warning-soft)') : 'var(--surface)',
                      color: isPaid === v ? (v ? 'var(--success)' : 'var(--warning)') : 'var(--text-muted)',
                    }}>
                      {v ? 'Pago' : 'Pendente'}
                    </button>
                  ))}
                </div>
              </div>
              {/* A data do pagamento (2026-10-21, decisão do Heitor): era sempre
                  "agora", e a conta paga na semana passada caía no caixa de hoje. */}
              {isPaid && scheduleMode === 'single' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Label htmlFor="lanc-pago-em">Data do pagamento</Label>
                  <input id="lanc-pago-em" name="paid_on" type="date" className="field"
                    key={hojeNaUnidade} defaultValue={hojeNaUnidade} max={hojeNaUnidade} required />
                </div>
              )}
              {/* A14 da 9ª: a despesa parcelada (ou recorrente) tem o vencimento da 1ª abaixo — um campo só. */}
              {!isPaid && (type !== 'EXPENSE' || scheduleMode === 'single') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Label htmlFor="lanc-vencimento">Vencimento</Label>
                  <input id="lanc-vencimento" name="due_date" type="date" className="field" />
                </div>
              )}
            </div>

            {/* A31 da 10ª: o fornecedor (na despesa) e a nota fiscal, que a contadora pede — iam nas Observações. */}
            <div className="form-2col">
              {type === 'EXPENSE' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Label htmlFor="lanc-fornecedor">Fornecedor</Label>
                  <input id="lanc-fornecedor" name="fornecedor" type="text" maxLength={120} className="field" placeholder="Nome do fornecedor" />
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor="lanc-nota">Nota fiscal</Label>
                <input id="lanc-nota" name="nota_fiscal" type="text" maxLength={60} className="field" placeholder="Número da nota (opcional)" />
              </div>
            </div>

            {/* Observações */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <Label htmlFor="lanc-obs">Observações</Label>
              <textarea id="lanc-obs" name="notes" rows={2} className="field"
                placeholder="Detalhes adicionais…" style={{ resize: 'none' }} />
            </div>

            {/* Agendamento de pagamento — apenas para despesas */}
            {type === 'EXPENSE' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CalendarClock size={12} style={{ color: 'var(--text-muted)' }} />
                  <Label>Agendamento de pagamento</Label>
                </div>
                <div role="group" aria-label="Agendamento de pagamento" style={{ display: 'flex', gap: 6 }}>
                  {(['single', 'installments', 'recurring'] as const).map(mode => {
                    const labels = { single: 'Único', installments: 'Parcelado', recurring: 'Recorrente' }
                    const active = scheduleMode === mode
                    return (
                      <button key={mode} type="button" aria-pressed={active} onClick={() => setScheduleMode(mode)} style={{
                        flex: 1, padding: '7px 0', borderRadius: 8, cursor: 'pointer',
                        fontSize: 'var(--text-sm-sz)', fontWeight: 700, transition: 'all 100ms',
                        border: active ? '1.5px solid var(--brand)' : '1px solid var(--border)',
                        background: active ? 'var(--brand-soft)' : 'var(--surface)',
                        color: active ? 'var(--brand)' : 'var(--text-muted)',
                      }}>
                        {labels[mode]}
                      </button>
                    )
                  })}
                </div>

                {scheduleMode === 'installments' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px', background: 'var(--bg-app)', borderRadius: 10, border: '1px solid var(--hairline)' }}>
                    <div className="form-2col">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <Label htmlFor="lanc-parcelas">Número de parcelas</Label>
                        {/* O Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser
                            feito." Acima de 48 avisa (era o máximo do campo); só o impossível para. */}
                        <input
                          id="lanc-parcelas"
                          type="number" min={2} max={LIMITE_DA_DESPESA_AGENDADA} step={1} className="field"
                          value={installCount} onChange={e => setInstallCount(e.target.value)}
                          placeholder="Ex: 12"
                        />
                        {installCount.trim() !== '' && avisoDasParcelasDaDespesa(Number(installCount)) && (
                          <span role="status" data-aviso-das-parcelas style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                            {avisoDasParcelasDaDespesa(Number(installCount))}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <Label htmlFor="lanc-primeira-parcela">Vencimento da 1ª parcela</Label>
                        <input
                          id="lanc-primeira-parcela" type="date" className="field"
                          value={firstDueDate} onChange={e => setFirstDueDate(e.target.value)}
                        />
                      </div>
                    </div>
                    {finalAmount > 0 && parseInt(installCount, 10) >= 2 && (
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', fontWeight: 700 }}>
                        {parseInt(installCount, 10)}x de {fmtBRL(finalAmount / parseInt(installCount, 10))} · Total {fmtBRL(finalAmount)}
                      </p>
                    )}
                  </div>
                )}

                {scheduleMode === 'recurring' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px', background: 'var(--bg-app)', borderRadius: 10, border: '1px solid var(--hairline)' }}>
                    <div className="form-2col">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <Label htmlFor="lanc-frequencia">Frequência</Label>
                        <select id="lanc-frequencia" className="field" value={recurringFreq} onChange={e => setRecurringFreq(e.target.value as FrequenciaRecorrente)}>
                          <option value="weekly">Semanal</option>
                          <option value="biweekly">Quinzenal</option>
                          <option value="monthly">Mensal</option>
                          <option value="bimonthly">Bimestral</option>
                          <option value="quarterly">Trimestral</option>
                          <option value="yearly">Anual</option>
                        </select>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <Label htmlFor="lanc-repeticoes">Repetições</Label>
                        {/* O mesmo da parcelada (o Heitor, 25/11): acima de 60 avisa, não para. */}
                        <input
                          id="lanc-repeticoes"
                          type="number" min={2} max={limiteDasRepeticoes(recurringFreq)} step={1} className="field"
                          value={recurringCount} onChange={e => setRecurringCount(e.target.value)}
                          placeholder="Ex: 12"
                        />
                        {recurringCount.trim() !== '' && avisoDasRepeticoesDaDespesa(Number(recurringCount)) && (
                          <span role="status" data-aviso-das-repeticoes style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                            {avisoDasRepeticoesDaDespesa(Number(recurringCount))}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <Label htmlFor="lanc-primeiro-vencimento">Primeiro vencimento</Label>
                      <input
                        id="lanc-primeiro-vencimento" type="date" className="field"
                        value={firstDueDate} onChange={e => setFirstDueDate(e.target.value)}
                      />
                    </div>
                    {finalAmount > 0 && parseInt(recurringCount, 10) >= 2 && (
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', fontWeight: 700 }}>
                        {parseInt(recurringCount, 10)} lançamentos de {fmtBRL(finalAmount)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <input type="hidden" name="schedule_mode"     value={type === 'EXPENSE' ? scheduleMode : 'single'} />
            <input type="hidden" name="installment_count" value={installCount} />
            <input type="hidden" name="recurring_freq"    value={recurringFreq} />
            <input type="hidden" name="recurring_count"   value={recurringCount} />
            <input type="hidden" name="first_due_date"    value={firstDueDate} />

            {state?.error && (
              <p style={{ color: 'var(--warning)', background: 'var(--warning-soft)', borderRadius: 8, padding: '8px 12px', fontSize: 'var(--text-sm-sz)', fontWeight: 700 }}>
                {state.error}
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {/* XT-05: no celular, o "Lançar" fica preso no rodapé da folha (`.acao-presa`, design.md). */}
              <div className="acao-presa">
              <button type="button" onClick={close} className="btn-secondary" disabled={pending}>
                Cancelar
              </button>
              <button type="submit" disabled={pending || !!faltaAMaquininha || faltaAForma} title={faltaAForma ? 'Escolha a forma de pagamento.' : faltaAMaquininha ?? undefined} className="btn-primary">
                {pending ? 'Salvando…' : 'Lançar'}
              </button>
              </div>
            </div>
          </form>
        </div>
      </dialog>
    </>
  )
}
