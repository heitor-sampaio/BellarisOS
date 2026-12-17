'use client'

import { useEffect, useState } from 'react'
import { formatBRL } from '@estetica-os/utils'
import { pagosDaDevolucao, type OrigemDaDevolucao } from '@/actions/financial'
import { pagamentosTocados, textoDaTaxaDaDevolucao, type PagamentoDaDevolucao } from '@/lib/financeiro/taxa-da-devolucao'
import type { ComoEstornar, DestinoDaDevolucao, PagamentoEmParte } from '@/lib/pacotes/cancelamento'
import { rotuloDaForma, ondeVoltaOEstorno } from '@/lib/financeiro/formas'
import { DicaDasVezes } from '@/components/shared/resumo-das-vezes'
import { CampoDaBandeira, useFaltaAMaquininha } from '@/components/shared/campo-da-bandeira'
import type { PontosDaDevolucaoNaTela } from '@/lib/produtos/devolucao'

/** As formas do pagamento novo do usado (r2-ven-05). */
export const FORMAS_DO_USADO = ['PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD'] as const

/** O que a recepção escolhe sobre o que volta (pacote e pré-pago). */
export interface EscolhaDaDevolucaoEstado {
  destino:      DestinoDaDevolucao | null
  comoEstornar: ComoEstornar | null
  novoMetodo:   string
  novoVezes:    number
  novaBandeira: string
  /** C75 (VF-01 da varredura de 18/11): a maquininha do cartão do usado ('' = nenhuma ainda). */
  novaMaquininha: string
}

export const ESCOLHA_INICIAL: EscolhaDaDevolucaoEstado = {
  destino: null, comoEstornar: null, novoMetodo: '', novoVezes: 1, novaBandeira: '', novaMaquininha: '',
}

/**
 * "Estornar o pagamento inteiro e lançar o usado de novo": a "Forma do
 * pagamento do usado" nasce VAZIA, como toda forma (A37 da 6ª: "a forma nasce
 * vazia"; decisão do Claude pelo princípio 4, auditoria das regras,
 * 2026-11-18). Era a A41 da 8ª, que a punha na forma original do pagamento
 * estornado — mas a cliente pode pagar o que fica de outro jeito, e uma forma
 * escolhida sozinha é a que se grava sem ninguém escolher. O que já foi
 * escolhido não é desfeito.
 */
export function comOPagamentoInteiro(e: EscolhaDaDevolucaoEstado): EscolhaDaDevolucaoEstado {
  return { ...e, comoEstornar: 'INTEIRO' }
}

/** O pagamento pego em parte, se o que volta vai por estorno. */
export function pagamentoEmParte(devolver: number, parcial: PagamentoEmParte | null, e: EscolhaDaDevolucaoEstado) {
  return devolver > 0 && e.destino === 'ESTORNO' ? parcial : null
}

/** A escolha está completa (o que a tela pede antes de confirmar). */
export function escolhaCompleta(devolver: number, parcial: PagamentoEmParte | null, e: EscolhaDaDevolucaoEstado) {
  const emParte = pagamentoEmParte(devolver, parcial, e)
  return (devolver <= 0 || e.destino !== null)
    && (!emParte || (e.comoEstornar === 'PARCIAL' && !emParte.cartao) || (e.comoEstornar === 'INTEIRO' && e.novoMetodo !== ''))
}

/**
 * O que falta escolher, na ordem da tela (o Heitor, 17/12, fora da lista: o
 * botão desligado diz o que falta). Vazio exatamente quando `escolhaCompleta`.
 */
export function faltaNaDevolucao(devolver: number, parcial: PagamentoEmParte | null, e: EscolhaDaDevolucaoEstado): string[] {
  if (devolver <= 0) return []
  if (e.destino === null) return ['como devolver']
  const emParte = pagamentoEmParte(devolver, parcial, e)
  if (!emParte) return []
  if (e.comoEstornar === 'INTEIRO') return e.novoMetodo === '' ? ['a forma do pagamento do usado'] : []
  if (e.comoEstornar === 'PARCIAL' && !emParte.cartao) return []
  return ['como estornar o pagamento']
}

/** O que vai à action: a forma de estornar e o pagamento novo. */
export function escolhaParaAAcao(devolver: number, parcial: PagamentoEmParte | null, e: EscolhaDaDevolucaoEstado) {
  const emParte = pagamentoEmParte(devolver, parcial, e)
  return {
    destino: devolver > 0 ? e.destino : null,
    estorno: emParte ? e.comoEstornar : null,
    novo: emParte && e.comoEstornar === 'INTEIRO'
      ? {
          metodo: e.novoMetodo, vezes: e.novoMetodo === 'CREDIT_CARD' ? e.novoVezes : 1, bandeira: e.novaBandeira || null,
          maquininha: e.novoMetodo === 'CREDIT_CARD' || e.novoMetodo === 'DEBIT_CARD' ? e.novaMaquininha || null : null,
        }
      : null,
  }
}

