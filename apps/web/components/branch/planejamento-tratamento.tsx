'use client'

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { rotaComParams } from '@/lib/query-params'
import Link from 'next/link'
import { rotaNoPortal, rotaDaClienteNoPdv } from '@/lib/rotas'
import { ClipboardList, Plus, ChevronLeft, Loader2, Send, CheckCircle2, UserPlus, UserCheck, XCircle } from 'lucide-react'
import {
  getPlanosDoCliente, salvarPlanoNovo, gravarPlanoDoEditor, encerrarEdicaoDoPlano, getPlanoParaEditar, salvarDocumentosExcluidosDoPlano,
  proposeTreatmentPlan, aceitarPlano, vincularClienteAoPlano, buscarClientesParaPlano, getResumoDoPlano,
} from '@/actions/treatment-plans'
import { useEncerrarAoDeixarAPagina } from '@/lib/plano-de-tratamento/encerrar-ao-deixar-a-pagina'
import { esperarGravacaoDoPlano, registrarGravacaoDoPlano, type EstadoDaGravacao } from '@/lib/plano-de-tratamento/gravacao-automatica'
import type { FinanceiroDoPlano, LancamentoDoPlano } from '@/lib/metrics/plano'
import { linhasDoResumoDoPlano } from '@/lib/plano-de-tratamento/lancamentos-do-resumo'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { formasDaParcelaEmTexto } from '@/lib/financeiro/formas-da-parcela'
import { endOfDayTZ } from '@/lib/datetime'
import { TreatmentPlanEditor } from '@/components/branch/treatment-plan-editor'
import type { TreatmentProcedure, ExistingPlan, AvailableProduct, TreatmentPlanEditorRef } from '@/components/branch/treatment-plan-editor'
import { situacaoDoPlano, TEXTO_QUEM_MONTA } from '@/lib/plano-de-tratamento/situacao'
import { rodapeDoPlanoFechado, textoDoPlanoNaTela } from '@/lib/plano-de-tratamento/textos'
import { CancelarPlano } from '@/components/shared/cancelar-pacote'
import { CancelarPlanoProposto } from '@/components/branch/cancelar-plano-proposto'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { PassosDoPlano } from '@/components/branch/passos-do-plano'
import { DocumentosDoPlano } from '@/components/branch/documentos-do-plano'
import { ProfissionalDoPlano } from '@/components/branch/profissional-do-plano'
import { DoresDoPlano } from '@/components/branch/dores-do-plano'
import { Dica } from '@/components/shared/dica'
import { planoFechado } from '@/lib/plano-de-tratamento/fechado'
import type { PlanSessionInput } from '@/actions/treatment-plans'
import type { Desconto } from '@/lib/vendas/desconto'

/**
 * Planejamento de tratamento do CLIENTE.
 *
 * O plano nascia dentro de uma consulta de avaliação e só existia ali: não dava
 * para planejar antes, revisar depois nem abrir durante outro atendimento. Aqui
 * ele é do cliente — vários ao longo do tempo, criados de onde fizer sentido.
 *
 * O mesmo componente serve à aba do perfil do cliente e ao atendimento: o que
 * muda é `appointmentId`, que registra de qual atendimento o plano saiu.
 */

interface PlanoItem {
  id:       string
  nome:     string
  status:   string
  notes:    string | null
  criadoEm: string
  total:    number
  sessoes:  number
  origemId: string | null
}

// O nome de cada situação é UM (J-37): lib/plano-de-tratamento/situacao.

function fmtBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function PlanejamentoTratamento({
  clientId, branchId, slug, appointmentId = null, planIdInicial = null,
  procedures, availableProducts = [],
  podeEditar, podeAnotar = true, podeReceber = false, abertoId, onAbrir, planoNaTela = false, onIrAoTratamento, faltamAsDores = false,
  unidadesParaAgendar = [], unidadesDoPlano = [],
}: {
  /** Vazio quando o plano ainda não tem cliente — o caso da tela geral. */
  clientId:      string
  branchId:      string
  slug:          string
  /** Atendimento de onde o planejamento está sendo aberto — só a origem. */
  appointmentId?: string | null
  /** Abre direto neste plano, em vez de listar os do cliente. */
  planIdInicial?: string | null
  procedures:    TreatmentProcedure[]
  availableProducts?: AvailableProduct[]
  /** Monta o plano: quem ATENDE na unidade dele (PT2, `montaPlano`). */
  podeEditar:    boolean
  /** Escreve a anotação clínica (as "Observações de quem atende"): o Prontuário em Gerenciar (PT2). */
  podeAnotar?:   boolean
  podeReceber?:  boolean
  /** Na página do plano: as unidades em que as sessões se agendam (PT1d). */
  unidadesParaAgendar?: { id: string; name: string }[]
  /**
   * A ficha da REDE com duas ou mais unidades: o plano novo nasce na unidade
   * em que se cria, e a ficha PERGUNTA qual (auditoria das regras, 18/11 —
   * nunca a de cadastro da cliente). A escolha vai à URL (`?unidadeDoPlano=`):
   * o servidor troca o catálogo e o preço do editor pelos dela (D4 da 14ª).
   */
  unidadesDoPlano?: { id: string; name: string }[]
  /**
   * Qual plano está aberto, decidido de fora. Com `onAbrir` presente, quem
   * manda é o pai — é assim que a ficha do cliente guarda o plano na URL e
   * devolve o voltar do aparelho.
   */
  abertoId?:     string | null
  onAbrir?:      (planId: string | null) => void
  /**
   * Aberto por cima da avaliação, que já tem o editor do plano NA TELA: um
   * "Novo plano" aqui seria o segundo "Nova sessão" do mesmo gesto (A29,
   * 2026-10-27). A lista e os planos que existem continuam.
   */
  planoNaTela?:  boolean
  /** A14 da 21ª: com o plano na tela, fecha esta janela e leva ao cartão "Tratamento". */
  onIrAoTratamento?: () => void
  /** A21 da 23ª: as "Queixas e dores" em branco — o plano não se gera sem elas. */
  faltamAsDores?: boolean
}) {
  const fuso = useFuso()
  const router   = useRouter()
  const pathnameDaTela = usePathname()
  const paramsDaTela   = useSearchParams()
  const perguntaAUnidadeDoPlano = unidadesDoPlano.length > 0
  function escolherUnidadeDoPlano(id: string) {
    router.push(rotaComParams(pathnameDaTela, paramsDaTela, { unidadeDoPlano: id || null }), { scroll: false })
  }

  /**
   * Controlado quando o pai passa `onAbrir`; senão o estado é daqui.
   *
   * `planIdInicial` continua servindo à rota do plano (`/planejamentos/<id>`),
   * onde não há lista por trás e o plano é a própria tela.
   */
  const controlado = typeof onAbrir === 'function'
  const idPedido   = controlado ? (abertoId ?? null) : planIdInicial

  const [planosLidos, setPlanos]  = useState<PlanoItem[] | null>(null)
  // Sem cliente não há lista: a tela geral já passa o plano a abrir.
  const planos = clientId ? planosLidos : []
  const [aberto,    setAberto]    = useState<ExistingPlan | null>(null)
  // D4 da 14ª (F73): o plano aberto traz o catálogo da unidade DELE; o novo
  // usa o da tela (a unidade em que ele vai nascer).
  const [catalogoDoPlano, setCatalogoDoPlano] = useState<TreatmentProcedure[] | null>(null)
  // Nasce carregando quando há plano pedido; o efeito abaixo o busca.
  const [carregando, setCarregando] = useState(!!idPedido)
  const [salvando,  setSalvando]   = useState(false)
  const [erro,      setErro]       = useState<string | null>(null)
  // A24 da 14ª: o erro do "Aceitar plano" (e do "Cliente vai pensar") aparece
  // JUNTO do botão — no topo, a Débora não o via.
  const [erroDoBotao, setErroDoBotao] = useState<string | null>(null)
  // A1a da 25ª: a janela do "Cancelar plano" do rascunho e do proposto (sem dinheiro).
  const [cancelandoProposto, setCancelandoProposto] = useState(false)
  // Uma sessão agendada pelos passos relê o resumo (as sessões feitas e agendadas).
  const [versaoDoResumo, setVersaoDoResumo] = useState(0)

  // Vínculo com cliente — um plano pode nascer só com nome e ganhar dono depois.
  const [ligando,       setLigando]       = useState(false)
  const [termoCliente,  setTermoCliente]  = useState('')
  const [achados,       setAchados]       = useState<{ id: string; name: string; phone: string | null }[]>([])
  const [clienteLigado, setClienteLigado] = useState<{ id: string; nome: string } | null>(null)
  const termoRef = useRef("")
  // A29 da 12ª: aceitar (ou mandar à recepção) usa o que está na tela — o editor
  // é lido e salvo antes, como o "Enviar para a recepção" da avaliação já fazia.
  const editorRef = useRef<TreatmentPlanEditorRef>(null)
  // DC1c/PC9b: os procedimentos que estão no editor (o bloco "Documentos" puxa
  // os documentos deles) e, no plano novo, o que a rede já excluiu antes de
  // ele ter id — gravado logo depois de criado.
  const [procsNaTela, setProcsNaTela] = useState<string[][]>([])
  const excluidosDoNovo = useRef<string[]>([])
  // R78 (o Heitor, 02/12): o editor grava sozinho; aqui só se espera a fila
  // gravar o que está na tela (a sessão sem procedimento e a recusa param o gesto).
  async function salvarOQueEstaNaTela(): Promise<boolean> {
    if (!aberto || !editorRef.current || !podeEditar || planoFechado(aberto.status)) return true
    const fim = await editorRef.current.gravarAgora()
    if (fim.tipo === 'erro' || fim.tipo === 'espera') { setErroDoBotao(fim.mensagem); return false }
    return true
  }

  // A carga da lista que falhou (a action lança sem a Agenda, a rede caiu) vira
  // um aviso — nunca "Carregando planos…" para sempre (D6, 2026-11-01).
  const [listaFalhou, setListaFalhou] = useState(false)

  const carregarLista = useCallback(async () => {
    if (!clientId) return
    try {
      const res = await getPlanosDoCliente(clientId)
      setPlanos(res.planos); setListaFalhou(false)
    } catch {
      setListaFalhou(true)
    }
  }, [clientId])

  useEffect(() => {
    if (!clientId) return
    let vivo = true
    getPlanosDoCliente(clientId)
      .then(res => { if (vivo) setPlanos(res.planos) })
      .catch(() => { if (vivo) setListaFalhou(true) })
    return () => { vivo = false }
  }, [clientId])

  // O pedido de abrir mudou: ajustado durante o render, guardando o anterior.
  const [pedidoVisto, setPedidoVisto] = useState(idPedido)
  if (pedidoVisto !== idPedido) {
    setPedidoVisto(idPedido)
    if (!idPedido) {
      // Só o controlado fecha sozinho: no modo local, `setAberto(null)` já
      // aconteceu no clique, e reagir aqui apagaria o que o pai não pediu.
      if (controlado) setAberto(null)
    } else if (aberto?.id !== idPedido) {
      setErro(null); setErroDoBotao(null); setCarregando(true)
    }
  }

  // O editor aberto: a chave dele (o id do plano, ou `novo-N` para o plano
  // novo) não muda quando o plano novo nasce — o editor segue montado, com o
  // que a pessoa está digitando. `criados` guarda o id que cada plano novo ganhou.
  const [chaveDoEditor, setChaveDoEditor] = useState('')
  const chaveAtual = useRef('')
  // O id de cada plano novo nasce aqui (achado 5a da revisão da R78): a resposta perdida
  // da primeira gravação não cria um segundo plano: a próxima grava no mesmo id.
  const criados = useRef(new Map<string, string>())
  // Os planos novos que o servidor já confirmou.
  const nascidos = useRef(new Set<string>())
  // Os planos gravados desde a última emissão dos documentos (achado 3: eles saem ao sair do editor).
  const aEmitir = useRef(new Set<string>())
  const novos = useRef(0)
  const montado = useRef(false)
  function trocarEditor(chave: string) { chaveAtual.current = chave; setChaveDoEditor(chave) }
  // Fechado o plano (voltar à lista, o voltar do aparelho), o plano novo que nascer
  // depois, pela gravação que esperava, não reabre a tela: só entra na lista.
  useEffect(() => { if (!aberto) chaveAtual.current = '' }, [aberto])
  // E o Planejamento que saiu da tela (outra aba da ficha, os Injetáveis, outra página)
  // também não (achado 1): a gravação que termina depois não chama o `onAbrir` de ninguém.
  useEffect(() => {
    montado.current = true
    return () => { montado.current = false; chaveAtual.current = '' }
  }, [])
  const idDaChave = (chave: string) => (chave.startsWith('novo-') ? (criados.current.get(chave) ?? '') : chave)

  /**
   * O editor saiu da tela: depois da gravação do que esperava, os documentos do
   * plano acompanham o que ficou gravado (`encerrarEdicaoDoPlano`, achado 3). A
   * gravação e o encerrar ficam registrados: reabrir o plano espera por eles (achado 4).
   */
  function aoSairDoEditor(chave: string, fim: Promise<EstadoDaGravacao>) {
    const id = idDaChave(chave)
    const pronto = fim.then(async () => {
      if (id && aEmitir.current.delete(id)) await encerrarEdicaoDoPlano(id)
    })
    registrarGravacaoDoPlano(id, pronto)
  }
  // Trocar de endereço ou fechar a aba também é sair do editor (DE-07).
  useEncerrarAoDeixarAPagina(() => {
    const ids = [...aEmitir.current]
    aEmitir.current.clear()
    return ids
  })

  function aplicarPlano(res: Awaited<ReturnType<typeof getPlanoParaEditar>>) {
    setCarregando(false)
    if (res.error || !res.plano) { setErro(res.error ?? 'Não foi possível abrir o plano.'); return }
    setCatalogoDoPlano(res.plano.catalogo)
    trocarEditor(res.plano.id)
    setAberto(res.plano as ExistingPlan)
  }

  async function abrirPlano(planId: string) {
    setErro(null); setErroDoBotao(null); setCarregando(true)
    // A gravação que ainda está em voo (o editor acabou de sair): lê depois dela (achado 4).
    await esperarGravacaoDoPlano(planId)
    aplicarPlano(await getPlanoParaEditar(planId))
  }

  // Lido no efeito sem ser dependência dele: o plano aberto muda a cada
  // salvamento, e isso não é motivo para buscar de novo.
  const jaEstaAberto = useEffectEvent((id: string) => aberto?.id === id)
  // O plano lido chega pelo evento (a função muda a cada render, e o pedido é que manda buscar).
  const aoLerOPlano = useEffectEvent((res: Awaited<ReturnType<typeof getPlanoParaEditar>>) => aplicarPlano(res))

  useEffect(() => {
    if (!idPedido || jaEstaAberto(idPedido)) return
    let vivo = true
    esperarGravacaoDoPlano(idPedido).then(() => getPlanoParaEditar(idPedido)).then(res => { if (vivo) aoLerOPlano(res) })
    return () => { vivo = false }
  }, [idPedido])

  /** Abrir/fechar passando por quem decide. */
  function pedirAbrir(planId: string | null) {
    if (controlado) { onAbrir!(planId); return }
    if (planId) void abrirPlano(planId)
    else setAberto(null)
  }

  // R78 (o Heitor, 02/12: "O ideal é que sempre salve automaticamente a qualquer
  // mudança, em ambos os casos"): o "Novo plano" abre o editor sem gravar nada,
  // e o plano nasce na PRIMEIRA mudança — abrir e voltar não deixa plano vazio
  // (decisão do Claude, 02/12). Saiu o rascunho da aba ("Continuar o plano não
  // salvo", 23ª A21): não há mais plano por salvar.
  function novoPlano() {
    setErro(null); setErroDoBotao(null)
    novos.current += 1
    const chave = `novo-${novos.current}`
    // O id nasce aqui e vai à primeira gravação (achado 5a): sem plano duplicado.
    criados.current.set(chave, crypto.randomUUID())
    trocarEditor(chave)
    setCatalogoDoPlano(null)
    excluidosDoNovo.current = []
    setAberto({ id: '', status: 'DRAFT', notes: null, sessions: [] })
  }
  const ehNovo = aberto?.id === ''

  /**
   * Voltar à lista: espera o editor gravar o que esperava, e só então fecha
   * (achado 2 da revisão da R78; fechava antes de saber o resultado). Com a
   * recusa, o plano fica aberto com a mensagem; o segundo "Planos" com a mesma
   * recusa sai assim mesmo (o plano que outra pessoa fechou não prende a tela;
   * decisão do Claude, 02/12). A sessão sem procedimento não segura: o resto já
   * gravou. A lista relê depois.
   */
  const recusaAoVoltar = useRef<string | null>(null)
  async function voltarALista() {
    setErro(null)
    const fim = await editorRef.current?.gravarAgora()
    if (fim?.tipo === 'erro' && recusaAoVoltar.current !== fim.mensagem) {
      recusaAoVoltar.current = fim.mensagem
      setErro(fim.mensagem)
      return
    }
    recusaAoVoltar.current = null
    if (ehNovo) setAberto(null)
    else pedirAbrir(null)
    await carregarLista()
  }

  /**
   * A gravação automática do editor (R78). A primeira do plano novo o cria com
   * as sessões e o id que nasceu aqui (`salvarPlanoNovo`, que desfaz o plano se
   * as sessões falham, e grava no mesmo id se ele já nasceu); as outras gravam
   * por id (`gravarPlanoDoEditor`, sem emitir os documentos: achado 3). A fila
   * do editor é uma por vez: a segunda só sai depois de o plano ter nascido.
   * Devolve o erro, ou nulo quando gravou.
   */
  async function gravarDoEditor(chave: string, sessions: PlanSessionInput[], notes: string, desconto: Desconto | null): Promise<string | null> {
    const id = idDaChave(chave)
    if (!chave.startsWith('novo-') || nascidos.current.has(chave)) {
      const res = await gravarPlanoDoEditor(id, sessions, notes, desconto)
      if (!res.error) aEmitir.current.add(id)
      return res.error ?? null
    }
    const novo = await salvarPlanoNovo(clientId, branchId, appointmentId ?? null, sessions, notes, desconto, id)
    if (novo.error || !novo.planId) return novo.error ?? 'Não foi possível criar o plano.'
    const planId = novo.planId
    nascidos.current.add(chave)
    aEmitir.current.add(planId)
    if (excluidosDoNovo.current.length) {
      const r = await salvarDocumentosExcluidosDoPlano(planId, excluidosDoNovo.current)
      if (r.error) setErro(r.error)
      excluidosDoNovo.current = []
    }
    void carregarLista()
    // Ainda na tela: ele vira o plano de verdade (o aceite aparece), sem remontar o editor.
    if (montado.current && chaveAtual.current === chave) {
      setAberto(a => (a && a.id === '' ? { ...a, id: planId } : a))
      if (controlado) onAbrir!(planId)
    }
    return null
  }

  async function enviarParaRecepcao() {
    if (!aberto) return
    setErro(null); setErroDoBotao(null); setSalvando(true)
    if (!(await salvarOQueEstaNaTela())) { setSalvando(false); return }
    const res = await proposeTreatmentPlan(aberto.id, slug)
    setSalvando(false)
    if (res.error) { setErroDoBotao(res.error); return }
    // O "Cliente vai pensar" já emitiu os documentos do que está gravado (achado 3).
    aEmitir.current.delete(aberto.id)
    await carregarLista()
    await abrirPlano(aberto.id)
  }

  /**
   * Busca de cliente, uma tecla por vez.
   *
   * `termoRef` descarta resposta atrasada: sem isso, a consulta de "De" chegava
   * depois da de "Demo 05" e a lista mostrava todo mundo de novo.
   */
  async function buscarClientes(termo: string) {
    setTermoCliente(termo)
    termoRef.current = termo
    if (termo.trim().length < 2) { setAchados([]); return }
    const res = await buscarClientesParaPlano(termo)
    if (termoRef.current !== termo) return
    if (res.error) setErro(res.error)
    setAchados(res.clientes)
  }

  async function ligarCliente(id: string, nome: string) {
    if (!aberto) return
    setErro(null); setSalvando(true)
    const res = await vincularClienteAoPlano(aberto.id, id)
    setSalvando(false)
    if (res.error) { setErro(res.error); return }
    setClienteLigado({ id, nome })
    setLigando(false); setTermoCliente(''); setAchados([])
    router.refresh()
  }

  /**
   * O aceite (PT1b, a revisão do Heitor de 2026-11-13): só "quero fazer", sem
   * dinheiro. A comanda do plano nasce no PDV, onde se escolhe a forma, a
   * cliente assina o contrato e se recebe.
   */
  async function aceitarAgora() {
    if (!aberto) return
    // Aceitar é quando vira venda: sem cliente não há a quem cobrar nem para
    // quem agendar. Em vez de recusar, pede o vínculo.
    if (!clienteLigado && !clientId) { setLigando(true); return }
    setErro(null); setErroDoBotao(null); setSalvando(true)
    if (!(await salvarOQueEstaNaTela())) { setSalvando(false); return }
    const res = await aceitarPlano(aberto.id)
    setSalvando(false)
    if (res.error) { setErroDoBotao(res.error); return }
    // O aceite emite os documentos pelo banco (`documentos_bloqueiam_plano`).
    aEmitir.current.delete(aberto.id)
    await carregarLista()
    await abrirPlano(aberto.id)
    router.refresh()
  }

  // -- Lista -------------------------------------------------------------------
  if (!aberto) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {erro && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, padding: '8px 12px', background: 'var(--danger-soft)', borderRadius: 8 }}>{erro}</p>
      )}

      {planos === null ? (
        listaFalhou
          ? <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Não foi possível carregar os planos de tratamento.</p>
          : <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Carregando planos…</p>
      ) : planos.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '32px 16px' }}>
          <div style={{ width: 48, height: 48, borderRadius: 'var(--radius-squircle)', background: 'var(--bg-app)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ClipboardList size={20} style={{ color: 'var(--text-faint)' }} />
          </div>
          {/* A apresentação e o "quem monta" moram na dica (2026-11-16 — eram o parágrafo do vazio).
              A18 (revisto no PT2): sem o "Atende" não há botão — a dica diz quem monta. */}
          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>Nenhum plano ainda</span>
            <Dica rotulo={podeEditar ? 'Sobre o plano de tratamento' : 'Quem monta o plano'}>
              {podeEditar
                ? 'O plano de tratamento é do cliente: pode ser montado agora, revisado depois e fechado quando ele decidir.'
                : <>{TEXTO_QUEM_MONTA} Quando houver um, ele aparece aqui.</>}
            </Dica>
          </p>
        </div>
      ) : (
        planos.map(p => {
          const st = situacaoDoPlano(p.status)
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => pedirAbrir(p.id)}
              className="card card-hover"
              style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--surface)' }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {/* A1 da 79ª (PL-19): qual plano é, pelo nome de Tratamentos. */}
                  <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>
                    {p.nome}
                  </span>
                  <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                    {p.sessoes} {p.sessoes === 1 ? 'sessão' : 'sessões'}
                  </span>
                  <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-chip-token)', color: st.cor, background: st.fundo }}>
                    {st.label}
                  </span>
                  {p.origemId && (
                    <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>· de uma avaliação</span>
                  )}
                </div>
                {p.notes && (
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.notes}
                  </p>
                )}
                <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', marginTop: 2 }}>
                  {new Date(p.criadoEm).toLocaleDateString('pt-BR', { timeZone: fuso })}
                </p>
              </div>
              <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', flexShrink: 0 }}>{fmtBRL(p.total)}</span>
            </button>
          )
        })
      )}

      {/* A14 da 21ª: "em Tratamento" não dizia onde — o cartão fica atrás desta janela. */}
      {podeEditar && planoNaTela && (
        <div data-plano-na-tela style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            {textoDoPlanoNaTela({ faltamAsDores })}
          </p>
          {onIrAoTratamento && (
            <button type="button" onClick={onIrAoTratamento} className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}>
              {/* A21 da 23ª: o botão diz aonde leva — às dores, quando faltam. */}
              {faltamAsDores ? 'Ir às Queixas e dores' : 'Ir ao Tratamento'}
            </button>
          )}
        </div>
      )}
      {podeEditar && !planoNaTela && (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          {perguntaAUnidadeDoPlano && (
            <div>
              <label className="field-label" htmlFor="unidade-do-plano">Unidade do plano *</label>
              <select id="unidade-do-plano" className="field" style={{ marginTop: 4 }}
                value={branchId} onChange={e => escolherUnidadeDoPlano(e.target.value)}>
                <option value="">Selecione a unidade…</option>
                {unidadesDoPlano.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          )}
          <button type="button" onClick={novoPlano} disabled={carregando || (perguntaAUnidadeDoPlano && !branchId)} className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}>
            {carregando ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Novo plano
          </button>
        </div>
      )}
    </div>
  )

  // -- Um plano aberto ---------------------------------------------------------
  const st       = situacaoDoPlano(aberto.status)
  const fechado  = aberto.status === 'ACCEPTED' || aberto.status === 'COMPLETED' || aberto.status === 'CANCELLED'
  const editavel = podeEditar && !fechado
  // A página do plano (`/planejamentos/<id>`): os passos são o centro (PT1a),
  // e o aceite mora no passo ① — não embaixo do editor.
  const paginaDoPlano = !!planIdInicial && !controlado && !ehNovo

  // Os botões do aceite: os mesmos na ficha e no passo ① da página do plano.
  const botoesDoAceite = editavel && !ehNovo ? (
    <div data-botoes-do-plano style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {/* Aceitar é só "quero fazer" (PT1b): a comanda do plano vai ao PDV,
          onde a cliente assina o contrato e paga. */}
      <button type="button" onClick={aceitarAgora} disabled={salvando} className="btn-primary"
        style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}>
        {salvando ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
        Aceitar plano
      </button>
      {aberto.status === 'DRAFT' && (
        <button type="button" onClick={enviarParaRecepcao} disabled={salvando} className="btn-ghost"
          style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}>
          <Send size={14} /> Cliente vai pensar
        </button>
      )}
      {/* A1a da 25ª (o Heitor, 18/11: "sim"): o rascunho e o proposto se cancelam, sem
          dinheiro, por quem monta o plano — o aceito é o "Cancelar plano" do Financeiro. */}
      {(aberto.status === 'DRAFT' || aberto.status === 'PROPOSED') && (
        <button type="button" data-cancelar-proposto onClick={() => setCancelandoProposto(true)} disabled={salvando} className="btn-ghost"
          style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}>
          <XCircle size={14} /> Cancelar plano
        </button>
      )}
      {erroDoBotao && <ErroDoBotao texto={erroDoBotao} />}
    </div>
  ) : !editavel && podeReceber && aberto.status === 'PROPOSED' ? (
    <div data-botoes-do-plano style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <button type="button" onClick={aceitarAgora} disabled={salvando} className="btn-primary"
        style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}>
        {salvando ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
        Aceitar plano
      </button>
      {/* O que o aceite faz mora na dica (2026-11-16 — era a frase ao lado do botão). */}
      <Dica rotulo="Sobre aceitar o plano">
        A cliente quer fazer? Aceite: a comanda do plano vai ao PDV, onde ela assina o contrato e paga.
      </Dica>
      {erroDoBotao && <ErroDoBotao texto={erroDoBotao} />}
    </div>
  ) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {/* Na rota do plano (`planIdInicial` sem `onAbrir`) a tela É o plano: a
            página já tem o seu "Planejamentos", e este levaria a uma lista que
            não é a desta tela — a do cliente, dentro da tela do plano dele. */}
        {!(planIdInicial && !controlado) && (
          <button type="button" onClick={voltarALista} className="btn-ghost"
            style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }}>
            <ChevronLeft size={14} /> Planos
          </button>
        )}
        <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--radius-chip-token)', color: st.cor, background: st.fundo }}>
          {st.label}
        </span>
      </div>

      {erro && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, padding: '8px 12px', background: 'var(--danger-soft)', borderRadius: 8 }}>{erro}</p>
      )}

      {paginaDoPlano && (
        <PassosDoPlano key={`passos-${aberto.id}-${aberto.status}`} planId={aberto.id} slug={slug}
          unidadesParaAgendar={unidadesParaAgendar}
          acoesDoAceite={botoesDoAceite ?? undefined}
          onMudou={() => setVersaoDoResumo(v => v + 1)} />
      )}

      {/* Sem cliente: o plano existe pelo nome, e ganha dono quando houver um. */}
      {!clientId && podeEditar && !ehNovo && (
        <div className="card" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {clienteLigado ? (
            <p style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--success)' }}>
              <UserCheck size={14} /> Ligado a {clienteLigado.nome}
            </p>
          ) : ligando ? (
            <>
              <input
                className="field campo-busca"
                autoFocus
                placeholder="Buscar por nome, telefone ou CPF…"
                value={termoCliente}
                onChange={e => buscarClientes(e.target.value)}
              />
              {achados.map(c => (
                <button key={c.id} type="button" onClick={() => ligarCliente(c.id, c.name)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '8px 12px', borderRadius: 8, cursor: 'pointer', textAlign: 'left',
                    border: '1px solid var(--border)', background: 'var(--surface)',
                  }}>
                  <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{c.name}</span>
                  <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{c.phone ?? ''}</span>
                </button>
              ))}
              <button type="button" onClick={() => { setLigando(false); setTermoCliente(''); setAchados([]) }}
                className="btn-ghost" style={{ alignSelf: 'flex-start', fontSize: 'var(--text-sm-sz)' }}>
                Cancelar
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                Este plano ainda não tem cliente. Aceitar exige um.
              </span>
              <button type="button" onClick={() => setLigando(true)} className="btn-ghost"
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-sm-sz)' }}>
                <UserPlus size={14} /> Ligar a um cliente
              </button>
            </div>
          )}
        </div>
      )}

      {/* R109: a profissional do termo e do contrato; troca-se até o contrato ser assinado. */}
      {!ehNovo && <ProfissionalDoPlano key={`profissional-${aberto.id}-${aberto.status}`} planId={aberto.id} />}

      {/* R124 (o Heitor, 18/12): as dores do registro de onde o plano veio — o aceite as pede. */}
      {!ehNovo && <DoresDoPlano key={`dores-${aberto.id}`} planId={aberto.id} atendimentoDaTela={appointmentId} />}

      {/* O editor é o mesmo da avaliação; aqui ele salva por planId, não por
          atendimento — daí `hideActions` e os botões abaixo. */}
      <TreatmentPlanEditor
        ref={editorRef}
        key={chaveDoEditor || aberto.id}
        appointmentId=""
        slug={slug}
        procedures={!ehNovo && catalogoDoPlano ? catalogoDoPlano : procedures}
        availableProducts={availableProducts}
        existingPlan={aberto}
        hideActions
        branchId={branchId}
        // R78: grava sozinho a cada mudança (a chave diz qual plano, mesmo depois de a pessoa sair dele).
        onSalvarPorPlano={editavel ? (sessoes, notas, desconto) => gravarDoEditor(chaveDoEditor || aberto.id, sessoes, notas, desconto) : undefined}
        // Achados 3 e 4: ao sair, os documentos do que ficou gravado; reabrir espera por isso.
        aoSair={fim => aoSairDoEditor(chaveDoEditor || aberto.id, fim)}
        // UM3: sem montar o plano, o editor só mostra (era "Nova sessão" sem salvar).
        podeEditar={podeEditar}
        podeAnotar={podeAnotar}
        onMudarProcedimentos={setProcsNaTela}
      />

      {/* DC1c/PC9b e DC4: os documentos que o plano puxa dos procedimentos. */}
      {aberto.status !== 'CANCELLED' && aberto.status !== 'REJECTED' && (
        <DocumentosDoPlano key={`docs-${aberto.id}`} planId={aberto.id} procedimentosPorSessao={procsNaTela}
          editavel={editavel} aceito={fechado}
          onExcluidosDoNovo={l => { excluidosDoNovo.current = l }} />
      )}

      {/* Na ficha (e na avaliação), o aceite fica embaixo do editor; na página
          do plano, no passo ① (PT1a). */}
      {!paginaDoPlano && botoesDoAceite}
      {cancelandoProposto && !ehNovo && (
        <CancelarPlanoProposto planId={aberto.id} rascunho={aberto.status === 'DRAFT'}
          onFechar={() => setCancelandoProposto(false)}
          onCancelado={() => { void carregarLista(); void abrirPlano(aberto.id) }} />
      )}

      {/* D4 da 12ª: o cancelado é um RETRATO — a data, quem, o motivo, o que
          foi devolvido e o que ficou (o `cancelamento` que o banco guarda). */}
      {(aberto.status === 'CANCELLED' || aberto.status === 'REJECTED') && (
        <div data-retrato-do-cancelamento className="card" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>
            {aberto.cancelamento?.quando ?? 'Plano cancelado.'}
            {/* D7 da 67ª (FU-04): a hora do cancelamento diz o relógio fora de Brasília. */}
            {aberto.cancelamento && <NotaDoFuso fuso={aberto.cancelamento.fuso} prefixo=" " />}
          </p>
          {aberto.cancelamento?.motivo && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>Motivo: {aberto.cancelamento.motivo}</p>
          )}
          {(aberto.cancelamento?.linhas ?? []).map(l => (
            <p key={l} style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{l}</p>
          ))}
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
            Só leitura: o plano cancelado não se edita. Para tratar de novo, monte um plano novo.
          </p>
        </div>
      )}

      {/* O plano fechado diz o que foi pago, o que falta e as sessões (J-42).
          Dizia só "O que estiver em aberto é recebido no check-in", e o
          check-in só cobra o que VENCEU. */}
      {/* D5 da 12ª: cancelado aqui, a tela relê o plano e a lista (o refresh não
          chega ao estado do navegador, e o "Cancelar plano" ficava na tela). */}
      {fechado && aberto.status !== 'CANCELLED' && (
        <ResumoDoPlano key={`resumo-${aberto.id}-${versaoDoResumo}`} planId={aberto.id} slug={slug}
          // Na página do plano, o "falta receber" mora no passo ③ (PT1a).
          semFaltaReceber={paginaDoPlano}
          onCancelado={() => { void carregarLista(); void abrirPlano(aberto.id) }} />
      )}


    </div>
  )
}

