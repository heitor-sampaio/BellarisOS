import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { recusaDaSessaoVazia } from '@/lib/plano-de-tratamento/textos'

/**
 * Item 8 da montagem da Clínica Aurora (01/12): o "Salvar plano" disse "Plano
 * salvo." sem gravar as sessões; as tentativas seguintes gravaram.
 *
 * O caminho: o editor (`TreatmentPlanEditor`, modo "planejamento do cliente")
 * esperava `onSalvarPorPlano` e escrevia "Plano salvo." SEMPRE, sem olhar o
 * resultado. Quando a action recusa (a sessão sem procedimento do "Nova
 * sessão", `recusaDaSessaoVazia`; o plano fechado; quem não monta; a rede
 * caída), o pai mostrava o erro no topo e o editor, embaixo do botão, "Plano
 * salvo." em verde: nada gravado. CLAUDE.md §14: "Chamar action que grava e
 * ignorar o { error } que ela devolve". Princípio 3.
 */
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

describe('o "Plano salvo." só aparece quando o plano gravou', () => {
  it('o "Nova sessão" sem procedimento é recusado pela action (o caminho que a tela dava como salvo)', () => {
    expect(recusaDaSessaoVazia([{ procedures: [{}] }, { procedures: [] }]))
      .toBe('A sessão 2 está sem procedimento: inclua um ou tire a sessão.')
  })

  it('o editor só diz "Plano salvo." com o salvar que deu certo', () => {
    const editor = fonte('components/branch/treatment-plan-editor.tsx')
    expect(editor).toMatch(/onSalvarPorPlano\?: +\(sessions: PlanSessionInput\[\], notes: string\) => Promise<boolean>/)
    expect(editor).toMatch(/const salvou = await onSalvarPorPlano\(toActionSessions\(\), notes\)\s*\n\s*if \(salvou\) setMsg\('Plano salvo\.'\)/)
    expect(editor).not.toMatch(/await onSalvarPorPlano\(toActionSessions\(\), notes\)\s*\n\s*setMsg\('Plano salvo\.'\)/)
  })

  it('o planejamento devolve false em toda recusa e true só quando gravou', () => {
    const p = fonte('components/branch/planejamento-tratamento.tsx')
    const salvar = p.slice(p.indexOf('async function salvar(sessions'), p.indexOf('async function enviarParaRecepcao'))
    expect(salvar).toMatch(/\): Promise<boolean> \{/)
    expect(salvar).not.toMatch(/return\s*\n|return \}|return$/m)
    expect(salvar).toMatch(/setErro\(novo\.error \?\? 'Não foi possível criar o plano\.'\); return false \}/)
    expect(salvar).toMatch(/if \(res\.error\) \{ setErro\(res\.error\); return false \}/)
    expect(salvar.match(/return true/g)).toHaveLength(2)
  })
})