/**
 * Falta a maquininha do pagamento novo do usado (C75: com mais de uma ativa, o
 * cartão não segue sem ela). Quem abre a janela soma ao "pronto".
 */
export function useFaltaAMaquininhaDoUsado(e: EscolhaDaDevolucaoEstado): string | null {
  const falta = useFaltaAMaquininha(e.novoMetodo, e.novaMaquininha)
  return e.destino === 'ESTORNO' && e.comoEstornar === 'INTEIRO' ? falta : null
}

/**
 * Os pagamentos da venda, com a taxa de cada um (extensão da D5 da 67ª; EX-05):
 * a escolha diz que a taxa sai da conta no estorno. Sem origem, nada.
 */
export function usePagosDaDevolucao(origem: OrigemDaDevolucao | null): PagamentoDaDevolucao[] | null {
  const [pagos, setPagos] = useState<PagamentoDaDevolucao[] | null>(null)
  const tipo = origem?.tipo ?? null
  const id = origem?.id ?? null
  useEffect(() => {
    if (!tipo || !id) return
    let vivo = true
    pagosDaDevolucao({ tipo, id }).then(r => { if (vivo) setPagos(r.pagos) }).catch(() => {})
    return () => { vivo = false }
  }, [tipo, id])
  return pagos
}

/**
 * "Como devolver?" (estorno ou crédito na clínica) e, quando o estorno pega um
 * pagamento EM PARTE, "Como estornar?" — o mesmo nos cancelamentos do pacote
 * (F2b/F13) e da unidade do pré-pago (D1 da 6ª simulação). No cartão, o
 * estorno parcial fica desligado, com o motivo (r2-fin-03), e o inteiro já
 * vem escolhido (quem abre a janela o marca ao ler a prévia).
 */
