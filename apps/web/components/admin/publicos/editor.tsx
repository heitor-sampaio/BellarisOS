'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Archive, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { apagarPublico, arquivarPublico, salvarPublico } from '@/actions/publicos'
import { LinhaDaRegra } from '@/components/admin/publicos/linha-da-regra'
import { ContagemAoVivo } from '@/components/admin/publicos/contagem-ao-vivo'
import { BotaoComConfirmacao } from '@/components/shared/botao-com-confirmacao'
import { SegSelect } from '@/components/shared/seg-select'
import { FRASE_DE_TODAS } from '@/lib/publicos/frase'
import { regraIncompleta, type Catalogo, type Juncao, type Opcao, type OpcoesDaRede, type Publico, type Regra } from '@/lib/publicos/tipos'

const LISTA = '/admin/notificacoes/publicos'

/** Montar ou editar um público: o nome, as regras e quantas clientes elas alcançam agora. */
export function EditorDePublico({ catalogo, opcoes, publico, emUso = false }: {
  catalogo: Catalogo
  opcoes: OpcoesDaRede
  /** Sem ele, é um público novo. */
  publico?: { id: string; nome: string; arquivado: boolean } & Publico
  /** Uma campanha usa: arquiva em vez de apagar. */
  emUso?: boolean
}) {
  const router = useRouter()
  const [nome, setNome] = useState(publico?.nome ?? '')
  const [juncao, setJuncao] = useState<Juncao>(publico?.juncao ?? 'e')
  // Cada regra tem a sua chave de tela: tirar uma do meio não mistura o que está digitado nas outras.
  const proxima = useRef(publico?.regras.length ?? 0)
  const [regras, setRegras] = useState<{ chave: number; regra: Regra }[]>(() => (publico?.regras ?? []).map((regra, chave) => ({ chave, regra })))
  const [conhecidas, setConhecidas] = useState<Opcao[]>([])
  const [tentou, setTentou] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, iniciar] = useTransition()
  // A navegação sai depois de a transição terminar (o refresh do revalidatePath a atropelava).
  const [destino, setDestino] = useState<string | null>(null)
  useEffect(() => { if (destino) router.push(destino) }, [destino, router])

  const atual: Publico = { juncao, regras: regras.map(r => r.regra) }
  const faltas = regras.map(r => regraIncompleta(r.regra, catalogo))
  const primeiraFalta = faltas.findIndex(f => f !== null)
  const todasAsOpcoes: OpcoesDaRede = { ...opcoes, clientes: [...(opcoes.clientes ?? []), ...conhecidas] }

  function salvar() {
    setTentou(true)
    setErro(null)
    if (nome.trim().length < 2) { setErro('Dê um nome ao público, de 2 a 60 letras.'); return }
    if (primeiraFalta >= 0) { setErro(`Regra ${primeiraFalta + 1}: ${faltas[primeiraFalta]}`); return }
    iniciar(async () => {
      try {
        const r = await salvarPublico({ ...(publico && { id: publico.id }), nome, publico: atual })
        if ('error' in r) { setErro(r.error); return }
        setDestino(LISTA)
      } catch { setErro('Não consegui salvar o público. Tente de novo.') }
    })
  }

  function arquivar(sim: boolean) {
    setErro(null)
    iniciar(async () => {
      try {
        const r = await arquivarPublico(publico!.id, sim)
        if (r.error) { setErro(r.error); return }
        router.refresh()
      } catch { setErro('Não consegui salvar o público. Tente de novo.') }
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 860 }}>
      <div>
        <label className="field-label" htmlFor="publico-nome">Nome do público</label>
        <input id="publico-nome" className="field" maxLength={60} value={nome} onChange={e => setNome(e.target.value)}
          placeholder="ex: Aniversariantes do mês" style={{ maxWidth: 420 }} />
      </div>

      {regras.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--text)' }}>A cliente atende a</span>
          <SegSelect ariaLabel="Como as regras se juntam" value={juncao} onSelect={k => setJuncao(k as Juncao)}
            options={[{ key: 'e', label: 'todas as regras' }, { key: 'ou', label: 'qualquer uma das regras' }]} />
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {regras.length === 0 && (
          <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>{FRASE_DE_TODAS}</p>
        )}
        {regras.map(({ chave, regra }, i) => (
          <LinhaDaRegra key={chave} regra={regra} numero={i + 1} falta={tentou ? faltas[i] ?? null : null}
            catalogo={catalogo} opcoes={todasAsOpcoes} aoConhecerCliente={o => setConhecidas(l => [...l, o])}
            aoMudar={nova => setRegras(l => l.map(x => x.chave === chave ? { chave, regra: nova } : x))}
            aoTirar={() => setRegras(l => l.filter(x => x.chave !== chave))} />
        ))}
        <div>
          <button type="button" className="btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={() => { const chave = proxima.current++; setTentou(false); setRegras(l => [...l, { chave, regra: { campo: '', operador: '' } }]) }}>
            <Plus size={15} /> Regra
          </button>
        </div>
      </div>

      <div><ContagemAoVivo publico={atual} incompleto={primeiraFalta >= 0} /></div>

      {erro && <p role="alert" style={{ fontSize: 'var(--text-base-sz)', color: 'var(--danger)', fontWeight: 700 }}>{erro}</p>}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {publico && (publico.arquivado
          ? <button type="button" className="btn-ghost" disabled={salvando} onClick={() => arquivar(false)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><RotateCcw size={14} /> Reativar</button>
          : <button type="button" className="btn-ghost" disabled={salvando} onClick={() => arquivar(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Archive size={14} /> Arquivar</button>)}
        {publico && !emUso && (
          <BotaoComConfirmacao acao={() => apagarPublico(publico.id)} titulo="Apagar público?" rotuloConfirmar="Apagar"
            explicacao={`O público ${publico.nome} some da lista. Nenhuma campanha o usa.`}
            aoFeito={() => setDestino(LISTA)}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Trash2 size={14} /> Apagar</span>
          </BotaoComConfirmacao>
        )}
        <div style={{ display: 'flex', gap: 10, marginLeft: 'auto' }}>
          <div className="acao-presa">
            <button type="button" className="btn-secondary" disabled={salvando} onClick={() => router.push(LISTA)}>Cancelar</button>
            <button type="button" className="btn-primary" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
