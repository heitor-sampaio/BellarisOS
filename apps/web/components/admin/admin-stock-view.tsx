'use client'

import { Fragment, useState, useMemo, useRef, useEffect } from 'react'
import { Search, X, ChevronDown, ChevronUp, AlertTriangle, CheckCircle2, PackageX, PackagePlus, Barcode, Pencil, Plus, History } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { AdminStockManageModal } from './admin-stock-manage-modal'
import { BarcodeEntryModal } from './barcode-entry-modal'
import { contemSemAcento } from '@/lib/texto'
import { validadeNaTela, loteVencido } from '@/lib/estoque/validade'
import { StockProductModal } from '../branch/stock-product-modal'
import type { StockProduct, StockProductModalHandle } from '../branch/stock-product-modal'
import type { ItemDaLista } from './campo-da-lista'
import { rotuloDoUso } from '@/lib/estoque/uso'
import { quantidadeComMedida } from '@/lib/estoque/medidas'
import { textoDaNotaFiscal } from '@/lib/estoque/nota-fiscal'
import { produtoAoVivo } from '@/lib/estoque/produto-aberto'
import { SegSelect } from '@/components/shared/seg-select'
import { BotaoAplicadoEm, LotesEsgotados } from '@/components/admin/aplicacoes-do-lote'
import { CorrigirCustoDoLote } from '@/components/admin/corrigir-custo-do-lote'
import { useFuso } from '@/components/shared/fuso'
import { linhasNaUnidade, linhasDaLista, situacoesDaLista } from '@/lib/estoque/linhas-na-unidade'
import { Dica } from '@/components/shared/dica'
import {
  situacaoDoEstoque, saldoParaMostrar, minimoParaMostrar, emEmbalagens, estoqueBaixo, minimoEhDoCadastro, rotuloDoMinimo,
  formatarQuantidadeComUnidade, ROTULO_DA_SITUACAO, consumoDoLote,
  type MedidasDoProduto, type SituacaoDoEstoque,
} from '@/lib/estoque/situacao'

/** Um lote com saldo (J-45): número, validade, o que sobra e o custo da embalagem. */
export type LoteNaTela = {
  id:                string
  unidadeId:         string
  numero:            string | null
  validade:          string | null
  quantidade:        number
  custoPorEmbalagem: number | null
  /** D4 da 11ª: o lote que o ajuste criou vale o último custo de então, e a tela diz. */
  origemDoCusto?: 'ENTRADA' | 'AJUSTE' | 'TRANSFERENCIA' | null
  /** A14 da 14ª: o fornecedor e a nota da compra que criou o lote (E14: e a marca). */
  fornecedor?: string | null
  marca?: string | null
  notaFiscal?: string | null
  /** A10 da 24ª: nada saiu do lote — o custo dele se corrige aqui ("Corrigir custo"). */
  custoEditavel?: boolean
}

type BranchStock = {
  branchId:          string
  branchName:        string
  branchSlug:        string
  currentStock:      number
  minStock:          number
  currentRendimento: number | null
  /** Saldo em consumo × custo de consumo, do banco (metrics_valor_em_estoque_por_produto). */
  valor:             number
}

type ProductStock = {
  id:               string
  name:             string
  sku:              string | null
  barcode:          string | null
  category:         string | null
  categoryId:       string | null
  unit:             string
  costPrice:        number
  salePrice:        number | null
  /** O uso do produto (D-6): INSUMO, REVENDA ou AMBOS. */
  uso?:             string | null
  consumptionUnit:  string | null
  unitsPerPackage:  number | null
  /** O mínimo do cadastro do produto (D11 da 12ª): vale na unidade que ainda não tem linha. */
  minimoDoCadastro?: number | null
  totalStock:       number
  totalRendimento:  number | null  // soma de current_rendimento das unidades; null se produto sem consumptionUnit
  /** O valor do produto nas unidades da linha, do banco (saldo em consumo × custo de consumo). */
  valor:            number
  branches:         BranchStock[]
  /** Os lotes com saldo do produto nas unidades da tela. */
  lotes?:           LoteNaTela[]
  /** D1 do levantamento: o produto desativado com saldo continua na lista, marcado "Inativo". */
  isActive?:        boolean
  /** E15: as marcas e os fornecedores das entradas do produto (o filtro). */
  marcaIds?:        string[]
  fornecedorIds?:   string[]
}

/** `ativa: false` = a desativada com o que ficou (F72): aparece e se transfere DELA; não recebe. */
type Branch = { id: string; name: string; slug: string; ativa?: boolean }

const medidas = (p: ProductStock): MedidasDoProduto =>
  ({ unit: p.unit, consumption_unit: p.consumptionUnit, units_per_package: p.unitsPerPackage })
const saldoDe = (b: BranchStock) => ({ embalagens: b.currentStock, rendimento: b.currentRendimento, minimo: b.minStock })
const situacaoDe = (p: ProductStock, b: BranchStock) => situacaoDoEstoque(saldoDe(b), medidas(p))
const fmtBRLv = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

