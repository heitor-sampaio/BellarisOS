'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, X } from 'lucide-react'
import { JanelaModal } from '@estetica-os/nucleo/components/shared/janela-modal'
import { SegSelect } from '@estetica-os/nucleo/components/shared/seg-select'
import { enviarSemLimpar } from '@estetica-os/nucleo/lib/enviar-sem-limpar'
import { dolares, reaisEstimados } from '@estetica-os/nucleo/lib/planos/custo-do-copilot'
import { campoDeReais, reaisDe } from '@estetica-os/nucleo/lib/redes/valor'
import { apagarCusto, editarCusto, lancarCusto } from '@/actions/custos'
import { SERVICOS_FIXOS, type LinhaDoCusto, type MesDeCustos, type Moeda, type Origem } from '@/lib/custos/montar'

const MOEDAS = [{ key: 'USD', label: 'US$' }, { key: 'BRL', label: 'R$' }]
const OUTRO = 'outro'

const ROTULO_DA_ORIGEM: Record<Origem, string> = {
  digitado: 'digitado', fatura: 'fatura', calculado: 'calculado', real: 'fatura', estimado: 'estimado', 'ate-agora': 'até agora',
}
const dia = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

type Janela = { mes: string; meses: { valor: string; rotulo: string }[]; servico?: string } | { custo: LinhaDoCusto }

/** Lançar (serviço, mês, valor e moeda) ou editar (valor e moeda) um custo. O erro fica na janela. */
function JanelaDoCusto({ janela, onFechar }: { janela: Janela; onFechar: () => void }) {
  const router = useRouter()
  const editando = 'custo' in janela ? janela.custo : null
  const [servico, setServico] = useState('servico' in janela && janela.servico ? janela.servico : SERVICOS_FIXOS[0] as string)
  const [moeda, setMoeda] = useState<Moeda>(editando?.moeda ?? 'USD')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const titulo = editando ? `Editar ${editando.servico}` : 'Lançar custo'

  function salvar(form: FormData) {
    setErro(null)
    const valor = String(form.get('valor') ?? '')
    iniciar(async () => {
      const r = editando
        ? await editarCusto({ id: editando.id!, valor, moeda })
        : await lancarCusto({ mes: String(form.get('mes') ?? ''), servico: servico === OUTRO ? String(form.get('nome') ?? '') : servico, valor, moeda })
      if (!r.ok) { setErro(r.error); return }
      toast.success(editando ? 'Custo salvo.' : 'Custo lançado.')
      onFechar()
      router.refresh()
    })
  }

  return (
    <JanelaModal onFechar={onFechar} rotulo={titulo} largura={460} travado={pendente} fechaNoFundo={false}>
      <form action={salvar} onSubmit={enviarSemLimpar(salvar)} className="sistema-janela">
        <div className="sistema-janela-topo">
          <h2>{titulo}</h2>
          <button type="button" className="btn-ghost" onClick={onFechar} disabled={pendente} aria-label="Fechar"><X size={15} /></button>
        </div>
        {'mes' in janela && (
          <>
            <label className="suporte-campo"><span className="field-label">Serviço</span>
              <select className="field" value={servico} onChange={e => setServico(e.target.value)}>
                {SERVICOS_FIXOS.map(s => <option key={s} value={s}>{s}</option>)}
                <option value={OUTRO}>Outro</option>
              </select>
            </label>
            {servico === OUTRO && (
              <label className="suporte-campo"><span className="field-label">Nome do serviço</span>
                <input className="field" name="nome" required minLength={2} maxLength={60} placeholder="Ex.: Domínio" />
              </label>
            )}
            <label className="suporte-campo"><span className="field-label">Mês</span>
              <select className="field" name="mes" defaultValue={janela.mes}>
                {janela.meses.map(m => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
              </select>
            </label>
          </>
        )}
        <div className="suporte-campo"><span className="field-label">Moeda</span>
          <SegSelect options={MOEDAS} value={moeda} onSelect={k => setMoeda(k as Moeda)} ariaLabel="Moeda" />
        </div>
        <label className="suporte-campo"><span className="field-label">Valor</span>
          <input className="field" name="valor" required inputMode="decimal" autoComplete="off" placeholder="0,00"
            data-largura="preco" defaultValue={campoDeReais(editando?.centavos)} />
        </label>
        {erro && <p className="suporte-erro" role="alert">{erro}</p>}
        <div className="sistema-janela-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar} disabled={pendente}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? 'Salvando…' : editando ? 'Salvar' : 'Lançar'}</button>
        </div>
      </form>
    </JanelaModal>
  )
}

/** O "Lançar custo" do cabeçalho. */
export function LancarCusto({ mes, meses }: { mes: string; meses: { valor: string; rotulo: string }[] }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setAberto(true)}><Plus size={15} aria-hidden /> Lançar custo</button>
      {aberto && <JanelaDoCusto janela={{ mes, meses }} onFechar={() => setAberto(false)} />}
    </>
  )
}

