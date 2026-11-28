import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Princípios 3 e 7: quem não tem o Prontuário lia "Há 2 anexos clínicos desta
 * cliente … que a sua permissão não abre" logo acima de "Nenhum anexo" — as
 * duas frases se contradiziam. Com anexo clínico fora, o vazio não diz
 * "Nenhum anexo" (nem a dica de onde moram os clínicos, que ela não abre); o
 * convite a anexar o comum continua a quem pode. Sem frase nova: só o que
 * aparece. O conteúdo clínico segue fora (PT-02).
 */
const aba = readFileSync(join(__dirname, '..', 'components/branch/client-documents-tab.tsx'), 'utf8')

describe('o vazio da aba Documentos com anexos clínicos fora', () => {
  it('"Nenhum anexo" só aparece sem anexo clínico fora', () => {
    const vazio = aba.slice(aba.indexOf('{/* Empty state */}'))
    const nenhum = vazio.indexOf('<span>Nenhum anexo</span>')
    expect(nenhum).toBeGreaterThan(-1)
    const antes = vazio.slice(0, nenhum)
    expect(antes).toMatch(/semClinicosFora && \(/)
    expect(aba).toMatch(/const semClinicosFora = anexosClinicosFora === 0/)
  })

  it('sem o "Nenhum anexo" e sem poder anexar, o bloco do vazio some', () => {
    expect(aba).toMatch(/localDocs\.length === 0 && !showForm && \(semClinicosFora \|\| podeAnexarComum\) && \(/)
  })
})
