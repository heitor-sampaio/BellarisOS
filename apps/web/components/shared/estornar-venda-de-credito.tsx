'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { formatBRL } from '@estetica-os/utils'
import { JanelaModal } from '@/components/shared/janela-modal'
import { previaDoEstornoDoCredito, estornarVendaDeCredito, pontosDoEstornoDoCredito } from '@/actions/credito-interno'
import { comissaoETaxaDoEstorno } from '@/actions/financial'
import { textoDaTaxaDoEstorno, type TaxaDoEstorno } from '@/lib/financeiro/reabertura-do-estorno'
import { textoDosPontosDoEstornoDoCredito, type PontosDaVendaDeCredito } from '@/lib/fidelidade/pontos-do-estorno-do-credito'
import { contaDaEscolha, type PreviaDoEstornoDoCredito } from '@/lib/creditos/venda-de-credito'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { textoDoJaUsado } from '@/lib/creditos/bonus'
import { useOpcoesDeVezes } from '@/components/shared/use-maximo-de-vezes'
import { Dica } from '@/components/shared/dica'
import {
  EscolhaDaDevolucao, ESCOLHA_INICIAL, escolhaCompleta, escolhaParaAAcao, comOPagamentoInteiro, useFaltaAMaquininhaDoUsado, type EscolhaDaDevolucaoEstado,
} from '@/components/shared/escolha-da-devolucao'

/**
 * "Estornar a venda de crédito na clínica?" (decisão 1 da 9ª simulação: o
 * crédito vendido "estornável como as outras vendas — o saldo não usado
 * volta"). A conta é a do BANCO (`credito_estornar_venda` simulando): o que foi
 * vendido, o que ela já usou (fica pago) e o que volta — o saldo de crédito
 * dela hoje, até o pago. Quando volta só uma parte, a escolha de sempre
 * (`EscolhaDaDevolucao`, só o estorno): estorno parcial, ou — no cartão, o
 * único caminho — o pagamento inteiro e o usado lançado de novo.
 */
