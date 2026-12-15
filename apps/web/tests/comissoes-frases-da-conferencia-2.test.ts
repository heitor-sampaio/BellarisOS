import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { unidadeDaVendaEscolhida } from '@/lib/pdv/situacoes'

const ler = (...p: string[]) => readFileSync(path.join(__dirname, '..', ...p), 'utf8')

/** Conferência 2, etapa 4 (comissões), 2026-12-15: o que a tela diz e de onde a conta tira a taxa. */
describe('as frases da comissão dizem a regra', () => {
  it('CV-02: a recusa de quem não vende usa o nome do grupo que a tela mostra, o Comercial', () => {
    expect(ler('lib', 'vendas', 'equipe-da-venda.ts'))
      .toContain("'Quem vendeu: escolha quem vende — quem atende aqui, quem recebe ou quem tem o Comercial no cargo.'")
  })

  it('CQ-03 (o Heitor, 01/11: "comissão só paga com pagamento integral do cliente"): a dica do pacote não promete a liberação aos poucos', () => {
    const f = ler('components', 'admin', 'pacotes-catalogo.tsx')
    expect(f).not.toMatch(/à medida que o pacote é pago/)
    expect(f).toMatch(/liberada com o pacote pago inteiro/)
    expect(f).toMatch(/Liberada com o pacote pago inteiro/)
  })
})

describe('MQ-14: a conta da comissão lê a taxa gravada no pagamento', () => {
  it('a última migration que troca cada conta põe o retrato na frente da taxa de hoje', () => {
    const dir = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')
    const com = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
      .map(f => readFileSync(path.join(dir, f), 'utf8'))
      .filter(s => /comissao_conta_detalhe\(uuid\)'::regprocedure|function private\.comissao_conta_detalhe\s*\(/.test(s))
    const ultima = com[com.length - 1]!
    expect(ultima).toMatch(/coalesce\(f\.taxa_pct_retrato, private\.comissao_taxa_pct\(/)
    expect(ultima).toMatch(/comissao_base_do_pagamento/)
  })
})

describe('VD-03/CV-14: a unidade da venda, no PDV da rede', () => {
  const u = (id: string, ativa = true) => ({ id, ativa })
  it('com duas ativas, só a pedida no endereço conta como escolhida', () => {
    expect(unidadeDaVendaEscolhida([u('a'), u('b')], true, u('a'))).toBe(true)
    expect(unidadeDaVendaEscolhida([u('a'), u('b')], false, u('a'))).toBe(false)
  })
  it('com uma só ativa não há o que perguntar — a não ser que a tela esteja na desativada', () => {
    expect(unidadeDaVendaEscolhida([u('a')], false, u('a'))).toBe(true)
    expect(unidadeDaVendaEscolhida([u('a'), u('b', false)], false, u('a'))).toBe(true)
    expect(unidadeDaVendaEscolhida([u('a'), u('b', false)], false, u('b', false))).toBe(false)
  })
})
