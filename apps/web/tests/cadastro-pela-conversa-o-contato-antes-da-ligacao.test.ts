import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A completa da 63ª (02/12): `e2e/inbox-contato-email.spec.ts` (D4 da 38ª, CL-14 e IN-06) falhou uma vez
 * sob carga. O cadastro pela conversa ligava a conversa à ficha e SÓ DEPOIS levava o nome e o e-mail da
 * ficha ao contato: quem via a conversa já ligada (a tela pelo sinal, o teste pelo banco) podia ler o
 * contato ainda com o nome e o e-mail de antes. A ficha vai ao contato primeiro; a conversa ligada é o
 * último passo, quando o contato já está certo (decisão do Claude, 02/12).
 */
const fonte = readFileSync(join(__dirname, '..', 'actions', 'clients.ts'), 'utf8')

describe('o cadastro pela conversa leva a ficha ao contato antes de ligar a conversa', () => {
  it('em cada ponto que liga a conversa, a ficha vai ao contato antes', () => {
    const ligacoes = [...fonte.matchAll(/await ligarContatoAoCliente\(/g)].map(m => m.index!)
    expect(ligacoes.length).toBeGreaterThanOrEqual(2)
    for (const i of ligacoes) {
      const antes = fonte.slice(Math.max(0, i - 600), i)
      expect(antes, `ligarContatoAoCliente na posição ${i}`).toMatch(/await levarAFichaAoContato\(admin, ctx, \{ conversationId/)
      const depois = fonte.slice(i, i + 400)
      expect(depois).not.toMatch(/await levarAFichaAoContato\(admin, ctx, \{ conversationId/)
    }
  })
})
