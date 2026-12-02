import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A3 da 62ª simulação (crm-inbox CL-24: a frase "só consulta" é de quem tem
 * Clientes em Ver; atendimento AG-15: quem só agenda não unifica nem reativa).
 * Cadastrar, editar, unificar, reativar e marcar tag recusavam com "Seu cargo
 * só consulta os clientes…" também quem não tem as Clientes nem em Ver (só a
 * Agenda): para essa pessoa a frase é falsa. A recusa segue em `{ error }`
 * (D4/D5 da 5ª), com a frase de cada caso.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('a recusa do cadastro de clientes diz a permissão de cada um', () => {
  it('com Clientes em Ver, "só consulta"; sem as Clientes, a permissão que falta, sem "só consulta"', async () => {
    const { recusaDoCadastroDeClientes, SO_CONSULTA_CLIENTES } = await import('@/lib/clients/so-consulta')
    expect(recusaDoCadastroDeClientes(true)).toBe(SO_CONSULTA_CLIENTES)
    const semOModulo = recusaDoCadastroDeClientes(false)
    expect(semOModulo).not.toMatch(/só consulta/)
    expect(semOModulo).toMatch(/Clientes em Gerenciar/)
  })

  it('as actions do cadastro escolhem a frase por quem vê as Clientes', () => {
    const t = fonte('actions/clients.ts')
    expect(t).not.toMatch(/return \{ error: SO_CONSULTA_CLIENTES \}/)
    expect(t.match(/return \{ error: recusaDoCadastroDeClientes\(can\(ctx, 'clients', 'VIEW'\)\) \}/g) ?? []).toHaveLength(3)
  })
})
