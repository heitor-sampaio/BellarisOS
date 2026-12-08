import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * D3 da 71ª simulação (2026-12-08), a Auditoria (plataforma AD-23: "a sessão
 * do pacote da unidade A usada na conclusão da unidade B não aparece na A";
 * AD-26: a hora de cada linha no fuso da unidade dela).
 *
 * Na rede Camapu (Vila Rica, horário de Cuiabá; Santana do Araguaia, horário
 * de Brasília), o pacote da C02 foi vendido em Vila Rica e a sessão 2 feita
 * em Santana pela Dra. Sueli; o plano da C03 foi vendido em Vila Rica e a
 * sessão 1 agendada em Santana pela Rosimar. No banco (07/12):
 * - a conclusão em Santana juntava "Usou a sessão do pacote" e "Editou o
 *   pacote da cliente (sessões usadas)" com a unidade da VENDA: a gravação
 *   ficava em Santana, mas essas duas linhas diziam Vila Rica, no relógio de
 *   Cuiabá;
 * - a sessão do plano ligada ao agendamento de Santana ficava inteira em Vila
 *   Rica: o gatilho de `treatment_plan_sessions` não guardava o agendamento,
 *   e a leitura não tinha como achar a unidade dele (a do pacote, sim: D12 da
 *   35ª).
 * A unidade é a da gravação: as linhas do pacote e do plano numa gravação de
 * outra unidade levam a dela, e a sessão do plano ligada a um agendamento leva
 * a dele, como a do pacote.
 */
const MIGRATIONS = path.resolve(__dirname, '..', '..', '..', 'supabase', 'migrations')
let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-07T17:50:21.284Z', branch_id: null, client_id: 'c2', tabela: 'appointments', operacao: 'editou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'uS', ator_nome: 'Dra. Sueli', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes = {
  clientes: { c2: 'C02', c3: 'C03' }, membros: {}, unidades: { bVR: 'Camapu Vila Rica', bS: 'Camapu Santana do Araguaia' },
  fusos: { bVR: 'America/Cuiaba', bS: 'America/Sao_Paulo' },
  unidadesDosAgendamentos: { agS: 'bS', agS3: 'bS' },
} as unknown as NomesDaAuditoria

const conclusao = [
  r({ tabela: 'appointments', branch_id: 'bS', registro_id: 'agS', colunas: ['aconteceu_em', 'completed_at', 'status'] }),
  r({ tabela: 'medical_record_entries', operacao: 'criou', registro_id: 'm1' }),
  r({ tabela: 'package_sessions', branch_id: 'bVR', registro_id: 'ps2', colunas: ['status', 'used_at'], antes: { status: 'AVAILABLE' }, depois: { status: 'USED' } }),
  r({ tabela: 'client_packages', branch_id: 'bVR', registro_id: 'cp1', colunas: ['used_sessions'] }),
  r({ tabela: 'commissions', operacao: 'criou', branch_id: 'bS', registro_id: 'k1' }),
]

describe('D3: o pacote usado na conclusão de outra unidade', () => {
  it('cada linha da gravação diz a unidade dela, Santana, também no CSV', async () => {
    const { gruposDaAuditoria, linhasDoCsvDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria(conclusao, nomes, '/admin/auditoria', null)
    expect(g!.unidade).toBe('Camapu Santana do Araguaia')
    expect(g!.detalhes.map(d => d.unidade)).not.toContain('Camapu Vila Rica')
    expect(linhasDoCsvDaAuditoria(conclusao, nomes).map(l => l.unidade)).not.toContain('Camapu Vila Rica')
  })

  it('o filtro de Vila Rica não a traz; o de Santana, sim', async () => {
    const { gravacoesDaUnidade } = await import('@/lib/auditoria/frase')
    expect(gravacoesDaUnidade(conclusao, nomes, 'bVR')).toHaveLength(0)
    expect(gravacoesDaUnidade(conclusao, nomes, 'bS')).toHaveLength(conclusao.length)
  })

  it('a venda do pacote, numa gravação da própria unidade, continua nela', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const venda = [
      r({ criado_em: '2026-12-07T17:46:29.862Z', tabela: 'client_packages', operacao: 'criou', branch_id: 'bVR', registro_id: 'cp1', ator_nome: 'Edileuza', ator_user_id: 'uE' }),
      r({ criado_em: '2026-12-07T17:46:29.862Z', tabela: 'package_sessions', operacao: 'criou', branch_id: 'bVR', registro_id: 'ps1', ator_nome: 'Edileuza', ator_user_id: 'uE' }),
    ]
    const [g] = gruposDaAuditoria(venda, nomes, '/admin/auditoria', null)
    expect(g!.detalhes.map(d => d.unidade)).toEqual(['Camapu Vila Rica', 'Camapu Vila Rica'])
  })
})

describe('D3: a sessão do plano ligada ao agendamento de outra unidade', () => {
  const ligou = [r({
    criado_em: '2026-12-07T18:01:04.623Z', client_id: 'c3', tabela: 'treatment_plan_sessions', branch_id: 'bVR', registro_id: 'tp1',
    colunas: ['appointment_id'], antes: { appointment_id: null }, depois: { appointment_id: 'agS3' }, ator_nome: 'Rosimar', ator_user_id: 'uR',
  })]

  it('leva a unidade do agendamento: Santana, e o filtro de Vila Rica não a traz', async () => {
    const { gruposDaAuditoria, gravacoesDaUnidade } = await import('@/lib/auditoria/frase')
    expect(gruposDaAuditoria(ligou, nomes, '/admin/auditoria', null)[0]!.unidade).toBe('Camapu Santana do Araguaia')
    expect(gravacoesDaUnidade(ligou, nomes, 'bVR')).toHaveLength(0)
    expect(gravacoesDaUnidade(ligou, nomes, 'bS')).toHaveLength(1)
  })

  it('a leitura busca a unidade dos agendamentos ligados às sessões do plano', () => {
    const leitura = fs.readFileSync(path.resolve(__dirname, '..', 'lib', 'auditoria', 'leitura.ts'), 'utf8')
    expect(leitura).toMatch(/\['package_sessions', 'treatment_plan_sessions'\]\.includes\(r\.tabela\)/)
  })

  it('o gatilho de treatment_plan_sessions guarda o agendamento (só o id)', () => {
    const sql = fs.readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
      .map(f => fs.readFileSync(path.join(MIGRATIONS, f), 'utf8')).join('\n')
    const ultimo = [...sql.matchAll(/create trigger auditoria_upd after update on public\.treatment_plan_sessions[\s\S]*?private\.auditar\(([^)]*)\)/g)].pop()
    expect(ultimo?.[1]).toMatch(/'appointment_id'/)
  })
})
