import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import * as situacoes from '@/lib/pdv/situacoes'
import * as textos from '@/lib/appointments/texto-do-aviso'

/**
 * As correções da 83ª simulação (2026-12-10).
 */
const raiz = path.resolve(__dirname, '..')
const ler = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')

// ── D1: a comanda da venda paga com voucher ou pontos diz o que eles pagaram (fidelidade:PD-03, princípio 3) ──
describe('D1: a comanda da venda com o voucher e os pontos à parte', () => {
  const linhas = (situacoes as Record<string, unknown>).linhasDaFidelidade as
    ((valor: number, voucher: string | null, pontos: number) => { chave: string; rotulo: string; valor: number }[]) | undefined

  it('a régua das linhas é uma só (a da comanda do atendimento)', () => {
    expect(linhas, 'linhasDaFidelidade').toBeTypeOf('function')
    expect(linhas!(30, 'Desconto R$ 30', 0)).toEqual([{ chave: 'voucher', rotulo: 'Voucher “Desconto R$ 30”', valor: 30 }])
    expect(linhas!(40, null, 40)).toEqual([{ chave: 'pontos', rotulo: 'Pontos', valor: 40 }])
    expect(linhas!(50, 'V', 20)).toEqual([
      { chave: 'voucher', rotulo: 'Voucher “V”', valor: 30 },
      { chave: 'pontos', rotulo: 'Pontos', valor: 20 },
    ])
    expect(linhas!(0, null, 0)).toEqual([])
    expect(ler('lib/pdv/situacoes.ts')).toMatch(/export function descontosDaComanda[\s\S]{0,400}linhasDaFidelidade\(/)
  })

  it('a linha da comanda da venda lê o que a fidelidade pagou nos lançamentos da venda', () => {
    const src = ler('lib/pdv/linha-da-comanda-leitura.ts')
    expect(src).toMatch(/loyalty_discount/)
    expect(src).toMatch(/loyalty_vouchers/)
    expect(src).toMatch(/pontosDosPagamentos\(/)
    expect(ler('lib/pdv/linha-da-comanda.ts')).toMatch(/fidelidade\?:/)
  })

  it('a tela mostra as linhas na comanda da venda e do plano, e o item cheio', () => {
    const src = ler('components/shared/pdv/pdv-tela.tsx')
    expect(src).toMatch(/linhasDaFidelidade\(/)
    expect(src).not.toMatch(/const descontos = c\.origem === 'ATENDIMENTO' \? descontosDaComanda\(c\) : \[\]/)
    expect(src).toMatch(/\+ descontoDaVenda \+ devolvidoDaVenda \+ pagoComFidelidade/)
  })
})

// ── D2: "Últimos fechamentos" marca quem foi desativado (comissoes:CF-19) ──
describe('D2: os fechamentos dizem "(inativo)"', () => {
  it('o fechamento traz o id de quem recebeu', () => {
    const src = ler('lib/comissoes/leitura.ts')
    expect(src).toMatch(/professional_id, branch_id, inicio, fim, total/)
    expect(src).toMatch(/professionalId: l\.professional_id/)
  })
  it('a tela marca os fechamentos com a mesma régua do resumo', () => {
    const src = ler('app/_shared/comissoes-da-equipe.tsx')
    expect(src).toMatch(/const fechamentos = fechamentosLidos\.map\(f => \(\{ \.\.\.f, professionalName: marcar\(f\.professionalId, f\.professionalName\) \}\)\)/)
    expect(src).toMatch(/\.\.\.fechamentosLidos\.map\(f => f\.professionalId\)/)
  })
})

// ── D3: o "Novo cliente" do agendar só para quem tem Clientes em Gerenciar (CLAUDE.md §14, crm-inbox:CL-24) ──
describe('D3: o Novo cliente do Novo agendamento', () => {
  it('o modal esconde os dois botões sem a permissão', () => {
    const src = ler('components/branch/appointment-modal.tsx')
    expect(src).toMatch(/podeCadastrarCliente:\s+boolean/)
    expect(src).toMatch(/\{podeCadastrarCliente && \(\s*<button\s+type="button"\s+onClick=\{\(\) => abrirNovoContato\(clientSearch\)\}/)
    expect(src).toMatch(/\{podeCadastrarCliente && !novoContato && !selectedClient && \(/)
  })
  it('as duas agendas passam a permissão do servidor', () => {
    expect(ler('app/[slug]/agenda/page.tsx')).toMatch(/podeCadastrarCliente=\{can\(ctx, 'clients', 'MANAGE'\)\}/)
    expect(ler('app/admin/agenda/page.tsx')).toMatch(/podeCadastrarCliente=\{can\(ctx, 'clients', 'MANAGE'\)\}/)
    expect(ler('components/branch/agenda-calendar.tsx')).toMatch(/podeCadastrarCliente=\{podeCadastrarCliente\}/)
    expect(ler('components/admin/admin-agenda-view.tsx')).toMatch(/podeCadastrarCliente=\{podeCadastrarCliente\}/)
  })
})

// ── D4: o "Incluído" chama o plano pelo nome dado (atendimento:PL-19, princípio 3) ──
describe('D4: a sessão do plano no agendar', () => {
  it('a origem do crédito do plano diz o nome dado, e sem nome "Plano de tratamento"', () => {
    const src = ler('lib/creditos/credito.ts')
    expect(src).toMatch(/\.select\('id, created_at, name, branches!inner\(tenant_id\), treatment_plan_sessions/)
    expect(src).toMatch(/origem: origemDoPlano\(pl\.name\)/)
    expect(src).toMatch(/return dado \? `Plano de tratamento “\$\{dado\}”` : 'Plano de tratamento'/)
  })
})

// ── Atrito: o sino diz a unidade (atendimento:ES-30, princípio 3; o padrão da A2 da 80ª) ──
describe('Atrito: os avisos da equipe dizem a unidade', () => {
  it('o lote vencendo e o vencido dizem em qual unidade', () => {
    const src = ler('lib/estoque/aviso-de-lote.ts')
    expect(src).toMatch(/branches\(name\)/)
    expect(src).toMatch(/title: tituloDoAvisoDoLote\(venceu, l\.branches\?\.name \?\? null\)/)
  })
  it('o título do lote', async () => {
    const { tituloDoAvisoDoLote } = await import('@/lib/estoque/titulo-do-aviso-de-lote')
    expect(tituloDoAvisoDoLote(false, 'Timbaúva Porto União')).toBe('Lote vencendo em Timbaúva Porto União')
    expect(tituloDoAvisoDoLote(true, 'Timbaúva Porto União')).toBe('Lote vencido em Timbaúva Porto União')
    expect(tituloDoAvisoDoLote(false, null)).toBe('Lote vencendo')
  })
  it('a agenda: o novo, o cancelado, o remarcado e o check-in da equipe dizem a unidade (rede com mais de uma)', () => {
    const f = (textos as Record<string, unknown>).tituloComAUnidade as ((titulo: string, unidade: string | null) => string) | undefined
    expect(f, 'tituloComAUnidade').toBeTypeOf('function')
    expect(f!('Agendamento cancelado', 'Porto União')).toBe('Agendamento cancelado em Porto União')
    expect(f!('Agendamento cancelado', null)).toBe('Agendamento cancelado')
    const avisos = ler('lib/appointments/avisos.ts')
    for (const t of ['Novo agendamento', 'Agendamento cancelado', 'Agendamento remarcado', 'Check-in feito']) {
      expect(avisos, t).toMatch(new RegExp(`title: tituloComAUnidade\\('${t}', unidade\\)`))
    }
  })
})
