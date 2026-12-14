'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { SeloUnidadeDesativada } from '@/components/shared/selo-unidade-desativada'
import { useRouter } from 'next/navigation'
import { ChevronDown, Download } from 'lucide-react'
import { formatBRL } from '@estetica-os/utils'
import { fecharComissoes, estornarFechamento } from '@/actions/comissoes'
import { dinheiroNaGavetaDeHoje } from '@/actions/fechamento'
import { avisoDaGavetaNoPagamento } from '@/lib/financeiro/conferencia-do-fechamento'
import type { ResumoDoProfissional, LancamentoDoExtrato, Fechamento } from '@/lib/comissoes/leitura'
import { origemDoLancamento as origemDe, tituloDoLancamento, baseERegraDoLancamento, csvDoExtrato, ehDeVenda, vinculosDoExtrato, situacaoDoLancamento, textoDoFechamento, quandoFoiLancado } from '@/lib/comissoes/extrato-texto'
import { nasUnidadesDasMinhas } from '@/lib/comissoes/nas-unidades'
import { NotaDoFuso, useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { JanelaModal } from '@/components/shared/janela-modal'
import { FiltroDeTags } from '@/components/shared/filtro-de-tags'
import { tagsParaAUrl } from '@/lib/tags/filtro-na-url'

/**
 * Financeiro → Comissões (os dois portais). Por profissional e unidade: o que
 * foi lançado no período, o que está a pagar e o que foi pago; o extrato de
 * cada um; "fechar e pagar" (vira despesa paga no financeiro); o CSV do
 * extrato; e os últimos fechamentos. Quem só vê as próprias comissões vê a
 * própria linha, sem fechar.
 *
 * A comissão só fica a pagar com o pagamento INTEGRAL da cliente (H4,
 * 2026-11-01). Antes disso a linha aparece como "aguardando o pagamento
 * integral", com o previsto, fora do a pagar e do fechamento (A53: o extrato
 * não dizia que a comissão era sobre dinheiro que ainda não tinha entrado).
 */

const TIPO: Record<LancamentoDoExtrato['kind'], string> = { LIBERACAO: 'Comissão', AJUSTE: 'Ajuste', ESTORNO: 'Estorno', AGUARDANDO: 'Aguardando' }
const SITUACAO: Record<LancamentoDoExtrato['status'], string> = { OPEN: 'A pagar', PAID: 'Paga', AGUARDANDO: 'Aguardando o pagamento integral' }
const CHIP: Record<LancamentoDoExtrato['status'], string> = { OPEN: 'chip chip-muted', PAID: 'chip chip-success', AGUARDANDO: 'chip chip-warning' }
const METODOS = [
  { key: 'PIX', label: 'Pix' }, { key: 'CASH', label: 'Dinheiro' },
  { key: 'DEBIT_CARD', label: 'Débito' }, { key: 'CREDIT_CARD', label: 'Crédito' },
]

// O dia e a hora do lançamento no relógio da unidade (F62b). O fechamento
// (início, fim e o pago) é da comissão, no fuso da REDE (D12; D3 da 23ª).
const data = (iso: string | null, fuso = 'America/Sao_Paulo') => iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: fuso }) : '—'

