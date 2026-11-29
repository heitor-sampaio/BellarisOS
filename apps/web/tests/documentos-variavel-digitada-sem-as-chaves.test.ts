import { describe, expect, it } from 'vitest'
import { Schema, type Node as NoPMModelo } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import { regraDaVariavelDigitada } from '@/components/admin/editor-rico/variavel-digitada'
import { converterDocumentoDoEditor, normalizarListasDoEditor, type NoPM } from '@/lib/documentos/editor/converter'
import { interpolar, textoDoDocumento } from '@/lib/documentos/arvore'

/**
 * D1 da 49ª simulação (DV-07: a variável digitada "vira variável na hora";
 * "{{}}" é recusado; DV-06: o registro vazio sai vazio). O `nodeInputRule` do
 * Tiptap, com a regex que tem grupo, troca só o NOME capturado pelo chip: as
 * chaves ficavam em volta ("Eu, {{nome}}, …"), e sem valor saía "{{}}". A
 * colagem (`nodePasteRule`) troca tudo e não tinha o defeito.
 */

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    text: { group: 'inline' },
    variavel: { group: 'inline', inline: true, atom: true, attrs: { nome: { default: null } } },
  },
  marks: { bold: {} },
})

/** Digita `ultimo` depois de `antes` (o cursor no fim do parágrafo) e roda a regra como o Tiptap. */
function digitar(antes: string, ultimo: string, negrito = false): NoPMModelo {
  const marcas = negrito ? [schema.marks.bold.create()] : []
  const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text(antes, marcas)])])
  const state = EditorState.create({ doc })
  const regra = regraDaVariavelDigitada(schema.nodes.variavel)
  const fim = 1 + antes.length
  const match = (regra.find as RegExp).exec(antes + ultimo)
  expect(match, 'a regra reconhece a variável digitada').not.toBeNull()
  const tr = state.tr
  const range = { from: fim - (match![0].length - ultimo.length), to: fim }
  const chainable = { get tr() { return tr }, get doc() { return tr.doc }, get selection() { return tr.selection }, get storedMarks() { return tr.storedMarks }, schema }
  regra.handler({ state: chainable as never, range, match: match as never, commands: {} as never, chain: (() => ({})) as never, can: (() => ({})) as never })
  return tr.doc.child(0)
}

const conteudo = (p: NoPMModelo) => {
  const saida: { texto?: string; variavel?: string; negrito?: boolean }[] = []
  p.forEach(n => saida.push(n.isText ? { texto: n.text! } : { variavel: n.attrs.nome as string, ...(n.marks.length ? { negrito: true } : {}) }))
  return saida
}

describe('D1 da 49ª: a variável digitada vira o chip, sem sobrar as chaves', () => {
  it('"{{cliente.nome}}" digitado no meio do texto: o chip, sem "{{" nem "}}"', () => {
    const p = digitar('Eu, {{cliente.nome}', '}')
    expect(conteudo(p)).toEqual([{ texto: 'Eu, ' }, { variavel: 'cliente.nome' }])
    expect(p.textContent).not.toContain('{')
    expect(p.textContent).not.toContain('}')
  })
  it('com espaços dentro e o apelido "paciente": o chip da cliente, sem as chaves', () => {
    expect(conteudo(digitar('{{ paciente.nome }', '}'))).toEqual([{ variavel: 'cliente.nome' }])
  })
  it('o chip leva o estilo do texto em volta (DV-07)', () => {
    expect(conteudo(digitar('Eu, {{cliente.nome}', '}', true))).toEqual([{ texto: 'Eu, ' }, { variavel: 'cliente.nome', negrito: true }])
  })
})

const doc = (...content: NoPM[]) => ({ corpo: { type: 'doc', content } })
const p = (...content: NoPM[]): NoPM => ({ type: 'paragraph', content })
const txt = (text: string): NoPM => ({ type: 'text', text })
const chip = (nome: string): NoPM => ({ type: 'variavel', attrs: { nome } })

// O modelo que a 49ª gravou com o editor de antes: "Eu, {{" [chip] "}}, …".
const quebrado = doc(p(txt('Eu, {{'), chip('cliente.nome'), txt('}}, realizado por {{'), chip('profissional.nome'),
  txt('}} (registro {{ '), chip('profissional.registro'), txt(' }}).')))

describe('D1 da 49ª: o modelo gravado com as chaves em volta do chip', () => {
  it('o conversor não leva as chaves ao documento, e o vazio sai vazio (sem "{{}}")', () => {
    const r = converterDocumentoDoEditor(quebrado, { tenantId: null })
    if ('erro' in r) throw new Error(r.erro)
    const montado = interpolar(r.documento, v => (v === 'cliente.nome' ? 'Ana Lima' : null), () => true)
    const texto = textoDoDocumento(montado.documento)
    expect(texto).toContain('Eu, Ana Lima, realizado por  (registro ).')
    expect(texto).not.toContain('{')
    expect(texto).not.toContain('}')
  })
  it('o editor abre o modelo sem as chaves (o que vai ser salvo)', () => {
    const n = normalizarListasDoEditor(quebrado)
    expect(n.corpo.content![0]!.content).toEqual([txt('Eu, '), chip('cliente.nome'), txt(', realizado por '), chip('profissional.nome'),
      txt(' (registro '), chip('profissional.registro'), txt(').')])
  })
  it('chave que não fecha em volta do chip fica como a rede escreveu', () => {
    const so = doc(p(txt('Valor {{'), chip('cliente.nome'), txt(' fim')))
    expect(normalizarListasDoEditor(so)).toEqual(so)
  })
})
