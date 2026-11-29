import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A6 da 47ª (princípio 7, "opções, botões e comandos fáceis de achar e de
 * entender"; vendas:PR-06, o "Cancelar venda" da venda de produto toda a
 * receber): no A receber, o "Cancelar venda" era só o ícone de 30 px, ao lado
 * do "Estornar" com texto (A32 da 9ª). O botão ganha o nome, como o Estornar,
 * nos dois financeiros. O `title` fica (o spec o acha por ele).
 */
const fonte = (rel: string) => readFileSync(path.join(__dirname, '..', rel), 'utf8')

describe('o "Cancelar venda" do A receber tem o nome à vista', () => {
  for (const arq of ['components/branch/financial-table.tsx', 'components/admin/admin-financial-view.tsx']) {
    it(arq, () => {
      const f = fonte(arq)
      const inicio = f.indexOf('data-cancelar-venda')
      expect(inicio, 'o botão marcado').toBeGreaterThan(-1)
      const botao = f.slice(inicio, f.indexOf('</button>', inicio))
      expect(botao).toMatch(/title="Cancelar venda"/)
      expect(botao).toMatch(/<XCircle size=\{12\} aria-hidden \/> Cancelar venda\s*$/)
      expect(botao).not.toMatch(/width: 30, height: 30/)
    })
  }
})