export interface PropsDaTela {
  titulo:        string
  basePath:      string
  voltarPara:    string
  /** O nome da tela de volta (padrão "Financeiro"; na vista pessoal, "Dashboard"). */
  voltarRotulo?: string
  periodos:      { chave: string; rotulo: string }[]
  periodoAtual:  string
  /** A32 da 10ª: o período escolhido ainda corre (o fechamento paga até agora). */
  periodoEmCurso?: boolean
  /** Portal da rede: o filtro de unidade. */
  /** `ativa: false` = a desativada com comissão a pagar (F72): o filtro a alcança, com o selo. */
  unidades?:     { id: string; name: string; ativa?: boolean }[]
  unidadeAtual?: string
  /** D1 da 69ª (CF-11): a REDE tem mais de uma unidade de leitura (a frase do fechamento por unidade). */
  redeComVariasUnidades: boolean
  resumo:        ResumoDoProfissional[]
  totais:        { aPagar: number; liberado: number; pago: number; aguardando: number }
  extrato:       LancamentoDoExtrato[]
  fechamentos:   Fechamento[]
  podeFechar:    boolean
  soAsProprias:  boolean
  /**
   * FI6: a tela é a aba Comissões do Financeiro — o cabeçalho com as abas vem
   * de cima, o título vira subtítulo e o "← Financeiro" some (as abas levam).
   */
  dentroDasAbas?: boolean
  /** D3 da 23ª: o fuso da rede, o dos fechamentos (D12). Sem ele, o do portal. */
  fusoDaRede?:   string
  /**
   * D7 da 26ª (F62b): o fuso de cada unidade (o id → o fuso). O dia e a hora de
   * cada lançamento — na tela e no CSV — saem no relógio da unidade DELE.
   */
  fusosDasUnidades?: Record<string, string>
  /** D3 da 80ª (PG-02): com a fidelidade desligada, o CSV não tem a coluna dos pontos e do voucher. */
  fidelidadeLigada?: boolean
  /**
   * O filtro de Tags (Q04 do catálogo das Comissões, revisão de 24/11): o
   * vocabulário da rede, lido no servidor, e as marcadas na URL (`?tags=`).
   */
  tagsDaRede?:   string[]
  tagsEscolhidas?: string[]
}

/** O fuso do lançamento: o da unidade dele; sem o mapa, o do portal. */
type FusoDoLancamento = (l: Pick<LancamentoDoExtrato, 'branchId'>) => string

