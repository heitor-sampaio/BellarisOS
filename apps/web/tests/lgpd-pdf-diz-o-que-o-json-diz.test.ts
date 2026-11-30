import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { linhaDaContaNoApp } from '@/lib/lgpd/cadastro-legivel'
import { linhaDaTransacaoNoPdf, porQuem } from '@/lib/lgpd/linhas-do-pdf'

/**
 * O PDF do pacote da LGPD diz o que o JSON diz (LG-11: "com o último acesso
 * dela ao app"; princípio 3: o PDF e o JSON são o mesmo pacote) — D7 da 51ª:
 * o JSON trazia a forma de pagamento de cada transação e o último acesso ao
 * app, e o PDF não. E o texto é português certo (D10 da 51ª: "por a equipe").
 */

const fmtDate = (v: string | null | undefined) => (v ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : '—')
const TX = {
  created_at: '2026-11-29T13:00:00.000Z', paid_at: '2026-11-29T13:00:00.000Z', type: 'INCOME',
  description: 'Limpeza de pele', amount: 180, payment_method: 'PIX', is_paid: true,
}

describe('a transação no PDF leva a forma de pagamento, como o JSON', () => {
  it('com a forma, diz qual (o nome do JSON)', () => {
    expect(linhaDaTransacaoNoPdf(TX, 'Centro', fmtDate))
      .toBe('29/11/2026 — Receita — Limpeza de pele — R$ 180,00 — Pix — pago — unidade: Centro')
  })
  it('sem a forma (o JSON diz nulo), a linha não inventa uma', () => {
    const l = linhaDaTransacaoNoPdf({ ...TX, payment_method: null, is_paid: false }, 'Centro', fmtDate)
    expect(l).toBe('29/11/2026 — Receita — Limpeza de pele — R$ 180,00 — em aberto — unidade: Centro')
  })
})

describe('a conta no app, no PDF, leva o último acesso', () => {
  it('o primeiro e o último', () => {
    expect(linhaDaContaNoApp({ primeiroAcessoEm: '29/11/2026', ultimoAcessoEm: '30/11/2026, 10:12', temLogin: true }))
      .toBe('primeiro acesso em 29/11/2026 — último acesso em 30/11/2026, 10:12')
  })
  it('só o último (a ficha sem o primeiro gravado)', () => {
    expect(linhaDaContaNoApp({ primeiroAcessoEm: null, ultimoAcessoEm: '30/11/2026, 10:12', temLogin: true }))
      .toBe('último acesso em 30/11/2026, 10:12')
  })
  it('o pacote passa o último acesso ao PDF', () => {
    const fonte = readFileSync(join(__dirname, '..', 'lib/lgpd/export.ts'), 'utf8')
    expect(fonte).toMatch(/ultimoAcessoEm: client\.last_app_login_at \? fmtDateTime\(client\.last_app_login_at\) : null/)
  })
})

describe('quem respondeu a ficha, no PDF, em português certo', () => {
  it('"pela equipe", "pela cliente, pelo app" — nunca "por a"', () => {
    expect(porQuem('a equipe')).toBe('pela equipe')
    expect(porQuem('a cliente, pelo app')).toBe('pela cliente, pelo app')
    expect(porQuem('a cliente, pelo link')).toBe('pela cliente, pelo link')
  })
  it('o pacote não escreve "por ${respondidaPor}" à mão', () => {
    const fonte = readFileSync(join(__dirname, '..', 'lib/lgpd/export.ts'), 'utf8')
    expect(fonte).not.toMatch(/por \$\{p\.respondidaPor\}/)
  })
})

describe('a ficha que veio de antes (origem LEGADO)', () => {
  // A tela diz "pela equipe" para a origem LEGADO (lib/anamnese-geral.ts, ORIGEM);
  // o pacote dizia nada (parte geral) ou "LEGADO" cru (prontuário). Decisão do
  // Claude, 30/11 (51ª), pelo princípio 3.
  it('o pacote diz "a equipe", como a tela', () => {
    const fonte = readFileSync(join(__dirname, '..', 'lib/lgpd/export.ts'), 'utf8')
    const mapa = fonte.slice(fonte.indexOf('const QUEM_RESPONDEU'), fonte.indexOf('}', fonte.indexOf('const QUEM_RESPONDEU')))
    expect(mapa).toMatch(/LEGADO: 'a equipe'/)
  })
})
