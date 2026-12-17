'use client'

import { useEffect, useState, useTransition } from 'react'
import { maskPhone } from '@estetica-os/utils'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Search, Plus, ClipboardList, Loader2, User } from 'lucide-react'
import { listarPlanejamentos, criarPlanoDoCliente, buscarClientesParaPlano } from '@/actions/treatment-plans'
import { useFala } from '@/components/shared/uma-unidade'
import { JanelaModal } from '@/components/shared/janela-modal'
import { TEXTO_QUEM_MONTA, SITUACOES_COMERCIAIS, rotuloDaSituacaoComercial, corDaSituacaoComercial, type SituacaoComercial } from '@/lib/plano-de-tratamento/situacao'
import { faltaNoNovoPlano } from '@/lib/plano-de-tratamento/falta-no-novo-plano'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { FiltroDeTags } from '@/components/shared/filtro-de-tags'

/**
 * Tela de planejamentos: lista, busca e criação.
 *
 * A busca acha pelo NOME DO PLANO — o único jeito enquanto não há cliente — e
 * pelos dados de quem já está ligado (nome, CPF, telefone).
 *
 * Cada plano é um **link**, não um `setState`: o plano aberto mora na URL
 * (`…/planejamentos/<id>`), tem a tela inteira e devolve o "voltar" do
 * aparelho. Como camada sobre a lista ele era 780px espremendo um editor com
 * procedimentos, sessões, preços e checkout.
 */

export interface PlanoDaLista {
  id: string; nome: string; status: string; criadoEm: string
  /** PT1f: onde o plano está — aceitar → assinar → pagar → agendar. */
  situacao: SituacaoComercial
  total: number; sessoes: number
  cliente: { id: string; name: string; phone: string | null } | null
  unidade: string | null
}

// PT1f (a revisão do Heitor de 2026-11-13): a situação na ordem do fluxo —
// aceitar → assinar → pagar → agendar. Sete situações: é um seletor
// (`.filtro-select`), não um segmentado (§13, design.md: segmentado é de 2 a 5).

// O nome de cada situação é UM (J-37): lib/plano-de-tratamento/situacao.

function fmtBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function PlanejamentosClient({
  planosIniciais, branchId, branchName, basePath, recorte = null,
  unidades = [], podeEditar, podeBuscarCliente = false, tagsDaRede = [], tagsEscolhidas = [],
}: {
  planosIniciais:    PlanoDaLista[]
  branchId:          string
  branchName:        string | null
  /** A9 da 52ª: na rede, a unidade do `?unidade=` — a lista e a recarga ficam nela. */
  recorte?:          { id: string; nome: string } | null
  /** Rota da lista — `/admin/planejamentos` ou `/<slug>/planejamentos`. */
  basePath:          string
  /** Unidades da rede — só vem preenchida no portal da rede, onde não há "a atual". */
  unidades?:         { id: string; name: string }[]
  podeEditar:        boolean
  /** A busca de cliente do "Novo plano" pede o cadastro (`clients: VIEW`). */
  podeBuscarCliente?: boolean
  /** O filtro de Tags (A15 da 45ª): as opções da rede e as marcadas na URL (`?tags=`). */
  tagsDaRede?:       string[]
  tagsEscolhidas?:   string[]
}) {
  const fuso = useFuso()
  const router = useRouter()
  const base = basePath.replace(/\/$/, '')
  const fala = useFala()
  const [planos, setPlanos] = useState(planosIniciais)
  const [busca,  setBusca]  = useState('')
  const [situacao, setSituacao] = useState<SituacaoComercial | ''>('')
  const [buscando, startBusca] = useTransition()

  // `/planejamentos/novo` chega aqui com ?novo=1 (A18): abre o "Novo plano" para quem monta.
  const pediuNovo = useSearchParams().get('novo') === '1'
  const [novoAberto, setNovoAberto] = useState(() => podeEditar && pediuNovo)
  const [novoNome,   setNovoNome]   = useState('')
  const [criando,    setCriando]    = useState(false)
  const [erro,       setErro]       = useState<string | null>(null)
  // A cliente do plano novo, escolhida já na criação (J-39). Opcional.
  const [novoCliente, setNovoCliente] = useState<{ id: string; nome: string } | null>(null)
  const [termoCliente, setTermoCliente] = useState('')
  const [achados, setAchados] = useState<{ id: string; name: string; phone: string | null }[]>([])

  // Busca com espera; a resposta atrasada de um termo velho é descartada.
  useEffect(() => {
    if (!podeBuscarCliente || termoCliente.trim().length < 2) return
    let vivo = true
    const t = setTimeout(async () => {
      const res = await buscarClientesParaPlano(termoCliente)
      if (!vivo) return
      if (res.error) setErro(res.error)
      setAchados(res.clientes)
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [termoCliente, podeBuscarCliente])

  // Unidade do plano novo. Na unidade é a própria; na rede, a escolhida — e com
  // uma só unidade não há o que perguntar.
  const [novaUnidade, setNovaUnidade] = useState(
    branchId || (unidades.length === 1 ? unidades[0]!.id : ''),
  )
  const precisaEscolherUnidade = !branchId && unidades.length > 1

  // Busca com espera: digitar não dispara uma consulta por tecla. As tags
  // vêm da URL (o FiltroDeTags navega), e a lista relê com elas — pela chave,
  // que não muda a cada render como a lista.
  const chaveDasTags = tagsEscolhidas.join('\u0000')
  // A9 da 52ª: na rede, a lista fica na unidade do `?unidade=` (o portal segue o da rede).
  const unidadeDaLista = branchId || recorte?.id || ''
  useEffect(() => {
    const tags = chaveDasTags ? chaveDasTags.split('\u0000') : []
    const branchId = unidadeDaLista
    const t = setTimeout(() => {
      startBusca(async () => {
        const res = await listarPlanejamentos({ busca, situacao: situacao || undefined, branchId: branchId || null, tags })
        setPlanos(res.planos)
      })
    }, 300)
    return () => clearTimeout(t)
  }, [busca, situacao, unidadeDaLista, chaveDasTags])

  async function criar() {
    if (!novaUnidade) { setErro('Escolha a unidade do plano.'); return }
    setErro(null); setCriando(true)
    const res = await criarPlanoDoCliente(novoCliente?.id ?? null, novaUnidade, null, novoNome)
    setCriando(false)
    if (res.error || !res.planId) { setErro(res.error ?? 'Não foi possível criar o plano.'); return }
    setNovoAberto(false); setNovoNome(''); setNovoCliente(null); setTermoCliente('')
    // Abrir o que se acabou de criar é a continuação do gesto. Sem `refresh()`
    // junto: ele entra na mesma transição do `push` e a navegação não sai do
    // lugar — e nem é preciso, porque a lista relê sozinha ao voltar.
    router.push(`${base}/${res.planId}`)
  }

  return (
    <div className="tela-de-lista" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
              {/* A30 da 8ª: o mesmo nome do menu ("Tratamentos") — o grupo "Planejamento" tem Tratamentos e Injetáveis. */}
              Tratamentos
            </h1>
            {/* A18: sem o "Novo plano", a dica diz quem monta (2026-11-16 — era a frase no lugar do botão).
                Fora do <h1>: dentro, o nome do título viraria "Tratamentos Quem monta o plano". */}
            {!podeEditar && (
              <Dica rotulo="Quem monta o plano">
                <span data-quem-monta>{TEXTO_QUEM_MONTA}</span>
              </Dica>
            )}
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>
            {branchName ?? recorte?.nome ?? fala('Rede')} · {planos.length} plano{planos.length !== 1 ? 's' : ''}
          </p>
        </div>
        {podeEditar && (
          <button type="button" onClick={() => setNovoAberto(true)} className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Plus size={15} /> Novo plano
          </button>
        )}
      </div>

      {/* Busca + filtros */}
      <div data-tour="planejamentos-filtros" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 380, minWidth: 0, width: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }} />
          <input
            className="field campo-busca"
            style={{ paddingLeft: 32 }}
            placeholder="Nome do plano, cliente, CPF ou telefone…"
            value={busca}
            onChange={e => setBusca(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <select className="filtro-select" aria-label="Filtrar por situação do plano"
            value={situacao} onChange={e => setSituacao(e.target.value as SituacaoComercial | '')}>
            <option value="">Todas as situações</option>
            {SITUACOES_COMERCIAIS.map(s => <option key={s} value={s}>{rotuloDaSituacaoComercial(s)}</option>)}
          </select>
          <FiltroDeTags tagsDaRede={tagsDaRede} escolhidas={tagsEscolhidas}
            sobre="Só os planos das clientes com TODAS as tags marcadas." />
          {buscando && <Loader2 size={14} className="animate-spin" style={{ color: 'var(--text-faint)' }} />}
        </div>
      </div>

      {erro && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, padding: '8px 12px', background: 'var(--danger-soft)', borderRadius: 8 }}>{erro}</p>
      )}

      {/* Lista */}
      {planos.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '48px 16px' }}>
          <div style={{ width: 52, height: 52, borderRadius: 'var(--radius-squircle)', background: 'var(--bg-app)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ClipboardList size={22} style={{ color: 'var(--text-faint)' }} />
          </div>
          {/* O "como funciona" mora na dica (2026-11-16 — era o parágrafo do vazio). */}
          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>{busca || situacao || tagsEscolhidas.length ? 'Nada encontrado com esse filtro' : 'Nenhum plano ainda'}</span>
            <Dica rotulo="Sobre os planos de tratamento">
              O plano pode ser montado antes de a pessoa virar cliente — basta dar um nome e ligar a um cadastro depois.
            </Dica>
          </p>
        </div>
      ) : (
        <div className="rolagem-da-lista" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {planos.map(p => {
            const st = corDaSituacaoComercial(p.situacao)
            return (
              <Link key={p.id} href={`${base}/${p.id}`} data-plano-da-lista
                className="card card-hover"
                style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', textDecoration: 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>{p.nome}</span>
                    <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-chip-token)', color: st.cor, background: st.fundo }}>
                      {rotuloDaSituacaoComercial(p.situacao)}
                    </span>
                  </div>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 5 }}>
                    {p.cliente ? (
                      <><User size={12} /> {p.cliente.name}{p.cliente.phone ? ` · ${maskPhone(p.cliente.phone)}` : ''}</>
                    ) : (
                      <span style={{ color: 'var(--text-faint)' }}>Sem cliente ligado</span>
                    )}
                  </p>
                  <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', marginTop: 2 }}>
                    {p.sessoes} {p.sessoes === 1 ? 'sessão' : 'sessões'}
                    {p.unidade ? ` · ${p.unidade}` : ''}
                    {' · '}{new Date(p.criadoEm).toLocaleDateString('pt-BR', { timeZone: fuso })}
                  </p>
                </div>
                <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', flexShrink: 0 }}>{fmtBRL(p.total)}</span>
              </Link>
            )
          })}
        </div>
      )}

      {/* Novo plano: o nome e, se quiser, já a cliente (J-39). Sem ela, o plano
          nasce pelo nome e ganha dona na tela dele ("Ligar a um cliente"). */}
      {novoAberto && (
        <JanelaModal onFechar={() => setNovoAberto(false)} rotulo="Novo plano" largura={460}>
          <div style={{ padding: '22px 24px' }}>
            <h3 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Novo plano</span>
              {/* O subtítulo do modal mora na dica (2026-11-16). */}
              <Dica rotulo="Sobre o nome e a cliente do plano">
                {podeBuscarCliente
                  ? 'Dê um nome para reencontrar o plano depois. A cliente pode ser escolhida agora ou ligada depois, na tela do plano.'
                  : 'Dê um nome para reencontrar o plano depois. A cliente é ligada na tela do plano.'}
              </Dica>
            </h3>
            <label className="field-label" htmlFor="novo-plano-nome">Nome do plano *</label>
            <input
              id="novo-plano-nome"
              className="field"
              style={{ marginTop: 4 }}
              autoFocus
              placeholder="Ex.: Harmonização — Marina (indicação)"
              value={novoNome}
              onChange={e => setNovoNome(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && novoNome.trim() && novaUnidade) void criar() }}
            />

            {podeBuscarCliente && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label className="field-label" htmlFor="novo-plano-cliente">Cliente (opcional)</label>
                {novoCliente ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 12px', borderRadius: 'var(--radius-field-token)', border: '1px solid var(--border)', background: 'var(--bg-app)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>
                      <User size={14} /> {novoCliente.nome}
                    </span>
                    <button type="button" className="btn-ghost" style={{ fontSize: 'var(--text-sm-sz)' }}
                      onClick={() => { setNovoCliente(null); setTermoCliente('') }}>
                      Trocar
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      id="novo-plano-cliente"
                      className="field campo-busca"
                      placeholder="Buscar por nome, telefone ou CPF…"
                      value={termoCliente}
                      onChange={e => setTermoCliente(e.target.value)}
                    />
                    {(termoCliente.trim().length >= 2 ? achados : []).map(c => (
                      <button key={c.id} type="button" onClick={() => { setNovoCliente({ id: c.id, nome: c.name }); setAchados([]) }}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                          padding: '8px 12px', borderRadius: 'var(--radius-field-token)', cursor: 'pointer', textAlign: 'left',
                          border: '1px solid var(--border)', background: 'var(--surface)',
                        }}>
                        <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{c.name}</span>
                        {c.phone && <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{maskPhone(c.phone)}</span>}
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}

            {/* Na rede o plano precisa dizer de qual unidade é: é ela que define
                o caixa que recebe e a agenda onde as sessões caem. */}
            {precisaEscolherUnidade && (
              <div style={{ marginTop: 12 }}>
                <label className="field-label" htmlFor="novo-plano-unidade">Unidade *</label>
                <select id="novo-plano-unidade" className="field" style={{ marginTop: 4 }}
                  value={novaUnidade} onChange={e => setNovaUnidade(e.target.value)}>
                  <option value="">Selecione a unidade…</option>
                  {unidades.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
              {/* O "Criar" desligado diz o que falta (o Heitor, 17/12, fora da lista da Conferência 2). */}
              {!criando && faltaNoNovoPlano(novoNome, novaUnidade) && (
                <span data-o-que-falta style={{ marginRight: 'auto', fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                  {faltaNoNovoPlano(novoNome, novaUnidade)}
                </span>
              )}
              <button type="button" onClick={() => setNovoAberto(false)} className="btn-ghost">Cancelar</button>
              <button type="button" onClick={criar} disabled={criando || !novoNome.trim() || !novaUnidade} className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                {criando ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Criar
              </button>
            </div>
          </div>
        </JanelaModal>
      )}
    </div>
  )
}
