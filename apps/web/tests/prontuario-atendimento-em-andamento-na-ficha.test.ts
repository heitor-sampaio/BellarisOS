import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TenantContext } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'

/**
 * D5 e A10 da 54ª simulação (AT-03, UM4; CLAUDE.md §11: "o clínico (ficha de
 * saúde, evolução, fotos) é do Prontuário em Gerenciar, sem precisar atender";
 * Decisão B4 da 54ª, decisão do Claude, 01/12). A tela do atendimento pede o
 * Atendimento em Ver (UM1, o Heitor, 23/11) — quem tem o Prontuário em
 * Gerenciar e não tem o Atendimento era barrada nela e não escrevia a evolução
 * nem punha as fotos do atendimento em andamento. O atendimento EM ANDAMENTO
 * aparece na aba Prontuário da ficha, com a evolução, as fotos e a ficha de
 * atendimento para escrever; e quem chega à tela do atendimento sem o
 * Atendimento, com o Prontuário, é levada à aba Prontuário da ficha.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@/actions/appointments', () => ({ saveDraftNotes: async () => ({ success: true }) }))
vi.mock('@/actions/client-documents', () => ({ enviarDocumentoACliente: async () => ({}), deleteClientDocument: async () => ({}) }))
vi.mock('@/components/branch/client-documents-tab', () => ({ UploadForm: () => null }))

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

function ctx(perm: Partial<TenantContext['permissions']>, unidades: string[] | null = null): TenantContext {
  return {
    userId: 'auth-1', internalUserId: 'user-1', userName: 'Irandi', roleLabel: 'Cargo',
    tenantId: 'tenant-1', branchId: unidades?.[0] ?? null, unidades, role: 'BRANCH_ADMIN', roleId: 'role-1', clientId: null,
    permissions: { ...NO_PERMISSIONS, ...perm }, reportTabs: [], providesServices: false,
    isNetworkAdmin: false, isClient: false,
  } as TenantContext
}

const FICHA = { name: 'Ficha do peeling', schema: { rows: [{ id: 'r1', fields: [{ id: 'pele', type: 'text', label: 'Pele' }] }] } }

describe('o atendimento em andamento na aba Prontuário', () => {
  it('entra com a ficha de hoje do procedimento, o que já foi salvo e a marca de em andamento', async () => {
    const { registrosEmAndamento } = await import('@/lib/prontuario/em-andamento')
    const r = registrosEmAndamento([
      { id: 'a1', branchId: 'b1', scheduledAt: '2026-12-01T13:00:00Z', procedureName: 'Peeling', fichaAtual: FICHA,
        registro: { notes: 'Pele reativa', intercurrences: null, queixas: null, form_data: { ficha: { answers: { pele: 'oleosa' } } } } },
      { id: 'a2', branchId: 'b2', scheduledAt: '2026-12-01T14:00:00Z', procedureName: 'Limpeza', fichaAtual: null, registro: null },
    ], ctx({ medical_records: 'MANAGE' }, ['b1']))
    expect(r).toHaveLength(2)
    const a1 = r.find(e => e.appointmentId === 'a1')!
    expect(a1.emAndamento).toBe(true)
    expect(a1.concluido).toBe(false)
    expect(a1.evolucao).toBe('Pele reativa')
    expect(a1.ficha?.name).toBe('Ficha do peeling')
    expect(a1.ficha?.answers).toEqual({ pele: 'oleosa' })
    expect(a1.diaDoAtendimento).toBe('01/12/2026')
    // Escreve quem tem o Prontuário em Gerenciar com a unidade ao alcance (saveDraftNotes confere o mesmo).
    expect(a1.escreve).toBe(true)
    const a2 = r.find(e => e.appointmentId === 'a2')!
    expect(a2.ficha).toBeNull()
    expect(a2.escreve, 'a unidade fora do alcance só se lê').toBe(false)
  })

  it('o Prontuário em Ver lê o em andamento, sem escrever', async () => {
    const { registrosEmAndamento } = await import('@/lib/prontuario/em-andamento')
    const [e] = registrosEmAndamento([
      { id: 'a1', branchId: 'b1', scheduledAt: '2026-12-01T13:00:00Z', procedureName: 'Peeling', fichaAtual: FICHA, registro: null },
    ], ctx({ medical_records: 'VIEW' }))
    expect(e!.escreve).toBe(false)
  })

  it('o cartão do em andamento escreve a evolução e as intercorrências, com "Salvar evolução"', async () => {
    const { RegistroEmAndamento } = await import('@/components/branch/registro-em-andamento')
    const html = renderToStaticMarkup(createElement(RegistroEmAndamento, {
      appointmentId: 'a1', evolucao: 'Pele reativa', intercorrencias: null,
    }))
    expect(html).toContain('data-registro-em-andamento')
    expect(html).toContain('Salvar evolução')
    expect(html).toContain('Pele reativa')
    expect(html).toMatch(/<textarea[^>]*>/)
    expect(fonte('components/branch/registro-em-andamento.tsx')).toMatch(/saveDraftNotes/)
  })

  it('a aba Prontuário oferece a quem escreve a evolução, a ficha e o anexar das fotos do em andamento', () => {
    const f = fonte('components/branch/client-profile.tsx')
    const aba = f.slice(f.indexOf("{tab === 'fichas' && ("))
    expect(aba).toMatch(/entry\.emAndamento && entry\.escreve[\s\S]{0,120}<RegistroEmAndamento/)
    expect(aba).toMatch(/<FotosDoAtendimento embutido[\s\S]{0,400}podeAnexar=\{!!\(entry\.emAndamento && entry\.escreve && podeAnexarClinico\)\}/)
    expect(aba).toMatch(/canEdit=\{!!\(entry\.emAndamento && entry\.escreve\)\}/)
  })

  it('as duas fichas da cliente leem o em andamento na aba Prontuário, sem repetir o registro dele', () => {
    for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const p = fonte(pagina)
      expect(p, pagina).toMatch(/noProntuario \? await lerOsEmAndamento\(/)
      expect(p, pagina).toMatch(/mreEntries\.filter\(e => !idsEmAndamento\.has/)
    }
  })

  it('o em andamento sem nada salvo anexa a foto pelo cartão, mas a lista fica só nos Anexos clínicos (PR1b); salvo, a foto mora no cartão', async () => {
    const { registrosEmAndamento } = await import('@/lib/prontuario/em-andamento')
    const [semRegistro, comRegistro] = registrosEmAndamento([
      { id: 'a1', branchId: 'b1', scheduledAt: '2026-12-01T14:00:00Z', procedureName: 'Peeling', fichaAtual: null, registro: null },
      { id: 'a2', branchId: 'b1', scheduledAt: '2026-12-01T13:00:00Z', procedureName: 'Peeling', fichaAtual: null,
        registro: { notes: 'x', intercurrences: null, queixas: null, form_data: null } },
    ], ctx({ medical_records: 'MANAGE' }))
    expect(semRegistro!.temRegistro).toBe(false)
    expect(comRegistro!.temRegistro).toBe(true)
    const f = fonte('components/branch/client-profile.tsx')
    expect(f).toMatch(/registrosNoProntuario = new Set\(recordForms\.filter\(r => !r\.emAndamento \|\| r\.temRegistro\)/)
    // A foto só vai ao cartão do registro que existe: sem nada salvo, ela fica só nos anexos.
    expect(f).toMatch(/fotosDoRegistro = \(appointmentId: string\): FotoDoAtendimento\[\] => anexosClinicos\s*\.filter\(d => ehFotoDeRegistro\(d\) && d\.appointmentId === appointmentId\)/)
    expect(f).toMatch(/<FotosDoAtendimento embutido[\s\S]{0,400}semLista=\{!!\(entry\.emAndamento && !entry\.temRegistro\)\}/)

    const { FotosDoAtendimento } = await import('@/components/branch/fotos-do-atendimento')
    const html = renderToStaticMarkup(createElement(FotosDoAtendimento, {
      embutido: true, semLista: true, fotos: [], clientId: 'c1', branchId: 'b1', slug: 'u', appointmentId: 'a1',
      podeAnexar: true, portalNoPlano: true,
    }))
    expect(html).toContain('Anexar foto')
    expect(html, 'sem a lista, nem o "nenhuma foto" (ela pode estar nos anexos)').not.toContain('Nenhuma foto neste atendimento.')
  })

  it('A10: sem o Atendimento e com o Prontuário, a tela do atendimento leva à aba Prontuário da ficha', () => {
    const s = fonte('app/_shared/sessao-de-atendimento.tsx')
    const i = s.indexOf('if (!veOAtendimento && !pessoal) throw semAcesso()')
    const antes = s.slice(0, i)
    expect(antes).toMatch(/!veOAtendimento && !pessoal && podeVerClinico\(ctx\)/)
    expect(antes).toMatch(/redirect\(`\$\{[^`]*\}\/clients\/\$\{[^`]*\}\?aba=fichas`\)/)
  })
})