export function FinanceiroComissoes(p: PropsDaTela) {
  const router = useRouter()
  const fuso = useFuso()
  const [aberto, setAberto] = useState<string | null>(null)
  const fusos = useMemo(() => new Map(Object.entries(p.fusosDasUnidades ?? {})), [p.fusosDasUnidades])
  const fusoDe: FusoDoLancamento = l => fusos.get(l.branchId) ?? fuso
  const tags = p.tagsEscolhidas ?? []
  // Com tag marcada a tela mostra só parte das comissões de cada pessoa, e o
  // "Fechar e pagar" paga TODAS: sai, e a linha diz por quê (princípio 3; decisão
  // do Claude, catálogo de 24/11).
  const comTag = tags.length > 0

  function navegar(periodo: string, unidade = p.unidadeAtual ?? '') {
    const q = new URLSearchParams({ periodo })
    if (unidade) q.set('unidade', unidade)
    // As tags marcadas seguem com a troca de período e de unidade.
    if (tags.length) q.set('tags', tagsParaAUrl(tags))
    router.push(`${p.basePath}?${q.toString()}`)
  }

  function exportarCsv() {
    const nome = new Map(p.resumo.map(r => [r.professionalId, r.professionalName]))
    const unidade = new Map(p.resumo.map(r => [r.branchId, r.branchName]))
    // D3 da 10ª, A17 e A44 da 11ª: o CSV mora em lib/comissoes/extrato-texto (a base efetiva,
    // a regra com a origem e o que não sai da base vazio).
    // D7 da 26ª: cada linha no fuso da unidade dela (`fusos`); os pagamentos no da rede, como a tela (D12).
    // D3 da 80ª (PG-02): com a fidelidade desligada, sem a coluna dos pontos e do voucher.
    const csv = p.fidelidadeLigada === false
      ? csvDoExtrato(p.extrato, nome, unidade, p.fusoDaRede ?? fuso, p.fechamentos, fusos, { fidelidadeLigada: false })
      : csvDoExtrato(p.extrato, nome, unidade, p.fusoDaRede ?? fuso, p.fechamentos, fusos)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `comissoes-${p.periodoAtual}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const kpi = (rotulo: string, valor: number, destaque = false) => (
    <div className={destaque ? 'card-brand' : 'card'} style={{ flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="overline" style={destaque ? { color: 'var(--on-brand)' } : undefined}>{rotulo}</span>
      <span style={{ fontSize: 'var(--text-kpi)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)' }}>
        {formatBRL(valor)}
      </span>
    </div>
  )

  // A regra da comissão (e, com mais de uma unidade, o fechamento por unidade)
  // mora na dica do título (2026-11-16 — eram dois parágrafos fixos embaixo dos totais).
  // D1 da 69ª (CF-11): "mais de uma unidade" é na REDE, contada no servidor; as
  // unidades da tela são só as que a pessoa alcança.
  const porUnidade = p.redeComVariasUnidades
  // D3 da 56ª (MC-03): as Minhas comissões em mais de uma unidade dizem que os totais somam todas.
  const nasUnidades = nasUnidadesDasMinhas({ soAsProprias: p.soAsProprias, unidades: p.unidades, unidadeAtual: p.unidadeAtual })
  const tituloComUnidades = (
    <>
      <span>{p.titulo}</span>
      {nasUnidades && (
        <span data-nas-unidades style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-semibold)', color: 'var(--text-muted)' }}>
          · {nasUnidades}
        </span>
      )}
    </>
  )
  const dicaDoTitulo = (
    <Dica rotulo="Sobre as comissões" largura={340}>
      <span data-regra-da-comissao style={{ display: 'block' }}>
        A comissão fica a pagar quando a cliente paga tudo o que a gerou: o atendimento pago, ou a venda inteira do pacote, do plano ou do produto.
        Cartão de crédito em várias vezes conta como pago. O que a cliente ainda deve à rede fica “aguardando o pagamento integral”
        {p.totais.aguardando > 0 ? ` (${formatBRL(p.totais.aguardando)} no total)` : ''}, fora do a pagar.
      </span>
      {/* A27 da 14ª: o fechamento é por profissional E unidade — quem atende em
          duas tem dois fechamentos, e a tela não dizia. */}
      {porUnidade && (
        <span data-fechamento-por-unidade style={{ display: 'block', marginTop: 6 }}>
          O fechamento é por unidade: quem atende em mais de uma tem um fechamento em cada, e cada um vira uma despesa paga no financeiro daquela unidade.
        </span>
      )}
    </Dica>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        {p.dentroDasAbas ? (
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {tituloComUnidades}
            {dicaDoTitulo}
          </h2>
        ) : (
          <div>
            {/* A 27ª (princípio 7): na vista pessoal, quem não tem o Financeiro volta ao Dashboard, e o link diz isso. */}
            <Link href={p.voltarPara} style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>← {p.voltarRotulo ?? 'Financeiro'}</Link>
            <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              {tituloComUnidades}
              {dicaDoTitulo}
            </h1>
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="filtro-select" aria-label="Período" data-tour="minhas-comissoes-periodo" value={p.periodoAtual} onChange={e => navegar(e.target.value)}>
            {p.periodos.map(x => <option key={x.chave} value={x.chave}>{x.rotulo}</option>)}
          </select>
          {p.unidades?.find(u => u.id === p.unidadeAtual)?.ativa === false && <SeloUnidadeDesativada />}
          {p.unidades && p.unidades.length > 1 && (
            <select className="filtro-select" aria-label="Unidade" value={p.unidadeAtual ?? ''} onChange={e => navegar(p.periodoAtual, e.target.value)}>
              <option value="">Todas as unidades</option>
              {p.unidades.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          {/* As Tags (CLAUDE.md §1), ao lado dos filtros fixos: vão à URL e o servidor filtra. */}
          <FiltroDeTags tagsDaRede={p.tagsDaRede ?? []} escolhidas={tags}
            sobre="Só as comissões das clientes com TODAS as tags marcadas (a cliente do atendimento ou da venda). Os últimos fechamentos são da pessoa inteira e não mudam; para fechar e pagar, limpe as tags." />
          <button type="button" className="btn-secondary" onClick={exportarCsv} disabled={!p.extrato.length}>
            <Download size={15} aria-hidden /> Exportar CSV
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }} aria-label="Totais">
        {kpi('A pagar', p.totais.aPagar, true)}
        {kpi('Lançado no período', p.totais.liberado)}
        {kpi('Pago no período', p.totais.pago)}
      </div>

      {p.resumo.length === 0 ? (
        <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
          {p.soAsProprias ? 'Você não tem comissão neste período.' : 'Nenhuma comissão neste período.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {p.resumo.map(r => {
            const chave = `${r.professionalId}:${r.branchId}`
            const doProfissional = p.extrato.filter(l => l.professionalId === r.professionalId && l.branchId === r.branchId)
            return (
              <div key={chave} className="card" style={{ padding: 0 }} data-comissoes-de={r.professionalId}>
                <div style={{ padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)' }}>{r.professionalName}</p>
                    <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>{r.branchName}</p>
                    {/* UN-13: o card da unidade desativada diz que é (o do cabeçalho só vale com o filtro). */}
                    {p.unidades?.find(u => u.id === r.branchId)?.ativa === false && <SeloUnidadeDesativada />}
                    {/* A3 da 54ª (FU-04): o relógio das horas do extrato, o da unidade. */}
                    <NotaDoFuso fuso={fusos.get(r.branchId) ?? fuso} />
                    {r.aguardando > 0 && (
                      <p data-aguardando style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                        {formatBRL(r.aguardando)} aguardando o pagamento integral
                      </p>
                    )}
                  </div>
                  {/* Os três números andam juntos: no celular descem inteiros
                      para baixo do nome, em vez de um subir e dois descerem. */}
                  <div style={{ display: 'flex', gap: 12, flex: '1 1 300px', justifyContent: 'flex-end', alignItems: 'center' }}>
                    <Numero rotulo="Lançado" valor={r.liberado} />
                    <Numero rotulo="Pago" valor={r.pago} />
                    <Numero rotulo="A pagar" valor={r.aPagar} forte />
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
                    <button type="button" className="btn-ghost" aria-expanded={aberto === chave}
                      onClick={() => setAberto(aberto === chave ? null : chave)}>
                      Extrato <ChevronDown size={14} aria-hidden style={{ transform: aberto === chave ? 'rotate(180deg)' : undefined }} />
                    </button>
                  </div>
                </div>
                {p.podeFechar && r.aPagar > 0 && comTag && (
                  // A1 da 50ª (princípio 7): o botão fica no lugar, desligado, com o porquê em poucas palavras —
                  // o fechamento paga TODAS as comissões da pessoa, e a tag recorta o a pagar (princípio 3).
                  <div data-fechar-sem-tag style={{ padding: '0 16px 14px', display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Limpe as tags para fechar.</span>
                    <button type="button" className="btn-primary" disabled>
                      Fechar e pagar
                    </button>
                  </div>
                )}
                {p.podeFechar && r.aPagar > 0 && !comTag && (
                  <Fechar profissional={r} periodo={p.periodoAtual} rotuloDoPeriodo={p.periodos.find(x => x.chave === p.periodoAtual)?.rotulo ?? ''} emCurso={!!p.periodoEmCurso}
                    lancamentos={doProfissional.filter(l => l.status === 'OPEN' && l.kind !== 'AGUARDANDO')} fusoDe={fusoDe} />
                )}
                {aberto === chave && <Extrato linhas={doProfissional} nome={r.professionalName} fusoDe={fusoDe} />}
              </div>
            )
          })}
        </div>
      )}

      {p.fechamentos.length > 0 && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }} aria-label="Fechamentos">
          {/* A11 da 28ª (princípio 3): com tag marcada, o quadro diz que o filtro não vale aqui. */}
          <p className="overline" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span>Últimos fechamentos</span><NotaDoFuso fuso={p.fusoDaRede ?? fuso} />
            {tags.length > 0 && <>
              <span data-fechamentos-sem-tags style={{ color: 'var(--text-muted)' }}>· sem o filtro de tags</span>
              <Dica rotulo="Sobre os fechamentos e as tags">
                O fechamento é da pessoa inteira, com as comissões de todas as clientes: a tag não o recorta. Para fechar e pagar, limpe as tags.
              </Dica>
            </>}
          </p>
          {p.fechamentos.map(f => <LinhaDeFechamento key={f.id} f={f} podeEstornar={p.podeFechar} fusoDaRede={p.fusoDaRede} fusoDaUnidade={f.branchId ? fusos.get(f.branchId) : undefined} />)}
        </div>
      )}
    </div>
  )
}

function Numero({ rotulo, valor, forte = false }: { rotulo: string; valor: number; forte?: boolean }) {
  return (
    <div style={{ flex: '1 1 0', minWidth: 84, maxWidth: 120, textAlign: 'right' }}>
      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', fontWeight: 'var(--weight-bold)' }}>{rotulo}</p>
      <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: forte ? 'var(--weight-extrabold)' : 'var(--weight-semibold)', color: forte ? 'var(--brand)' : 'var(--text)' }}>
        {formatBRL(valor)}
      </p>
    </div>
  )
}

/**
 * "Fechar e pagar" (A21 da 10ª; decisão do Heitor, 2026-11-10: "concordo com
 * marcar e desmarcar"): os lançamentos a pagar da pessoa, TODOS MARCADOS, e o
 * "Pagar agora" se refaz ao desmarcar. O desmarcado continua a pagar e volta
 * marcado no próximo fechamento. Não há valor digitado: o lançamento é pago
 * inteiro ou fica. A soma é da TELA só para mostrar; quem paga é o banco
 * (`comissao_fechar_escolhidos`), pelos ids marcados.
 */
function Fechar({ profissional, periodo, rotuloDoPeriodo, emCurso, lancamentos, fusoDe }: {
  profissional: ResumoDoProfissional; periodo: string; rotuloDoPeriodo: string; emCurso: boolean
  /** Os lançamentos a pagar desta pessoa nesta unidade (os de antes do período inclusive). */
  lancamentos: LancamentoDoExtrato[]
  fusoDe:      FusoDoLancamento
}) {
  const router = useRouter()
  const [confirmando, setConfirmando] = useState(false)
  const [metodo, setMetodo] = useState('PIX')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set())

  const marcados = lancamentos.filter(l => !desmarcados.has(l.id))
  const pagarAgora = Math.round(marcados.reduce((t, l) => t + l.amount * 100, 0)) / 100
  const ficam = lancamentos.length - marcados.length

  // A22 da 24ª (princípio 2): pagar em Dinheiro que deixa a gaveta de hoje negativa avisa — não recusa.
  const [naGaveta, setNaGaveta] = useState<number | null>(null)
  useEffect(() => {
    if (!confirmando || metodo !== 'CASH') return
    let vivo = true
    void dinheiroNaGavetaDeHoje(profissional.branchId).then(r => { if (vivo) setNaGaveta(r?.naGaveta ?? null) })
    return () => { vivo = false }
  }, [confirmando, metodo, profissional.branchId])
  const avisoDaGaveta = metodo === 'CASH' && naGaveta != null && pagarAgora > 0 ? avisoDaGavetaNoPagamento(naGaveta, pagarAgora) : null

  function alternar(id: string) {
    setDesmarcados(atual => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id); else novo.add(id)
      return novo
    })
  }

  function abrir() {
    setDesmarcados(new Set())
    setErro(null)
    setConfirmando(true)
  }

  function confirmar() {
    setErro(null)
    iniciar(async () => {
      const r = await fecharComissoes(profissional.professionalId, profissional.branchId, periodo, metodo, marcados.map(l => l.id))
      if (r.error) { setErro(r.error); router.refresh(); return }
      setConfirmando(false)
      router.refresh()
    })
  }

  return (
    <div style={{ padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {!confirmando ? (
        <button type="button" className="btn-primary" style={{ alignSelf: 'flex-end' }} onClick={abrir}>
          Fechar e pagar
        </button>
      ) : (
        <div role="group" aria-label={`Fechar as comissões de ${profissional.professionalName}`}
          style={{ padding: 12, borderRadius: 'var(--radius-field-token)', border: '1px solid var(--border)', background: 'var(--bg-app)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
            Pagar a {profissional.professionalName} ({profissional.branchName}) os lançamentos marcados abaixo,
            {/* A32 da 10ª: no dia 10, "até o fim de nov/2026" prometia o mês inteiro, e o fechamento ia só até agora. */}
            {emCurso
              ? <> a pagar até agora. O período de {rotuloDoPeriodo} ainda está em curso: o que for lançado até o fim dele fica para o próximo fechamento.</>
              : <> a pagar até o fim de {rotuloDoPeriodo}.</>}
            {/* A3 da 53ª (CF-13, princípio 7): o efeito o dizem as caixas e o "Pagar agora" — sem o parágrafo que explicava. */}
          </p>
          <ul data-lancamentos-do-fechamento style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--hairline)' }}>
            {lancamentos.map(l => (
              <li key={l.id} style={{ borderBottom: '1px solid var(--hairline)' }}>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!desmarcados.has(l.id)} onChange={() => alternar(l.id)} disabled={pendente}
                    aria-label={`${tituloDoLancamento(l)}${l.cliente ? ` · ${l.cliente}` : ''} · ${data(l.releasedAt, fusoDe(l))} · ${formatBRL(l.amount)}`} />
                  <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                      {tituloDoLancamento(l)}{l.cliente ? ` · ${l.cliente}` : ''}
                    </span>
                    <span style={{ display: 'block', fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                      {quandoFoiLancado(l.releasedAt, fusoDe(l))} · {TIPO[l.kind]}{l.motivo ? ` — ${l.motivo}` : ''}{l.origem ? ` · ${origemDe(l)}` : ''}
                    </span>
                  </span>
                  <strong style={{ fontSize: 'var(--text-sm-sz)', whiteSpace: 'nowrap', color: l.amount < 0 ? 'var(--danger)' : 'var(--text)' }}>
                    {formatBRL(l.amount)}
                  </strong>
                </label>
              </li>
            ))}
          </ul>
          <p data-pagar-agora style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span>Pagar agora{ficam > 0 ? ` (${ficam === 1 ? '1 lançamento fica' : `${ficam} lançamentos ficam`} a pagar)` : ''}</span>
            <strong style={{ color: 'var(--brand)' }}>{formatBRL(pagarAgora)}</strong>
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select className="filtro-select" aria-label="Forma de pagamento" value={metodo} onChange={e => setMetodo(e.target.value)}>
              {METODOS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
            <button type="button" className="btn-secondary" onClick={() => setConfirmando(false)} disabled={pendente}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={confirmar} disabled={pendente || marcados.length === 0 || pagarAgora <= 0}>
              {pendente ? 'Pagando…' : 'Confirmar pagamento'}
            </button>
          </div>
          {avisoDaGaveta && (
            <p data-gaveta-no-pagamento role="note" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>{avisoDaGaveta}</p>
          )}
          {marcados.length === 0 && (
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Marque ao menos um lançamento para pagar.</p>
          )}
          {marcados.length > 0 && pagarAgora <= 0 && (
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
              Os marcados somam {formatBRL(pagarAgora)}: um estorno maior que o liberado fica para o próximo fechamento.
            </p>
          )}
        </div>
      )}
      {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
    </div>
  )
}

function Extrato({ linhas, nome, fusoDe }: { linhas: LancamentoDoExtrato[]; nome: string; fusoDe: FusoDoLancamento }) {
  const fuso = useFuso()
  // A8 da 19ª: "+500, −500, +500" diz o vínculo — o estorno desfaz qual liberação, e qual é de novo.
  // D7 da 26ª: a hora citada no relógio da unidade da linha citada.
  const vinculos = vinculosDoExtrato(linhas, (iso, citada) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: citada ? fusoDe(citada) : fuso }))
  if (!linhas.length) {
    return <p style={{ padding: '0 16px 14px', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Sem lançamentos no período.</p>
  }
  return (
    <div style={{ borderTop: '1px solid var(--hairline)' }}>
      {linhas.map(l => (
        <div key={l.id} data-lancamento={l.kind}
          style={{ padding: '10px 16px', borderBottom: '1px solid var(--hairline)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            {/* A43 da 11ª: a venda diz que é venda ("Venda do plano X"), não "Procedimento". */}
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
              {tituloDoLancamento(l)}{l.cliente ? ` · ${l.cliente}` : ''}
            </p>
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
              {/* A2 da 53ª (CF-02): a hora da linha, no relógio da unidade dela — a que o "desfaz a comissão das 09:07" cita. */}
              {l.kind === 'AGUARDANDO' ? data(l.releasedAt, fusoDe(l)) : quandoFoiLancado(l.releasedAt, fusoDe(l))} · {l.kind === 'AGUARDANDO' ? (l.motivo ?? SITUACAO.AGUARDANDO) : `${TIPO[l.kind]}${l.motivo ? ` — ${l.motivo}` : ''}`}
              {l.origem && !ehDeVenda(l) ? ` · ${origemDe(l)}` : ''}
              {/* D3 da 10ª: a base EFETIVA (a que a conta usou) e o caminho do preço até ela; A17 da 11ª: de onde veio a regra. */}
              {/* D9 da 38ª: no fixo por unidade do produto, a regra (a base não entra na conta); A1 da 38ª: a forma sem taxa cadastrada. */}
              {l.preco != null ? ` · ${baseERegraDoLancamento(l, nome)}` : ''}
              {vinculos.has(l.id) && <span data-vinculo-do-estorno>{` · ${vinculos.get(l.id)}`}</span>}
            </p>
          </div>
          {/* A21 da 10ª: com o pagamento parcial, cada lançamento diz se foi pago (e quando) ou se ficou a pagar. */}
          <span className={CHIP[l.status]}>{l.status === 'AGUARDANDO' ? 'Aguardando'
            // A17 da 22ª: o estorno não é pago — desconta do pagamento.
            : l.status === 'PAID' && l.pagoEm ? `${l.kind === 'ESTORNO' ? 'Descontada' : 'Paga'} em ${data(l.pagoEm, fusoDe(l))}` : situacaoDoLancamento(l)}</span>
          {l.kind === 'AGUARDANDO' ? (
            <span style={{ minWidth: 90, textAlign: 'right', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
              previsto {formatBRL(l.previsto ?? 0)}
            </span>
          ) : (
            <strong style={{ minWidth: 90, textAlign: 'right', fontSize: 'var(--text-sm-sz)', color: l.amount < 0 ? 'var(--danger)' : 'var(--text)' }}>
              {formatBRL(l.amount)}
            </strong>
          )}
        </div>
      ))}
    </div>
  )
}

/** Um fechamento da lista; quem fecha também estorna (com motivo). */
function LinhaDeFechamento({ f, podeEstornar, fusoDaRede: daRede, fusoDaUnidade }: { f: Fechamento; podeEstornar: boolean; fusoDaRede?: string; fusoDaUnidade?: string }) {
  const doPortal = useFuso()
  const fusoDaRede = daRede ?? doPortal
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function estornar() {
    setErro(null)
    iniciar(async () => {
      const r = await estornarFechamento(f.id, motivo)
      if (r.error) { setErro(r.error); return }
      setAberto(false)
      router.refresh()
    })
  }

  return (
    <div data-fechamento={f.id} style={{ borderTop: '1px solid var(--hairline)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', fontSize: 'var(--text-sm-sz)' }}>
        <span style={{ color: 'var(--text)' }}>{f.professionalName} · {f.branchName}</span>
        {/* A32 da 10ª: "de 10/11 a 10/11" não dizia que era até a hora do pagamento. */}
        <span style={{ color: 'var(--text-muted)' }}>{textoDoFechamento(f, fusoDaRede, fusoDaUnidade)}</span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {f.estornadoAt && <span className="chip chip-muted">Estornado</span>}
          <strong style={{ color: 'var(--text)', textDecoration: f.estornadoAt ? 'line-through' : undefined }}>{formatBRL(f.total)}</strong>
          {podeEstornar && !f.estornadoAt && !aberto && (
            <button type="button" className="btn-ghost" onClick={() => setAberto(true)}>Estornar</button>
          )}
        </span>
      </div>
      {f.estornadoAt && (
        <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
          Estornado em {data(f.estornadoAt, fusoDaRede)}{f.estornoMotivo ? ` — ${f.estornoMotivo}` : ''}. Os lançamentos voltaram para “a pagar”.
        </p>
      )}
      {/* A29 da 24ª: o estorno numa janela, como nas outras telas (era um bloco na linha). */}
      {aberto && (
        <JanelaModal rotulo="Estornar o fechamento?" largura={440} travado={pendente} onFechar={() => { setAberto(false); setErro(null) }} fechaNoFundo={false}>
          <div data-estornar-fechamento style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Estornar o fechamento?</h2>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text)' }}>{f.professionalName} · {formatBRL(f.total)}</strong>. A despesa é estornada no financeiro e os lançamentos voltam para “a pagar”.
            </p>
            <input className="field" aria-label="Motivo do estorno" placeholder="Motivo (obrigatório)" value={motivo}
              onChange={e => setMotivo(e.target.value)} maxLength={300} autoFocus />
            {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" onClick={() => setAberto(false)} disabled={pendente}>Cancelar</button>
              <button type="button" className="btn-primary" onClick={estornar} disabled={pendente || !motivo.trim()}>
                {pendente ? 'Estornando…' : 'Confirmar estorno'}
              </button>
            </div>
          </div>
        </JanelaModal>
      )}
      {erro && !aberto && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
    </div>
  )
}
