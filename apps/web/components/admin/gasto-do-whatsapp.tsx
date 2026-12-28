'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { definirLimiteDeGasto } from '@/actions/integrations'
import type { GastoDoMes } from '@/lib/metrics/whatsapp'
import { ROTULO_DA_CATEGORIA, type CategoriaDeCobranca } from '@/lib/whatsapp/cobranca'
import { formatBRL, formatDinheiroCampo } from '@estetica-os/utils'
import { Dica } from '@/components/shared/dica'

export interface GastoNaTela { mes: GastoDoMes; anterior: GastoDoMes; limite: number | null }

/** Quanto a rede gastou com o WhatsApp oficial, e o aviso ao chegar perto do limite (o Heitor, 28/12/2026). */
export function GastoDoWhatsapp({ gasto }: { gasto: GastoNaTela }) {
  const router = useRouter()
  const [valor, setValor] = useState(gasto.limite === null ? '' : formatDinheiroCampo(gasto.limite))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, comecar] = useTransition()
  const categorias = (Object.entries(gasto.mes.porCategoria) as [CategoriaDeCobranca, { cobradas: number; valor: number }][]).filter(([, c]) => c.cobradas > 0)

  const salvar = () => comecar(async () => {
    setErro(null)
    try {
      const r = await definirLimiteDeGasto(valor)
      if (!r.ok) { setErro(r.error); return }
      toast.success(valor.trim() ? 'Limite salvo' : 'Limite retirado')
      router.refresh()
    } catch { setErro('Não consegui salvar. Tente de novo.') }
  })

  return (
    <section className="gasto-do-whatsapp" data-gasto-do-whatsapp aria-label="Gasto com o WhatsApp oficial">
      <div className="gasto-topo">
        <div>
          <p className="overline gasto-titulo">
            <span>Gasto neste mês</span>
            <Dica rotulo="De onde vem o gasto">O que saiu por este sistema e a Meta marcou como cobrado, em reais pela tabela dela. A fatura sai na conta do WhatsApp da rede.</Dica>
          </p>
          <p className="gasto-valor">≈ {formatBRL(gasto.mes.total)}</p>
        </div>
        <p className="saude-nota">Mês passado: ≈ {formatBRL(gasto.anterior.total)}</p>
      </div>

      {categorias.length > 0 && (
        <ul className="gasto-categorias">
          {categorias.map(([k, c]) => <li key={k}>{c.cobradas.toLocaleString('pt-BR')} {k === 'service' ? '' : 'de '}{ROTULO_DA_CATEGORIA[k]}<span>≈ {formatBRL(c.valor)}</span></li>)}
        </ul>
      )}

      <form className="gasto-limite" onSubmit={e => { e.preventDefault(); salvar() }}>
        <div>
          <span className="gasto-titulo">
            <label className="field-label" htmlFor="limite-do-whatsapp">Avisar quando passar de</label>
            <Dica rotulo="Como funciona o aviso">Avisa em 80% e em 100%, no sino e no celular. Os envios não param. Em branco, não avisa.</Dica>
          </span>
          <input id="limite-do-whatsapp" className="field" inputMode="decimal" placeholder="R$ 0,00" value={valor} onChange={e => setValor(e.target.value)} />
        </div>
        <button type="submit" className="btn-secondary" disabled={salvando}>Salvar</button>
      </form>
      {erro && <p role="alert" className="saude-erro">{erro}</p>}
    </section>
  )
}
