'use client'

import { useState, useTransition } from 'react'
import { Loader2, Star } from 'lucide-react'
import { SegSelect } from '@/components/shared/seg-select'
import { ajustarPontos, extratoDoCliente } from '@/actions/fidelidade'
import { erroParaTela } from '@/lib/erro-na-tela'
import { formatarPontos, rotuloDoLancamento, descricaoDoLancamento, vencimentoDoGanho } from '@/lib/fidelidade/formato'
import type { FidelidadeDoPerfil, LinhaDoExtrato } from '@/lib/fidelidade/leitura'
import { VouchersDoCliente } from '@/components/branch/vouchers-do-cliente'
import { useEnvioUnico } from '@/lib/use-envio-unico'
import { recusaDoAjusteDePontos, avisoDoAjusteDePontos } from '@/lib/fidelidade/pontos-acima-do-comum'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'

/**
 * Fidelidade na ficha do cliente: saldo, extrato e ajuste manual.
 *
 * Só aparece com o programa ligado na rede e o módulo no cargo (quem decide é
 * `fidelidadeDoPerfil`, no servidor). O saldo é a soma do extrato; quem dá ponto
 * é o pagamento (gatilho) e o ajuste da equipe, sempre com motivo.
 */
export function FidelidadeDoCliente({
  clientId, fidelidade, branches, unidadePadrao,
}: {
  clientId:      string
  fidelidade:    FidelidadeDoPerfil
  branches:      { id: string; name: string }[]
  unidadePadrao: string
}) {
  const fuso = useFuso()
  const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: fuso })
  const [saldo,   setSaldo]   = useState(fidelidade.saldo)
  const [linhas,  setLinhas]  = useState<LinhaDoExtrato[]>(fidelidade.extrato.linhas)
  const [temMais, setTemMais] = useState(fidelidade.extrato.temMais)
  const [carregando, iniciarCarga] = useTransition()
  const [ajustando, setAjustando] = useState(false)
  const [erroDaLista, setErroDaLista] = useState<string | null>(null)

  // Props novas do servidor (o `router.refresh` depois de uma venda, de um
  // pagamento) valem sobre o estado copiado delas: sem isto, o cartão "Pontos"
  // da ficha dizia 800 e este painel "Nenhum ponto ainda" até recarregar (D16
  // da simulação de 2026-10-29). Compara a REFERÊNCIA: só muda com dado novo do
  // servidor, e o "Ver mais" carregado continua enquanto ele não chega.
  const [daProp, setDaProp] = useState(fidelidade)
  if (daProp !== fidelidade) {
    setDaProp(fidelidade)
    setSaldo(fidelidade.saldo)
    setLinhas(fidelidade.extrato.linhas)
    setTemMais(fidelidade.extrato.temMais)
  }

  function recarregar() {
    iniciarCarga(async () => {
      try {
        const r = await extratoDoCliente(clientId)
        if (!r) return
        setSaldo(r.saldo); setLinhas(r.linhas); setTemMais(r.temMais); setErroDaLista(null)
      } catch (e) {
        setErroDaLista(erroParaTela(e, 'Não foi possível atualizar o extrato.'))
      }
    })
  }

  function carregarMais() {
    const ultima = linhas[linhas.length - 1]
    if (!ultima) return
    iniciarCarga(async () => {
      try {
        const r = await extratoDoCliente(clientId, ultima.created_at)
        if (!r) return
        setLinhas(prev => [...prev, ...r.linhas.filter(l => !prev.some(p => p.id === l.id))])
        setTemMais(r.temMais)
      } catch (e) {
        setErroDaLista(erroParaTela(e, 'Não foi possível carregar o extrato.'))
      }
    })
  }

  return (
    <section className="card" data-testid="fidelidade-do-cliente"
      style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Star size={16} style={{ color: 'var(--brand)', flexShrink: 0 }} />
          <div>
            <p className="overline" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Fidelidade</span>
              {/* Quando os pontos entram e a quem pedir a troca moram na dica (2026-11-16 — eram frases fixas).
                  A38 da 9ª: quem só vê lê a quem pedir a troca e o ajuste (a regra de cargo fica). */}
              <Dica rotulo="Sobre a fidelidade da cliente">
                <span style={{ display: 'block' }}>Os pontos entram quando um pagamento do cliente é recebido.</span>
                {fidelidade.quemTroca && (
                  <span data-quem-troca style={{ display: 'block', marginTop: 6 }}>
                    Trocar pontos por recompensa e ajustar pontos é de quem tem a Fidelidade em Gerenciar
                    {fidelidade.quemTroca.length > 0 ? `: ${fidelidade.quemTroca.join(', ')}.` : ' (ninguém na equipe tem hoje: veja em Configurações → Cargos).'}
                  </span>
                )}
              </Dica>
            </p>
            <p data-testid="saldo-de-pontos" style={{
              fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: '-0.02em',
              color: saldo < 0 ? 'var(--danger)' : 'var(--text)',
            }}>
              {formatarPontos(saldo)}
            </p>
            {fidelidade.vencendo > 0 && (
              <p data-testid="pontos-vencendo" style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 700 }}>
                {formatarPontos(fidelidade.vencendo)} vencem nos próximos 30 dias
              </p>
            )}
            {saldo < 0 && (
              <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)' }}>
                Saldo negativo: um pagamento que gerou pontos foi estornado depois de os pontos serem usados.
              </p>
            )}
          </div>
        </div>
        {fidelidade.podeAjustar && !ajustando && (
          <button type="button" className="btn-ghost" onClick={() => setAjustando(true)}>
            Ajustar pontos
          </button>
        )}
      </div>

      {ajustando && (
        <FormularioDeAjuste
          clientId={clientId}
          branches={branches}
          unidadePadrao={unidadePadrao}
          onCancelar={() => setAjustando(false)}
          onFeito={() => { setAjustando(false); recarregar() }}
        />
      )}

      <VouchersDoCliente
        clientId={clientId}
        saldo={saldo}
        recompensas={fidelidade.recompensas}
        inicial={fidelidade.vouchers}
        podeGerenciar={fidelidade.podeAjustar}
        unidade={unidadePadrao}
        unidades={unidadePadrao ? [] : branches}
        onMudouSaldo={recarregar}
      />

      <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 10 }}>
        {linhas.length === 0 ? (
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            Nenhum ponto ainda.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column' }} aria-label="Extrato de pontos">
            {linhas.map(l => (
              <li key={l.id} data-testid="linha-do-extrato" style={{
                display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start',
                padding: '9px 0', borderBottom: '1px solid var(--hairline)',
              }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>
                    {rotuloDoLancamento(l.kind, l.description)}
                  </p>
                  {/* A41 da 12ª: a descrição que repete o título ("Indicação de Carla") não sai duas vezes. */}
                  {descricaoDoLancamento(l.kind, l.description) && (
                    <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>
                      {descricaoDoLancamento(l.kind, l.description)}
                    </p>
                  )}
                  <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
                    {new Date(l.created_at).toLocaleDateString('pt-BR', { timeZone: fuso })}
                    {l.branch_name && ` · ${l.branch_name}`}
                    {l.autor && ` · por ${l.autor}`}
                    {/* A13 da 37ª: o que resta deste ganho e quando vence (a conta é do banco). */}
                    {vencimentoDoGanho(l, dia) && ` · ${vencimentoDoGanho(l, dia)}`}
                  </p>
                </div>
                <span style={{
                  fontSize: 'var(--text-sm-sz)', fontWeight: 800, whiteSpace: 'nowrap',
                  color: l.points > 0 ? 'var(--success)' : 'var(--danger)',
                }}>
                  {l.points > 0 ? '+' : ''}{formatarPontos(l.points)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {erroDaLista && (
          <p role="alert" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--danger)', marginTop: 8 }}>{erroDaLista}</p>
        )}
        {temMais && (
          <button type="button" className="btn-ghost" onClick={carregarMais} disabled={carregando} style={{ marginTop: 10 }}>
            {carregando ? <><Loader2 size={14} className="animate-spin" /> Carregando…</> : 'Carregar mais'}
          </button>
        )}
      </div>
    </section>
  )
}

function FormularioDeAjuste({
  clientId, branches, unidadePadrao, onCancelar, onFeito,
}: {
  clientId:      string
  branches:      { id: string; name: string }[]
  unidadePadrao: string
  onCancelar:    () => void
  onFeito:       () => void
}) {
  const [sentido, setSentido] = useState<'CREDITO' | 'DEBITO'>('CREDITO')
  const [pontos,  setPontos]  = useState('')
  const [motivo,  setMotivo]  = useState('')
  const [unidade, setUnidade] = useState(unidadePadrao)
  const [erro,    setErro]    = useState<string | null>(null)
  const [salvando, iniciar]   = useTransition()
  // A chave do envio (D10): o duplo clique ajusta os pontos uma vez só.
  const envio = useEnvioUnico()

  function salvar() {
    setErro(null)
    const n = Number(pontos)
    if (!Number.isInteger(n) || n <= 0) { setErro('Informe um número inteiro de pontos, maior que zero.'); return }
    // Só o impossível (acima do registro) se recusa; acima do comum, o aviso ao lado do campo.
    { const recusa = recusaDoAjusteDePontos(n); if (recusa) { setErro(recusa); return } }
    if (motivo.trim().length < 3)       { setErro('O motivo do ajuste é obrigatório.'); return }
    if (!unidade)                       { setErro('Escolha a unidade do ajuste.'); return }
    iniciar(async () => {
      try {
        const res = await ajustarPontos({
          clientId, branchId: unidade, pontos: sentido === 'CREDITO' ? n : -n, motivo: motivo.trim(), envio: envio.chave(),
        })
        if (res.error) setErro(res.error)
        else { envio.renovar(); onFeito() }
      } catch (e) {
        setErro(erroParaTela(e, 'Não foi possível ajustar os pontos.'))
      }
    })
  }

  return (
    <div data-testid="formulario-de-ajuste" style={{
      display: 'flex', flexDirection: 'column', gap: 10,
      background: 'var(--bg-app)', border: '1px solid var(--border)', borderRadius: 'var(--radius-row)', padding: 14,
    }}>
      <SegSelect
        options={[{ key: 'CREDITO', label: 'Creditar' }, { key: 'DEBITO', label: 'Debitar' }]}
        value={sentido}
        onSelect={k => setSentido(k as 'CREDITO' | 'DEBITO')}
        ariaLabel="Creditar ou debitar pontos"
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text-muted)' }}>Pontos</span>
          <input name="pontos" className="field" type="number" min={1} step={1} inputMode="numeric"
            value={pontos} onChange={e => setPontos(e.target.value)} />
          {/* O Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser feito." Acima de 1.000.000, avisa. */}
          {avisoDoAjusteDePontos(Number(pontos)) && (
            <span role="status" data-acima-do-comum="ajuste-de-pontos" style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
              {avisoDoAjusteDePontos(Number(pontos))}
            </span>
          )}
        </label>
        {/* D2 da 73ª (SA-03: "no portal da unidade, é ela"): só a ficha da rede escolhe a unidade. */}
        {!unidadePadrao && branches.length > 1 && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text-muted)' }}>Unidade</span>
            <select name="unidade" className="filtro-select" value={unidade} onChange={e => setUnidade(e.target.value)}>
              {/* A ficha da rede com várias unidades não escolhe por ela (D1 da 8ª). */}
              {!unidade && <option value="">Selecione…</option>}
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text-muted)' }}>
          Motivo <span style={{ color: 'var(--brand)' }}>*</span>
        </span>
        <input name="motivo" className="field" value={motivo} onChange={e => setMotivo(e.target.value)}
          placeholder="Ex.: cortesia de aniversário, correção de lançamento" />
      </label>
      {erro && (
        <p role="alert" style={{
          fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--danger)',
          background: 'var(--danger-soft)', border: '1px solid var(--danger-border)',
          borderRadius: 'var(--radius-row)', padding: '8px 12px',
        }}>
          {erro}
        </p>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn-primary" onClick={salvar} disabled={salvando}>
          {salvando ? <><Loader2 size={14} className="animate-spin" /> Salvando…</> : 'Salvar ajuste'}
        </button>
        <button type="button" className="btn-ghost" onClick={onCancelar} disabled={salvando}>Cancelar</button>
      </div>
    </div>
  )
}
