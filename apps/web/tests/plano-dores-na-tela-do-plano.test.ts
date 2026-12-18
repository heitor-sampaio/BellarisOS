import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'
import { veAsDoresNoPlano, editaAsDoresNoPlano, RECUSA_DAS_DORES_NO_PLANO } from '@/lib/plano-de-tratamento/dores-do-plano'

/**
 * R114-4 + R124 (o Heitor, 18/12: "Também edita, para quem tem Atendimento e
 * Prontuário em Gerenciar, gravando como correção no histórico do registro").
 * O "Aceitar plano" e o "Cliente vai pensar" do plano que veio de uma avaliação
 * pediam "Registre as dores/queixas do cliente antes de enviar.", e a tela do
 * plano não tinha o campo. Ela mostra as dores do registro da avaliação a quem
 * vê o clínico e deixa editar a quem tem os dois módulos em Gerenciar; no
 * atendimento concluído, a gravação é a correção do registro (a versão de antes
 * fica em `prontuario_versoes`).
 */

const UNIDADE = '00000000-0000-0000-0000-00000000000a'
const OUTRA   = '00000000-0000-0000-0000-00000000000b'
type Ctx = Parameters<typeof editaAsDoresNoPlano>[0]
const membro = (p: Partial<ResolvedPermissions>, over: Partial<Ctx> = {}): Ctx =>
  ({ isNetworkAdmin: false, permissions: { ...NO_PERMISSIONS, ...p } as ResolvedPermissions, branchId: UNIDADE, unidades: [UNIDADE], ...over })
const raiz = join(__dirname, '..')
const ler = (f: string) => { try { return readFileSync(join(raiz, f), 'utf8') } catch { return '' } }

describe('R124: quem vê e quem edita as dores na tela do plano', () => {
  it('vê quem vê o clínico (o Prontuário em Ver)', () => {
    expect(veAsDoresNoPlano(membro({ medical_records: 'VIEW' }))).toBe(true)
    expect(veAsDoresNoPlano(membro({ atendimento: 'MANAGE' }))).toBe(false)
  })
  it('edita quem tem o Atendimento E o Prontuário em Gerenciar, com a unidade do plano ao alcance', () => {
    expect(editaAsDoresNoPlano(membro({ atendimento: 'MANAGE', medical_records: 'MANAGE' }), UNIDADE)).toBe(true)
    expect(editaAsDoresNoPlano(membro({ atendimento: 'MANAGE', medical_records: 'VIEW' }), UNIDADE)).toBe(false)
    expect(editaAsDoresNoPlano(membro({ atendimento: 'VIEW', medical_records: 'MANAGE' }), UNIDADE)).toBe(false)
    expect(editaAsDoresNoPlano(membro({ atendimento: 'MANAGE', medical_records: 'MANAGE' }), OUTRA)).toBe(false)
    expect(editaAsDoresNoPlano(membro({ atendimento: 'MANAGE', medical_records: 'MANAGE' }, { branchId: null, unidades: null }), OUTRA)).toBe(true)
  })
  it('a recusa fala em permissão', () => {
    expect(RECUSA_DAS_DORES_NO_PLANO).toBe('Editar as dores pede o Atendimento e o Prontuário em Gerenciar.')
  })
})

describe('R124: a action grava pelo caminho certo', () => {
  const a = ler('actions/dores-do-plano.ts')
  const salvar = a.slice(a.indexOf('export async function salvarDoresDoPlano'))
  it('trava na action: os dois módulos, a rede e a unidade', () => {
    expect(salvar).toMatch(/editaAsDoresNoPlano\(ctx, plano\.branch_id\)/)
    expect(salvar).toMatch(/RECUSA_DAS_DORES_NO_PLANO/)
    expect(a).toMatch(/\.eq\('branches\.tenant_id', ctx\.tenantId!\)/)
  })
  it('o concluído vai pela correção do registro, com as dores', () => {
    expect(salvar).toMatch(/corrigirRegistro\(admin, ctx, [^,]+, \{ queixas/)
  })
  it('a leitura registra o acesso ao prontuário', () => {
    expect(a).toMatch(/registrarAcessoAoProntuario\(ctx, [^,]+, 'plano'/)
  })
  it('a correção aceita as dores', () => {
    expect(ler('lib/prontuario/corrigir.ts')).toMatch(/queixas\?:\s+string \| null/)
  })
})

describe('R124: a função da correção guarda as dores de antes', () => {
  const pasta = join(raiz, '..', '..', 'supabase', 'migrations')
  const ultima = readdirSync(pasta).filter(f => f.endsWith('.sql')).sort()
    .filter(f => /function public\.prontuario_corrigir_registro/.test(readFileSync(join(pasta, f), 'utf8'))).pop()
  const sql = ultima ? readFileSync(join(pasta, ultima), 'utf8') : ''
  it('a versão tem a coluna das dores, e a função troca e guarda as dores', () => {
    expect(sql).toMatch(/alter table public\.prontuario_versoes add column if not exists queixas text/)
    expect(sql).toMatch(/p_campos \? 'queixas'/)
    expect(sql).toMatch(/insert into public\.prontuario_versoes \([^)]*queixas/)
  })
})

describe('R124: a tela do plano tem o campo', () => {
  it('o plano aberto mostra as dores', () => {
    expect(ler('components/branch/planejamento-tratamento.tsx')).toMatch(/<DoresDoPlano /)
  })
  it('a versão de antes mostra as dores', () => {
    expect(ler('lib/prontuario/anotacoes-e-versoes.ts')).toMatch(/queixas/)
    expect(ler('components/branch/anotacoes-do-atendimento.tsx')).toMatch(/v\.queixas/)
  })
})