interface Props {
  products:          ProductStock[]
  branches:          Branch[]
  /** E1/E15: as três listas da rede — o cadastro do produto, a Entrada e os três filtros. */
  productCategories?: ItemDaLista[]
  marcas?:           ItemDaLista[]
  defaultBranchId?:  string
  /**
   * Unidade já selecionada ao abrir (`?unidade=` na URL).
   *
   * É o destino do "ver o estoque desta unidade" no dashboard da rede, que
   * antes mandava a pessoa para o portal da unidade.
   */
  unidadeInicial?:   string
  /**
   * Todas as unidades da rede — só para as operações que envolvem outra
   * unidade (transferir). `branches` continua sendo o recorte VISÍVEL: a unidade
   * não passa a ver o estoque das outras, só ganha para onde transferir.
   */
  unidadesDaRede?:   Branch[]
  /** O `?q=` da URL — a busca universal abre a tela já filtrada. */
  buscaInicial?:     string
  readOnly?:         boolean
  /** "Aplicado em" no lote (A40 da 7ª): quem tem as Clientes vê em quem o lote foi aplicado. */
  podeVerAplicacoes?: boolean
  /** A36 da 10ª: os pares `produto:unidade` com lote esgotado — só neles o "Ver lotes esgotados". */
  comLoteEsgotado?:  string[]
  /** A33 da 11ª: o lote da URL (`?lote=`, da ficha da paciente) — o "Aplicado em" dele abre sozinho. */
  loteInicial?:      { id: string; rotulo: string } | null
  /**
   * Quem cadastra e edita os produtos: o Estoque em Gerenciar, e só isso (E13;
   * a regra "Só a rede", C63, saiu).
   */
  podeEditarProduto?: boolean
  /**
   * As unidades do estoque inicial do produto novo: as ativas que a pessoa
   * alcança (E13 + EQ1d, `unidadesDoCadastro`). Sem isto, as da tela.
   */
  unidadesDoProduto?: Branch[]
  fornecedores?:     ItemDaLista[]
  /** Item 7 do escopo de 18/11: os motivos de perda da rede (a Perda escolhe deles). */
  motivosDePerda?:   ItemDaLista[]
}

type ViewMode  = 'consolidado' | 'por-unidade'
type StatusFilter = 'all' | 'ok' | 'baixo' | 'zero'

/** As cores de cada situação: zerado é perigo, no mínimo e abaixo são alerta. */
function coresDa(sit: SituacaoDoEstoque) {
  if (sit === 'SEM_ESTOQUE') return { bg: 'var(--danger-soft)', color: 'var(--danger)' }
  if (estoqueBaixo(sit))     return { bg: 'var(--warning-soft)', color: 'var(--warning)' }
  return { bg: 'var(--success-bg)', color: 'var(--success)' }
}

/** O selo da situação: "Abaixo do mínimo", "No mínimo" (igual não é abaixo — J-43), "OK", "Sem estoque". */
function StockBadge({ situacao }: { situacao: SituacaoDoEstoque }) {
  const { bg, color } = coresDa(situacao)
  const icon  = situacao === 'SEM_ESTOQUE'
    ? <PackageX   size={10} />
    : estoqueBaixo(situacao)
    ? <AlertTriangle size={10} />
    : <CheckCircle2  size={10} />

  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      fontSize: 'var(--text-xs-sz)', fontWeight: 800, padding: '3px 8px', borderRadius: 99,
      background: bg, color, whiteSpace: 'nowrap',
    }}>
      {icon}
      {ROTULO_DA_SITUACAO[situacao]}
    </span>
  )
}

/** O saldo na unidade de consumo e, embaixo, a equivalência exata em embalagens (J-43). */
function Saldo({ produto, quantidade, forte = true }: { produto: ProductStock; quantidade: { quantidade: number; unidade: string }; forte?: boolean }) {
  const emb = produto.consumptionUnit && produto.unitsPerPackage ? emEmbalagens(quantidade.quantidade, medidas(produto)) : null
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.2 }}>
      <span style={{ fontSize: forte ? 'var(--text-base-sz)' : 'var(--text-sm-sz)', fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--text)', whiteSpace: 'nowrap' }}>
        {formatarQuantidadeComUnidade(quantidade)}
      </span>
      {emb && (
        <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 600, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>
          {formatarQuantidadeComUnidade(emb)}
        </span>
      )}
    </span>
  )
}

function BranchPills({ branches, produto }: { branches: BranchStock[]; produto: ProductStock }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
      {branches.map(b => {
        const { bg, color } = coresDa(situacaoDe(produto, b))
        const saldo = formatarQuantidadeComUnidade(saldoParaMostrar(saldoDe(b), medidas(produto)))
        return (
          // O nome INTEIRO da unidade (D15, 2026-10-28): a primeira palavra dava
          // "Íris · 3" para o Centro e para o Kobrasol. Se não couber, o CSS
          // trunca com reticências e o title diz tudo.
          <span key={b.branchId} title={`${b.branchName} · ${saldo}`} style={{
            fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 8px', borderRadius: 99,
            background: bg, color, whiteSpace: 'nowrap',
            display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'bottom',
          }}>
            {b.branchName} · {saldo}
          </span>
        )
      })}
      {branches.length === 0 && (
        <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>Sem estoque registrado</span>
      )}
    </div>
  )
}