// -- O dinheiro e as sessões do plano fechado (J-42) ---------------------------

const diaNoFuso = (d: Date, fuso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)

function rotuloDoLancamento(l: LancamentoDoPlano): string {
  if (l.parcelaNumero && l.parcelaTotal) return `Parcela ${l.parcelaNumero}/${l.parcelaTotal}`
  if (/entrada/i.test(l.descricao ?? '')) return 'Entrada'
  return 'Pagamento'
}

function situacaoDoLancamento(l: LancamentoDoPlano, fuso = 'America/Sao_Paulo'): { texto: string; cor: string } {
  // Limite da 21ª: a parcela em várias formas diz cada uma ("Pix R$ 400,00 + Dinheiro R$ 200,00").
  const forma = l.formas ? formasDaParcelaEmTexto(l.formas) : rotuloDaForma(l.forma, l.cartaoVezes)
  // A14 da 44ª (EX-08, princípio 3): o pagamento estornado, com a marca da aba Financeiro da ficha.
  // A7 da 46ª: a parcela que caiu sem pagamento (o plano cancelado) não foi estornada.
  if (l.estornado && !l.pago) return { texto: 'Cancelada', cor: 'var(--text-faint)' }
  if (l.estornado) return { texto: `Estornado · ${forma}`, cor: 'var(--text-faint)' }
  if (l.pago) {
    // O pagamento é um instante: o dia da unidade (F62b). O vencimento é âncora de
    // meio-dia −03 (data sem hora): cai no mesmo dia em todo fuso do Brasil (F64).
    const quando = l.pagoEm ? ` em ${diaNoFuso(new Date(l.pagoEm), fuso)}` : ''
    return { texto: `Pago${quando} · ${forma}`, cor: 'var(--success)' }
  }
  if (!l.vencimento) return { texto: 'A receber', cor: 'var(--warning)' }
  const venceu = new Date(l.vencimento).getTime() <= endOfDayTZ(new Date(), fuso).getTime()
  return venceu
    ? { texto: `Vencida em ${diaNoFuso(new Date(l.vencimento), fuso)} · receba no PDV`, cor: 'var(--danger)' }
    : { texto: `A vencer em ${diaNoFuso(new Date(l.vencimento), fuso)}`, cor: 'var(--text-muted)' }
}

