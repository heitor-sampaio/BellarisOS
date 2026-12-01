// Tipos e helpers do construtor de fichas de anamnese.
// Módulo neutro (sem 'use server'/'use client') — importável por actions e componentes.

export type AnamnesisFieldType =
  | 'text' | 'textarea' | 'number' | 'date'
  | 'select' | 'radio' | 'checkbox' | 'section' | 'photo'
  | 'injectable_map'

// ─── Planejador de injetáveis ────────────────────────────────────────────────
// Primeiro campo com valor ESTRUTURADO: todos os outros são string ou string[].
// O que foi aplicado, onde e quanto, não cabia em texto livre — e era assim que
// dose de toxina era registrada até aqui.

/**
 * As ilustrações disponíveis.
 *
 * Duas escolhas cruzadas — corpo × sexo —, guardadas numa chave só porque é ela
 * que aponta para a imagem. `'front'` é o valor legado de quando só existia o
 * rosto feminino; `normalizeInjectableView` o traduz.
 */
export const INJECTABLE_VIEWS = ['rosto_f', 'rosto_m', 'corpo_f', 'corpo_m'] as const
export type InjectableView = typeof INJECTABLE_VIEWS[number]

export function normalizeInjectableView(v: string | null | undefined): InjectableView {
  if (v && (INJECTABLE_VIEWS as readonly string[]).includes(v)) return v as InjectableView
  return 'rosto_f'
}

export interface InjectablePoint {
  id:      string
  /** 0..1 relativo à imagem — ponto em pixel sairia do lugar ao redimensionar. */
  x:       number
  y:       number
  product: string
  /** Dose planejada. */
  dose:    number
  /**
   * A medida da dose: a do PRODUTO do estoque (o Heitor, 27/11: "O consumo é
   * sempre na unidade cadastrada no produto, seja no mapa, seja no
   * atendimento, seja no consumo do estoque."; `lib/injetaveis/medida-do-ponto.ts`).
   * O ponto gravado antes guarda a medida que escolheu na época.
   */
  unit:    string
  /** Dose confirmada na aplicação; `null` enquanto for só plano. */
  applied: number | null
  note?:   string
  /** O nome da região, opcional (J-38, 2026-10-30): "glabela", "frontal". */
  regiao?: string
  /**
   * Ilustração em que o ponto foi marcado. Ausente nos pontos anteriores a
   * 2026-09-18, que são todos do rosto feminino — é o que
   * `pointsOfView` assume.
   */
  view?:   InjectableView
}

export interface InjectableMapValue {
  /** A ilustração aberta. Os pontos de outras vistas continuam guardados. */
  view:         InjectableView | 'front'
  points:       InjectablePoint[]
  confirmedAt?: string | null
  /**
   * O planejamento da cliente usado no campo da ficha do procedimento
   * (2026-10-29). Com ele, `points` é o RETRATO do planejamento de quando a
   * ficha foi salva ou o atendimento finalizado (`retratoEm`) — feito no
   * servidor (`lib/atendimento/retrato-dos-injetaveis.ts`). Sem ele, é o mapa
   * solto das fichas de antes, só para ler.
   */
  planejamento?: { id: string; nome: string } | null
  retratoEm?:    string | null
}

/** O planejamento que a resposta do campo usa, se usa. */
export function planejamentoDoValor(v: unknown): { id: string; nome: string } | null {
  const p = (v && typeof v === 'object') ? (v as { planejamento?: unknown }).planejamento : null
  if (!p || typeof p !== 'object') return null
  const { id, nome } = p as { id?: unknown; nome?: unknown }
  return typeof id === 'string' && id ? { id, nome: typeof nome === 'string' ? nome : '' } : null
}

export function emptyInjectableMap(): InjectableMapValue {
  return { view: 'rosto_f', points: [], confirmedAt: null }
}

/**
 * Os pontos de uma ilustração.
 *
 * Um planejamento pode ter rosto e corpo ao mesmo tempo: trocar a vista mostra
 * os pontos dela e guarda os outros, em vez de apagá-los.
 */
export function pointsOfView(
  value: InjectableMapValue,
  view: InjectableView,
): InjectablePoint[] {
  return value.points.filter(p => normalizeInjectableView(p.view) === view)
}

export function isInjectableMap(v: unknown): v is InjectableMapValue {
  return !!v && typeof v === 'object' && Array.isArray((v as InjectableMapValue).points)
}