export function EscolhaDaDevolucao({ prefixo, devolver, parcial, fidelidade, estado, aoMudar, desligado, opcoesDeVezes, soEstorno = false, formas, pontosDaDevolucao, pagos }: {
  /**
   * Os pagamentos da venda na ordem do estorno, com a taxa (`usePagosDaDevolucao`): no estorno, a janela
   * diz que a taxa sai da conta — a do pagamento inteiro, ou a da parte que volta no estorno parcial (EX-05).
   */
  pagos?:        readonly PagamentoDaDevolucao[] | null
  /**
   * ES-02 (D7 da 42ª): os pontos que saem no estorno, com o saldo de antes e de depois, por jeito de
   * estornar. Dado, a janela diz o número no lugar do "e os pontos dele saem do saldo".
   */
  pontosDaDevolucao?: PontosDaDevolucaoNaTela | null
  /** CI-04 (A7 da 41ª): as formas em que ela pagou — o "Estorno" diz para onde volta. Sem elas, o texto de sempre. */
  formas?:       readonly (string | null)[] | null
  /** O prefixo dos ids dos grupos ("cancelar-pacote", "cancelar-unidade"). */
  prefixo:       string
  devolver:      number
  parcial:       PagamentoEmParte | null
  fidelidade:    boolean
  estado:        EscolhaDaDevolucaoEstado
  aoMudar:       (e: EscolhaDaDevolucaoEstado) => void
  desligado:     boolean
  opcoesDeVezes: number[]
  /**
   * Sem o "Como devolver?": o que volta só pode voltar por estorno (a venda do
   * próprio crédito na clínica — decisão 1 da 9ª). Quem chama já escolhe o ESTORNO.
   */
  soEstorno?:    boolean
}) {
  const opcao = { display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', cursor: 'pointer' } as const
  const muda = (parte: Partial<EscolhaDaDevolucaoEstado>) => aoMudar({ ...estado, ...parte })
  const emParte = pagamentoEmParte(devolver, parcial, estado)
  if (devolver <= 0) return null
  const comNumero = pontosDaDevolucao !== undefined
  // Sem pagamento em parte, os dois jeitos são o mesmo; com ele, o texto do jeito escolhido.
  const textoDosPontos = !pontosDaDevolucao || estado.destino !== 'ESTORNO' ? null
    : emParte ? (estado.comoEstornar ? pontosDaDevolucao[estado.comoEstornar] : null)
    : pontosDaDevolucao.PARCIAL
  // O crédito interno não devolve dinheiro: a taxa fica (nada a dizer).
  const textoDaTaxa = pagos ? textoDaTaxaDaDevolucao(pagamentosTocados(pagos, devolver), estado.destino, estado.comoEstornar) : null
  return (
    <>
      {!soEstorno && <div role="radiogroup" aria-labelledby={`${prefixo}-destino`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span id={`${prefixo}-destino`} className="field-label">Como devolver {formatBRL(devolver)}? *</span>
        <label style={opcao}>
          <input type="radio" name={`${prefixo}-destino`} checked={estado.destino === 'ESTORNO'} disabled={desligado}
            onChange={() => muda({ destino: 'ESTORNO' })} style={{ accentColor: 'var(--brand)', marginTop: 3 }} />
          <span>Estorno <span style={{ color: 'var(--text-muted)' }}>— {ondeVoltaOEstorno(formas)}{fidelidade && !comNumero ? ', e os pontos dele saem do saldo' : ''}</span></span>
        </label>
        <label style={opcao}>
          <input type="radio" name={`${prefixo}-destino`} checked={estado.destino === 'CREDITO'} disabled={desligado}
            onChange={() => muda({ destino: 'CREDITO' })} style={{ accentColor: 'var(--brand)', marginTop: 3 }} />
          <span>Crédito interno <span style={{ color: 'var(--text-muted)' }}>— fica de saldo para ela usar em outro atendimento</span></span>
        </label>
      </div>}

      {emParte && (
        <div data-como-estornar role="radiogroup" aria-labelledby={`${prefixo}-como-estornar`} style={{
          display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 14px',
          borderRadius: 'var(--radius-field-token)', border: '1px solid var(--border)',
        }}>
          <span id={`${prefixo}-como-estornar`} className="field-label">
            Como estornar o {rotuloDaForma(emParte.metodo, emParte.vezes)} de {formatBRL(emParte.valor)}? *
          </span>
          <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
            Voltam {formatBRL(emParte.volta)} deste pagamento; {formatBRL(emParte.fica)} ficam pagos.
          </p>
          <label style={{ ...opcao, cursor: emParte.cartao ? 'not-allowed' : 'pointer', opacity: emParte.cartao ? 0.6 : 1 }}>
            <input type="radio" name={`${prefixo}-como-estornar`} checked={estado.comoEstornar === 'PARCIAL'}
              disabled={desligado || emParte.cartao}
              onChange={() => muda({ comoEstornar: 'PARCIAL' })} style={{ accentColor: 'var(--brand)', marginTop: 3 }} />
            <span>
              Estorno parcial{' '}
              <span style={{ color: 'var(--text-muted)' }}>
                — o pagamento passa a valer {formatBRL(emParte.fica)} e um “Estorno parcial” de {formatBRL(emParte.volta)} leva o resto
              </span>
              {emParte.cartao && (
                <span data-motivo-sem-parcial style={{ display: 'block', fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                  No cartão, a operadora estorna o pagamento inteiro: o estorno parcial não existe.
                </span>
              )}
            </span>
          </label>
          <label style={opcao}>
            <input type="radio" name={`${prefixo}-como-estornar`} checked={estado.comoEstornar === 'INTEIRO'} disabled={desligado}
              onChange={() => aoMudar(comOPagamentoInteiro(estado))} style={{ accentColor: 'var(--brand)', marginTop: 3 }} />
            <span>
              Estornar o pagamento inteiro e lançar o usado de novo{' '}
              <span style={{ color: 'var(--text-muted)' }}>
                — {formatBRL(emParte.valor)} voltam e {formatBRL(emParte.fica)} entram de novo, na forma que você escolher
              </span>
            </span>
          </label>
          {estado.comoEstornar === 'INTEIRO' && (
            <div className="form-2col" style={{ paddingLeft: 24 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="field-label">Forma do pagamento do usado *</span>
                <select className="field" aria-label="Forma do pagamento do usado" value={estado.novoMetodo} disabled={desligado}
                  onChange={e => muda({ novoMetodo: e.target.value, novoVezes: 1, novaMaquininha: '' })}>
                  <option value="">Selecione…</option>
                  {FORMAS_DO_USADO.map(f => <option key={f} value={f}>{rotuloDaForma(f, undefined, { longo: true })}</option>)}
                </select>
              </label>
              {estado.novoMetodo === 'CREDIT_CARD' && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="field-label">Vezes no cartão</span>
                  <select className="field" aria-label="Vezes no cartão" value={estado.novoVezes} disabled={desligado}
                    onChange={e => muda({ novoVezes: Number(e.target.value) })}>
                    {opcoesDeVezes.map(n => <option key={n} value={n}>{n === 1 ? 'À vista' : n + 'x'}</option>)}
                  </select>
                  <DicaDasVezes total={emParte.fica} vezes={estado.novoVezes} opcoes={opcoesDeVezes} />
                </label>
              )}
              <CampoDaBandeira metodo={estado.novoMetodo} valor={estado.novaBandeira} aoMudar={b => muda({ novaBandeira: b })}
                total={emParte.fica} maquininha={estado.novaMaquininha} aoMudarMaquininha={m => muda({ novaMaquininha: m })} />
            </div>
          )}
        </div>
      )}

      {textoDaTaxa && (
        <p data-taxa-da-devolucao style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>{textoDaTaxa}</p>
      )}

      {textoDosPontos && (
        <p data-pontos-da-devolucao style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>{textoDosPontos}</p>
      )}
    </>
  )
}
