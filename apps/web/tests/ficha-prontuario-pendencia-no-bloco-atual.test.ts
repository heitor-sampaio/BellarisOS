import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A5 da 47ª simulação (FI-08: "A pendência é de hoje: aparece no bloco atual da
 * ficha de saúde e no próximo atendimento, e não dentro do registro de um
 * atendimento já concluído" — decisão do Claude, 29/11): na aba Prontuário da
 * ficha da cliente, o "Falta responder: …" aparecia dentro do cartão do
 * registro mais recente, como se fosse daquele atendimento. A ficha de saúde
 * atual (a que se responde) vira um bloco próprio, acima dos registros — como
 * já era sem registro nenhum —, e cada registro a mostra sem a pendência.
 */
const ficha = readFileSync(join(__dirname, '..', 'components/branch/client-profile.tsx'), 'utf8')
const aba = ficha.slice(ficha.indexOf("{tab === 'fichas' && ("), ficha.indexOf('<AttendanceRecordCard', ficha.indexOf("{tab === 'fichas' && (")) + 2500)

describe('a pendência da ficha de saúde fica no bloco atual, não no registro', () => {
  it('com registros, a ficha de saúde que se responde é um bloco acima deles', () => {
    const bloco = aba.indexOf('data-ficha-de-saude-atual')
    expect(bloco, 'o bloco atual').toBeGreaterThan(-1)
    expect(bloco).toBeLessThan(aba.indexOf('recordForms.map('))
  })
  it('dentro de cada registro, a ficha de saúde vai sem a pendência e sem editar', () => {
    const registro = aba.slice(aba.indexOf('<AttendanceRecordCard'))
    const cartao = registro.slice(registro.indexOf('generalAnamnesis={'), registro.indexOf('registroId='))
    expect(cartao).toMatch(/<AnamneseGeralCartao [^>]*canEdit=\{false\} semPendencia \/>/)
    expect(cartao).not.toMatch(/fichaDeSaudeParaEditar/)
  })
})
