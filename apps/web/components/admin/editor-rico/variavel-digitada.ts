import { InputRule } from '@tiptap/core'
import type { NodeType } from '@tiptap/pm/model'
import { nomeDaVariavel } from '@/lib/documentos/editor/converter'

/**
 * A15 da 12ª simulação: o "{{paciente.nome}}" COLADO ficava texto na tela (o
 * conversor só o trocava ao salvar). Colado ou digitado, "{{grupo.campo}}" vira
 * o chip da variável ali mesmo — com o apelido resolvido ("paciente" é a
 * cliente, `nomeDaVariavel`). Chaves que não formam variável ficam texto, e o
 * salvar diz quais.
 */
export const RE_VARIAVEL_COLADA = /\{\{\s*([a-z_]+(?:\.[a-z_]+)+)\s*\}\}/g
export const RE_VARIAVEL_DIGITADA = /\{\{\s*([a-z_]+(?:\.[a-z_]+)+)\s*\}\}$/

/**
 * A regra de digitar: o "}}" que fecha "{{grupo.campo}}" troca o texto INTEIRO,
 * com as chaves, pelo chip (D1 da 49ª, DV-07). O `nodeInputRule` do Tiptap,
 * com uma regex que tem grupo, troca só o grupo — o nome —, e as chaves
 * ficavam em volta do chip: "Eu, {{Ana}}, …", e "{{}}" sem o valor. O chip
 * leva o estilo de onde a variável começa, como no conversor.
 */
export function regraDaVariavelDigitada(type: NodeType): InputRule {
  return new InputRule({
    find: RE_VARIAVEL_DIGITADA,
    handler: ({ state, range, match }) => {
      const marcas = state.doc.resolve(Math.min(range.from + 1, range.to)).marks()
      state.tr.replaceWith(range.from, range.to, type.create({ nome: nomeDaVariavel(match[1]!) }, null, marcas))
    },
  })
}