function IconButton({ onClick, title, children }: { onClick: (e: React.MouseEvent) => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={e => { e.stopPropagation(); onClick(e) }}
      title={title}
      style={{
        width: 28, height: 28, borderRadius: 7, cursor: 'pointer',
        border: '1px solid var(--border)', background: 'var(--bg-app)',
        color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: 'all 100ms',
      }}
    >
      {children}
    </button>
  )
}
/**
 * D1 do levantamento (princípios 3 e 2): o produto desativado com saldo segue
 * no valor em estoque — o frasco está lá —, e a linha diz "Inativo".
 */
function SeloInativo() {
  return (
    <span data-produto-inativo title="Produto desativado: sai do catálogo, e o saldo continua no estoque e no valor até acabar." style={{
      marginLeft: 8, fontSize: 'var(--text-overline)', fontWeight: 700, padding: '1px 7px', borderRadius: 99,
      background: 'var(--bg-app)', color: 'var(--text-muted)', border: '1px solid var(--border)', verticalAlign: 'middle',
    }}>
      Inativo
    </span>
  )
}

/**
 * A12 da 14ª (princípio 7): a entrada, a perda, o ajuste e o histórico moravam
 * atrás de uma engrenagem sem texto, e a dona procurava "Entrada" pela tela. O
 * botão diz o que abre; o `title` segue o nome da janela ("Gerenciar estoque").
 * A12 da 15ª: "Entrada e perda" escondia a Transferência — é "Movimentar"
 * (a entrada, a perda e a transferência).
 */