/** Soma as doses por produto + unidade — o número que se confere antes de aplicar. */
export function injectableTotals(
  value: InjectableMapValue,
): { product: string; unit: string; planned: number; applied: number }[] {
  const acc = new Map<string, { product: string; unit: string; planned: number; applied: number }>()
  for (const p of value.points) {
    const product = p.product.trim() || 'Sem produto'
    const key = `${product}|${p.unit}`
    const cur = acc.get(key) ?? { product, unit: p.unit, planned: 0, applied: 0 }
    cur.planned += Number(p.dose) || 0
    cur.applied += Number(p.applied) || 0
    acc.set(key, cur)
  }
  return [...acc.values()]
}

export interface AnamnesisField {
  id:           string
  type:         AnamnesisFieldType
  label:        string
  required?:    boolean
  options?:     string[]        // select / radio / checkbox
  placeholder?: string
  help?:        string
  /**
   * O campo só APARECE com uma resposta de outro (atend-15, 2026-11-02): o
   * "Quais alergias?" só com "Tem alguma alergia? Sim". Escondido, não barra
   * (a obrigatória vale só visível) e a resposta dele não se grava.
   */
  mostrarSe?:   CondicaoDoCampo
}

export interface CondicaoDoCampo { campo: string; valor: string }

/** Uma linha do formulário — os campos dentro dela viram colunas automáticas. */
export interface AnamnesisRow {
  id:     string
  fields: AnamnesisField[]      // 1..MAX_COLS
}

export interface AnamnesisFormSchema {
  rows: AnamnesisRow[]
}

/** Máximo de colunas (campos) por linha. */
export const MAX_COLS = 4

export const FIELD_TYPES: { value: AnamnesisFieldType; label: string; hasOptions?: boolean; isInput: boolean }[] = [
  { value: 'text',     label: 'Texto curto',      isInput: true },
  { value: 'textarea', label: 'Texto longo',      isInput: true },
  { value: 'number',   label: 'Número',           isInput: true },
  { value: 'date',     label: 'Data',             isInput: true },
  { value: 'select',   label: 'Seleção (lista)',  isInput: true, hasOptions: true },
  { value: 'radio',    label: 'Escolha única',    isInput: true, hasOptions: true },
  { value: 'checkbox', label: 'Múltipla escolha', isInput: true, hasOptions: true },
  { value: 'photo',    label: 'Foto',             isInput: true },
  // Sem opções: o mapa oferece sempre os produtos do estoque, e a ficha não pede
  // lista (o Heitor, 27/11: "O mapa usa sempre o estoque, e a ficha não pede
  // mais a lista (a proposta)"). A lista gravada nas fichas de antes é ignorada
  // (`normField` só copia `options` dos tipos com opções).
  { value: 'injectable_map', label: 'Planejador de injetáveis', isInput: true },
  { value: 'section',  label: 'Título / seção',   isInput: false },
]

/** Campos que ocupam a linha inteira: espremidos em coluna ficam inutilizáveis. */
const FULL_WIDTH_TYPES: AnamnesisFieldType[] = ['section', 'injectable_map']

export const FIELD_TYPE_LABEL: Record<AnamnesisFieldType, string> =
  Object.fromEntries(FIELD_TYPES.map(t => [t.value, t.label])) as Record<AnamnesisFieldType, string>

/**
 * Tipos que têm lista de opções. DERIVADO de `FIELD_TYPES.hasOptions` — antes
 * era uma lista paralela escrita à mão, e `hasOptions` não era lido por
 * ninguém. Quem marcasse `hasOptions` num tipo novo e não editasse esta linha
 * veria as opções serem descartadas por `normField` sem nenhum erro.
 */
export const OPTION_TYPES: AnamnesisFieldType[] =
  FIELD_TYPES.filter(t => t.hasOptions).map(t => t.value)
const VALID_TYPES = new Set<AnamnesisFieldType>(FIELD_TYPES.map(t => t.value))

/** A recusa do campo de opções sem nenhuma — a mesma na tela e no servidor. */
export function faltaDeOpcoes(f: { label: string }): string {
  return `O campo "${f.label}" precisa de ao menos uma opção.`
}

export function newId(): string {
  try { return crypto.randomUUID() } catch { return `f_${Math.random().toString(36).slice(2)}` }
}

