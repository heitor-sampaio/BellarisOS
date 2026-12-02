import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Achado da revisão da D2 da 62ª (CLAUDE.md §14; IM-12). O cruzamento da
 * prévia falhava na chave `K#0`; a pessoa clicava "Voltar" e "Continuar" sem
 * "Tentar de novo", a chave voltava a `K#0` e o pedido novo saía, mas a tela
 * mostrava o erro ANTIGO com "Tentar de novo", e o botão ficava em "Conferindo
 * o cadastro…" sem o spinner. Todo pedido novo limpa o erro anterior: a
 * limpeza do efeito (que roda antes de cada pedido novo e ao sair da prévia)
 * apaga o erro do pedido que acabou.
 */
const tela = readFileSync(join(__dirname, '..', 'components/branch/importador-de-contatos.tsx'), 'utf8')

describe('a prévia: o pedido novo do cruzamento não mostra o erro do anterior', () => {
  it('a limpeza do efeito do cruzamento apaga o erro', () => {
    const efeito = tela.slice(tela.indexOf('cruzamentoDaImportacao({ destino, linhas'), tela.indexOf('}, [chaveDaTentativa])'))
    expect(efeito).toMatch(/return \(\) => \{ vivo = false; setErroDoCruzamento\(null\) \}/)
  })
})
