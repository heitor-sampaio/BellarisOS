'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { VistasDasAutomacoes } from '@/components/admin/automacoes/vistas'
import { toast } from 'sonner'
import { Workflow, Plus, Zap, AlertCircle, ChevronRight, LayoutTemplate, X } from 'lucide-react'
import { criarAutomacao, criarAutomacaoDeModelo, type AutomacaoNaLista } from '@/actions/automacoes'
import { modelosDaRede } from '@/lib/automacoes/modelos'
import { JanelaModal } from '@/components/shared/janela-modal'
import { RelogioDaRede } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { AvisoDaConfigDaRede } from '@/components/shared/aviso-da-config-da-rede'
import { NODES } from '@estetica-os/types'

/**
 * A lista de automações.
 *
 * As colunas respondem, nesta ordem, o que se pergunta ao abrir: **está
 * ligada?**, **o que a dispara?** e **rodou?**. O número de execuções dos
 * últimos 7 dias é o que separa "montei e funciona" de "montei e nunca
 * disparou" — o erro mudo que esta frente inteira tenta evitar.
 */

export function ListaDeAutomacoes({
  automacoes, podeEditar, erro, whatsappConectado = true, veCampanhas = false, avisoDaRede = null, quemMuda = [], fidelidadeLigada = false,
}: {
  automacoes: AutomacaoNaLista[]; podeEditar: boolean; erro?: string; whatsappConectado?: boolean; veCampanhas?: boolean
  /** Por que não cria, quando é por não ser a Admin da rede (A-CONF3 da 25ª; princípio 3). */
  avisoDaRede?: string | null
  /** As Admins da rede ativas: o "Quem muda" do aviso (D5 da 55ª, CU-03). */
  quemMuda?: readonly string[]
  /** A6 da 73ª: o programa de pontos ligado — sem ele, o modelo de pontos não aparece. */
  fidelidadeLigada?: boolean
}) {
  const router = useRouter()
  const [criando, criar] = useTransition()
  const [nome, setNome]  = useState('')
  const [abrindo, setAbrindo] = useState(false)
  const [vendoModelos, setVendoModelos] = useState(false)
  const [usando, setUsando] = useState<string | null>(null)

  function usarModelo(chave: string) {
    setUsando(chave)
    criar(async () => {
      const r = await criarAutomacaoDeModelo(chave)
      if (r.error || !r.id) { setUsando(null); toast.error(r.error ?? 'Erro ao criar.'); return }
      router.push(`/admin/automacoes/${r.id}`)
    })
  }

  function aoCriar() {
    const titulo = nome.trim()
    if (!titulo) return
    criar(async () => {
      const r = await criarAutomacao(titulo)
      if (r.error || !r.id) { toast.error(r.error ?? 'Erro ao criar.'); return }
      router.push(`/admin/automacoes/${r.id}`)
    })
  }

  return (
    <div>
      <VistasDasAutomacoes ativa="automacoes" />
      <div style={{
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        gap: 14, flexWrap: 'wrap', marginBottom: 24,
      }}>
        <div>
          {/* A apresentação mora na dica (2026-11-16). */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 style={{
              fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
              letterSpacing: 'var(--tracking-tight)', color: 'var(--text)',
            }}>
              Automações
            </h1>
            <Dica rotulo="Sobre as automações">Fluxos que reagem sozinhos ao que acontece na rede.</Dica>
          </div>
          {/* A9 da 14ª: a mesma frase do outro lado, nas campanhas. Fica à vista:
              leva o link para as campanhas (o caminho para agir). */}
          <p data-campanha-ou-automacao style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 8, lineHeight: 1.5, maxWidth: 640 }}>
            Automação reage a um fato de cada cliente (agendou, faltou, pagou) ou ao relógio;
            para mandar um aviso a um público de uma vez, use as{' '}
            {veCampanhas
              ? <Link href="/admin/notificacoes" style={{ color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>campanhas, em Notificações</Link>
              : 'campanhas, em Notificações'}.
          </p>
        </div>

        {podeEditar && (
          abrindo ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="field" autoFocus value={nome}
                onChange={e => setNome(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') aoCriar() }}
                placeholder="Nome da automação"
                style={{ minWidth: 200 }}
              />
              <button type="button" className="btn-primary" onClick={aoCriar} disabled={criando}>
                {criando ? 'Criando…' : 'Criar'}
              </button>
            </div>
          ) : (
            // "Nova automação" continua começando VAZIA; o modelo é a opção ao
            // lado (D-4, decisão do Heitor em 2026-10-29).
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={() => setVendoModelos(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <LayoutTemplate size={15} /> Usar um modelo
              </button>
              <button type="button" className="btn-primary" data-tour="automations-nova" onClick={() => setAbrindo(true)}>
                <Plus size={15} /> Nova automação
              </button>
            </div>
          )
        )}
        {!podeEditar && avisoDaRede && (
          <AvisoDaConfigDaRede texto={avisoDaRede} quemMuda={quemMuda} />
        )}

      {vendoModelos && (
        <JanelaModal onFechar={() => setVendoModelos(false)} rotulo="Modelos de automação" largura={560} travado={criando}>
          <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)', margin: 0 }}>
                  Modelos de automação
                </h2>
                {/* A explicação mora na dica (2026-11-16). A28 da 16ª: o envio da
                    ficha de saúde não é automação — mora nas Fichas. */}
                <Dica rotulo="Sobre os modelos">
                  O modelo cria a automação desligada, com o fluxo montado. Revise e ligue quando estiver do seu jeito.
                  <span data-ficha-de-saude-mora-nas-fichas style={{ display: 'block', marginTop: 6 }}>
                    Mandar a ficha de saúde quando a cliente for agendada é em Configurações → Fichas.
                  </span>
                </Dica>
              </div>
              <button type="button" className="btn-ghost" aria-label="Fechar" onClick={() => setVendoModelos(false)} disabled={criando}>
                <X size={15} />
              </button>
            </div>
            {!whatsappConectado && (
              // A14: o modelo mandava por WhatsApp numa rede sem número.
              <div data-sem-whatsapp role="note" style={{
                display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px',
                borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
              }}>
                <AlertCircle size={15} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
                <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text)', margin: 0, lineHeight: 1.5 }}>
                  A rede não tem WhatsApp conectado. As mensagens dos modelos vão como <strong>aviso no celular</strong> da
                  cliente (no app e no navegador em que ela ativou os avisos). Conectado o WhatsApp, troque o canal no passo da mensagem.
                </p>
              </div>
            )}
            {modelosDaRede(fidelidadeLigada).map(m => (
              <div key={m.chave} data-modelo={m.chave} className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)', margin: 0 }}>{m.nome}</p>
                <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                  {m.descricao}
                  {/* A7 da 13ª: o "às 9h" do modelo pelo relógio é o da rede. */}
                  {m.grafo().nos.some(n => n.tipo === NODES.GATILHO_AGENDA) && <>{' '}<RelogioDaRede embutido /></>}
                </p>
                <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-soft)', margin: 0, lineHeight: 1.5 }}>
                  Para revisar: {m.revisar}
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn-secondary" onClick={() => usarModelo(m.chave)} disabled={criando}>
                    {usando === m.chave ? 'Criando…' : 'Usar este modelo'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </JanelaModal>
      )}
      </div>

      {erro && (
        <div className="card" style={{ borderColor: 'var(--danger-border)', background: 'var(--danger-soft)', marginBottom: 16 }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>
            Não foi possível carregar: {erro}
          </p>
        </div>
      )}

      {automacoes.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '44px 24px' }}>
          <Workflow size={28} color="var(--text-faint)" style={{ marginBottom: 12 }} />
          <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <span>Nenhuma automação ainda</span>
            <Dica rotulo="Como uma automação funciona">
              Uma automação começa num fato — cliente cadastrado, conversa iniciada,
              pagamento recebido — e faz o que você montar a partir dali.
            </Dica>
          </p>
          {/* Simples primeiro (princípio 7, F69): a lista vazia oferece os dois
              caminhos ali mesmo — o modelo pronto, que é o caso comum, e o
              começo do zero. Nada muda sozinho: o modelo nasce desligado. */}
          {podeEditar && (
            <div data-comecar style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 }}>
              <button type="button" className="btn-primary" onClick={() => setVendoModelos(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <LayoutTemplate size={15} /> Começar por um modelo
              </button>
              <button type="button" className="btn-secondary" onClick={() => setAbrindo(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Plus size={15} /> Montar do zero
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="cards-1-col" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {automacoes.map(a => (
            <Link
              key={a.id} href={`/admin/automacoes/${a.id}`}
              className="card card-hover"
              style={{ textDecoration: 'none', display: 'block', padding: '14px 18px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>

                {/* No ar ou não, à esquerda e antes do nome.
                    O chip dizia "Ligada" no meio da linha, do mesmo tamanho de
                    tudo; e o que se quer saber varrendo a lista é uma coisa
                    só — o que está rodando agora. Ponto preenchido em rosé
                    para quem está no ar, anel vazado para o resto: dá para ler
                    a coluna inteira sem ler uma palavra. */}
                <span
                  title={
                    a.status === 'ATIVA' ? 'No ar'
                    : a.status === 'PAUSADA' ? 'Desligada' : 'Rascunho'
                  }
                  style={{
                    width: 9, height: 9, borderRadius: 'var(--radius-full)', flexShrink: 0,
                    background: a.status === 'ATIVA' ? 'var(--brand)' : 'transparent',
                    border: a.status === 'ATIVA' ? 'none' : '1.5px solid var(--border)',
                    boxShadow: a.status === 'ATIVA'
                      ? '0 0 0 3px color-mix(in srgb, var(--brand) 16%, transparent)'
                      : 'none',
                  }}
                />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <span style={{
                    fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)',
                  }}>
                    {a.nome}
                  </span>
                  {/* A13 da 7ª simulação: o círculo apagado não dizia se era
                      rascunho ou desligada — a palavra vai ao lado do nome. */}
                  <span data-situacao-da-automacao
                    className={a.status === 'ATIVA' ? 'chip chip-success' : 'chip chip-muted'}
                    style={{ marginLeft: 8, verticalAlign: 'middle' }}>
                    {a.status === 'ATIVA' ? 'Ligada' : a.status === 'PAUSADA' ? 'Desligada' : 'Rascunho'}
                  </span>

                  {/* O FLUXO, em uma linha. Antes era o nome técnico do evento
                      (`conversa.mensagem_recebida`) e mais nada — o card dizia
                      por onde começa e escondia o que faz. */}
                  {a.passos.length > 0 ? (
                    <p style={{
                      fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 3,
                      display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
                    }}>
                      <Zap size={11} style={{ color: 'var(--brand)', flexShrink: 0 }} />
                      {a.passos.map((passo, i) => (
                        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {i > 0 && <ChevronRight size={11} style={{ color: 'var(--text-faint)' }} />}
                          {passo}
                        </span>
                      ))}
                      {a.passos.length === 4 && <span style={{ color: 'var(--text-faint)' }}>…</span>}
                    </p>
                  ) : (
                    <p style={{
                      fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', marginTop: 3,
                      display: 'flex', alignItems: 'center', gap: 5,
                    }}>
                      <AlertCircle size={11} /> sem gatilho — nada o inicia
                    </p>
                  )}
                </div>

                {/* Execuções: o número e o período na MESMA linha. Empilhados,
                    duas linhas de rótulo para um dígito esticavam o card à
                    altura de um parágrafo que não existe. */}
                <div style={{
                  display: 'flex', alignItems: 'baseline', gap: 5, flexShrink: 0,
                  fontSize: 'var(--text-overline)', color: 'var(--text-muted)',
                }}>
                  <span style={{
                    fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-extrabold)',
                    color: a.execucoes ? 'var(--text)' : 'var(--text-faint)',
                  }}>
                    {a.execucoes}
                  </span>
                  {a.execucoes === 1 ? 'execução · 7 dias' : 'execuções · 7 dias'}
                  {a.falhas > 0 && (
                    <span style={{
                      color: 'var(--danger)', fontWeight: 'var(--weight-bold)',
                      background: 'var(--danger-soft)', borderRadius: 'var(--radius-chip)',
                      padding: '2px 7px', marginLeft: 3,
                    }}>
                      {a.falhas} {a.falhas === 1 ? 'falhou' : 'falharam'}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
