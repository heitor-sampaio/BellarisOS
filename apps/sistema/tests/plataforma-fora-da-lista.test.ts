import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { semAcesso } from '@estetica-os/nucleo/lib/sem-acesso'

/**
 * Os vistos fora da lista da Conferência 2, etapa 9 (docs/para-o-heitor.md
 * §82), que o Heitor mandou corrigir (17/12, "Corrigir"), no sistema:
 * - o GERENTE que digita o endereço de "Nova rede" lê a recusa em português;
 * - apagar o CPF ou CNPJ de uma rede com cobrança no Asaas é recusado;
 * - "O que pode usar" soma os adicionais contratados (o WhatsApp extra);
 * - "Mudar plano" com o valor em branco diz o que falta.
 *
 * A action roda de verdade (`editarRede`); o que fala com fora (o cliente
 * admin do Supabase, a sessão da plataforma, a auditoria, o Asaas, o cache)
 * é falso.
 */

interface Estado {
  rede: Record<string, unknown> | null
  assinatura: Record<string, unknown> | null
  atualizados: { tabela: string; linha: Record<string, unknown> }[]
  asaas: string[]
}
const estado: Estado = { rede: null, assinatura: null, atualizados: [], asaas: [] }

function consulta(tabela: string) {
  const linha = () => (tabela === 'tenants' ? estado.rede : tabela === 'tenant_subscriptions' ? estado.assinatura : null)
  const q: Record<string, unknown> = {
    select: () => q, eq: () => q, limit: () => q,
    maybeSingle: () => Promise.resolve({ data: linha(), error: null }),
    single: () => Promise.resolve({ data: linha(), error: null }),
    update: (l: Record<string, unknown>) => {
      estado.atualizados.push({ tabela, linha: l })
      const r: Record<string, unknown> = { eq: () => r, select: () => r, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) }
      return r
    },
    then: (ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) => Promise.resolve({ data: linha(), error: null }).then(ok, falha),
  }
  return q
}

vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => consulta(t) }) }))
vi.mock('@estetica-os/nucleo/lib/plataforma/contexto', () => ({
  getPlatformContext: async () => ({ staffId: '00000000-0000-4000-8000-0000000000ff', papel: 'ADMIN' }),
}))
vi.mock('@estetica-os/nucleo/lib/plataforma/auditoria', () => ({ registrarNaPlataforma: async () => {} }))
vi.mock('@estetica-os/nucleo/lib/plataforma/expirar-no-app-da-rede', () => ({ expirarEm: async () => {}, expirarNoAppDaRede: async () => {} }))
vi.mock('@estetica-os/nucleo/lib/suporte/avisos', () => ({ avisarQuemAdministraARede: async () => {} }))
vi.mock('@/lib/redes/cobranca', () => ({
  levarDadosAoAsaas: async (id: string) => { estado.asaas.push(id) },
  ativarCobranca: async () => {}, levarValorAoAsaas: async () => {}, encerrarCobranca: async () => {},
  sincronizarCobranca: async () => 0, hojeEmSP: () => '2026-12-17', diaEmSP: () => '2026-12-17', religarSeOCancelamentoSaiu: async () => {},
}))
vi.mock('@/lib/asaas/cliente', () => ({
  configDoAsaas: () => null, atualizarVencimentoDaAssinatura: async () => {}, atualizarVencimentoDaCobranca: async () => {}, cobrancasDaAssinatura: async () => [],
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))

const REDE = '00000000-0000-4000-8000-00000000a001'
const DADOS = { nome: 'Rede Teste', documento: '', email: 'rede@exemplo.com', telefone: null }

beforeEach(() => {
  estado.rede = { name: 'Rede Teste', document: '12345678000195', email: 'rede@exemplo.com', phone: null }
  estado.assinatura = null
  estado.atualizados = []
  estado.asaas = []
})

describe('o GERENTE em "Nova rede" pelo endereço (o Heitor, 17/12, fora da lista)', () => {
  it('a tela de erro do painel diz a recusa em português, sem o "Tentar de novo"', async () => {
    const { default: Erro } = await import('../app/(painel)/error')
    const html = renderToStaticMarkup(createElement(Erro, { error: semAcesso(), reset: () => {} }))
    expect(html).toContain('Você não tem acesso a esta área')
    expect(html).not.toContain('Tentar de novo')
  })

  it('o erro que não é de acesso diz que algo deu errado e deixa tentar de novo', async () => {
    const { default: Erro } = await import('../app/(painel)/error')
    const html = renderToStaticMarkup(createElement(Erro, { error: new Error('x'), reset: () => {} }))
    expect(html).toContain('Algo deu errado')
    expect(html).toContain('Tentar de novo')
  })
})

describe('o CPF ou CNPJ de rede com cobrança no Asaas não fica em branco (o Heitor, 17/12, fora da lista)', () => {
  it('com a cobrança ligada, apagar o documento é recusado e nada se grava', async () => {
    estado.assinatura = { cobranca: 'ativa' }
    const { editarRede } = await import('@/actions/sistema')
    const r = await editarRede(REDE, DADOS)
    expect(r).toEqual({ ok: false, error: 'A rede tem cobrança no Asaas: o CPF ou CNPJ não pode ficar em branco.' })
    expect(estado.atualizados).toEqual([])
    expect(estado.asaas).toEqual([])
  })

  it('sem cobrança, o documento pode ficar em branco', async () => {
    estado.assinatura = { cobranca: 'sem_cobranca' }
    const { editarRede } = await import('@/actions/sistema')
    const r = await editarRede(REDE, DADOS)
    expect(r).toEqual({ ok: true })
    expect(estado.atualizados).toHaveLength(1)
  })

  it('com a cobrança ligada, trocar o documento por outro válido continua valendo', async () => {
    estado.assinatura = { cobranca: 'ativa' }
    const { editarRede } = await import('@/actions/sistema')
    const r = await editarRede(REDE, { ...DADOS, documento: '11.222.333/0001-81' })
    expect(r).toEqual({ ok: true })
  })
})

describe('"O que pode usar" e o valor do plano (o Heitor, 17/12, fora da lista)', () => {
  const recursos = {
    funcionalidades: [], limites: { unidades: 1, membros: 5, whatsapp: 1 }, adicionais: {},
  } as unknown as import('@estetica-os/nucleo/lib/planos/recursos').RecursosDoPlano

  it('o limite de números de WhatsApp soma as conexões contratadas', async () => {
    const { oQuePodeUsar } = await import('@/lib/redes/bloco-da-assinatura')
    const texto = oQuePodeUsar({ recursos, adicionais: { whatsapp: { quantidade: 2, valor_centavos: 5000 } } })
    expect(texto).toContain('números de whatsapp: 3')
    expect(oQuePodeUsar({ recursos, adicionais: {} })).toContain('números de whatsapp: 1')
    expect(oQuePodeUsar(null)).toBe('Tudo liberado (sem plano)')
  })

  it('o valor em branco diz que falta o valor; o valor que não é número segue "Valor inválido."', async () => {
    const { recusaDoValorMensal } = await import('@/lib/redes/bloco-da-assinatura')
    expect(recusaDoValorMensal('')).toBe('Diga o valor mensal.')
    expect(recusaDoValorMensal('   ')).toBe('Diga o valor mensal.')
    expect(recusaDoValorMensal('abc')).toBe('Valor inválido.')
    expect(recusaDoValorMensal('199,90')).toBeNull()
  })

  it('o bloco da assinatura usa os dois', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const bloco = readFileSync(join(__dirname, '..', 'components', 'sistema', 'blocos-da-rede.tsx'), 'utf8')
    expect(bloco).toMatch(/O que pode usar: \{oQuePodeUsar\(assinatura \?\? null\)\}/)
    expect(bloco).toMatch(/recusaDoValorMensal\(valor\)/)
  })
})
