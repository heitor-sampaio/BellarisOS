import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'
import { NO_PERMISSIONS, type ResolvedPermissions } from '@/lib/permissions'

/**
 * Os vistos fora da lista da Conferência 2, etapa 9 (docs/para-o-heitor.md
 * §82), que o Heitor mandou corrigir (17/12, "Corrigir"), na plataforma, nas
 * Configurações, na Auditoria e no CSS dos três apps.
 */
const WEB = join(__dirname, '..')
const RAIZ = join(WEB, '..', '..')
const ler = (rel: string) => readFileSync(join(WEB, rel), 'utf8')
const sp = (s: string) => s.replace(/\u00a0/g, ' ')

describe('a auditoria da plataforma diz o fato da passagem para o atraso', () => {
  it('a passagem automática para "em atraso" grava o próprio tipo, e o rótulo diz o fato', async () => {
    const { tipoDaMudancaAutomatica, rotuloDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    expect(tipoDaMudancaAutomatica('past_due')).toBe('assinatura.em_atraso')
    expect(tipoDaMudancaAutomatica('suspended')).toBe('rede.suspensa_automatico')
    expect(tipoDaMudancaAutomatica('active')).toBe('rede.reativada_pagamento')
    expect(rotuloDoRegistro('assinatura.em_atraso', {})).toBe('A assinatura ficou em atraso (automático)')
  })

  it('o registro de antes (assinatura.alterada, automático, para past_due) também diz o fato', async () => {
    const { rotuloDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    expect(rotuloDoRegistro('assinatura.alterada', { de: 'active', para: 'past_due', origem: 'regra' }))
      .toBe('A assinatura ficou em atraso (automático)')
    // A mudança do ADMIN segue o rótulo dela.
    expect(rotuloDoRegistro('assinatura.alterada', { antes: {}, depois: {} })).toBe('Alterou o plano ou o valor da assinatura')
  })
})

describe('quem fez: automático é automático, a pessoa da rede pelo nome', () => {
  it('autorDoRegistro: a equipe pelo nome, a rede pelo nome de quem pediu, o resto "automático"', async () => {
    const { autorDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    expect(autorDoRegistro({ platform_staff: { name: 'Bia' }, dados: {} })).toBe('Bia')
    expect(autorDoRegistro({ platform_staff: null, dados: { origem: 'clinica', ator: { id: 'u1', nome: 'Clotilde' } } })).toBe('Clotilde')
    expect(autorDoRegistro({ platform_staff: null, dados: { de: 'active', para: 'past_due', origem: 'regra' } })).toBe('automático')
    expect(autorDoRegistro({ platform_staff: null, dados: null })).toBe('automático')
  })

  it('Configurações → Suporte, a página da rede e a auditoria do sistema usam os dois', () => {
    const painel = ler('lib/suporte/painel-da-rede.ts')
    expect(painel).toMatch(/from\('platform_audit_log'\)\.select\('[^']*dados[^']*'\)/)
    expect(painel).toContain('autorDoRegistro(r)')
    expect(painel).toContain('rotuloDoRegistro(r.kind, r.dados)')
    expect(painel).not.toMatch(/\?\? 'Suporte', oQue/)
    const daRede = readFileSync(join(RAIZ, 'apps/sistema/app/(painel)/redes/[id]/page.tsx'), 'utf8')
    expect(daRede).toMatch(/from\('platform_audit_log'\)\.select\('[^']*dados[^']*'\)/)
    expect(daRede).toContain('autorDoRegistro(r)')
    expect(daRede).toContain('rotuloDoRegistro(r.kind, r.dados)')
    const auditoria = readFileSync(join(RAIZ, 'apps/sistema/app/(painel)/auditoria/page.tsx'), 'utf8')
    expect(auditoria).toContain('autorDoRegistro(r)')
    expect(auditoria).toContain('rotuloDoRegistro(r.kind, r.dados)')
  })

  it('a mudança automática da assinatura grava o tipo pelo fato', () => {
    const assinatura = readFileSync(join(RAIZ, 'packages/nucleo/src/lib/redes/assinatura.ts'), 'utf8')
    expect(assinatura).toContain('tipoDaMudancaAutomatica(para)')
  })
})

describe('a aba Cargos fora do plano diz que é do plano', () => {
  it('sem "Cargos personalizados", a aba pedida pelo endereço diz o plano, não a permissão', async () => {
    const { motivoDaAbaFechada, abaNoPlano, ABAS_DA_REDE } = await import('@/lib/configuracoes/abas')
    const motivo = motivoDaAbaFechada('permissions', {
      noPortal: ABAS_DA_REDE, gerencia: () => false, noPlano: a => abaNoPlano(a, { funcionalidades: [] }),
      unidadeFixa: false, nomeDoModulo: () => 'Cargos', abriu: 'Geral', souAdmin: true,
    })
    expect(motivo).toBe('A aba Cargos não está no plano da rede. Você está na aba Geral.')
  })

  it('com "Cargos personalizados" no plano, a aba conta', async () => {
    const { abaNoPlano, ABAS_DE_CONFIGURACAO } = await import('@/lib/configuracoes/abas')
    const cargos = ABAS_DE_CONFIGURACAO.find(a => a.key === 'permissions')!
    expect(abaNoPlano(cargos, { funcionalidades: ['cargos'] })).toBe(true)
    expect(abaNoPlano(cargos, null)).toBe(true)
  })
})

describe('o resumo do cargo não lista módulo fora do plano', () => {
  it('o módulo fora do plano vale NONE no resumo, e o menu não o lista', async () => {
    const { permissoesDoResumo } = await import('@/lib/cargos/fora-do-plano')
    const { menuLabelsFor, BRANCH_MENU } = await import('@/lib/menu')
    const niveis: ResolvedPermissions = { ...NO_PERMISSIONS, stock: 'MANAGE', agenda: 'MANAGE' }
    const p = permissoesDoResumo(niveis, ['visao'], ['stock'])
    expect(p.stock).toBe('NONE')
    expect(p.agenda).toBe('MANAGE')
    const rotulos = menuLabelsFor(BRANCH_MENU, p)
    expect(rotulos).not.toContain('Estoque')
    expect(rotulos).toContain('Agenda')
    // Relatórios sem aba marcada segue NONE.
    expect(permissoesDoResumo({ ...NO_PERMISSIONS, reports: 'VIEW' }, [], []).reports).toBe('NONE')
  })

  it('o resumo do editor usa a conta', () => {
    expect(ler('components/admin/roles-editor.tsx')).toMatch(/const permissions = permissoesDoResumo\(levels, reportTabs, foraDoPlano\)/)
  })
})

describe('a Equipe diz "A rede inteira", como o cadastro', () => {
  it('a coluna da abrangência', () => {
    const equipe = ler('app/admin/team/page.tsx')
    expect(equipe).toContain(`fala('A rede inteira')`)
    expect(equipe).not.toContain(`fala('Rede inteira')`)
  })
})

describe('a Auditoria da rede: as frases', () => {
  let id = 7000
  const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
    id: id--, criado_em: '2026-12-17T14:00:00.000Z', branch_id: 'bM', client_id: null, tabela: 'tags', operacao: 'criou',
    registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Caio', ator_tipo: 'membro',
    incompleto: false, ...x,
  })
  const nomes: NomesDaAuditoria = {
    clientes: { cR: 'Rita Moura', cA: 'Ana' }, membros: {}, unidades: { bM: 'Moinhos' },
    produtos: { p1: 'Creme', p2: 'Sérum' }, medidasDosProdutos: { p1: 'un' },
    motivosDoCancelamento: { ag1: 'Passou mal' },
  }

  it('"2 un de Creme voltaram ao estoque" (o verbo concorda com a quantidade)', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = [
      r({ tabela: 'financial_transactions', operacao: 'criou', client_id: 'cR',
        depois: { type: 'EXPENSE', amount: 180, category: 'Estorno', payment_method: 'PIX' } }),
      r({ tabela: 'stock_movements', operacao: 'criou', depois: { type: 'SALE_RETURN', quantity: 2, product_id: 'p1' } }),
      r({ tabela: 'product_sales', operacao: 'editou', client_id: 'cR', colunas: ['estornada_em'] }),
    ]
    expect(sp(fraseDoGrupo(linhas, nomes))).toContain('e 2 un de Creme voltaram ao estoque')
    const umSo = [linhas[0]!, r({ tabela: 'stock_movements', operacao: 'criou', depois: { type: 'SALE_RETURN', quantity: 1, product_id: 'p2' } }), linhas[2]!]
    expect(sp(fraseDoGrupo(umSo, nomes))).toContain('e 1 Sérum voltou ao estoque')
  })

  it('a venda de produto a receber diz o valor', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = [
      r({ tabela: 'financial_transactions', operacao: 'criou', client_id: 'cR',
        depois: { type: 'INCOME', amount: 89, is_paid: false, paid_at: null, category: 'Venda de produto' } }),
      r({ tabela: 'product_sale_items', operacao: 'criou' }),
      r({ tabela: 'stock_movements', operacao: 'criou', depois: { type: 'SALE', quantity: -1, product_id: 'p2' } }),
      r({ tabela: 'product_sales', operacao: 'criou', client_id: 'cR', depois: { price: 89, quantity: 1 } }),
    ]
    expect(sp(fraseDoGrupo(linhas, nomes))).toBe('Vendeu 1 Sérum, a receber (R$ 89,00) — Rita Moura')
  })

  it('preencher a maquininha de fábrica (a primeira da rede) é criar', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const primeira = r({ tabela: 'maquininhas', operacao: 'editou', branch_id: null, colunas: ['max_vezes', 'nome', 'taxas'],
      antes: { nome: 'Maquininha', taxas: {}, max_vezes: null }, depois: { nome: 'Stone', taxas: { 'DEBIT_CARD:1': 1.5 }, max_vezes: 6 } })
    expect(fraseDaAuditoria(primeira, nomes)).toBe('Criou a maquininha Stone')
    // A "Maquininha" que já tinha taxa é da rede: mudar é editar.
    const comTaxa = r({ ...primeira, antes: { nome: 'Maquininha', taxas: { 'DEBIT_CARD:1': 2 }, max_vezes: null } })
    expect(fraseDaAuditoria(comTaxa, nomes)).toBe('Editou a maquininha Stone (parcelar no crédito até, nome e taxas)')
  })

  it('desistir do atendimento diz que desistiu', async () => {
    const { fraseDoGrupo, fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const ag = r({ tabela: 'appointments', operacao: 'editou', client_id: 'cA', registro_id: 'ag1',
      colunas: ['cancellation_reason', 'cancelled_at', 'status'], antes: { status: 'IN_PROGRESS' }, depois: { status: 'CANCELLED' } })
    expect(fraseDaAuditoria(ag, nomes)).toBe('Desistiu do atendimento de Ana (motivo: Passou mal)')
    expect(fraseDoGrupo([r({ tabela: 'medical_record_entries', operacao: 'criou', client_id: 'cA', branch_id: null }), ag], nomes))
      .toMatch(/^Desistiu do atendimento de Ana/)
    // O agendamento que não começou segue "Cancelou o agendamento".
    const cancelado = r({ ...ag, antes: { status: 'CONFIRMED' } })
    expect(fraseDaAuditoria(cancelado, nomes)).toBe('Cancelou o agendamento de Ana (motivo: Passou mal)')
  })
})

describe('o rótulo em maiúsculas pequenas (.overline) sem o traço do Tailwind', () => {
  it('compilado como o app compila, a classe tem o estilo do sistema e nenhum text-decoration', async () => {
    const requerer = createRequire(join(WEB, 'package.json'))
    const tw = requerer('@tailwindcss/postcss')
    const postcss = createRequire(requerer.resolve('@tailwindcss/postcss'))('postcss')
    // O globals.css de verdade; o `@source` dos arquivos vira uma classe só, a que importa.
    const css = readFileSync(join(RAIZ, 'packages/nucleo/src/estilos/globals.css'), 'utf8')
      .replace('@import "tailwindcss";', '@import "tailwindcss" source(none);\n@source inline("overline");')
      .replace('@source "..";', '')
    const saida: string = (await postcss([tw({ base: WEB })]).process(css, { from: join(WEB, 'virtual.css') })).css
    const regras = saida.match(/[^{}]*\.overline\s*\{[^}]*\}/g) ?? []
    expect(regras.some(x => x.includes('text-transform: uppercase'))).toBe(true)
    expect(regras.filter(x => x.includes('text-decoration'))).toEqual([])
  })
})
