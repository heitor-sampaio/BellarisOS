import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MENU, lugarNoMenu } from '@/lib/menu'

/** O menu do Sistema (o Heitor, 28/12/2026: "seguir com o plano"), com a Infra no menu principal (31/12) e as Conversas (01/01/2027): sete entradas, o resto em abas. */
const PAINEL = join(__dirname, '..', 'app', '(painel)')
const enderecos = MENU.flatMap(s => s.abas.length ? s.abas.map(a => a.href) : [s.href])

describe('o menu do Sistema', () => {
  it('tem sete entradas, com as abas de cada uma', () => {
    expect(MENU.map(s => [s.rotulo, s.abas.map(a => a.rotulo)])).toEqual([
      ['Início', []],
      ['Em teste', ['Acompanhamento', 'Funil', 'E-mails']],
      ['Redes', ['Redes', 'Uso']],
      ['Conversas', []],
      ['Financeiro', ['Receita', 'Custos', 'Copilot']],
      ['Infra', []],
      ['Configurações', ['Geral', 'Planos', 'Equipe', 'Webhooks', 'Auditoria']],
    ])
  })

  it('a entrada com abas abre a primeira', () => {
    for (const s of MENU) if (s.abas.length) expect(s.href).toBe(s.abas[0]!.href)
  })

  it('todo endereço do menu existe, e toda tela do painel está no menu', () => {
    for (const h of enderecos) expect(existsSync(join(PAINEL, h, 'page.tsx')), h).toBe(true)
    const telas: string[] = []
    const andar = (dir: string, rota: string) => {
      for (const n of readdirSync(dir)) {
        if (statSync(join(dir, n)).isDirectory()) andar(join(dir, n), `${rota}/${n}`)
        else if (n === 'page.tsx') telas.push(rota || '/')
      }
    }
    andar(PAINEL, '')
    // A verificação em duas etapas é uma passagem do login, sem menu.
    for (const t of telas.filter(t => t !== '/verificacao')) expect(lugarNoMenu(t), t).not.toBeNull()
  })

  it.each([
    ['/', 'Início', null],
    ['/em-teste', 'Em teste', 'Acompanhamento'],
    ['/em-teste/funil', 'Em teste', 'Funil'],
    ['/emails/3', 'Em teste', 'E-mails'],
    ['/redes/abc', 'Redes', 'Redes'],
    ['/redes/uso/agenda', 'Redes', 'Uso'],
    ['/copilot', 'Financeiro', 'Copilot'],
    ['/conversas', 'Conversas', null],
    ['/infra', 'Infra', null],
    ['/auditoria', 'Configurações', 'Auditoria'],
  ])('%s acende %s e a aba %s', (rota, secao, aba) => {
    const l = lugarNoMenu(rota)
    expect(l?.secao.rotulo).toBe(secao)
    expect(l?.aba?.rotulo ?? null).toBe(aba)
  })

  it('o que não é do menu não acende nada', () => {
    expect(lugarNoMenu('/verificacao')).toBeNull()
    expect(lugarNoMenu('/redesenho')).toBeNull()
  })
})
