import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D5 e D6 da 47ª (PT-01: "cada atendimento concluído tem um registro nele: a
 * evolução, a intercorrência e a ficha de atendimento" — recomendação do Claude
 * aprovada pelo Heitor, 13/11; PT-11; princípio 3).
 *
 * O Prontuário desenha o RETRATO gravado (`form_data.ficha`: as perguntas de
 * quando foi preenchida e as respostas). A tela do atendimento encerrado
 * desenhava a ficha de HOJE do procedimento com as respostas gravadas: o campo
 * que saiu sumia, o renomeado vinha com o nome novo, o campo novo aparecia
 * "Não informado". E o "Editar registro" da ficha trocada abria a de hoje,
 * vazia — e salvar regravava o registro com as perguntas de hoje.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const campo = (id: string, label: string) => ({ id, type: 'text' as const, label })
const linhas = (...cs: ReturnType<typeof campo>[]) => cs.map((c, i) => ({ id: `r${i}`, fields: [c] }))

// A ficha do dia: "Observações" e "Reação". Hoje: "Reação da pele" (renomeado) e "Fototipo" (novo); "Observações" saiu.
const DO_DIA = linhas(campo('obs', 'Observações'), campo('reacao', 'Reação'))
const DE_HOJE = { name: 'Limpeza v2', schema: { rows: linhas(campo('reacao', 'Reação da pele'), campo('fototipo', 'Fototipo')) } }
const FORM_DATA = { ficha: { formId: 'f1', name: 'Limpeza v1', rows: DO_DIA, answers: { obs: 'Pele oleosa', reacao: 'Leve' } } }

const rotulos = (rows: { fields: { label: string }[] }[]) => rows.flatMap(r => r.fields.map(f => f.label))

describe('o retrato gravado no registro', () => {
  it('lê form_data.ficha: as perguntas de quando foi preenchida e as respostas', async () => {
    const { retratoDaFicha } = await import('@/lib/atendimento/ficha-do-registro')
    const r = retratoDaFicha(FORM_DATA)
    expect(r?.name).toBe('Limpeza v1')
    expect(r?.formId).toBe('f1')
    expect(rotulos(r!.rows)).toEqual(['Observações', 'Reação'])
    expect(r?.answers).toEqual({ obs: 'Pele oleosa', reacao: 'Leve' })
  })
  it('sem a ficha gravada (ou sem perguntas), não há retrato', async () => {
    const { retratoDaFicha } = await import('@/lib/atendimento/ficha-do-registro')
    expect(retratoDaFicha(null)).toBeNull()
    expect(retratoDaFicha({})).toBeNull()
    expect(retratoDaFicha({ ficha: { name: 'X', rows: [], answers: { a: '1' } } })).toBeNull()
  })
})

describe('D5: a tela do atendimento encerrado desenha o retrato', () => {
  it('concluído com a ficha gravada: as perguntas do dia, com o nome do dia', async () => {
    const { fichaDaTelaDoAtendimento } = await import('@/lib/atendimento/ficha-do-registro')
    const t = fichaDaTelaDoAtendimento({ encerrado: true, formData: FORM_DATA, fichaAtual: DE_HOJE })
    expect(t.ficha?.name).toBe('Limpeza v1')
    // O campo que saiu continua; o renomeado tem o nome do dia; o novo não aparece.
    expect(rotulos(t.ficha!.rows)).toEqual(['Observações', 'Reação'])
    expect(t.respostas).toEqual({ obs: 'Pele oleosa', reacao: 'Leve' })
  })
  it('em andamento: a ficha de hoje do procedimento, com o que já foi salvo', async () => {
    const { fichaDaTelaDoAtendimento } = await import('@/lib/atendimento/ficha-do-registro')
    const t = fichaDaTelaDoAtendimento({ encerrado: false, formData: FORM_DATA, fichaAtual: DE_HOJE })
    expect(t.ficha?.name).toBe('Limpeza v2')
    expect(rotulos(t.ficha!.rows)).toEqual(['Reação da pele', 'Fototipo'])
    expect(t.respostas).toEqual({ obs: 'Pele oleosa', reacao: 'Leve' })
  })
  // R57 (o Heitor, 29/11: "Sem ficha nenhuma, como o Prontuário"): o
  // encerrado sem a ficha gravada não mostra a ficha de hoje do procedimento —
  // a ficha nova vale dos próximos atendimentos em diante.
  it('encerrado sem a ficha gravada: nenhuma ficha, como o Prontuário', async () => {
    const { fichaDaTelaDoAtendimento } = await import('@/lib/atendimento/ficha-do-registro')
    expect(fichaDaTelaDoAtendimento({ encerrado: true, formData: null, fichaAtual: DE_HOJE })).toEqual({ ficha: null, respostas: {} })
    expect(fichaDaTelaDoAtendimento({ encerrado: true, formData: { notes: 'x' }, fichaAtual: DE_HOJE })).toEqual({ ficha: null, respostas: {} })
  })
  it('sem ficha nenhuma, nada', async () => {
    const { fichaDaTelaDoAtendimento } = await import('@/lib/atendimento/ficha-do-registro')
    expect(fichaDaTelaDoAtendimento({ encerrado: false, formData: null, fichaAtual: null })).toEqual({ ficha: null, respostas: {} })
  })
  it('a página do atendimento usa a conta (e não monta a ficha de hoje à mão)', () => {
    const p = fonte('app/_shared/sessao-de-atendimento.tsx')
    expect(p).toContain('fichaDaTelaDoAtendimento(')
    expect(p).not.toMatch(/ficha = \{ name: formRow\.name as string, rows: normalizeFormSchema\(formRow\.schema\)\.rows \}/)
  })
})

describe('D6: corrigir o concluído grava sobre o retrato', () => {
  it('a ficha que se corrige no concluído é a gravada; sem ela, a do procedimento', async () => {
    const { fichaParaCorrigir } = await import('@/lib/atendimento/ficha-do-registro')
    const atual = { formId: 'f2', name: 'Limpeza v2', rows: linhas(campo('reacao', 'Reação da pele')) }
    const gravada = fichaParaCorrigir({ formData: FORM_DATA, atual })
    expect(gravada?.formId).toBe('f1')
    expect(rotulos(gravada!.rows)).toEqual(['Observações', 'Reação'])
    expect(fichaParaCorrigir({ formData: null, atual })?.formId).toBe('f2')
    expect(fichaParaCorrigir({ formData: null, atual: null })).toBeNull()
  })
  it('o salvar da ficha, no concluído, parte do retrato gravado', () => {
    const a = fonte('actions/anamnesis.ts')
    const salvar = a.slice(a.indexOf('export async function salvarFichaDoProcedimento'))
    expect(salvar).toContain('fichaParaCorrigir(')
  })
})
