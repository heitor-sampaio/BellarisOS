'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { comissaoNoCadastroDoProduto } from '@/actions/comissoes'
import { recusaDoValorDaComissao, type ComissaoNoCadastroDoProduto, type TipoDeRegra } from '@/lib/comissoes/config'
import { parseDecimal, parseDinheiro, NUMERO_INVALIDO, DINHEIRO_INVALIDO } from '@estetica-os/utils'
import { Dica } from '@/components/shared/dica'

const caixa = {
  display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 10, borderTop: '1px solid var(--hairline)',
} as const
const rotulo = { fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' } as const

const pct = (n: number) => `${String(n).replace('.', ',')}%`
const textoDoValor = (tipo: TipoDeRegra | null, valor: number | null) => valor == null ? ''
  : tipo === 'FIXED_AMOUNT' ? valor.toFixed(2).replace('.', ',') : String(valor).replace('.', ',')

/**
 * A comissão de venda do produto, no CADASTRO dele (o Heitor, 03/11: "se cada
 * produto pode ter uma comissão diferente, o que faz sentido é que em cada
 * produto se possa registrar uma comissão diferente"). Configurações →
 * Comissões escolhe o modo e a regra geral; aqui, a regra DESTE produto.
 *
 * - Só aparece a quem muda comissão (o Financeiro em Gerenciar, da rede): o
 *   servidor diz (`comissaoNoCadastroDoProduto` nulo) e recusa o campo de quem
 *   não pode.
 * - Com "uma regra sobre o total", não há o que registrar no produto: a seção
 *   diz o valor que vale e o "Mudar", sem campo (`ComissaoNaVendaDaRede`, A7 da 57ª).
 * - "Por produto": % do vendido ou R$ por unidade; vazio = a regra geral. O
 *   campo `comissao` vai no formulário do produto (JSON), e `updateProduct` /
 *   `createProduct` o gravam junto.
 */
export function ComissaoDoProduto({ productId }: { productId: string | null }) {
  const [info, setInfo] = useState<ComissaoNoCadastroDoProduto | null | undefined>(undefined)
  const [tipo, setTipo] = useState<TipoDeRegra>('PERCENTAGE')
  const [valor, setValor] = useState('')

  useEffect(() => {
    let vivo = true
    comissaoNoCadastroDoProduto(productId).then(r => {
      if (!vivo) return
      setInfo(r)
      if (r) { setTipo(r.tipo ?? 'PERCENTAGE'); setValor(textoDoValor(r.tipo, r.valor)) }
    }).catch(() => { if (vivo) setInfo(null) })
    return () => { vivo = false }
  }, [productId])

  if (!info) return null


  if (info.modo === 'TOTAL') return <ComissaoNaVendaDaRede geralPct={info.geralPct} />

  const texto = valor.trim()
  const lido = !texto ? null : tipo === 'FIXED_AMOUNT' ? parseDinheiro(texto) : parseDecimal(texto, 2)
  const invalido = lido != null && Number.isNaN(lido)
  // O impossível (o Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser feito."):
  // acima de 100% e o R$ por unidade acima do limite do registro. O servidor recusa o mesmo.
  const recusa = lido == null || invalido ? null : recusaDoValorDaComissao(tipo, lido)
  const campo = invalido ? 'invalido' : JSON.stringify(lido == null ? { tipo: null, valor: null } : { tipo, valor: lido })
  const geral = info.geralPct != null ? `a regra geral (${pct(info.geralPct)})` : 'a regra geral (hoje, sem comissão)'

  return (
    <div data-comissao-do-produto style={caixa}>
      {/* O "como comissiona" mora na dica ao lado do rótulo (2026-11-16 — era uma linha embaixo do campo). */}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={rotulo}>Comissão na venda deste produto</span>
        <Dica rotulo="Como comissiona a venda deste produto">
          {texto
            ? (tipo === 'FIXED_AMOUNT' ? 'Quem vendeu ganha esse valor por unidade vendida.' : 'Quem vendeu ganha esse percentual da parte do produto no vendido (com o desconto).')
            : `Vazio: vale ${geral}.`}
          {' '}Vale para as próximas vendas.
        </Dica>
      </span>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <select className="field" aria-label="Tipo da comissão" value={tipo} style={{ width: 'auto' }}
          onChange={e => setTipo(e.target.value as TipoDeRegra)}>
          <option value="PERCENTAGE">% do vendido</option>
          <option value="FIXED_AMOUNT">R$ por unidade</option>
        </select>
        <input className="field" inputMode="decimal" aria-label="Valor da comissão" value={valor} style={{ width: 120 }}
          placeholder={tipo === 'FIXED_AMOUNT' ? '0,00' : 'Regra geral'}
          onChange={e => setValor(e.target.value)} />
      </div>
      <input type="hidden" name="comissao" value={campo} />
      {invalido && (
        <span role="alert" style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)', fontWeight: 600 }}>
          {tipo === 'FIXED_AMOUNT' ? DINHEIRO_INVALIDO : NUMERO_INVALIDO}
        </span>
      )}
      {recusa && (
        <span role="alert" data-recusa-da-comissao style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)', fontWeight: 600 }}>{recusa}</span>
      )}
    </div>
  )
}

/**
 * "Uma regra sobre o total" (Configurações → Comissões e taxas): a mesma para
 * todo produto, sem campo no cadastro. A7 da 57ª (princípio 7, o Heitor, 26/11:
 * "intuitivo não é explicativo"): o rótulo, o valor que vale e o "Mudar"; era um
 * parágrafo que explicava a tela. Só aparece a quem muda a comissão
 * (`comissaoNoCadastroDoProduto`), então o "Mudar" vale para quem o vê.
 */
export function ComissaoNaVendaDaRede({ geralPct }: { geralPct: number | null }) {
  return (
    <div data-comissao-do-produto style={caixa}>
      <span style={rotulo}>Comissão na venda</span>
      <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
        Para todo produto, uma regra sobre o total: {geralPct != null ? `${pct(geralPct)} do vendido` : 'sem comissão hoje'}.
        {' '}<Link href="/admin/settings?tab=comissoes" aria-label="Mudar em Configurações → Comissões e taxas"
          style={{ color: 'var(--brand)', fontWeight: 700 }}>Mudar</Link>
      </span>
    </div>
  )
}
