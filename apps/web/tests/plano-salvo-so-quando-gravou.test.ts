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

describe('o "Salvo" só aparece quando o plano gravou', () => {
  it('o "Nova sessão" sem procedimento é recusado pela action (o caminho que a tela dava como salvo)', () => {
    expect(recusaDaSessaoVazia([{ procedures: [{}] }, { procedures: [] }]))
      .toBe('A sessão 2 está sem procedimento: inclua um ou tire a sessão.')
  })

  // R78 (o Heitor, 02/12: "O ideal é que sempre salve automaticamente a qualquer
  // mudança, em ambos os casos, assim evita que a profisisonal perca um plano só
  // pq nao clicou em salvar."): o botão saiu, e o retorno é o estado da gravação
  // automática. A regra do item 8 continua: "Salvo" só com o que gravou.
  it('o editor só diz "Salvo" com a gravação que deu certo', () => {
    const editor = fonte('components/branch/treatment-plan-editor.tsx')
    expect(editor).toMatch(/onSalvarPorPlano\?: +\(sessions: PlanSessionInput\[\], notes: string, desconto: Desconto \| null\) => Promise<string \| null>/)
    expect(editor).toMatch(/const erro = await salvar\(s, n, d\)\s*\n\s*return erro \? \{ erro \} : \{ ok: true \}/)
    expect(editor).toMatch(/estado\.tipo === 'salvo' && <><CheckCircle2 size=\{13\} \/> \{'Salvo'\}<\/>/)
    expect(editor).not.toContain('Plano salvo.')
  })

  it('o planejamento devolve o erro em toda recusa e nulo só quando gravou', () => {
    const p = fonte('components/branch/planejamento-tratamento.tsx')
    const gravar = p.slice(p.indexOf('async function gravarDoEditor('), p.indexOf('async function enviarParaRecepcao'))
    expect(gravar).toMatch(/\): Promise<string \| null> \{/)
    expect(gravar).toMatch(/return res\.error \?\? null/)
    expect(gravar).toMatch(/if \(novo\.error \|\| !novo\.planId\) return novo\.error \?\? 'Não foi possível criar o plano\.'/)
    expect(gravar.match(/return null/g)).toHaveLength(1)
  })
})
