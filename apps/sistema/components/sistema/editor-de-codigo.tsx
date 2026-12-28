'use client'

import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { Decoration, EditorView, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { html } from '@codemirror/lang-html'
import { tags as t } from '@lezer/highlight'

/** Escreve onde está o cursor; com `depois`, envolve o que está selecionado. */
export type EditorDeCodigoRef = { inserir: (antes: string, depois?: string) => void }

const cores = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket, t.keyword], color: 'var(--brand)' },
  { tag: [t.attributeName, t.propertyName], color: 'var(--info)' },
  { tag: [t.attributeValue, t.string, t.number, t.color, t.unit], color: 'var(--success)' },
  { tag: [t.comment, t.documentMeta, t.processingInstruction], color: 'var(--text-faint)' },
])

const tema = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--text-sm-sz)', color: 'var(--text)', backgroundColor: 'var(--surface)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--text-faint)', borderRight: '1px solid var(--hairline)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-marcacao': { backgroundColor: 'var(--brand-soft)', color: 'var(--brand)', borderRadius: '4px' },
})

/** As `{{marcações}}` saltam à vista no meio do código. */
const marcador = new MatchDecorator({ regexp: /\{\{[^{}]*\}\}/g, decoration: Decoration.mark({ class: 'cm-marcacao' }) })
const marcacoes = ViewPlugin.fromClass(class {
  feitas: DecorationSet
  constructor(v: EditorView) { this.feitas = marcador.createDeco(v) }
  update(u: ViewUpdate) { this.feitas = marcador.updateDeco(u, this.feitas) }
}, { decorations: p => p.feitas })

const emPortugues = EditorState.phrases.of({
  Find: 'Buscar', Replace: 'Trocar por', next: 'próximo', previous: 'anterior', all: 'todos', replace: 'trocar', 'replace all': 'trocar todos',
  'match case': 'maiúsculas', 'by word': 'palavra inteira', regexp: 'expressão', close: 'fechar',
})

export function EditorDeCodigo({ valor, mudar, rotulo, podeEditar, ref }: {
  valor: string; mudar: (v: string) => void; rotulo: string; podeEditar: boolean; ref?: Ref<EditorDeCodigoRef>
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const inicial = useRef(valor)
  const aoMudar = useRef(mudar)
  useEffect(() => { aoMudar.current = mudar })

  useEffect(() => {
    const v = new EditorView({
      parent: caixa.current!,
      state: EditorState.create({
        doc: inicial.current,
        extensions: [
          basicSetup, html(), syntaxHighlighting(cores), tema, marcacoes, emPortugues, EditorView.lineWrapping,
          EditorState.readOnly.of(!podeEditar), EditorView.editable.of(podeEditar),
          EditorView.contentAttributes.of({ 'aria-label': rotulo }),
          EditorView.updateListener.of(u => { if (u.docChanged) aoMudar.current(u.state.doc.toString()) }),
        ],
      }),
    })
    editor.current = v
    return () => { inicial.current = v.state.doc.toString(); v.destroy(); editor.current = null }
  }, [podeEditar, rotulo])

  // O "Voltar ao original" troca o texto por fora; o que se digita já está aqui.
  useEffect(() => {
    const v = editor.current
    if (v && v.state.doc.toString() !== valor) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: valor } })
  }, [valor])

  useImperativeHandle(ref, () => ({
    inserir(antes, depois = '') {
      const v = editor.current
      if (!v) return
      const { from, to } = v.state.selection.main
      v.dispatch({
        changes: { from, to, insert: antes + (depois ? v.state.sliceDoc(from, to) : '') + depois },
        selection: { anchor: from + antes.length + (depois ? to - from : 0) },
        scrollIntoView: true,
      })
      v.focus()
    },
  }), [])

  return <div ref={caixa} className="email-codigo" />
}
