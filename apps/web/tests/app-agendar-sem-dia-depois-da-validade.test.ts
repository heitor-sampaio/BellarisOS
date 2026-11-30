import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { creditosDoCliente } from '@/lib/creditos/credito'
import { jaPagoNoApp } from '@/lib/creditos/pago-no-app'
import { recusaDoDiaDepoisDaValidade } from '@/lib/creditos/validade'

/**
 * D11 da 51ª simulação (a validade do pacote — PP-05: "marcar para depois da validade é recusado, em todo caminho";
 * princípio 3): no app, o pacote que vale até 27/02/2027 oferecia um horário de março como "Incluído no pacote
 * (sessão 3 de 4)" e só recusava no Confirmar. O app não oferece o dia depois da validade do que vai usar: a data vai
 * só até o último dia, e o dia depois dela diz a recusa no lugar dos horários (a mesma do servidor).
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

function admin(tabelas: Record<string, unknown>) {
  const consulta = (tabela: string) => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order', 'in', 'is', 'not', 'or', 'limit', 'range', 'neq']) q[m] = () => q
    q.maybeSingle = () => q
    q.single = () => q
    q.then = (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: tabelas[tabela] ?? null, error: null }).then(ok)
    return q
  }
  return { from: consulta, rpc: async () => ({ data: [], error: null }) } as unknown as Parameters<typeof creditosDoCliente>[0]
}

// Bonito (MS, UTC−4): o pacote vale até 27/02/2027, gravado com a hora da compra.
const pacote = {
  id: 'cp1', branch_id: 'u1', expires_at: '2027-02-27T15:00:00Z', price: 400, total_sessions: 4, purchased_at: '2026-11-27T15:00:00Z',
  branches: { tenant_id: 'rede', fuso: 'America/Campo_Grande' }, service_packages: { name: '4 limpezas', procedure_id: 'p1' },
  package_sessions: [{ id: 's3', session_number: 3, procedure_id: 'p1', preco: 100, status: 'AVAILABLE', appointment_id: null, procedures: { name: 'Limpeza' } }],
}
const tabelas = { procedure_sales: [], treatment_plans: [], tenants: { pacote_crediario_libera: true, pacote_vencido_cancela: false }, client_packages: [pacote] }

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-30T14:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('D11 da 51ª: o app não oferece o dia depois da validade', () => {
  it('a recusa do dia depois da validade é a do servidor; no dia e antes, nada', () => {
    expect(recusaDoDiaDepoisDaValidade('pacote', '2027-02-27', '2027-03-01')).toBe('Este pacote vale até 27/02/2027: marque a sessão até esse dia.')
    expect(recusaDoDiaDepoisDaValidade('pré-pago', '2027-02-27', '2027-02-28')).toBe('Este pré-pago vale até 27/02/2027: marque a sessão até esse dia.')
    expect(recusaDoDiaDepoisDaValidade('pacote', '2027-02-27', '2027-02-27')).toBeNull()
    expect(recusaDoDiaDepoisDaValidade('pacote', null, '2030-01-01')).toBeNull()
  })

  it('o crédito para agendar diz o último dia, no fuso da unidade dele', async () => {
    const [c] = await creditosDoCliente(admin(tabelas), 'rede', 'cli')
    expect(c).toMatchObject({ tipo: 'PACOTE', validoAte: '2027-02-27' })
  })

  it('o já pago do app leva o texto e o último dia do que o agendamento vai usar', async () => {
    const r = await jaPagoNoApp(admin(tabelas) as never, 'rede', 'cli', ['p1', 'p2'])
    expect(r.p1).toMatchObject({ validoAte: '2027-02-27', tipo: 'pacote' })
    expect(r.p1!.texto).toContain('sessão 3 de 4')
    expect(r.p2).toBeUndefined()
  })

  it('a página e o agendar: a data vai até o último dia, e o dia depois mostra a recusa no lugar dos horários', () => {
    const pagina = fonte('app/[slug]/cliente/agendamentos/novo/page.tsx')
    expect(pagina).toMatch(/jaPago: jaPago\[p\.id\]\?\.texto \?\? null, jaPagoAte: jaPago\[p\.id\]\?\.validoAte \?\? null, jaPagoTipo: jaPago\[p\.id\]\?\.tipo \?\? null/)
    const wizard = fonte('components/client-portal/new-appointment-wizard.tsx')
    expect(wizard).toMatch(/max=\{procedure\?\.jaPagoAte \?\? undefined\}/)
    expect(wizard).toMatch(/const depoisDaValidade = procedure\?\.jaPagoTipo \? recusaDoDiaDepoisDaValidade\(procedure\.jaPagoTipo, procedure\.jaPagoAte \?\? null, date\) : null/)
    // O dia depois da validade não busca horário nenhum.
    expect(wizard).toMatch(/if \(procedure\.jaPagoTipo && recusaDoDiaDepoisDaValidade\(procedure\.jaPagoTipo, procedure\.jaPagoAte \?\? null, newDate\)\) return/)
    expect(wizard).toMatch(/data-depois-da-validade/)
  })
})