function EntradaEPerdaButton({ onClick }: { onClick: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" className="btn-secondary" title="Gerenciar estoque"
      onClick={e => { e.stopPropagation(); onClick(e) }}
      style={{ padding: '4px 10px', fontSize: 'var(--text-xs-sz)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <PackagePlus size={13} aria-hidden /> Movimentar
    </button>
  )
}
/**
 * D2 da 60ª (CLAUDE.md §11: quem tem o módulo em Ver vê tudo): o Histórico
 * morava só no "Movimentar", do Gerenciar. Quem só vê tem o botão dele.
 */
function HistoricoButton({ onClick }: { onClick: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" className="btn-secondary" title="Histórico do estoque"
      onClick={e => { e.stopPropagation(); onClick(e) }}
      style={{ padding: '4px 10px', fontSize: 'var(--text-xs-sz)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <History size={13} aria-hidden /> Histórico
    </button>
  )
}
function PencilButton({ onClick }: { onClick: (e: React.MouseEvent) => void }) {
  return <IconButton onClick={onClick} title="Editar produto"><Pencil size={12} /></IconButton>
}

export function AdminStockView({ products, branches, productCategories = [], marcas = [], defaultBranchId, unidadeInicial = '', unidadesDaRede, readOnly = false, buscaInicial = '', podeVerAplicacoes = false, comLoteEsgotado = [], loteInicial = null, podeEditarProduto = !readOnly, fornecedores = [], motivosDePerda = [], unidadesDoProduto }: Props) {
  const temLoteEsgotado = useMemo(() => new Set(comLoteEsgotado), [comLoteEsgotado])
  // O dia do "vencido" é o da unidade (F62b).
  const fuso = useFuso()
  const router = useRouter()
  // Chegar com uma unidade na URL só faz sentido junto com a visão por unidade:
  // no consolidado o saldo dela ficaria somado ao das outras.
  const [view,       setView]       = useState<ViewMode>(unidadeInicial ? 'por-unidade' : 'consolidado')
  const [search,     setSearch]     = useState(buscaInicial)
  // A busca universal pode trocar o `?q=` com a tela aberta.
  const [buscaVista, setBuscaVista] = useState(buscaInicial)
  if (buscaInicial !== buscaVista) {
    setBuscaVista(buscaInicial)
    setSearch(buscaInicial)
  }
  const [category,   setCategory]   = useState('')
  const [marca,      setMarca]      = useState('')
  const [fornecedor, setFornecedor] = useState('')
  const [branchId,   setBranchId]   = useState(unidadeInicial)
  const [status,     setStatus]     = useState<StatusFilter>('all')
  const [expanded,   setExpanded]   = useState<Set<string>>(new Set())
  const [sortDir,    setSortDir]    = useState<'asc' | 'desc'>('asc')
  const [managing,   setManaging]   = useState<ProductStock | null>(null)
  const [editing,    setEditing]    = useState<ProductStock | null>(null)
  // D2 da 60ª: quem só vê abre o Histórico do produto.
  const [vendoHistorico, setVendoHistorico] = useState<ProductStock | null>(null)
  const [scanning,   setScanning]   = useState(false)
  // C16: o produto que o leitor achou abre a MESMA Entrada do Gerenciar
  // (em embalagens, com fornecedor, nota e "Não gera despesa"); ao gravar,
  // o leitor volta para o próximo código.
  const [entradaDoLeitor, setEntradaDoLeitor] = useState<ProductStock | null>(null)
  const editModalRef = useRef<StockProductModalHandle>(null)
  // Lido uma vez (o lote vencido se marca em vermelho; Date.now não roda no render).
  const [agora] = useState(() => Date.now())
  // Rede de verdade só com mais de uma unidade na tela (J-44): no portal da
  // unidade, "TOTAL REDE" e "ESTOQUE POR UNIDADE" eram a mesma unidade.
  const variasUnidades = branches.length > 1

  useEffect(() => {
    if (editing) editModalRef.current?.open()
  }, [editing])

  function toggleExpand(id: string) {
    setExpanded(prev => {
      const s = new Set(prev)
      if (s.has(id)) s.delete(id)
      else s.add(id)
      return s
    })
  }

  // D6 da 51ª: recortada numa unidade, a lista mostra os produtos que o cartão
  // "Sem estoque" conta — também o que nunca entrou nela (linhasNaUnidade).
  const unidadeDoFiltro = branchId ? branches.find(b => b.id === branchId) ?? null : null
  const filtered = useMemo(() => {
    return products
      .filter(p => {
        // Sem acento e também pelo código de barras: é o que a busca universal acha.
        if (!contemSemAcento([p.name, p.sku, p.barcode], search)) return false
        // E15: os três filtros. Marca e fornecedor: o produto que teve alguma entrada deles.
        if (category && p.categoryId !== category) return false
        if (marca && !(p.marcaIds ?? []).includes(marca)) return false
        if (fornecedor && !(p.fornecedorIds ?? []).includes(fornecedor)) return false

        // filtro por unidade (só relevante na view por-unidade, mas aplica em ambas)
        if (unidadeDoFiltro && linhasNaUnidade(p, unidadeDoFiltro).length === 0) return false

        // filtro por status (baseado em qualquer unidade)
        if (status !== 'all') {
          // Sem linha de saldo em unidade nenhuma é "Sem estoque", como o cartão conta (D10 da 6ª).
          // A1 da 54ª: as mesmas linhas do selo da linha (linhasDaLista).
          const situacoes: SituacaoDoEstoque[] = situacoesDaLista(linhasDaLista(p, unidadeDoFiltro), b => situacaoDe(p, b))
          // ES-20 (Conferência 2, 11/12): "Sem estoque" é o produto sem saldo
          // positivo NO RECORTE — nenhuma das unidades dele com saldo, a conta do
          // cartão (`semEstoqueNoRecorte`). Era "alguma unidade sem saldo": em
          // "Todas as unidades", o produto com saldo em outra unidade entrava
          // na lista e o cartão dizia 0.
          if (status === 'zero'  && !situacoes.every(s => s === 'SEM_ESTOQUE')) return false
          if (status === 'baixo' && !situacoes.some(estoqueBaixo))       return false
          if (status === 'ok'    && !situacoes.includes('OK'))          return false
        }

        return true
      })
      .sort((a, b) => {
        const cmp = a.name.localeCompare(b.name, 'pt-BR')
        return sortDir === 'asc' ? cmp : -cmp
      })
  }, [products, search, category, marca, fornecedor, unidadeDoFiltro, status, sortDir])

  // Para "por unidade": expande em linhas produto × unidade
  const rowsByUnit = useMemo(() => {
    const rows: (ProductStock & { branch: BranchStock })[] = []
    for (const p of filtered) {
      const bList = unidadeDoFiltro ? linhasNaUnidade(p, unidadeDoFiltro) : p.branches
      for (const b of bList) rows.push({ ...p, branch: b })
    }
    return rows
  }, [filtered, unidadeDoFiltro])

  const thStyle: React.CSSProperties = {
    fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)',
    letterSpacing: '0.05em', padding: '10px 16px', textAlign: 'left',
    background: 'var(--bg-app)', borderBottom: '1px solid var(--border)',
    whiteSpace: 'nowrap',
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {podeVerAplicacoes && loteInicial && (
        <BotaoAplicadoEm loteId={loteInicial.id} rotulo={loteInicial.rotulo} abrirAoMontar semBotao />
      )}

      {/* Filtros */}
      <div className="filtros-bar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>

        {/* Consolidado / Por unidade — duas opções fixas que trocam a visão:
            segmento. Era o SegSelect reimplementado à mão, com raio e altura
            próprios. */}
        {variasUnidades && (
        <SegSelect
          ariaLabel="Como ver o estoque"
          value={view}
          onSelect={v => setView(v as ViewMode)}
          options={[
            { key: 'consolidado', label: 'Consolidado' },
            { key: 'por-unidade', label: 'Por unidade' },
          ]}
        />
        )}

        {/* Busca */}
        <div className="filtro-largo" style={{
          display: 'flex', alignItems: 'center', gap: 8,
          border: '1px solid var(--border)', borderRadius: 10,
          background: 'var(--surface)', padding: '0 12px', flex: 1, minWidth: 200,
        }}>
          <Search size={14} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar produto ou SKU…"
            style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: 'var(--text-base-sz)', color: 'var(--text)', width: '100%' }}
          />
          {search && (
            <button type="button" onClick={() => setSearch('')}
              style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-faint)', display: 'flex' }}>
              <X size={13} />
            </button>
          )}
        </div>

        {/* E15 (o Heitor: "Garanta que existam os 3 filtros: categorias, marca, fornecedores"). */}
        <select className="filtro-select" aria-label="Filtrar por categoria" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">Todas as categorias</option>
          {productCategories.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select className="filtro-select" aria-label="Filtrar por marca" value={marca} onChange={e => setMarca(e.target.value)}>
          <option value="">Todas as marcas</option>
          {marcas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
        <select className="filtro-select" aria-label="Filtrar por fornecedor" value={fornecedor} onChange={e => setFornecedor(e.target.value)}>
          <option value="">Todos os fornecedores</option>
          {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>

        {/* Unidade */}
        {branches.length > 1 && (
          <select className="filtro-select" value={branchId} onChange={e => setBranchId(e.target.value)}>
            <option value="">Todas as unidades</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}

        {/* Status */}
        <select className="filtro-select" value={status} onChange={e => setStatus(e.target.value as StatusFilter)}>
          <option value="all">Todos os status</option>
          <option value="ok">OK</option>
          <option value="baixo">No mínimo ou abaixo</option>
          <option value="zero">Sem estoque</option>
        </select>

        {/* Ordenação */}
        <button
          type="button" className="filtro-toggle"
          onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
        >
          {sortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          A–Z
        </button>

        <span style={{ marginLeft: 'auto', fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', fontWeight: 600 }}>
          {view === 'consolidado' ? filtered.length : rowsByUnit.length} resultado{(view === 'consolidado' ? filtered.length : rowsByUnit.length) !== 1 ? 's' : ''}
        </span>

        {/* Botão scanner */}
        {!readOnly && (
          <button
            type="button"
            onClick={() => setScanning(true)}
            className="btn-secondary"
            style={{ gap: 6, flexShrink: 0 }}
          >
            <Barcode size={14} /> Escanear entrada
          </button>
        )}
      </div>

      {/* Tabela */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {products.length === 0 ? (
          // A2 da 6ª simulação: a clínica nova lia "ajuste os filtros" sem filtro nenhum.
          <div data-estoque-vazio style={{ textAlign: 'center', padding: '60px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <PackageX size={36} style={{ color: 'var(--text-faint)', marginBottom: 8 }} />
            <p style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontWeight: 700, fontSize: 'var(--text-base-sz)' }}>
              <span>Nenhum produto cadastrado</span>
              <Dica rotulo="Por onde começar">
                Cadastre os insumos antes dos procedimentos que os usam — e os produtos que a rede vende.
              </Dica>
            </p>
            {podeEditarProduto && (
              <div style={{ marginTop: 10 }}>
                <StockProductModal
                  marcas={marcas}
                  fornecedores={fornecedores}
                  categories={productCategories}
                  // As unidades dela, com a da tela escolhida (E13 + EQ1d; D8 da 9ª); na rede, a escolha.
                  branches={(unidadesDoProduto ?? (defaultBranchId ? branches.filter(x => x.id === defaultBranchId) : branches)).filter(x => x.ativa !== false)}
                  unidadeAtual={defaultBranchId}
                  trigger={
                    <button type="button" className="btn-primary" data-tour="stock-novo">
                      <Plus size={15} /> Novo produto
                    </button>
                  }
                />
              </div>
            )}
          </div>
        ) : (view === 'consolidado' ? filtered.length : rowsByUnit.length) === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <PackageX size={36} style={{ color: 'var(--text-faint)', margin: '0 auto 12px' }} />
            <p style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: 'var(--text-base-sz)' }}>Nenhum produto encontrado</p>
            <p style={{ color: 'var(--text-faint)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>Ajuste os filtros.</p>
          </div>
        ) : view === 'consolidado' ? (
          /* -- VISTA CONSOLIDADA ------------------ */
          <div style={{ overflowX: 'auto' }}>
            {/* Sete a nove colunas nao cabem em 390px: no celular cada produto
                vira um bloco de rotulo e valor. */}
            <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={thStyle}>PRODUTO</th>
                  <th style={thStyle}>CATEGORIA</th>
                  {/* "TOTAL REDE" só quando há rede para somar (J-44): no portal
                      da unidade a coluna somava só a unidade. */}
                  <th style={thStyle}>{variasUnidades ? 'TOTAL REDE' : 'ESTOQUE'}</th>
                  {variasUnidades && <th style={thStyle}>ESTOQUE POR UNIDADE</th>}
                  <th style={{ ...thStyle, textAlign: 'right' }}>VALOR EM ESTOQUE</th>
                  <th style={{ ...thStyle, width: readOnly ? 120 : 170 }} />
                  <th style={{ ...thStyle, width: 36 }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((p, i) => {
                  const isExpanded = expanded.has(p.id)
                  // A1 da 54ª (ES-20): o selo conta as linhas que o filtro conta — recortada numa
                  // unidade, as dela, com a do produto que nunca entrou ali.
                  const situacoes   = situacoesDaLista(linhasDaLista(p, unidadeDoFiltro), b => situacaoDe(p, b))
                  // O detalhe: as mesmas linhas; na tela de uma unidade só, a dela (também a que ainda não existe).
                  const linhasDoDetalhe = linhasDaLista(p, unidadeDoFiltro ?? (variasUnidades ? null : branches[0] ?? null))
                  // Uma unidade na conta (o recorte, ou o produto sem linha): o selo não leva número.
                  const umaNaConta  = !variasUnidades || !!unidadeDoFiltro || p.branches.length === 0
                  const totalAbaixo = situacoes.filter(s => s === 'ABAIXO').length
                  const totalNoMin  = situacoes.filter(s => s === 'NO_MINIMO').length
                  const totalZero   = situacoes.filter(s => s === 'SEM_ESTOQUE').length
                  // O total na unidade de consumo (o rendimento), não em embalagens arredondadas (J-43).
                  const total = p.consumptionUnit && p.totalRendimento != null
                    ? { quantidade: p.totalRendimento, unidade: p.consumptionUnit }
                    : { quantidade: p.totalStock, unidade: p.unit }

                  return (
                    <Fragment key={p.id}>
                      <tr
                        style={{
                          borderBottom: isExpanded ? 'none' : (i < filtered.length - 1 ? '1px solid var(--hairline)' : 'none'),
                          background: i % 2 === 0 ? 'var(--surface)' : 'transparent',
                          cursor: linhasDoDetalhe.length > 0 ? 'pointer' : 'default',
                        }}
                        onClick={() => linhasDoDetalhe.length > 0 && toggleExpand(p.id)}
                      >
                        <td data-label="" style={{ padding: '13px 16px' }}>
                          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
                            {p.name}
                            {p.isActive === false && <SeloInativo />}
                          </p>
                          <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 1 }}>
                            {[p.sku, rotuloDoUso(p.uso)].filter(Boolean).join(' · ')}
                          </p>
                        </td>
                        <td data-label="Categoria" data-par style={{ padding: '13px 16px' }}>
                          <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text-muted)' }}>
                            {p.category ?? '—'}
                          </span>
                        </td>
                        <td data-label={variasUnidades ? 'Total rede' : 'Estoque'} data-par style={{ padding: '13px 16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <Saldo produto={p} quantidade={total} />
                            {totalZero > 0 && (
                              <span style={{
                                fontSize: 'var(--text-overline)', fontWeight: 700, padding: '1px 6px', borderRadius: 99,
                                background: 'var(--danger-soft)', color: 'var(--danger)',
                              }}>
                                {umaNaConta ? 'Sem estoque' : `${totalZero} sem estoque`}
                              </span>
                            )}
                            {totalZero === 0 && totalAbaixo > 0 && (
                              <span style={{
                                fontSize: 'var(--text-overline)', fontWeight: 700, padding: '1px 6px', borderRadius: 99,
                                background: 'var(--warning-soft)', color: 'var(--warning)',
                              }}>
                                {umaNaConta ? 'Abaixo do mín.' : `${totalAbaixo} abaixo do mín.`}
                              </span>
                            )}
                            {totalZero === 0 && totalAbaixo === 0 && totalNoMin > 0 && (
                              <span style={{
                                fontSize: 'var(--text-overline)', fontWeight: 700, padding: '1px 6px', borderRadius: 99,
                                background: 'var(--warning-soft)', color: 'var(--warning)',
                              }}>
                                {umaNaConta ? 'No mínimo' : `${totalNoMin} no mínimo`}
                              </span>
                            )}
                          </div>
                        </td>
                        {variasUnidades && (
                          <td data-label="Por unidade" style={{ padding: '13px 16px' }}>
                            <BranchPills branches={p.branches} produto={p} />
                          </td>
                        )}
                        {(
                          <td data-label="Valor" data-par style={{ padding: '13px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {/* C21: o valor do banco decide (o custo do lote, não o do cadastro). */}
                            {p.valor > 0 || p.costPrice > 0
                              ? (
                                <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--text)' }}>
                                  {p.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </span>
                              ) : (
                                <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>—</span>
                              )
                            }
                          </td>
                        )}
                        <td data-label="" style={{ padding: '13px 10px' }}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {readOnly ? <HistoricoButton onClick={() => setVendoHistorico(p)} /> : (
                              <>
                                {podeEditarProduto && <PencilButton onClick={() => setEditing(p)} />}
                                <EntradaEPerdaButton onClick={() => setManaging(p)} />
                              </>
                            )}
                          </div>
                        </td>
                        <td data-label="" style={{ padding: '13px 16px', textAlign: 'center' }}>
                          {linhasDoDetalhe.length > 0 && (
                            isExpanded
                              ? <ChevronUp   size={14} style={{ color: 'var(--text-faint)' }} />
                              : <ChevronDown size={14} style={{ color: 'var(--text-faint)' }} />
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr style={{ borderBottom: i < filtered.length - 1 ? '1px solid var(--hairline)' : 'none' }}>
                          <td data-label="" colSpan={(variasUnidades ? 4 : 3) + 1 + 1 + 1} style={{ padding: '0 16px 14px 40px', background: 'var(--bg-app)' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {linhasDoDetalhe.map(b => {
                                const lotes = (p.lotes ?? []).filter(l => l.unidadeId === b.branchId)
                                return (
                                <div key={b.branchId} style={{
                                  display: 'flex', flexDirection: 'column', gap: 6,
                                  padding: '8px 12px', borderRadius: 8,
                                  background: 'var(--surface)', border: '1px solid var(--hairline)',
                                }}>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>
                                      {b.branchName}
                                    </span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                                      <Saldo produto={p} quantidade={saldoParaMostrar(saldoDe(b), medidas(p))} forte={false} />
                                      {b.minStock > 0 && (
                                        <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
                                          mín. {rotuloDoMinimo(minimoParaMostrar(saldoDe(b), medidas(p)), minimoEhDoCadastro(b.minStock, p.minimoDoCadastro))}
                                        </span>
                                      )}
                                      <StockBadge situacao={situacaoDe(p, b)} />
                                    </div>
                                  </div>
                                  {/* Os lotes desta unidade (J-45): número, validade, o que sobra e o custo da embalagem. */}
                                  {lotes.length > 0 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, borderTop: '1px solid var(--hairline)', paddingTop: 6 }}>
                                      {lotes.map(l => {
                                        // A validade é um DIA (D1 da 7ª): no dia ainda vale.
                                        const vencido = loteVencido(l.validade, new Date(agora), fuso)
                                        return (
                                          <p key={l.id} data-lotes-do-produto style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                            <strong style={{ color: 'var(--text)' }}>{l.numero ? `Lote ${l.numero}` : 'Lote sem número'}</strong>
                                            <span style={{ color: vencido ? 'var(--danger)' : undefined }}>
                                              {l.validade ? `${vencido ? 'venceu' : 'vence'} ${validadeNaTela(l.validade)}` : 'sem validade'}
                                            </span>
                                            {/* A2 da 54ª (ES-19): o consumo e a embalagem ("36 UI · 0,36 frasco"). */}
                                            <span data-saldo-do-lote>{[consumoDoLote(l.quantidade, medidas(p)), quantidadeComMedida(l.quantidade, p.unit, 2)].filter(Boolean).join(' · ')}</span>
                                            {podeVerAplicacoes && <BotaoAplicadoEm loteId={l.id} rotulo={`${p.name} · ${l.numero ? `lote ${l.numero}` : 'lote sem número'}`} />}
                                            <span>{l.custoPorEmbalagem != null ? `custo ${fmtBRLv(l.custoPorEmbalagem)}/${p.unit}${l.origemDoCusto === 'AJUSTE' ? ' (último custo)' : ''}` : 'custo —'}</span>
                                            {!readOnly && l.custoEditavel && (
                                              <CorrigirCustoDoLote loteId={l.id} rotulo={`${p.name} · ${l.numero ? `lote ${l.numero}` : 'lote sem número'}`}
                                                custoAtual={l.custoPorEmbalagem} embalagem={p.unit} />
                                            )}
                                            {(l.notaFiscal || l.marca || l.fornecedor) && (
                                              <span data-compra-do-lote>{[textoDaNotaFiscal(l.notaFiscal), l.marca, l.fornecedor].filter(Boolean).join(' · ')}</span>
                                            )}
                                          </p>
                                        )
                                      })}
                                    </div>
                                  )}
                                  {/* D15 da 9ª: o lote que acabou, com o "Aplicado em" (o recall). */}
                                  {/* A36 da 10ª: só onde há lote esgotado (não é um estado do produto). */}
                                  {temLoteEsgotado.has(`${p.id}:${b.branchId}`) && (
                                    <LotesEsgotados produtoId={p.id} unidadeId={b.branchId} produto={p.name} podeVerAplicacoes={podeVerAplicacoes} />
                                  )}
                                </div>
                                )
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* -- VISTA POR UNIDADE ------------------ */
          <div style={{ overflowX: 'auto' }}>
            {/* Sete a nove colunas nao cabem em 390px: no celular cada produto
                vira um bloco de rotulo e valor. */}
            <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={thStyle}>PRODUTO</th>
                  <th style={thStyle}>CATEGORIA</th>
                  <th style={thStyle}>UNIDADE</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>ESTOQUE</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>MÍNIMO</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>VALOR</th>
                  <th style={thStyle}>STATUS</th>
                  <th style={{ ...thStyle, width: readOnly ? 120 : 170 }} />
                </tr>
              </thead>
              <tbody>
                {rowsByUnit.map((row, i) => {
                  const situacao = situacaoDe(row, row.branch)

                  return (
                    <tr key={`${row.id}-${row.branch.branchId}`} style={{
                      borderBottom: i < rowsByUnit.length - 1 ? '1px solid var(--hairline)' : 'none',
                      background: i % 2 === 0 ? 'var(--surface)' : 'transparent',
                    }}>
                      <td data-label="" style={{ padding: '12px 16px' }}>
                        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
                          {row.name}
                          {row.isActive === false && <SeloInativo />}
                        </p>
                        {row.sku && <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 1 }}>{row.sku}</p>}
                      </td>
                      <td data-label="Categoria" data-par style={{ padding: '12px 16px' }}>
                        <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{row.category ?? '—'}</span>
                      </td>
                      <td data-label="Unidade" data-par style={{ padding: '12px 16px' }}>
                        <span style={{
                          fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '3px 9px', borderRadius: 99,
                          background: 'var(--bg-app)', color: 'var(--text-muted)',
                          border: '1px solid var(--border)',
                        }}>
                          {row.branch.branchName}
                        </span>
                      </td>
                      <td data-label="Estoque" data-par style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <Saldo produto={row} quantidade={saldoParaMostrar(saldoDe(row.branch), medidas(row))} />
                      </td>
                      <td data-label="Mínimo" data-par style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>
                          {row.branch.minStock > 0 ? rotuloDoMinimo(minimoParaMostrar(saldoDe(row.branch), medidas(row)), minimoEhDoCadastro(row.branch.minStock, row.minimoDoCadastro)) : '—'}
                        </span>
                      </td>
                      {(
                        <td data-label="Valor" data-par style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {row.branch.valor > 0 || row.costPrice > 0
                            ? (
                              <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--text)' }}>
                                {row.branch.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                              </span>
                            ) : (
                              <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>—</span>
                            )
                          }
                        </td>
                      )}
                      <td data-label="Status" data-par style={{ padding: '12px 16px' }}>
                        <StockBadge situacao={situacao} />
                      </td>
                      <td data-label="" style={{ padding: '12px 10px' }}>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {readOnly ? <HistoricoButton onClick={() => setVendoHistorico(row)} /> : (
                            <>
                              {podeEditarProduto && <PencilButton onClick={() => setEditing(row)} />}
                              <EntradaEPerdaButton onClick={() => setManaging(row)} />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {managing && (
        <AdminStockManageModal
          // A1 da 69ª: o produto da lista recarregada (o desfazer no Histórico
          // recarrega a página), não o do clique que abriu o modal.
          product={produtoAoVivo(products, managing)!}
          allBranches={unidadesDaRede && unidadesDaRede.length > 0 ? unidadesDaRede : branches}
          defaultBranchId={defaultBranchId}
          origemSugerida={branchId || undefined}
          marcas={marcas}
          fornecedores={fornecedores}
          motivosDePerda={motivosDePerda}
          onClose={() => setManaging(null)}
          onSuccess={() => { setManaging(null); router.refresh() }}
        />
      )}

      {vendoHistorico && (
        <AdminStockManageModal
          product={vendoHistorico}
          allBranches={branches}
          defaultBranchId={defaultBranchId}
          somenteHistorico
          onClose={() => setVendoHistorico(null)}
          onSuccess={() => setVendoHistorico(null)}
        />
      )}

      {entradaDoLeitor && (
        <AdminStockManageModal
          product={entradaDoLeitor}
          allBranches={branches}
          defaultBranchId={defaultBranchId}
          origemSugerida={branchId || undefined}
          marcas={marcas}
          fornecedores={fornecedores}
          somenteEntrada
          onClose={() => setEntradaDoLeitor(null)}
          onSuccess={() => { setEntradaDoLeitor(null); router.refresh(); setScanning(true) }}
        />
      )}

      {editing && (
        <StockProductModal
          ref={editModalRef}
          product={{
            id:                editing.id,
            name:              editing.name,
            sku:               editing.sku,
            barcode:           editing.barcode,
            category:          editing.category,
            category_id:       editing.categoryId,
            unit:              editing.unit,
            cost_price:        editing.costPrice,
            sale_price:        editing.salePrice,
            uso:               editing.uso ?? null,
            consumption_unit:  editing.consumptionUnit,
            units_per_package: editing.unitsPerPackage,
            // C17: o mínimo do cadastro — era null, o campo mostrava 0 e salvar gravava 0.
            min_stock:         editing.minimoDoCadastro ?? null,
          } satisfies StockProduct}
          categories={productCategories}
          onSuccess={() => { setEditing(null); router.refresh() }}
        />
      )}

      {scanning && (
        <BarcodeEntryModal
          onClose={() => setScanning(false)}
          onAchou={id => {
            const achado = products.find(x => x.id === id)
            if (!achado) return false
            setScanning(false)
            setEntradaDoLeitor(achado)
            return true
          }}
        />
      )}
    </div>
  )
}
