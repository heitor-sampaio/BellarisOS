import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { formatBRL } from '@estetica-os/utils'

/**
 * A4 e A5 da 57ª simulação, Automações → "O que já aconteceu" (princípios 3
 * e 7; XF-03; a decisão do A1 da 52ª no mesmo feed: "a situação pelo nome da
 * tela, nunca o código").
 *
 * - A4: "Cadastro da cliente alterado" dizia "alterou: document", o nome da
 *   coluna. Diz o campo como a ficha da cliente o chama ("CPF"), para TODO
 *   campo que o fato pode trazer (as colunas que `atualizarClienteCore`
 *   compara e as tags das automações).
 * - A5: o dinheiro saía "R$ 32,5"; sai pelo `formatBRL`, com os centavos.
 */

const fonte = (arquivo: string) => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8')

describe('A5: o dinheiro do fato com os centavos', () => {
  it('número e texto numérico (o numeric do banco) saem pelo formatBRL', async () => {
    const { dinheiroDoFato } = await import('@/lib/automacoes/resumo-do-fato')
    expect(dinheiroDoFato(32.5)).toBe(formatBRL(32.5))
    expect(dinheiroDoFato(32.5)).toMatch(/32,50$/)
    expect(dinheiroDoFato(130)).toMatch(/130,00$/)
    expect(dinheiroDoFato('1500.5')).toBe(formatBRL(1500.5))
  })
  it('o que não é dinheiro não vira "R$ 0,00"', async () => {
    const { dinheiroDoFato } = await import('@/lib/automacoes/resumo-do-fato')
    for (const v of [null, undefined, '', 'abc', {}, Number.NaN]) expect(dinheiroDoFato(v)).toBeNull()
  })
  it('a linha do feed usa o dinheiroDoFato, e não o toLocaleString', () => {
    const tela = fonte('components/admin/settings-eventos.tsx')
    expect(tela).toMatch(/dinheiroDoFato\(dados\.valor\)/)
    expect(tela).not.toMatch(/valor\.toLocaleString/)
  })
})

describe('A4: o campo alterado pelo nome da ficha', () => {
  it('"document" é "CPF"', async () => {
    const { camposAlteradosNaTela } = await import('@/lib/automacoes/resumo-do-fato')
    expect(camposAlteradosNaTela(['document'])).toBe('CPF')
    expect(camposAlteradosNaTela(['phone', 'email', 'birth_date'])).toBe('telefone, e-mail, data de nascimento')
  })
  it('o passaporte ou RNE (tipo e número) é "documento", uma vez', async () => {
    const { camposAlteradosNaTela } = await import('@/lib/automacoes/resumo-do-fato')
    expect(camposAlteradosNaTela(['documento_tipo', 'documento_numero'])).toBe('documento')
  })
  it('todo campo que o fato pode trazer tem nome, e nenhum é o da coluna', async () => {
    const { ROTULO_DO_CAMPO_DA_FICHA } = await import('@/lib/automacoes/resumo-do-fato')
    const colunas = /const COLUNAS_DO_EVENTO = '([^']+)'/.exec(fonte('lib/clients/atualizar.ts'))?.[1]
    expect(colunas).toBeTruthy()
    // As tags que o "Adicionar tag"/"Remover tag" das automações mudam.
    expect(fonte('lib/automacoes/acoes-crm.ts')).toMatch(/alterou: \['tags'\]/)
    for (const c of [...colunas!.split(',').map(s => s.trim()), 'tags']) {
      const rotulo = ROTULO_DO_CAMPO_DA_FICHA[c]
      expect(rotulo, c).toBeTruthy()
      expect(rotulo, c).not.toMatch(/_/)
      if (c !== 'tags') expect(rotulo, c).not.toBe(c)
    }
  })
  it('vazio, nada a dizer', async () => {
    const { camposAlteradosNaTela } = await import('@/lib/automacoes/resumo-do-fato')
    expect(camposAlteradosNaTela([])).toBeNull()
    expect(camposAlteradosNaTela(undefined)).toBeNull()
  })
  it('a linha do feed não junta o que veio do banco', () => {
    const tela = fonte('components/admin/settings-eventos.tsx')
    expect(tela).toMatch(/camposAlteradosNaTela\(dados\.alterou\)/)
    expect(tela).not.toMatch(/dados\.alterou as string\[\]\)\.join/)
  })
})
