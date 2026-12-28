'use client'

import { useState, useTransition, type TransitionStartFunction } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { X } from 'lucide-react'
import { JanelaModal } from '@estetica-os/nucleo/components/shared/janela-modal'
import { anotarAcompanhamento, apagarAnotacao, editarAnotacao } from '@/actions/em-teste'
import { MAXIMO_DA_ANOTACAO, type SituacaoDoContato } from '@/lib/redes/em-teste'
import { enviarSemLimpar } from '@estetica-os/nucleo/lib/enviar-sem-limpar'

/** 'AAAA-MM-DD' → '09/12/2026' (o dia, sem hora: não passa por fuso). */
const diaBR = (dia: string) => dia.split('-').reverse().join('/')

const quando = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

/** A data do próximo contato, com o selo quando é para hoje ou já passou. */
export function DiaDoContato({ dia, contato }: { dia: string | null; contato: SituacaoDoContato | null }) {
  if (!dia) return <>—</>
  return (
    <span className="em-teste-contato">
      {diaBR(dia)}
      {contato === 'atrasado' && <span className="sistema-selo" data-tom="perigo">Atrasado</span>}
      {contato === 'hoje' && <span className="sistema-selo" data-tom="aviso">Hoje</span>}
    </span>
  )
}

interface Anotacao {
  id: string; nota: string; proximoContato: string | null; em: string; editadaEm: string | null; autor: string | null
}

/**
 * Uma anotação do histórico. Quem pode editar (o ADMIN) a edita ali mesmo (o
 * texto e o próximo contato) ou a apaga, com a confirmação na própria linha
 * (o Heitor, 02/12: "Anotações devem poder ser editadas e apagadas").
 */
function ItemDaAnotacao({ anotacao: a, podeEditar }: { anotacao: Anotacao; podeEditar: boolean }) {
  const router = useRouter()
  const [modo, setModo] = useState<'ver' | 'editar' | 'apagar'>('ver')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function salvar(form: FormData) {
    setErro(null)
    iniciar(async () => {
      const res = await editarAnotacao(a.id, {
        nota: String(form.get('nota') ?? ''), proximoContato: String(form.get('proximo') ?? '') || null,
      })
      if (!res.ok) { setErro(res.error); return }
      toast.success('Anotação editada.')
      setModo('ver')
      router.refresh()
    })
  }

  function apagar() {
    setErro(null)
    iniciar(async () => {
      const res = await apagarAnotacao(a.id)
      if (!res.ok) { setErro(res.error); return }
      toast.success('Anotação apagada.')
      router.refresh()
    })
  }

  if (modo === 'editar') {
    return (
      <li>
        <form action={salvar} onSubmit={enviarSemLimpar(salvar)} className="suporte-secao">
          <label className="suporte-campo"><span className="field-label">Anotação</span>
            <textarea className="field" name="nota" required maxLength={MAXIMO_DA_ANOTACAO} rows={3} defaultValue={a.nota} />
          </label>
          <label className="suporte-campo"><span className="field-label">Próximo contato</span>
            <input className="field" name="proximo" type="date" defaultValue={a.proximoContato ?? ''} />
          </label>
          {erro && <p className="suporte-erro" role="alert">{erro}</p>}
          <div className="sistema-janela-acoes">
            <button type="button" className="btn-ghost" onClick={() => { setErro(null); setModo('ver') }} disabled={pendente}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      </li>
    )
  }

  return (
    <li>
      <p className="em-teste-anotacao-texto">{a.nota}</p>
      <p className="suporte-texto-fraco">
        {quando(a.em)}{a.autor && ` · ${a.autor}`}{a.proximoContato && ` · próximo contato ${diaBR(a.proximoContato)}`}
        {a.editadaEm && <span title={`Editada em ${quando(a.editadaEm)}`}> · editada</span>}
      </p>
      {erro && <p className="suporte-erro" role="alert">{erro}</p>}
      {podeEditar && (modo === 'apagar' ? (
        <div className="em-teste-anotacao-acoes">
          <span className="suporte-texto-fraco">Apagar esta anotação?</span>
          <button type="button" className="btn-ghost" onClick={() => setModo('ver')} disabled={pendente}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={apagar} disabled={pendente}>
            {pendente ? 'Apagando…' : 'Apagar anotação'}
          </button>
        </div>
      ) : (
        <div className="em-teste-anotacao-acoes">
          <button type="button" className="btn-ghost" onClick={() => setModo('editar')}>Editar</button>
          <button type="button" className="btn-ghost" onClick={() => setModo('apagar')}>Apagar</button>
        </div>
      ))}
    </li>
  )
}

export interface RedeAcompanhada {
  id: string; nome: string; email: string | null; telefone: string | null
  /** Quem criou a rede; nulo na que já saiu do teste há mais de 30 dias. */
  responsavel: { nome: string | null; email: string | null; telefone: string | null; emailConfirmado: boolean } | null
  /** Os e-mails do teste que ela recebeu; nulo na rede criada pelo "Nova rede". */
  emails: string | null
  anotacoes: Anotacao[]
}