function normField(f: unknown): AnamnesisField | null {
  if (!f || typeof f !== 'object') return null
  const raw = f as Partial<AnamnesisField>
  const type = raw.type as AnamnesisFieldType
  if (!VALID_TYPES.has(type)) return null
  const label = typeof raw.label === 'string' ? raw.label.trim() : ''
  if (!label) return null
  const field: AnamnesisField = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
    type, label,
  }
  if (raw.required && type !== 'section') field.required = true
  if (typeof raw.placeholder === 'string' && raw.placeholder.trim()) field.placeholder = raw.placeholder.trim()
  if (typeof raw.help === 'string' && raw.help.trim()) field.help = raw.help.trim()
  if (OPTION_TYPES.includes(type)) {
    field.options = Array.isArray(raw.options) ? raw.options.map(o => String(o).trim()).filter(Boolean) : []
  }
  const cond = raw.mostrarSe as Partial<CondicaoDoCampo> | undefined
  if (type !== 'section' && cond && typeof cond.campo === 'string' && cond.campo
      && typeof cond.valor === 'string' && cond.valor.trim()) {
    field.mostrarSe = { campo: cond.campo, valor: cond.valor.trim() }
  }
  return field
}

/**
 * Garante invariantes: seções isoladas em sua linha; no máximo MAX_COLS por linha.
 *
 * O id da linha é a chave do React no formulário (`key={row.id}`), e o
 * servidor normaliza a ficha a cada desenho da página: ele sai do que está
 * gravado, igual a cada chamada. Era aleatório, e toda atualização da árvore
 * remontava os campos; o planejador de injetáveis perdia o ponto ainda não
 * salvo (e2e atendimento-ficha-planejador-injetaveis:174, contra o build).
 * A linha inteira fica com o id dela; o pedaço que se separa leva o id do
 * primeiro campo dele.
 */
function sanitizeRows(rows: AnamnesisRow[]): AnamnesisRow[] {
  const out: AnamnesisRow[] = []
  const usados = new Set<string>()
  const idUnico = (base: string): string => {
    let id = base
    for (let n = 2; usados.has(id); n++) id = `${base}-${n}`
    usados.add(id)
    return id
  }
  for (const row of rows) {
    let primeiro = true
    const emLinha = (fields: AnamnesisField[]) => {
      out.push({ id: idUnico(primeiro ? row.id : `${row.id}-${fields[0]!.id}`), fields })
      primeiro = false
    }
    let bucket: AnamnesisField[] = []
    const flush = () => { if (bucket.length) { emLinha(bucket); bucket = [] } }
    for (const f of row.fields) {
      if (FULL_WIDTH_TYPES.includes(f.type)) { flush(); emLinha([f]); continue }
      bucket.push(f)
      if (bucket.length === MAX_COLS) flush()
    }
    flush()
  }
  return out
}

/** O id gravado da linha; sem ele, um que sai do primeiro campo (o mesmo a cada normalização). */
function idDaLinha(raw: unknown, fields: AnamnesisField[]): string {
  const id = (raw as { id?: unknown } | null)?.id
  return typeof id === 'string' && id ? id : `linha-${fields[0]!.id}`
}

/** Normaliza um schema do DB/builder — aceita o formato novo (rows) e o legado (fields). */
export function normalizeFormSchema(raw: unknown): AnamnesisFormSchema {
  const rawRows   = (raw as { rows?: unknown })?.rows
  const rawFields = (raw as { fields?: unknown })?.fields
  const rows: AnamnesisRow[] = []

  if (Array.isArray(rawRows)) {
    for (const r of rawRows) {
      const fs = (Array.isArray((r as { fields?: unknown })?.fields) ? (r as { fields: unknown[] }).fields : [])
        .map(normField).filter((x): x is AnamnesisField => x !== null)
      if (fs.length) rows.push({ id: idDaLinha(r, fs), fields: fs })
    }
  } else if (Array.isArray(rawFields)) {
    // Legado: lista plana de campos → uma linha por campo.
    for (const f of rawFields) {
      const nf = normField(f)
      if (nf) rows.push({ id: idDaLinha(null, [nf]), fields: [nf] })
    }
  }

  return { rows: sanitizeRows(rows) }
}

export function flattenFields(schema: AnamnesisFormSchema): AnamnesisField[] {
  return schema.rows.flatMap(r => r.fields)
}

