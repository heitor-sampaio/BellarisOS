'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Search, Syringe, Plus, X, Loader2 } from 'lucide-react'
import { criarPlanejamentoInjetavel, type MapaNaLista } from '@/actions/injectable-map'
import { JanelaModal } from '@/components/shared/janela-modal'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'

/**
 * A coluna da esquerda de Injetáveis: busca, "novo" e a lista de planejamentos.
 *
 * Cada item é um **link**, não um `setState`: o planejamento aberto mora na URL
 * (`…/injetaveis/<id>`), que é o que faz o celular abrir uma tela por vez e o
 * "voltar" do aparelho funcionar. Ver `components/shared/lista-detalhe.tsx`.
 */
export function InjetaveisLista({
  mapas, basePath, branchId, podeEditar,
}: {
  mapas:    MapaNaLista[]
  /** Rota da lista sem detalhe — `/admin/injetaveis` ou `/<slug>/injetaveis`. */
  basePath: string
  /** Unidade da tela; vazio no portal da rede. */
  branchId: string
  podeEditar: boolean
}) {
  const fuso = useFuso()
  const pathname = usePathname()
  const router   = useRouter()

  const [busca, setBusca] = useState('')
  const [criando, setCriando] = useState(false)

  const base = basePath.replace(/\/$/, '')
  const atual = pathname.replace(/\/$/, '')
  const abertoId = atual.startsWith(`${base}/`) ? atual.slice(base.length + 1) : null

  const termo = busca.trim().toLowerCase()
  const digitos = termo.replace(/\D/g, '')

  const visiveis = useMemo(() => {
    if (!termo) return mapas
    return mapas.filter(m =>
      m.nome.toLowerCase().includes(termo) ||
      (m.clientName ?? '').toLowerCase().includes(termo) ||
      (digitos.length >= 3 && (m.clientPhone ?? '').replace(/\D/g, '').includes(digitos)),
    )
  }, [mapas, termo, digitos])

  return (
    // A largura da coluna mora aqui, como em `clients-sidebar`: no celular o
    // CSS de `.lista-detalhe` a devolve para 100%.
    <div className="tela-de-lista" style={{ width: 300, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <h1 style={{
          fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
          letterSpacing: 'var(--tracking-tight)', color: 'var(--text)',
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span>Injetáveis</span>
          {/* O subtítulo de apresentação mora na dica (2026-11-16). */}
          <Dica rotulo="Sobre os injetáveis">Planejamento com nome, com ou sem cliente.</Dica>
        </h1>
      </div>

      {podeEditar && (
        <button type="button" onClick={() => setCriando(true)} className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Plus size={15} /> Novo planejamento
        </button>
      )}

      {criando && (
        <NovoPlanejamento
          branchId={branchId}
          onFechar={() => setCriando(false)}
          onCriado={id => {
            setCriando(false)
            // Abrir o que se acabou de criar é a continuação óbvia do gesto —
            // e no celular já leva para a tela do mapa, sem passo extra.
            router.push(`${base}/${id}`)
            router.refresh()
          }}
        />
      )}

      <div data-tour="injetaveis-busca" style={{ position: 'relative' }}>
        <Search size={14} style={{
          position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)',
          color: 'var(--text-faint)', pointerEvents: 'none',
        }} />
        <input
          type="text"
          className="field campo-busca"
          style={{ paddingLeft: 32 }}
          placeholder="Buscar por nome do planejamento ou cliente…"
          value={busca}
          onChange={e => setBusca(e.target.value)}
        />
      </div>

      {visiveis.length === 0 && (
        <div className="card" style={{ padding: '28px 18px', textAlign: 'center' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
            {termo
              ? 'Nada encontrado com esse termo.'
              : podeEditar
                ? 'Nenhum planejamento ainda. Use "Novo planejamento" para começar.'
                : 'Nenhum planejamento ainda.'}
          </p>
        </div>
      )}

      <div className="rolagem-da-lista" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visiveis.map(m => (
          <Link
            key={m.id}
            href={`${base}/${m.id}`}
            className="card"
            style={{
              textAlign: 'left', padding: '12px 14px', textDecoration: 'none',
              display: 'flex', flexDirection: 'column', gap: 6,
              borderColor: abertoId === m.id ? 'var(--brand)' : undefined,
              background:  abertoId === m.id ? 'var(--brand-soft)' : undefined,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <Syringe size={13} style={{ color: 'var(--brand)', flexShrink: 0 }} />
              <span style={{
                fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {m.nome}
              </span>
            </div>

            <span style={{
              fontSize: 'var(--text-2xs)',
              color: m.clientName ? 'var(--text-muted)' : 'var(--warning)',
              fontWeight: m.clientName ? 400 : 600,
            }}>
              {m.clientName ?? 'Sem cliente'}
              {m.unidade && ` · ${m.unidade}`}
            </span>

            <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
              {m.pontos} {m.pontos === 1 ? 'ponto' : 'pontos'}
              {m.produtos.length > 0 && ` · ${m.produtos.slice(0, 2).join(', ')}`}
              {m.ultimaAplicacao &&
                ` · última aplicação em ${new Date(m.ultimaAplicacao).toLocaleDateString('pt-BR', { timeZone: fuso })}`}
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}

/**
 * Só o nome — igual ao "Novo plano" de Tratamentos.
 *
 * Pedir o cliente aqui traria de volta o problema que esta tela resolve: quem
 * está desenhando uma avaliação por foto ainda não tem ninguém cadastrado.
 * Ligar é um clique no cabeçalho do planejamento, depois.
 */
function NovoPlanejamento({
  branchId, onFechar, onCriado,
}: {
  branchId: string
  onFechar: () => void
  onCriado: (id: string) => void
}) {
  const fuso = useFuso()
  const [nome, setNome] = useState(`Injetáveis — ${new Date().toLocaleDateString('pt-BR', { timeZone: fuso })}`)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function criar() {
    const titulo = nome.trim()
    if (!titulo) { setErro('Dê um nome ao planejamento.'); return }
    setErro(null); setSalvando(true)
    const res = await criarPlanejamentoInjetavel({ nome: titulo, branchId: branchId || null })
    setSalvando(false)
    if (res.error || !res.id) { setErro(res.error ?? 'Não foi possível criar.'); return }
    onCriado(res.id)
  }

  return (
    <JanelaModal onFechar={onFechar} rotulo="Novo planejamento" largura={440}>
      <div>
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)', flex: 1 }}>
            Novo planejamento
          </h2>
          <button type="button" onClick={onFechar} className="btn-ghost" style={{ padding: '4px 6px' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {/* O rótulo LIGADO ao campo (J-38; design.md, Formulários). O "e o cliente?"
                mora na dica ao lado dele (2026-11-16 — era um parágrafo embaixo do campo). */}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <label className="field-label" htmlFor="novo-planejamento-nome">Nome *</label>
              <Dica rotulo="Sobre o cliente do planejamento">
                O cliente entra depois, pelo cabeçalho do planejamento — dá para
                desenhar antes de ele existir no cadastro.
              </Dica>
            </span>
            <input
              id="novo-planejamento-nome"
              type="text" autoFocus className="field" value={nome}
              // A7 da 67ª: o nome digitado entra no lugar do sugerido (colava no fim dele).
              onFocus={e => e.currentTarget.select()}
              onChange={e => setNome(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void criar() }}
              placeholder="Ex.: Toxina — terço superior"
            />
          </div>

          {erro && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>{erro}</p>
          )}

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onFechar} className="btn-secondary">Cancelar</button>
            <button type="button" onClick={criar} disabled={salvando} className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 120, justifyContent: 'center' }}>
              {salvando ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              {salvando ? 'Criando…' : 'Criar'}
            </button>
          </div>
        </div>
      </div>
    </JanelaModal>
  )
}