/**
 * O contato de uma rede: quem a criou, as anotações (da mais nova para a mais
 * antiga) e o formulário da próxima (a nota e a data do próximo contato). O
 * GERENTE lê, com o formulário travado. Está na janela da aba Em teste e na aba
 * Contato da página da rede.
 */
export function ContatoDaRede({ rede, podeEditar, pendente, iniciar, aoSalvar }: {
  rede: RedeAcompanhada; podeEditar: boolean
  pendente: boolean; iniciar: TransitionStartFunction; aoSalvar?: () => void
}) {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  // Salvou, o formulário nasce de novo, vazio.
  const [vez, setVez] = useState(0)
  const r = rede.responsavel

  function salvar(form: FormData) {
    setErro(null)
    iniciar(async () => {
      const res = await anotarAcompanhamento(rede.id, {
        nota: String(form.get('nota') ?? ''), proximoContato: String(form.get('proximo') ?? '') || null,
      })
      if (!res.ok) { setErro(res.error); return }
      toast.success('Anotação salva.')
      setVez(v => v + 1)
      aoSalvar?.()
      router.refresh()
    })
  }

  return (
    <>
      <dl className="rede-dados">
        {r && <>
          <dt>Quem criou</dt>
          <dd>{r.nome ?? '—'}</dd>
          <dt>E-mail</dt>
          <dd>
            {r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : '—'}
            {!r.emailConfirmado && <> <span className="sistema-selo" data-tom="aviso">não confirmado</span></>}
          </dd>
          <dt>Telefone</dt>
          <dd>{r.telefone ? <a href={`tel:${r.telefone.replace(/[^\d+]/g, '')}`}>{r.telefone}</a> : '—'}</dd>
        </>}
        {(rede.email && rede.email !== r?.email) || (rede.telefone && rede.telefone !== r?.telefone) ? <>
          <dt>Da rede</dt>
          <dd>{[rede.email, rede.telefone].filter(Boolean).join(' · ')}</dd>
        </> : null}
        {rede.emails && <>
          <dt>E-mails do teste</dt>
          <dd data-emails-do-teste>{rede.emails}</dd>
        </>}
      </dl>

      <fieldset className="sistema-leitura" disabled={!podeEditar}>
        <form key={vez} action={salvar} onSubmit={enviarSemLimpar(salvar)} className="suporte-secao">
          <label className="suporte-campo"><span className="field-label">Anotação</span>
            <textarea className="field" name="nota" required maxLength={MAXIMO_DA_ANOTACAO} rows={3} />
          </label>
          <label className="suporte-campo"><span className="field-label">Próximo contato</span>
            <input className="field" name="proximo" type="date" />
          </label>
          {erro && <p className="suporte-erro" role="alert">{erro}</p>}
          <div className="sistema-janela-acoes">
            <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? 'Salvando…' : 'Salvar anotação'}</button>
          </div>
        </form>
      </fieldset>

      {rede.anotacoes.length === 0 ? <p className="suporte-texto-fraco">Nenhuma anotação ainda.</p> : (
        <ol className="em-teste-anotacoes" aria-label="Anotações">
          {rede.anotacoes.map(a => <ItemDaAnotacao key={a.id} anotacao={a} podeEditar={podeEditar} />)}
        </ol>
      )}
    </>
  )
}

/** A mesma coisa, na página da rede. */
export function ContatoNaPagina({ rede, podeEditar }: { rede: RedeAcompanhada; podeEditar: boolean }) {
  const [pendente, iniciar] = useTransition()
  return (
    <section className="card suporte-secao" aria-label="Contato">
      <ContatoDaRede rede={rede} podeEditar={podeEditar} pendente={pendente} iniciar={iniciar} />
    </section>
  )
}

/** O botão da linha em Em teste, que abre o contato numa janela. */
export function AcompanhamentoDaRede({ rede, podeEditar }: { rede: RedeAcompanhada; podeEditar: boolean }) {
  const [aberta, setAberta] = useState(false)
  const [pendente, iniciar] = useTransition()
  const titulo = `Acompanhamento: ${rede.nome}`

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setAberta(true)}>
        {podeEditar ? 'Anotar' : 'Anotações'}{rede.anotacoes.length > 0 && ` (${rede.anotacoes.length})`}
      </button>
      {aberta && (
        <JanelaModal onFechar={() => setAberta(false)} rotulo={titulo} largura={560} travado={pendente} fechaNoFundo={false}>
          <div className="sistema-janela">
            <div className="sistema-janela-topo">
              <h2>{titulo}</h2>
              <button type="button" className="btn-ghost" onClick={() => setAberta(false)} disabled={pendente} aria-label="Fechar"><X size={15} /></button>
            </div>

            <ContatoDaRede rede={rede} podeEditar={podeEditar} pendente={pendente} iniciar={iniciar} aoSalvar={() => setAberta(false)} />
          </div>
        </JanelaModal>
      )}
    </>
  )
}
