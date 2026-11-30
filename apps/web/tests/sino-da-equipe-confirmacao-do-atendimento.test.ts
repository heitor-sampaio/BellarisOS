import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

/**
 * A14 da 52ª simulação (R1, vocabulário; princípio 7): o sino de quem atendeu
 * dizia "O cliente confirmou o Limpeza de pele." — sem o nome de quem
 * confirmou, no masculino, e com o artigo errado (o nome do procedimento não
 * diz o gênero dele). Agora diz quem, como os outros avisos da agenda
 * ("Rita Souza fez check-in para Limpeza de pele."), e não põe artigo no
 * procedimento.
 */

const fonte = (arquivo: string) => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8')

describe('o aviso da confirmação do atendimento', () => {
  it('diz quem confirmou e o procedimento, sem artigo', async () => {
    const { textoDaConfirmacaoDoAtendimento } = await import('@/lib/notifications/confirmacao-do-atendimento')
    expect(textoDaConfirmacaoDoAtendimento('Rita Souza', 'Limpeza de pele', null))
      .toBe('Rita Souza confirmou o atendimento de Limpeza de pele.')
    expect(textoDaConfirmacaoDoAtendimento('Rita Souza', 'Limpeza de pele', 5))
      .toBe('Rita Souza confirmou o atendimento de Limpeza de pele (5★).')
  })
  it('sem o nome ou sem o procedimento, o que se sabe', async () => {
    const { textoDaConfirmacaoDoAtendimento } = await import('@/lib/notifications/confirmacao-do-atendimento')
    expect(textoDaConfirmacaoDoAtendimento(null, null, null)).toBe('A cliente confirmou o atendimento.')
    expect(textoDaConfirmacaoDoAtendimento('  ', 'Botox', 4)).toBe('A cliente confirmou o atendimento de Botox (4★).')
  })
  it('a confirmação pelo app usa o texto, e lê o nome da cliente', () => {
    const f = fonte('actions/appointments.ts')
    expect(f).not.toContain('O cliente confirmou o ${procedureName}')
    expect(f).toMatch(/textoDaConfirmacaoDoAtendimento\(/)
    expect(f).toMatch(/procedures\(name\), clients\(name\)/)
  })
})
