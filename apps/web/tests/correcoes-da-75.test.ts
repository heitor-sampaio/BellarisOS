import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { secaoDeFidelidadeNoPacote, oQueOPacoteTrazNoApp } from '@/lib/lgpd/fidelidade-no-pacote'
import { textosDaBaseDosRelatorios, DEFINICOES } from '@/lib/metrics/definicoes'

/**
 * As correções da 75ª simulação (2026-12-08).
 */
const raiz = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8')

describe('D1 da 75ª: com a fidelidade desligada, o pacote LGPD não fala de pontos (PG-02, LG-11)', () => {
  it('a seção "Programa de fidelidade" só vai com o programa ligado ou com conta que teve lançamento', () => {
    expect(secaoDeFidelidadeNoPacote(null, false)).toBe(false)
    expect(secaoDeFidelidadeNoPacote(null, true)).toBe(true)
    expect(secaoDeFidelidadeNoPacote({ loyalty_transactions: [{ points: 10 }] }, false)).toBe(true)
  })
  it('o app não promete os pontos', () => {
    expect(oQueOPacoteTrazNoApp(false).dica).not.toMatch(/pontos/)
    expect(oQueOPacoteTrazNoApp(false).jaPode).not.toMatch(/pontos/)
    expect(oQueOPacoteTrazNoApp(true).dica).toMatch(/pontos/)
    expect(oQueOPacoteTrazNoApp(true).jaPode).toMatch(/os pontos/)
  })
  it('o PDF, o JSON e o cartão do app seguem a regra', () => {
    const exp = ler('lib/lgpd/export.ts')
    expect(exp).toMatch(/\.\.\.\(secaoDeFidelidadeNoPacote\(loyalty, fidelidadeLigada\) \? \[\{\s*title: 'Programa de fidelidade'/)
    expect(exp).toMatch(/\.\.\.\(secaoDeFidelidadeNoPacote\(loyalty, fidelidadeLigada\) \? \{ fidelidade:/)
    const card = ler('components/client-portal/data-request-card.tsx')
    expect(card).not.toMatch(/pagamentos e pontos|e os pontos/)
    expect(card).toMatch(/oQueOPacoteTrazNoApp\(fidelidadeLigada\)/)
    expect(ler('app/[slug]/cliente/perfil/page.tsx')).toMatch(/fidelidadeLigada=\{/)
  })
})

describe('D2 da 75ª: o CEP não encontrado volta ao redigitar o mesmo CEP (UN-08)', () => {
  it('nos três formulários da unidade', () => {
    for (const f of ['components/setup/setup-wizard.tsx', 'components/admin/branch-form.tsx', 'components/admin/branch-edit-form.tsx']) {
      const c = ler(f)
      expect(c, f).toMatch(/if \(mudouOCep\(v, cepBuscado\)\) setCepError\(null\); else if \(cepNaoAchou\) setCepError\(CEP_NAO_ENCONTRADO\)/)
      expect(c, f).toMatch(/setCepNaoAchou\(!result\)/)
    }
  })
})

describe('D4 da 75ª: os Relatórios não falam de voucher e pontos com a fidelidade desligada (PG-02)', () => {
  it('desligada: nada de voucher nem de pontos', () => {
    const t = textosDaBaseDosRelatorios(false)
    for (const s of [t.vendas.texto, t.vendas.dica.texto, t.procedimentos.texto, t.procedimentos.dica.texto, t.margem]) {
      expect(s).not.toMatch(/voucher|pontos/)
    }
    expect(t.voucherNoTotalVendido).toBeNull()
  })
  it('ligada: os textos de sempre (DI-07)', () => {
    const t = textosDaBaseDosRelatorios(true)
    expect(t.vendas.dica).toBe(DEFINICOES.baseDasVendas)
    expect(t.procedimentos.dica).toBe(DEFINICOES.baseDosProcedimentos)
    expect(t.vendas.texto).toBe('Valores da venda, com o voucher e os pontos')
    expect(t.procedimentos.texto).toBe('Receita líquida do voucher e dos pontos')
  })
  it('a tela usa os textos pela fidelidade da rede', () => {
    const v = ler('components/admin/reports-bi-view.tsx')
    expect(v).not.toMatch(/texto="Valores da venda, com o voucher e os pontos"/)
    expect(v).not.toMatch(/texto="Receita líquida do voucher e dos pontos"/)
    expect(v).toMatch(/textosDaBaseDosRelatorios\(p\.fidelidadeLigada\)/)
    expect(ler('components/admin/reports-bi-section.tsx')).toMatch(/fidelidadeLigada=\{fidelidadeLigada\}/)
  })
})

describe('os atritos da 75ª', () => {
  it('A1: quem recebe abre o recibo na comanda paga do PDV (CS-05)', () => {
    const tela = ler('components/shared/pdv/pdv-tela.tsx')
    expect(tela).toMatch(/\(e\.podeEstornar \|\| e\.podeAbrirORecibo \|\| e\.pagamentos\.length > 1\)/)
    expect(tela).toMatch(/e\.podeAbrirORecibo && \(\s*<a href=\{`\/api\/recibos\/\$\{l\.id\}`\}/)
    expect(ler('app/_shared/pdv.tsx')).toMatch(/podeAbrirORecibo: podeAbrirORecibo\(ctx\)/)
    expect(ler('app/api/recibos/[id]/route.ts')).toMatch(/!ctx\.isClient && !podeAbrirORecibo\(ctx\)/)
  })
  it('A2: um aviso só para o CEP não encontrado', () => {
    for (const f of ['components/setup/setup-wizard.tsx', 'components/admin/branch-form.tsx', 'components/admin/branch-edit-form.tsx']) {
      expect(ler(f), f).toMatch(/cepError \? null : avisoDoEnderecoQueFalta\(/)
    }
  })
  it('A3: o painel sem número não mostra o período', () => {
    expect(ler('components/admin/admin-dashboard-view.tsx')).toMatch(/\{hasAnyWidget && <PeriodSelector /)
  })
  it('A4: a lixeira diz o que tira', () => {
    for (const f of ['components/branch/treatment-plan-editor.tsx', 'components/branch/appointment-session.tsx']) {
      const partes = ler(f).split('<button').slice(1).filter(p => p.split('</button>')[0]!.includes('<Trash2'))
      expect(partes.length, f).toBeGreaterThan(0)
      for (const p of partes) expect(p.split('<Trash2')[0], f).toMatch(/aria-label=/)
    }
  })
})

describe('D6 da 75ª: quem está sem cargo vê o aviso no painel, mesmo atendendo (regressão do atrito do painel da 74ª)', () => {
  it('o painel sem cargo não conta a vista pessoal como quadro', () => {
    const v = ler('components/admin/admin-dashboard-view.tsx')
    expect(v).toMatch(/\{\(!hasAnyWidget \|\| semCargo\) && <DashboardEmptyState /)
  })
})