/**
 * A resposta de um campo está VAZIA? A regra única da obrigatória — a tela
 * (`AnamnesisFormRenderer`) e o servidor (`lib/atendimento/obrigatorias.ts`)
 * usam esta. O planejador de injetáveis vale com o planejamento escolhido,
 * mesmo sem ponto (2026-10-29); sem este caso, o objeto viraria
 * "[object Object]", que não é texto em branco.
 */
export function campoVazio(v: unknown): boolean {
  if (v == null) return true
  if (Array.isArray(v)) return v.length === 0
  if (isInjectableMap(v)) return v.points.length === 0 && !planejamentoDoValor(v)
  if (typeof v === 'object') return true
  return String(v).trim() === ''
}

/**
 * A condição do campo que VALE: a que aponta para um campo que ainda está na
 * ficha (D9 da 47ª; FI-03). A que aponta para um campo que saiu não esconde
 * nada — e o construtor não a rotula. Nula sem condição.
 */
export function condicaoQueVale(f: AnamnesisField, campos: AnamnesisField[]): CondicaoDoCampo | null {
  const c = f.mostrarSe
  if (!c) return null
  return campos.some(x => x.id === c.campo && x.id !== f.id) ? c : null
}

/**
 * O campo está à vista com estas respostas? Sem condição, sempre; com
 * `mostrarSe`, só quando o campo de que depende tem aquele valor (na
 * múltipla escolha, entre as marcadas). A condição que aponta para um campo
 * que não existe mais na ficha não esconde nada — sumir com a pergunta seria
 * pior que mostrá-la.
 */
export function campoVisivel(f: AnamnesisField, respostas: Record<string, unknown>, campos: AnamnesisField[]): boolean {
  const c = condicaoQueVale(f, campos)
  if (!c) return true
  const v = respostas[c.campo]
  return Array.isArray(v) ? v.includes(c.valor) : typeof v === 'string' && v === c.valor
}

/**
 * A primeira pergunta OBRIGATÓRIA sem resposta, na ordem da ficha (ou nula).
 * `ignorar`: os tipos que quem preenche não consegue responder ali — a foto
 * e o planejador na ficha de saúde (a cliente responde pelo celular), o
 * planejador na rede sem o recurso de injetáveis (o campo fica só para ver).
 */
export function primeiraObrigatoriaVazia(
  rows: AnamnesisRow[], respostas: Record<string, unknown>, ignorar: AnamnesisFieldType[] = [],
): AnamnesisField | null {
  return obrigatoriasVazias(rows, respostas, ignorar)[0] ?? null
}

/**
 * TODAS as obrigatórias vazias, na ordem da ficha (A30 da 6ª simulação: a tela
 * apontava uma por vez, e quem finalizava descobria a próxima só no clique
 * seguinte). A mesma conta da primeira — é ela, sem parar na primeira.
 */
export function obrigatoriasVazias(
  rows: AnamnesisRow[], respostas: Record<string, unknown>, ignorar: AnamnesisFieldType[] = [],
): AnamnesisField[] {
  const campos = flattenFields({ rows })
  return campos.filter(f =>
    f.required && f.type !== 'section' && !ignorar.includes(f.type) && campoVisivel(f, respostas, campos)
    && campoVazio(respostas[f.id]))
}

/** Retorna mensagem de erro se o schema for inválido; null se ok. */
export function validateFormSchema(schema: AnamnesisFormSchema): string | null {
  const fields = flattenFields(schema)
  if (!fields.length) return 'Adicione ao menos um campo à ficha.'
  for (const f of fields) {
    if (!f.label.trim()) return 'Todos os campos precisam de um rótulo.'
    if (OPTION_TYPES.includes(f.type) && (!f.options || f.options.length < 1)) {
      return faltaDeOpcoes(f)
    }
  }
  return null
}

/**
 * O aviso acima do botão quando faltam obrigatórias (A12 da 18ª simulação;
 * princípio 3): cada campo vazio já diz `Preencha "…".` junto dele, e o aviso
 * de baixo repetia a mesma frase. Ele resume: quantos faltam e onde estão; com
 * mais de um, os nomes, para a ficha longa. Nulo sem nada faltando.
 */
export function resumoDasObrigatoriasVazias(rotulos: string[]): string | null {
  if (!rotulos.length) return null
  if (rotulos.length === 1) return 'Falta 1 campo obrigatório, marcado acima.'
  return `Faltam ${rotulos.length} campos obrigatórios, marcados acima: ${rotulos.map(r => `"${r}"`).join(', ')}.`
}
