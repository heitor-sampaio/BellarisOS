import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FUNCIONALIDADES, funcionalidadeNoAr } from '@estetica-os/nucleo/lib/planos/recursos'
import { FUNCIONALIDADES_DE_USO, chaveDaTela, regrasDeUso } from '@estetica-os/nucleo/lib/uso/catalogo'
import { ADMIN_MENU, BRANCH_MENU } from '@/lib/menu'

/** O que conta como funcionalidade e como uso (o Heitor, 29/12/2026: "saber quais funcionalidades do sistema são mais usadas"). */
const chaves = FUNCIONALIDADES_DE_USO.map(f => f.chave)

describe('o catálogo do uso', () => {
  it('tem toda funcionalidade do plano que está no ar, sem repetir', () => {
    for (const f of FUNCIONALIDADES) expect(chaves.includes(f.chave), f.chave).toBe(funcionalidadeNoAr(f.chave))
    expect(new Set(chaves).size).toBe(chaves.length)
  })

  it('toda entrada do menu abre uma funcionalidade, menos Configurações (que se conta por aba)', () => {
    for (const e of [...ADMIN_MENU, ...BRANCH_MENU.map(b => ({ ...b, href: `/unidade${b.href}` }))]) {
      if (e.key === 'settings' || (e.recurso && !funcionalidadeNoAr(e.recurso))) continue
      const [caminho, busca] = e.href.split('?')
      expect(chaveDaTela(caminho!, new URLSearchParams(busca)), e.href).not.toBeNull()
    }
  })

  it.each([
    ['/admin/agenda', '', 'agenda'],
    ['/centro/agenda/7f0c', '', 'agenda'],
    ['/admin/clients', '', 'clientes'],
    ['/centro/clients/7f0c', '', 'clientes'],
    ['/centro/clients/7f0c', 'aba=fichas', 'prontuario'],
    ['/centro/clients/7f0c', 'aba=prontuario', 'prontuario'],
    ['/centro/clients/7f0c', 'aba=documentos', 'documentos'],
    ['/admin/financeiro', '', 'financeiro'],
    ['/admin/financeiro/comissoes', '', 'comissoes'],
    ['/admin/notificacoes/publicos/novo', '', 'campanhas'],
    ['/admin/settings', 'tab=permissions', 'cargos'],
    ['/centro/settings', 'tab=fidelidade', 'fidelidade'],
    ['/centro/settings', 'tab=lgpd', 'lgpd'],
    ['/admin/settings', '', null],
    ['/admin/branches', '', null],
    ['/admin/agendamentos', '', null],
    ['/centro/cliente/home', '', null],
    ['/', '', null],
  ])('%s?%s abre %s', (caminho, busca, chave) => {
    expect(chaveDaTela(caminho, new URLSearchParams(busca))).toBe(chave)
  })

  it('toda tabela das regras é auditada, e a regra diz o que a pessoa fez', () => {
    const dir = join(__dirname, '../../../supabase/migrations')
    const sql = readdirSync(dir).filter(f => f >= '20261116').map(f => readFileSync(join(dir, f), 'utf8')).join('\n')
    for (const r of regrasDeUso()) {
      if (!r.tabela) { expect(r.fonte, r.chave).toBeTruthy(); continue }
      expect(sql.includes(`'${r.tabela}'`) || sql.includes(`on private.${r.tabela}`) || sql.includes(`on public.${r.tabela}`), r.tabela).toBe(true)
      expect(r.operacoes!.length, r.chave).toBeGreaterThan(0)
      // Editar sem dizer a coluna contaria a mudança que o sistema faz por tabela.
      expect(new Set(r.operacoes)).not.toContain('entrou')
    }
  })

  it('o gesto se separa do efeito na mesma tabela (revisão de 29/12)', () => {
    const de = (chave: string, tabela: string) => regrasDeUso().filter(r => r.chave === chave && r.tabela === tabela)
    // Concluir o atendimento sempre cria a linha da evolução; só a escrita é uso do Prontuário.
    expect(de('prontuario', 'medical_record_entries').find(r => r.operacoes!.includes('criou'))?.quando).toBe('evolucao_escrita')
    // A primeira ficha de saúde nasce num prontuário novo.
    expect(de('prontuario', 'medical_records')[0]).toMatchObject({ operacoes: ['criou', 'editou'], colunas: ['general_anamnesis'] })
    // Agendar com o envio da ficha ligado cria o pedido sozinho.
    expect(de('prontuario', 'pre_atendimentos')).toEqual([])
    // Iniciar e concluir não são gestos da Agenda.
    const situacoes = de('agenda', 'appointments').find(r => r.situacoes)!.situacoes!
    expect(situacoes).toEqual(['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'CANCELLED', 'NO_SHOW'])
    // O nome da cliente se copia para a oportunidade.
    expect(de('oportunidades', 'leads').flatMap(r => r.colunas ?? [])).not.toContain('name')
    // Usar a sessão do pacote ou a unidade do pré-pago é voltar a usar.
    expect(de('pacotes', 'package_sessions')).toEqual([expect.objectContaining({ operacoes: ['editou'], situacoes: ['USED'] })])
    expect(de('pre_pago', 'procedure_sale_units')).toEqual([expect.objectContaining({ operacoes: ['editou'], situacoes: ['USADA'] })])
    // O prêmio da indicação e a entrega do voucher saem sozinhos.
    expect(de('fidelidade', 'loyalty_vouchers').find(r => r.operacoes!.includes('criou') && !r.ator)?.quando).toBe('voucher_dado')
    expect(de('estoque', 'stock_movements')[0]?.quando).toBe('ajuste_a_mao')
  })

  it('o que nasce por efeito de outra coisa não é uso', () => {
    const tabelas = regrasDeUso().map(r => r.tabela)
    for (const efeito of ['comandas', 'commissions', 'loyalty_transactions', 'issued_documents']) expect(tabelas).not.toContain(efeito)
    expect(regrasDeUso().find(r => r.tabela === 'stock_movements')?.tipos).not.toContain('PROCEDURE_USAGE')
    expect(regrasDeUso().find(r => r.tabela === 'stock_movements')?.tipos).not.toContain('SALE')
  })
})
