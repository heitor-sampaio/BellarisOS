import { normalizeFormSchema, type AnamnesisRow } from '@/lib/anamnesis'

/**
 * A ficha de atendimento do REGISTRO (D5 e D6 da 47ª; PT-01, PT-11, princípio
 * 3). O registro guarda em `medical_record_entries.form_data.ficha` o retrato
 * da ficha de quando foi preenchida — as perguntas e as respostas (o formato de
 * `salvarFichaDoProcedimento` e de `fichaParaConcluir`). Toda tela que lê o
 * registro lê o retrato, como o Prontuário (`buildRecordForms`): a ficha do
 * procedimento pode ter mudado depois (campo que saiu, renomeado, novo) ou
 * ter sido trocada.
 */
export interface RetratoDaFicha {
  formId:  string | null
  name:    string
  rows:    AnamnesisRow[]
  answers: Record<string, unknown>
}

/** O retrato gravado (`form_data.ficha`), ou nulo sem ficha ou sem perguntas. */
export function retratoDaFicha(formData: unknown): RetratoDaFicha | null {
  const blob = (formData as { ficha?: unknown } | null | undefined)?.ficha as
    { formId?: unknown; name?: unknown; rows?: unknown; answers?: unknown } | null | undefined
  if (!blob || typeof blob !== 'object') return null
  const rows = normalizeFormSchema({ rows: blob.rows }).rows
  if (rows.length === 0) return null
  const answers = blob.answers && typeof blob.answers === 'object' && !Array.isArray(blob.answers)
    ? blob.answers as Record<string, unknown> : {}
  return {
    formId:  typeof blob.formId === 'string' ? blob.formId : null,
    name:    typeof blob.name === 'string' && blob.name ? blob.name : 'Ficha',
    rows,
    answers,
  }
}

/**
 * A ficha que a tela do atendimento desenha. Encerrado (concluído, cancelado,
 * falta) e com o retrato gravado: o retrato. Senão, a ficha de hoje do
 * procedimento, com as respostas já salvas — é ela que se preenche.
 */
export function fichaDaTelaDoAtendimento({ encerrado, formData, fichaAtual }: {
  encerrado:  boolean
  formData:   unknown
  fichaAtual: { name: string; schema: unknown } | null
}): { ficha: { name: string; rows: AnamnesisRow[] } | null; respostas: Record<string, unknown> } {
  const retrato = encerrado ? retratoDaFicha(formData) : null
  if (retrato) return { ficha: { name: retrato.name, rows: retrato.rows }, respostas: retrato.answers }
  if (!fichaAtual) return { ficha: null, respostas: {} }
  const salvas = (formData as { ficha?: { answers?: unknown } } | null | undefined)?.ficha?.answers
  return {
    ficha:     { name: fichaAtual.name, rows: normalizeFormSchema(fichaAtual.schema).rows },
    respostas: salvas && typeof salvas === 'object' && !Array.isArray(salvas) ? salvas as Record<string, unknown> : {},
  }
}

/**
 * A ficha sobre a qual a correção do CONCLUÍDO grava (D6): o retrato gravado,
 * com as perguntas dele — corrigir a resposta não troca as perguntas do dia
 * pelas de hoje. Sem retrato, a ficha do procedimento.
 */
export interface FichaBase { formId: string | null; name: string; rows: AnamnesisRow[] }

export function fichaParaCorrigir({ formData, atual }: {
  formData: unknown
  atual:    FichaBase | null
}): FichaBase | null {
  const retrato = retratoDaFicha(formData)
  if (retrato) return { formId: retrato.formId, name: retrato.name, rows: retrato.rows }
  return atual
}
