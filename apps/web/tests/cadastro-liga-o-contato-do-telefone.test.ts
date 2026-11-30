import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TenantContext } from '@estetica-os/types'

/**
 * D9 da 50ª simulação (crm-inbox:TG-09, TG-10, TG-11, IN-04): a ficha
 * cadastrada por quem NÃO tem o CRM (o "Cadastrar «termo» como cliente" do
 * Ctrl K leva ao Novo cliente) com o telefone de um contato do CRM nascia
 * solta: sem a pergunta "É a mesma pessoa do contato X?" (ela é só de quem
 * tem o CRM) nada se ligava, a ficha nascia sem a tag do contato e o uso da
 * tag contava a mesma pessoa duas vezes (a ficha e o contato sem ficha).
 *
 * A regra é a da ligação automática (o Heitor, 18/11: "sim, liga sozinha
 * quando bater com uma ficha só"): sem pergunta respondida, o contato do
 * telefone, ainda sem ficha, se liga à ficha nova quando ela é a ÚNICA ficha
 * ativa do número — e as tags se juntam (o gatilho do banco). Só o telefone;
 * duas fichas no número, dois contatos, ou o contato de outra ficha: não liga.
 */

type Resultado = { data: unknown; error: { message: string } | null }
interface Pedido { tabela: string; ops: { op: string; args: unknown[] }[] }

const pedidos: Pedido[] = []
let responder: (p: Pedido) => Resultado = () => ({ data: null, error: null })

function construtor(tabela: string) {
  const p: Pedido = { tabela, ops: [] }
  pedidos.push(p)
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'update', 'eq', 'is', 'not', 'overlaps', 'order', 'limit', 'maybeSingle', 'single']) {
    b[op] = (...args: unknown[]) => { p.ops.push({ op, args }); return b }
  }
  b.then = (ok: (r: Resultado) => unknown, falhou?: (e: unknown) => unknown) => Promise.resolve(responder(p)).then(ok, falhou)
  return b
}

const ctx = { tenantId: 't', internalUserId: 'u', userName: 'Galdina' } as TenantContext
const admin = {
  from: construtor,
  rpc: (nome: string, args: unknown) => { const b = construtor(`rpc:${nome}`); (b.select as (...a: unknown[]) => unknown)(args); return b },
} as never

type Contato = { id: string; client_id: string | null }
function banco(o: { fichas: { id: string; ativa: boolean }[]; contatos: Contato[]; jaCliente?: string[] }) {
  responder = p => {
    if (p.tabela === 'rpc:fichas_do_telefone') return { data: o.fichas.map(f => ({ ...f, nome: 'Calixta', sem_cpf: true })), error: null }
    const atualiza = p.ops.some(x => x.op === 'update')
    if (p.tabela === 'contacts' && !atualiza) return { data: o.contatos, error: null }
    if (p.tabela === 'leads' || p.tabela === 'conversations') {
      const contato = p.ops.find(x => x.op === 'eq' && x.args[0] === 'contato_id')?.args[1] as string
      return { data: (o.jaCliente ?? []).includes(contato) ? [{ id: 'x' }] : [], error: null }
    }
    return { data: null, error: null }
  }
}

const ligacoes = () => pedidos
  .filter(p => p.tabela === 'contacts' && p.ops.some(o => o.op === 'update'))
  .map(p => ({
    patch: p.ops.find(o => o.op === 'update')!.args[0] as Record<string, unknown>,
    id: p.ops.find(o => o.op === 'eq' && o.args[0] === 'id')?.args[1],
    soSemFicha: p.ops.some(o => o.op === 'is' && o.args[0] === 'client_id' && o.args[1] === null),
  }))

beforeEach(() => { pedidos.length = 0 })

