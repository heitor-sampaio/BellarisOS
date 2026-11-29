import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A5 da 47ª (FI-08; Decisão do Claude D13 da 47ª, 29/11): dentro do registro de
 * um atendimento já encerrado, a ficha de saúde mostrava "Falta responder: …"
 * — a pendência de HOJE (a pergunta obrigatória que a rede acrescentou depois).
 * A pendência fica no atendimento em aberto e no bloco atual da ficha de saúde;
 * o registro encerrado mostra o que foi respondido.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('A5: o registro encerrado não diz a pendência de hoje', () => {
  it('o cartão da ficha de saúde aceita ficar sem a pendência', () => {
    const c = fonte('components/branch/anamnese-geral.tsx')
    expect(c).toMatch(/semPendencia\?:\s*boolean/)
    expect(c).toMatch(/const pendencia = !semPendencia && !editando && pendentes\.length > 0/)
  })
  it('a tela do atendimento encerrado lê a ficha de saúde sem a pendência', () => {
    const s = fonte('components/branch/appointment-session.tsx')
    const lidas = s.match(/<AnamneseGeralCartao ref=\{anamneseDoCartao\} anamnese=\{anamnesis\} fichaAtual=\{fichaPreAtendimento\} clientId=\{client\.id\} canEdit=\{false\}[^/]*\/>/g) ?? []
    expect(lidas.length).toBe(2)
    for (const l of lidas) expect(l).toContain('semPendencia={isDone}')
  })
})
