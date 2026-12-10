import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * As correções da 82ª simulação (2026-12-10).
 */
const raiz = path.resolve(__dirname, '..')
const ler = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')

// ── D1: o app da cliente diz o que os pontos e o voucher pagaram (AG-56, PD-03, princípio 3) ──
describe('D1: o pago com pontos ou voucher no app da cliente', () => {
  for (const [tela, arquivo] of [
    ['o Financeiro', 'app/[slug]/cliente/financeiro/page.tsx'],
    ['o Histórico → Pagamentos', 'app/[slug]/cliente/historico/page.tsx'],
  ] as const) {
    it(`${tela} lê o loyalty_discount e usa o texto da equipe (pagosComFidelidade), só com a fidelidade ligada`, () => {
      const src = ler(arquivo)
      expect(src).toMatch(/loyalty_discount/)
      expect(src).toMatch(/pagosComFidelidade\(/)
      expect(src).toMatch(/configDaRede\(/)
    })
  }

  it('o Financeiro mostra a linha embaixo do lançamento', () => {
    expect(ler('app/[slug]/cliente/financeiro/page.tsx')).toMatch(/data-pago-com-fidelidade[^>]*>\{r\.fidelidade\}/)
  })

  it('o Histórico → Pagamentos mostra a linha embaixo do lançamento', () => {
    expect(ler('components/client-portal/historico-tabs.tsx')).toMatch(/data-pago-com-fidelidade[^>]*>\{p\.fidelidade\}/)
  })
})

// ── D2: o CSV das Movimentações sem a coluna dos pontos com a fidelidade desligada (PG-02) ──
describe('D2: o CSV das Movimentações e a fidelidade', () => {
  const linha = {
    data: '2026-12-10T15:00:00Z', descricao: 'Limpeza', cliente: 'B01', categoria: 'Serviço', tipo: 'INCOME',
    forma: 'PIX', vezes: null, situacao: 'PAGO' as const, valor: 120,
  }

  it('desligada, o cabeçalho e a linha saem sem "Pago com pontos/voucher"', async () => {
    const { csvDosLancamentos } = await import('@/lib/financeiro/csv-dos-lancamentos')
    const [cab, corpo] = csvDosLancamentos([linha], undefined, { fidelidadeLigada: false }).replace('﻿', '').split('\r\n')
    expect(cab).not.toMatch(/pontos/i)
    expect(corpo!.split(';').length).toBe(cab!.split(';').length)
  })

  it('ligada, a coluna continua (CS-03)', async () => {
    const { csvDosLancamentos } = await import('@/lib/financeiro/csv-dos-lancamentos')
    const [cab, corpo] = csvDosLancamentos([{ ...linha, pontosOuVoucher: 30 }], undefined, { fidelidadeLigada: true }).replace('﻿', '').split('\r\n')
    const i = cab!.split(';').indexOf('Pago com pontos/voucher')
    expect(i).toBeGreaterThan(-1)
    expect(corpo!.split(';')[i]).toBe('30,00')
  })

  it('as duas listas do Financeiro passam a fidelidade da rede ao CSV', () => {
    expect(ler('components/admin/admin-financial-view.tsx')).toMatch(/csvDosLancamentos\([\s\S]{0,200}\{ fidelidadeLigada \}\)/)
    expect(ler('components/branch/financial-table.tsx')).toMatch(/csvDosLancamentos\([\s\S]{0,300}\{ fidelidadeLigada \}\)/)
    expect(ler('components/branch/financial-hub.tsx')).toMatch(/fidelidadeLigada=\{fidelidadeLigada\}/)
    expect(ler('app/admin/financeiro/page.tsx')).toMatch(/fidelidadeLigada=\{/)
    expect(ler('app/[slug]/financeiro/page.tsx')).toMatch(/fidelidadeLigada=\{/)
  })
})

// ── D3: o cartão "Tratamento em andamento" chama o plano pelo nome que a rede deu (PL-19) ──
describe('D3: o nome do plano no cartão da Visão geral', () => {
  it('a ficha lê o nome do plano aceito', () => {
    const cache = ler('lib/cached-queries.ts')
    expect(cache).toMatch(/\.select\('id, status, branch_id, treatment_plan_sessions\(id, treatment_plan_session_procedures\(procedure_id, price, procedures\(name, duration_min\)\)\), name'\)/)
    expect(ler('app/admin/clients/[id]/page.tsx')).toMatch(/\.select\('id, status, name, treatment_plan_sessions/)
  })

  for (const arquivo of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
    it(`${arquivo}: o nome dado vem antes dos procedimentos`, () => {
      expect(ler(arquivo)).toMatch(/const planName = nomeDadoAoPlano\(plan\.name\) \?\? nomeDosProcedimentos\(allProcNames\) \?\? 'Tratamento'/)
    })
  }

  it('renomear o plano expira a ficha na hora', () => {
    const src = ler('actions/treatment-plans.ts')
    const corpo = src.slice(src.indexOf('export async function renomearPlano'), src.indexOf('export async function getCabecalhoDoPlano'))
    expect(corpo).toMatch(/revalidateTag\(`client:\$\{plan\.client_id\}`, \{ expire: 0 \}\)/)
  })
})

// ── Atrito: o "Filtrar" da Auditoria usa as datas do Personalizado (AD-02, princípio 7) ──
describe('Atrito: o Personalizado da Auditoria com o Filtrar', () => {
  it('o seletor de período põe o período e as datas no formulário que pedirem', () => {
    const src = ler('components/admin/period-selector.tsx')
    expect(src).toMatch(/formulario\?: string/)
    expect(src).toMatch(/name="period"[^>]*form=\{formulario\}|form=\{formulario\}[^>]*name="period"/)
    // Só com o formulário: em outra tela, o seletor dentro de um <form> não manda datas a ele.
    expect(src).toMatch(/name=\{formulario \? 'from' : undefined\}\s+form=\{formulario\}/)
    expect(src).toMatch(/name=\{formulario \? 'to' : undefined\}\s+form=\{formulario\}/)
  })

  it('a Auditoria liga o seletor ao formulário dos filtros, sem as datas velhas da URL', () => {
    const src = ler('app/_shared/auditoria.tsx')
    expect(src).toMatch(/<PeriodSelector[^>]*formulario="filtros-da-auditoria"/)
    expect(src).toMatch(/<form[^>]*id="filtros-da-auditoria"/)
    expect(src).not.toMatch(/type="hidden" name="from"/)
    expect(src).not.toMatch(/type="hidden" name="period"/)
  })
})

// ── Atrito: o resumo do crediário é a mesma frase no PDV e no recebimento do plano (CR-04) ──
describe('Atrito: o resumo do crediário do plano', () => {
  it('o recebimento do plano usa o mesmo resumo do PDV', () => {
    const src = ler('components/branch/checkout-wizard.tsx')
    expect(src).toMatch(/<ResumoDasParcelas total=\{liquido\} entrada=\{entradaNum\} parcelas=\{parcelas\} \/>/)
    expect(src).not.toMatch(/Entrada de \{fmtBRL\(entradaNum\)\} agora/)
  })
})
