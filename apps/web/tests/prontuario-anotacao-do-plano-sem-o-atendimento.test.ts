import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TenantContext } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'
import { anotacoesParaATela } from '@/lib/prontuario/anotacoes-dos-planos'
import { soOProntuarioDaFicha } from '@/lib/clientes/ficha-so-do-prontuario'
import type { ClientProfileProps } from '@/components/branch/client-profile'

/**
 * A6 da 50ª (PT-02; CLAUDE.md §11: "o clínico … é do Prontuário em Gerenciar,
 * sem precisar atender"; decisão do Claude, 29/11): a anotação clínica do plano
 * (as "Observações de quem atende") vai a quem tem o Prontuário na aba
 * Prontuário da ficha. Quem tinha o Prontuário sem o Atendimento não a achava
 * em lugar nenhum: os Tratamentos pedem o Atendimento (`getPlanosDoCliente`).
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

function ctx(perm: Partial<TenantContext['permissions']>, unidades: string[] | null = null): TenantContext {
  return {
    userId: 'auth-1', internalUserId: 'user-1', userName: 'Fulana', roleLabel: 'Cargo',
    tenantId: 'tenant-1', branchId: unidades?.[0] ?? null, unidades, role: 'BRANCH_ADMIN', roleId: 'role-1', clientId: null,
    permissions: { ...NO_PERMISSIONS, ...perm }, reportTabs: [], providesServices: false,
    isNetworkAdmin: false, isClient: false,
  } as TenantContext
}

const linhas = [
  { id: 'p1', name: 'Plano facial', created_at: '2026-11-20T13:00:00Z', branch_id: 'b1', professional_notes: 'Evitar ácido na primeira sessão' },
  { id: 'p2', name: null, created_at: '2026-11-25T13:00:00Z', branch_id: 'b2', professional_notes: 'Da outra unidade' },
  { id: 'p3', name: 'Sem nota', created_at: '2026-11-26T13:00:00Z', branch_id: 'b1', professional_notes: '   ' },
]

describe('as anotações dos planos que vão à aba Prontuário', () => {
  it('quem tem o Prontuário, sem o Atendimento, recebe a anotação (a mais nova primeiro)', () => {
    expect(anotacoesParaATela(ctx({ medical_records: 'MANAGE' }), linhas)).toEqual([
      { planoId: 'p2', nome: null, criadoEm: '2026-11-25T13:00:00Z', texto: 'Da outra unidade' },
      { planoId: 'p1', nome: 'Plano facial', criadoEm: '2026-11-20T13:00:00Z', texto: 'Evitar ácido na primeira sessão' },
    ])
  })
  it('sem o Prontuário, nada (mesmo com o Atendimento)', () => {
    expect(anotacoesParaATela(ctx({ atendimento: 'MANAGE', clients: 'MANAGE' }), linhas)).toEqual([])
  })
  it('só os planos das unidades ao alcance', () => {
    expect(anotacoesParaATela(ctx({ medical_records: 'VIEW' }, ['b1']), linhas).map(a => a.planoId)).toEqual(['p1'])
  })
})

describe('a aba Prontuário mostra as anotações dos planos', () => {
  it('as duas fichas leem as anotações só na aba Prontuário e as passam à tela', () => {
    for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const p = fonte(pagina)
      expect(p, pagina).toMatch(/noProntuario \? await anotacoesDosPlanos\(/)
      expect(p, pagina).toMatch(/anotacoesDosPlanos=\{/)
    }
  })
  it('a tela desenha o bloco na aba Prontuário', () => {
    const tela = fonte('components/branch/client-profile.tsx')
    const aba = tela.slice(tela.indexOf("{tab === 'fichas' && ("))
    expect(aba).toMatch(/data-anotacoes-dos-planos/)
  })
  it('a ficha só do prontuário leva as anotações (são o clínico)', () => {
    const anotacoes = [{ planoId: 'p1', nome: null, criadoEm: '2026-11-20T13:00:00Z', texto: 'x' }]
    const so = soOProntuarioDaFicha({ client: { id: 'c1', name: 'P', isActive: true, createdAt: '' }, anotacoesDosPlanos: anotacoes } as unknown as ClientProfileProps)
    expect(so.anotacoesDosPlanos).toBe(anotacoes)
  })
})