describe('D9: a ficha nova se liga ao contato do telefone quando ela é a única do número', () => {
  it('a Calixta: um contato sem ficha e uma ficha ativa (a nova) → o contato ganha a ficha', async () => {
    banco({ fichas: [{ id: 'c1', ativa: true }], contatos: [{ id: 'k1', client_id: null }] })
    const { ligarContatoDoTelefoneAFicha } = await import('@/lib/contatos/ligacao-pelo-telefone')
    expect(await ligarContatoDoTelefoneAFicha(admin, ctx, '82991230008', 'c1')).toBe(true)
    expect(ligacoes()).toEqual([{ patch: expect.objectContaining({ client_id: 'c1' }), id: 'k1', soSemFicha: true }])
  })

  it('duas fichas ativas no telefone (mãe e filha): não liga', async () => {
    banco({ fichas: [{ id: 'c0', ativa: true }, { id: 'c1', ativa: true }], contatos: [{ id: 'k1', client_id: null }] })
    const { ligarContatoDoTelefoneAFicha } = await import('@/lib/contatos/ligacao-pelo-telefone')
    expect(await ligarContatoDoTelefoneAFicha(admin, ctx, '82991230008', 'c1')).toBe(false)
    expect(ligacoes()).toEqual([])
  })

  it('a arquivada do número não conta: com a nova como a única ativa, liga', async () => {
    banco({ fichas: [{ id: 'c0', ativa: false }, { id: 'c1', ativa: true }], contatos: [{ id: 'k1', client_id: null }] })
    const { ligarContatoDoTelefoneAFicha } = await import('@/lib/contatos/ligacao-pelo-telefone')
    expect(await ligarContatoDoTelefoneAFicha(admin, ctx, '82991230008', 'c1')).toBe(true)
  })

  it('o contato que já é de outra ficha nunca é religado, e com ele no número nada liga', async () => {
    banco({ fichas: [{ id: 'c1', ativa: true }], contatos: [{ id: 'k0', client_id: 'outra' }, { id: 'k1', client_id: null }] })
    const { ligarContatoDoTelefoneAFicha } = await import('@/lib/contatos/ligacao-pelo-telefone')
    expect(await ligarContatoDoTelefoneAFicha(admin, ctx, '82991230008', 'c1')).toBe(false)
    expect(ligacoes()).toEqual([])
  })

  it('dois contatos sem ficha no número: não adivinha qual é', async () => {
    banco({ fichas: [{ id: 'c1', ativa: true }], contatos: [{ id: 'k1', client_id: null }, { id: 'k2', client_id: null }] })
    const { ligarContatoDoTelefoneAFicha } = await import('@/lib/contatos/ligacao-pelo-telefone')
    expect(await ligarContatoDoTelefoneAFicha(admin, ctx, '82991230008', 'c1')).toBe(false)
  })

  it('o contato cuja oportunidade já é de uma ficha (de outra pessoa): não liga', async () => {
    banco({ fichas: [{ id: 'c1', ativa: true }], contatos: [{ id: 'k1', client_id: null }], jaCliente: ['k1'] })
    const { ligarContatoDoTelefoneAFicha } = await import('@/lib/contatos/ligacao-pelo-telefone')
    expect(await ligarContatoDoTelefoneAFicha(admin, ctx, '82991230008', 'c1')).toBe(false)
  })

  it('o cadastro chama a ligação só quando ninguém respondeu pela pessoa (sem o card, sem a conversa, sem o "Não")', () => {
    const f = readFileSync(join(__dirname, '..', 'actions', 'clients.ts'), 'utf8')
    const novo = f.slice(f.indexOf('async function addClientInterno'), f.indexOf('type RespostasDoTelefone'))
    expect(novo).toMatch(/if \(!pessoaDoCrm && !leadId && !conversationId && !respondeuQueEOutra\)\s*\{?\s*await ligarContatoDoTelefoneAFicha\(admin, ctx, fone\.digitos, client\.id as string\)/)
    expect(novo).toMatch(/const respondeuQueEOutra = respostas\.pessoaDoCrm\.startsWith\('outra:'\)/)
  })
})