export function EstornarVendaDeCredito({ transacaoId, descricao, onFechar }: {
  transacaoId: string; descricao: string; onFechar: () => void
}) {
  const router = useRouter()
  const [previa, setPrevia] = useState<PreviaDoEstornoDoCredito | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  // Só o estorno: devolver o crédito como crédito não faz sentido.
  const [escolha, setEscolha] = useState<EscolhaDaDevolucaoEstado>({ ...ESCOLHA_INICIAL, destino: 'ESTORNO' })
  // C75 (VF-01 da varredura de 18/11): o cartão do usado pede a maquininha com mais de uma ativa.
  const faltaMaquininha = useFaltaAMaquininhaDoUsado(escolha)
  const opcoesDeVezes = useOpcoesDeVezes()
  const [estornando, iniciar] = useTransition()
  // A20 da 11ª (decisão do Heitor: "No estorno sai o bonus junto, a clinica
  // decide se integral ou parcial"): na venda com bônus, como ele sai.
  const [bonusComo, setBonusComo] = useState<'INTEIRO' | 'PROPORCIONAL' | null>(null)
  // ES-02 (D1 da 60ª): os pontos do pagamento e o saldo dela; a proporção sai do que volta.
  const [pontos, setPontos] = useState<PontosDaVendaDeCredito | null>(null)

  // D5 da 67ª (EX-05, MQ-08): a taxa do pagamento (a da maquininha, ou a do Pix com taxa) sai da
  // conta, e a janela diz, como a do estorno de sempre. A venda de crédito não tem comissão (CI-03).
  const [taxa, setTaxa] = useState<TaxaDoEstorno>(null)

  useEffect(() => {
    let vivo = true
    pontosDoEstornoDoCredito(transacaoId).then(r => { if (vivo) setPontos(r.pontos) }).catch(() => {})
    comissaoETaxaDoEstorno(transacaoId).then(r => { if (vivo) setTaxa(r.taxa ?? null) }).catch(() => {})
    return () => { vivo = false }
  }, [transacaoId])

  useEffect(() => {
    let vivo = true
    previaDoEstornoDoCredito(transacaoId, bonusComo).then(r => {
      if (!vivo) return
      if (r.error || !r.previa) { setErro(r.error ?? 'Não consegui calcular o estorno.'); return }
      setPrevia(r.previa)
      // No cartão só existe o estorno inteiro: já vem escolhido, na forma original (A41 da 8ª).
      if (r.previa.parcial?.cartao) setEscolha(e => comOPagamentoInteiro({ ...e, comoEstornar: null }))
    })
    return () => { vivo = false }
  }, [transacaoId, bonusComo])

  const temBonus = !!previa && previa.bonus > 0
  // A conta da janela é a da escolha: com bônus, só depois de escolher como ele sai — e
  // só a que o banco fez COM essa escolha (D1 da 41ª: a do inteiro seguia na tela até a
  // da proporção chegar, e confirmar nesse meio mandava o "volta" errado).
  const conta = contaDaEscolha(previa, bonusComo)
  const calculando = temBonus && !!bonusComo && !conta
  const textoDosPontos = conta ? textoDosPontosDoEstornoDoCredito(pontos, conta, conta.parcial ? escolha.comoEstornar : null) : null
  // No estorno parcial sai só a taxa da parte que volta (a conta da taxa é proporcional ao valor).
  const textoDaTaxa = conta && conta.volta > 0 ? textoDaTaxaDoEstorno(taxa, !!conta.parcial && escolha.comoEstornar === 'PARCIAL') : null
  const pronto = !!conta && conta.volta > 0 && motivo.trim().length > 0 && escolhaCompleta(conta.volta, conta.parcial, escolha) && !faltaMaquininha

  function confirmar() {
    if (!conta) return
    setErro(null)
    const { estorno, novo } = escolhaParaAAcao(conta.volta, conta.parcial, escolha)
    iniciar(async () => {
      const r = await estornarVendaDeCredito(transacaoId, { motivo: motivo.trim(), estorno, novo, esperado: conta.volta, bonus: temBonus ? bonusComo : null })
      if (r.error) { setErro(r.error); return }
      toast.success(`Venda de crédito estornada: ${formatBRL(r.volta ?? conta.volta)} voltam à cliente.`)
      onFechar()
      router.refresh()
    })
  }

  const linha = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' } as const
  const valor = { color: 'var(--text)', fontWeight: 700, whiteSpace: 'nowrap' } as const
  const titulo = 'Estornar a venda de crédito interno?'

  return (
    <JanelaModal rotulo={titulo} largura={480} travado={estornando} onFechar={onFechar} fechaNoFundo={false}>
      <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>{titulo}</h2>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          <strong style={{ color: 'var(--text)' }}>{descricao}</strong>. Volta à cliente o crédito que ela ainda não usou; o que ela já usou fica pago. Não se desfaz.
        </p>
        {(!previa || calculando) && !erro && (
          <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>
            <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Calculando…
          </p>
        )}
        {previa && temBonus && previa.opcoesDoBonus && (
          <div data-como-sai-o-bonus role="radiogroup" aria-label="Como o bônus sai" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className="field-label">Esta venda teve {formatBRL(previa.bonus)} de bônus. Como o bônus sai?</span>
              {/* O "por que" mora na dica (2026-11-16 — era uma linha fixa embaixo das opções). */}
              <Dica rotulo="Por que o bônus sai">
                O bônus sai junto do estorno (ele não teve dinheiro). Nunca volta mais do que a cliente pagou.
              </Dica>
            </span>
            {(['INTEIRO', 'PROPORCIONAL'] as const).map(op => {
              const o = previa.opcoesDoBonus![op]
              return (
                <label key={op} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 'var(--text-sm-sz)', color: 'var(--text)', cursor: 'pointer' }}>
                  <input type="radio" name="como-sai-o-bonus" checked={bonusComo === op} disabled={estornando}
                    onChange={() => setBonusComo(op)} style={{ marginTop: 3 }} />
                  <span>
                    {op === 'INTEIRO' ? 'Inteiro' : 'Na proporção do que volta'} — sai {formatBRL(o.bonusSai)} de bônus; volta {formatBRL(o.volta)}
                  </span>
                </label>
              )
            })}
          </div>
        )}
        {conta && (
          <>
            <div data-conta-do-estorno-do-credito style={{
              display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 14px',
              borderRadius: 'var(--radius-field-token)', border: '1px solid var(--border)', background: 'var(--bg-app)',
            }}>
              <div style={linha}><span>Vendido</span><span style={valor}>{formatBRL(conta.pago)}</span></div>
              {/* A31 da 12ª: o usado inteiro, e quanto dele foi do bônus. */}
              <div style={linha}><span>Já usado</span><span data-ja-usado style={{ ...valor, whiteSpace: 'normal', textAlign: 'right' }}>{textoDoJaUsado(conta)}</span></div>
              {temBonus && <div style={linha}><span>Bônus que sai</span><span style={valor}>{formatBRL(conta.bonusSai)}</span></div>}
              {/* Item 6 da auditoria (2026-11-18): o crédito concedido não vira dinheiro. */}
              {conta.concedidoFica > 0 && (
                <div data-concedido-fica style={linha}><span>Crédito concedido (fica com a cliente)</span><span style={valor}>{formatBRL(conta.concedidoFica)}</span></div>
              )}
              <div style={{ ...linha, borderTop: '1px solid var(--hairline)', paddingTop: 6 }}>
                <span style={{ color: 'var(--text)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>Volta à cliente</span>
                  {/* O "como se calcula" mora na dica (2026-11-16); o que não se desfaz fica no topo da janela. */}
                  <Dica rotulo="Como se calcula o que volta">
                    O que volta é o saldo de crédito dela hoje ({formatBRL(conta.saldo)}), sem o crédito concedido
                    (ele fica com ela e não vira dinheiro), até o que ela pagou
                    {conta.metodo ? ` (${rotuloDaForma(conta.metodo, conta.vezes)})` : ''}. O crédito que volta sai do saldo dela.
                  </Dica>
                </span>
                <span style={valor}>{formatBRL(conta.volta)}</span>
              </div>
            </div>
            {conta.volta <= 0 ? (
              <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                O crédito desta venda já foi todo usado: não há o que devolver.
              </p>
            ) : conta.parcial ? (
              <EscolhaDaDevolucao prefixo="estorno-credito" devolver={conta.volta} parcial={conta.parcial} fidelidade={false}
                estado={escolha} aoMudar={setEscolha} desligado={estornando} opcoesDeVezes={opcoesDeVezes} soEstorno />
            ) : null}
            {textoDaTaxa && (
              <p data-comissao-e-taxa-do-estorno style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>{textoDaTaxa}</p>
            )}
            {textoDosPontos && (
              <p data-pontos-do-estorno-do-credito style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>{textoDosPontos}</p>
            )}
          </>
        )}
        {previa && (
          <>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="field-label">Motivo do estorno *</span>
              <textarea className="field" rows={2} maxLength={500} value={motivo} disabled={estornando}
                onChange={e => setMotivo(e.target.value)} placeholder="Ex.: a cliente desistiu do vale" />
            </label>
          </>
        )}
        {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>{erro}</p>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn-secondary" disabled={estornando} onClick={onFechar}>Voltar</button>
          <button type="button" className="btn-primary" disabled={estornando || !pronto} onClick={confirmar}>
            {estornando ? 'Estornando…' : 'Confirmar estorno'}
          </button>
        </div>
      </div>
    </JanelaModal>
  )
}
