import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D6 da 54ª simulação (FI-07: "contam as perguntas da ficha ATUAL"; decisão do
 * Claude, 01/12, pela mesma frase). A ficha de saúde pendente no app e no link
 * mostrava o retrato de quando o pendente nasceu: a pergunta que a rede
 * acrescentou depois não aparecia, e `modoDoPendentePelaFichaAtual` só trocava
 * o modo. As perguntas do pendente são as da ficha ATUAL da rede; o retrato só
 * vale quando a rede não tem ficha com pergunta nenhuma (sem ele, a cliente
 * ficaria sem o que responder e o pendente, aberto).
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const campo = (id: string, label: string) => ({ id, type: 'text', label })
const RETRATO = { formId: 'f1', nome: 'Ficha de saúde', rows: [{ id: 'r1', fields: [campo('allergies', 'Alergias')] }] }
const ATUAL = { formId: 'f1', nome: 'Ficha de saúde', rows: [
  { id: 'r1', fields: [campo('allergies', 'Alergias')] },
  { id: 'r2', fields: [campo('gestante', 'Está gestante?')] },
] }

describe('a ficha de saúde pendente traz as perguntas da ficha atual', () => {
  it('a pergunta acrescentada depois que o pendente nasceu entra nele', async () => {
    const { fichaDoPendente } = await import('@/lib/pre-atendimento/ficha-do-pendente')
    const f = fichaDoPendente(RETRATO as never, ATUAL as never)
    const ids = f.rows.flatMap(r => (r.fields as { id: string }[]).map(c => c.id))
    expect(ids).toEqual(['allergies', 'gestante'])
  })

  it('sem ficha com pergunta na rede, fica o retrato do envio', async () => {
    const { fichaDoPendente } = await import('@/lib/pre-atendimento/ficha-do-pendente')
    expect(fichaDoPendente(RETRATO as never, { formId: null, nome: 'Ficha de saúde', rows: [] } as never)).toBe(RETRATO)
    expect(fichaDoPendente(RETRATO as never, { formId: 'f1', nome: 'Ficha de saúde', rows: [] } as never)).toBe(RETRATO)
  })

  it('o pendente do app e o do link leem a ficha atual da rede', () => {
    const f = fonte('lib/pre-atendimento/ficha.ts')
    for (const nome of ['preAtendimentoPendente', 'preAtendimentoDoLink']) {
      const corpo = f.slice(f.indexOf(`export async function ${nome}(`))
      const ate = corpo.slice(0, corpo.indexOf('\n}\n') + 3)
      expect(ate, nome).toMatch(/fichaDoPendente\([\s\S]*fichaDePreAtendimento\(admin, p\.tenant_id\)/)
    }
  })
})
