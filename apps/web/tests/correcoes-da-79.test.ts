import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CAMPO_DA_AUDITORIA } from '@/lib/auditoria/frase'
import { motivoDaAbaFechada, ABAS_DA_UNIDADE } from '@/lib/configuracoes/abas'
import { CONFIG_DA_REDE, falaQueGuardaARecusa } from '@/lib/configuracao-da-rede'
import { vocabulario } from '@/lib/unidades/vocabulario'
import { recusaDoEstoqueNoPlural } from '@/lib/estoque/medidas'

/** As correções da 79ª simulação (2026-12-09). */
const raiz = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8')

describe('D1 da 79ª: a Auditoria não chama de desconto o que o voucher pagou (fidelidade:PD-03, plataforma:AD-14)', () => {
  it('o campo loyalty_discount guarda os pontos e o voucher usados', () => {
    expect(CAMPO_DA_AUDITORIA.loyalty_discount).toBe('pago com pontos ou voucher')
  })
})

describe('D2 da 79ª: a aba da rede toda pedida no portal da unidade diz a frase da CU-03 (R91)', () => {
  const base = {
    noPortal: ABAS_DA_UNIDADE, gerencia: () => true, noPlano: () => true, unidadeFixa: true,
    nomeDoModulo: (m: string) => m, abriu: 'LGPD', souAdmin: false, quemMuda: ['Marieta Angelim'],
  } as Parameters<typeof motivoDaAbaFechada>[1]

  it('a frase inteira, com quem muda', () => {
    expect(motivoDaAbaFechada('fidelidade', base))
      .toBe(`A aba Fidelidade: ${CONFIG_DA_REDE} Quem muda: Marieta Angelim. Você está na aba LGPD.`)
  })

  it('na rede de uma unidade, a fala não a encurta para "só da Admin"', () => {
    const fala = falaQueGuardaARecusa(vocabulario(true, 'Rede Angelim'))
    expect(fala(motivoDaAbaFechada('fidelidade', base)!)).toContain('Esta configuração é só da Admin da rede.')
  })
})

describe('A1 da 79ª: a lista dos planos na ficha diz qual plano é (PL-19, princípio 7)', () => {
  it('getPlanosDoCliente devolve o nome pela régua de nomeDoPlano', () => {
    const a = ler('actions/treatment-plans.ts')
    const corpo = a.slice(a.indexOf('export async function getPlanosDoCliente'), a.indexOf('registrarAcessoAoProntuario(ctx, clientId, \'plano\')'))
    expect(corpo).toMatch(/nome:\s+nomeDoPlano\(/)
  })
  it('o cartão mostra o nome do plano', () => {
    const c = ler('components/branch/planejamento-tratamento.tsx')
    expect(c).toMatch(/nome:\s+string/)
    expect(c).toMatch(/\{p\.nome\}/)
  })
})

describe('A2 da 79ª: a medida segue o número no Estoque (princípio 3)', () => {
  it('a recusa da perda e da transferência', () => {
    expect(recusaDoEstoqueNoPlural('Estoque insuficiente: há 3 frasco nesta unidade.')).toBe('Estoque insuficiente: há 3 frascos nesta unidade.')
    expect(recusaDoEstoqueNoPlural('O lote tem só 2 frasco.')).toBe('O lote tem só 2 frascos.')
    expect(recusaDoEstoqueNoPlural('Estoque insuficiente na unidade de origem. Disponível: 4,5 caixa.'))
      .toBe('Estoque insuficiente na unidade de origem. Disponível: 4,5 caixas.')
    expect(recusaDoEstoqueNoPlural('Estoque insuficiente: há 1 frasco nesta unidade.')).toBe('Estoque insuficiente: há 1 frasco nesta unidade.')
    expect(recusaDoEstoqueNoPlural('Estoque insuficiente: há 30 ml nesta unidade.')).toBe('Estoque insuficiente: há 30 ml nesta unidade.')
  })
  it('as actions passam a recusa do banco pelo plural', () => {
    const s = ler('actions/stock.ts')
    expect(s).not.toMatch(/if \(error\.code === 'P0001'\) return \{ error: error\.message \}/)
    expect(s).toMatch(/recusaDoEstoqueNoPlural\(error\.message\)/)
  })
  it('o ajuste de inventário diz o estoque atual e a variação no plural', () => {
    const m = ler('components/admin/admin-stock-manage-modal.tsx')
    expect(m).not.toMatch(/>\{rende \? product\.consumptionUnit : product\.unit\}</)
    expect(m).not.toMatch(/>\{unidadeDaContagem\}</)
  })
})