function LinhaDoMes({ linha: l, cotacao, editar }: { linha: LinhaDoCusto; cotacao: number; editar: () => void }) {
  const router = useRouter()
  const [apagando, setApagando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function apagar() {
    setErro(null)
    iniciar(async () => {
      const r = await apagarCusto(l.id!)
      if (!r.ok) { setErro(r.error); return }
      toast.success('Custo apagado.')
      setApagando(false)
      router.refresh()
    })
  }

  const detalhe = (l.origem === 'ate-agora' || l.servico === 'Supabase') && l.origem && l.fecha ? `${ROTULO_DA_ORIGEM[l.origem]}, fecha em ${dia(l.fecha)}` : l.origem ? ROTULO_DA_ORIGEM[l.origem] : l.motivo ?? 'sem valor'
  return (
    <tr data-usd={l.usd ?? undefined}>
      <td data-label=""><strong>{l.servico}</strong></td>
      <td data-label="Valor">
        <span>
        {l.usd === null ? '—'
          : l.moeda === 'BRL' ? <>{reaisDe(l.centavos)}<span className="suporte-texto-fraco"> · ≈ {dolares(l.usd)}</span></>
          : <>{dolares(l.usd)}<span className="suporte-texto-fraco"> · ≈ {reaisEstimados(l.usd, cotacao)}</span></>}
        </span>
      </td>
      <td data-label="Origem">
        <span>
          <span className="suporte-texto-fraco">{detalhe}</span>
        {l.antiga && l.lidoEm && <span className="sistema-situacao" data-situacao="past_due" style={{ marginLeft: 6 }}>Lido em {dia(l.lidoEm)}</span>}
        </span>
      </td>
      <td data-label="">
        {l.id && (apagando ? (
          <div className="em-teste-anotacao-acoes">
            <span className="suporte-texto-fraco">Apagar este custo?</span>
            <button type="button" className="btn-ghost" onClick={() => setApagando(false)} disabled={pendente}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={apagar} disabled={pendente}>{pendente ? 'Apagando…' : 'Apagar custo'}</button>
          </div>
        ) : (
          <div className="em-teste-anotacao-acoes">
            <button type="button" className="btn-ghost" onClick={editar}>Editar</button>
            <button type="button" className="btn-ghost" onClick={() => setApagando(true)}>Apagar</button>
          </div>
        ))}
        {erro && <p className="suporte-erro" role="alert">{erro}</p>}
      </td>
    </tr>
  )
}

/** Os serviços do mês: o valor, de onde veio, e editar ou apagar o que foi digitado. */
export function CustosDoMes({ mes, cotacao }: { mes: MesDeCustos; cotacao: number }) {
  const [editando, setEditando] = useState<LinhaDoCusto | null>(null)
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <table className="cards-mobile suporte-tabela" aria-label="Custos do mês">
        <thead><tr><th>Serviço</th><th>Valor</th><th>Origem</th><th></th></tr></thead>
        <tbody>
          {mes.linhas.map(l => <LinhaDoMes key={l.id ?? l.servico} linha={l} cotacao={cotacao} editar={() => setEditando(l)} />)}
        </tbody>
      </table>
      {editando && <JanelaDoCusto janela={{ custo: editando }} onFechar={() => setEditando(null)} />}
    </div>
  )
}