function ResumoDoPlano({ planId, slug, onCancelado, semFaltaReceber = false }: { planId: string; slug: string; onCancelado?: () => void; semFaltaReceber?: boolean }) {
  const fuso = useFuso()
  const pathname = usePathname()
  // PT1b: aceito e ainda não recebido — a comanda está no PDV.
  const [faltaReceber, setFaltaReceber] = useState<{ comandaId: string | null; branchId: string; podeReceber: boolean } | null>(null)
  const [resumo, setResumo] = useState<FinanceiroDoPlano | null>(null)
  // A27 da 10ª: a quem pedir o cancelamento (quem tem o Financeiro em Gerenciar).
  const [quemRecebe, setQuemRecebe] = useState<string[] | null>(null)
  // A28 da 9ª, desde o PDV: o que falta se recebe no PDV — o link a quem recebe, e com quem fica a quem não.
  const [noPdv, setNoPdv] = useState<{ quem: string[] | null; receber: { unidadeId: string; clienteId: string } | null }>({ quem: null, receber: null })
  // A27 da 10ª: o "Cancelar plano" também aqui, e a quem pedir para quem não pode.
  const [cancelamento, setCancelamento] = useState<{ cancelavel: boolean; podeCancelar: boolean }>({ cancelavel: false, podeCancelar: false })
  const [cancelando, setCancelando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    getResumoDoPlano(planId)
      .then(res => { if (vivo) { if (res.resumo) { setResumo(res.resumo); setFaltaReceber(res.faltaReceber ?? null); setQuemRecebe(res.quemRecebe ?? null); setNoPdv({ quem: res.quemRecebeNoPdv ?? null, receber: res.receberNoPdv ?? null }); setCancelamento({ cancelavel: !!res.cancelavel, podeCancelar: !!res.podeCancelar }) } else setErro(res.error ?? 'Não foi possível ler o plano.') } })
      .catch(() => { if (vivo) setErro('Não foi possível ler o pagamento do plano.') })
    return () => { vivo = false }
  }, [planId])

  if (erro) return <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>{erro}</p>
  if (!resumo) return <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Carregando o pagamento do plano…</p>

  const { sessoes } = resumo
  // Hierarquia por preenchimento: o número que pede ação é o preenchido.
  // D1 da 25ª: o plano aceito e ainda não recebido tem o valor inteiro a receber
  // (a comanda no PDV) — o "A receber" dos lançamentos é zero até o dinheiro entrar.
  const aReceberNaTela = faltaReceber ? resumo.valor : resumo.aReceber
  const destaque = aReceberNaTela > 0 ? 'aReceber' : 'recebido'
  const caixa = (chave: 'valor' | 'recebido' | 'aReceber', titulo: string, valor: number, attr: Record<string, string>) => {
    const cheio = destaque === chave
    return (
      <div style={{
        flex: '1 1 140px', padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
        background: cheio ? 'var(--brand)' : 'var(--surface)', border: cheio ? 'none' : '1px solid var(--border)',
      }}>
        <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: cheio ? 'var(--on-brand)' : 'var(--text-faint)' }}>{titulo}</p>
        <p {...attr} style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, letterSpacing: '-0.02em', color: cheio ? 'var(--on-brand)' : 'var(--text)' }}>{fmtBRL(valor)}</p>
      </div>
    )
  }

  return (
    <div data-resumo-do-plano className="card" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {faltaReceber && !semFaltaReceber && (
        <div data-plano-falta-receber style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', borderRadius: 'var(--radius-field-token)', background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-border)' }}>
          <p style={{ flex: 1, minWidth: 220, fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
            <b>Plano aceito. Falta receber:</b> a comanda do plano está no PDV — lá se escolhe a forma, a cliente assina o contrato e paga.
          </p>
          {faltaReceber.podeReceber && (
            <Link className="btn-primary" style={{ textDecoration: 'none' }}
              href={`${rotaNoPortal(pathname, slug, '/pdv')}?unidade=${faltaReceber.branchId}${faltaReceber.comandaId ? `&comanda=${faltaReceber.comandaId}` : ''}`}>
              Receber no PDV
            </Link>
          )}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {caixa('valor', 'Valor do plano', resumo.valor, { 'data-plano-valor': '' })}
        {caixa('recebido', 'Recebido', resumo.recebido, { 'data-plano-recebido': '' })}
        {caixa('aReceber', 'A receber', aReceberNaTela, { 'data-plano-a-receber': '' })}
      </div>

      <p data-plano-sessoes style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>
        {sessoes.feitas} de {sessoes.total} {sessoes.total === 1 ? 'sessão feita' : 'sessões feitas'}
        {sessoes.agendadas > 0 && <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}> · {sessoes.agendadas} {sessoes.agendadas === 1 ? 'agendada' : 'agendadas'}</span>}
      </p>

      {(resumo.lancamentos.length > 0 || !!resumo.estornados?.length) && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {linhasDoResumoDoPlano(resumo.lancamentos, resumo.estornados).map(l => {
            const sit = situacaoDoLancamento(l, fuso)
            return (
              <div key={l.id} data-lancamento-do-plano data-estornado={l.estornado ? '' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--hairline)', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', minWidth: 96 }}>{rotuloDoLancamento(l)}</span>
                <span style={{ fontSize: 'var(--text-sm-sz)', color: l.estornado ? 'var(--text-faint)' : 'var(--text)', textDecoration: l.estornado ? 'line-through' : undefined }}>{fmtBRL(l.valor)}</span>
                <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: sit.cor, marginLeft: 'auto' }}>{sit.texto}</span>
              </div>
            )
          })}
        </div>
      )}

      <p data-rodape-do-plano style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs-sz)', color: aReceberNaTela > 0 ? 'var(--text-muted)' : 'var(--success)', fontWeight: 600 }}>
        <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1 }}>{rodapeDoPlanoFechado(resumo.aReceber, noPdv.quem, { naoRecebido: !!faltaReceber })}</span>
        {resumo.aReceber > 0 && noPdv.receber && (
          <Link href={rotaDaClienteNoPdv(pathname, slug, noPdv.receber.unidadeId, noPdv.receber.clienteId)}
            style={{ color: 'var(--brand)', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            Receber no PDV
          </Link>
        )}
        {/* A quem pedir o cancelamento mora na dica (2026-11-16 — era uma frase fixa embaixo). */}
        {cancelamento.cancelavel && !cancelamento.podeCancelar && quemRecebe && (
          <Dica rotulo="Quem cancela o plano">
            <span data-quem-cancela-o-plano>
              Cancelar o plano é de quem tem o Financeiro em Gerenciar
              {quemRecebe.length > 0 ? `: ${quemRecebe.join(', ')}.` : ' (ninguém na equipe tem hoje: veja em Configurações → Cargos).'}
            </span>
          </Dica>
        )}
      </p>

      {cancelamento.cancelavel && cancelamento.podeCancelar && (
        <button type="button" className="btn-secondary" data-cancelar-plano onClick={() => setCancelando(true)} style={{ alignSelf: 'flex-start' }}>
          Cancelar plano
        </button>
      )}
      {cancelando && <CancelarPlano planId={planId} onFechar={() => setCancelando(false)} onCancelado={onCancelado} />}
    </div>
  )
}

/** O erro do botão, junto dele (A24 da 14ª) — o mesmo desenho do erro do topo. */
function ErroDoBotao({ texto }: { texto: string }) {
  return (
    <p data-erro-do-botao role="alert" style={{ flexBasis: '100%', fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, padding: '8px 12px', background: 'var(--danger-soft)', borderRadius: 8 }}>
      {texto}
    </p>
  )
}
