import { test, expect } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * O motor dos públicos das campanhas (o Heitor, 18/12: "não criamos nada
 * engessado, damos os meios para eles construam suas proprias logicas e
 * filtros"; "pode seguir pelo catálogo de campos no banco").
 *
 * A regra é do BANCO: a prévia e o disparo chamam a mesma `publico_clientes`.
 * Aqui, cada campo e cada comparação com quem entra e quem não entra, com o
 * instante do disparo fixo.
 */
test.setTimeout(240_000)

const marca = Date.now().toString(36)
const db = () => banco()

interface Catalogo {
  campos: { chave: string; registro: string | null; assunto: string; rotulo: string; tipo: string; fonte: string | null }[]
  operadores: { tipo: string; operador: string; rotulo: string; valor: string }[]
  registros: { chave: string; rotulo: string }[]
  fontes_fixas: Record<string, { valor: string; rotulo: string }[]>
}

test.describe('o catálogo', () => {
  let rede: OutraRede
  let admin: MembroDeTeste
  test.beforeAll(async () => {
    rede = await criarOutraRede(`pcat${marca}`)
    admin = await criarMembro(`pcat${marca}`, { tenant: rede.tenantId, rotulo: 'Admin', donoDaRede: true, permissoes: [] })
  })
  test.afterAll(async () => { await admin?.limpar(); await rede?.limpar() })

  test('todo campo tem tipo com operadores, e a expressão SQL não sai do banco', async () => {
    const { data, error } = await db().rpc('publico_catalogo')
    expect(error).toBeNull()
    const c = data as Catalogo
    const chaves = c.campos.map(x => x.chave)
    for (const k of [
      'cliente.id', 'cliente.nome', 'cliente.sexo', 'cliente.nascimento', 'cliente.idade', 'cliente.cidade', 'cliente.bairro',
      'cliente.estado', 'cliente.indicada_por', 'cliente.tags', 'cliente.desde', 'cliente.cadastrada_em', 'cliente.tem_app',
      'cliente.ultimo_acesso_app', 'cliente.tem_email', 'cliente.tem_telefone',
      'visitas.ultima', 'visitas.primeira', 'visitas.numero', 'visitas.faltas', 'visitas.cancelamentos',
      'dinheiro.total_pago', 'dinheiro.saldo_credito', 'fidelidade.pontos',
      'atendimento.procedimento', 'atendimento.categoria', 'atendimento.profissional', 'atendimento.unidade', 'atendimento.situacao',
      'atendimento.data', 'atendimento.valor', 'atendimento.nota',
      'pacote.pacote', 'pacote.comprado_em', 'pacote.vence_em', 'pacote.sessoes_restantes', 'pacote.situacao',
      'pre_pago.procedimento', 'pre_pago.comprado_em', 'pre_pago.vence_em', 'pre_pago.sessoes_restantes',
      'plano.situacao', 'plano.criado_em', 'plano.aceito_em', 'plano.valor',
      'venda_produto.produto', 'venda_produto.data', 'venda_produto.valor',
    ]) expect(chaves, k).toContain(k)
    for (const campo of c.campos) {
      expect(Object.keys(campo)).not.toContain('expressao')
      expect(c.operadores.some(o => o.tipo === campo.tipo), `operadores de ${campo.chave}`).toBe(true)
      if (campo.tipo === 'escolha' || campo.tipo === 'lista') expect(campo.fonte, `fonte de ${campo.chave}`).toBeTruthy()
      if (campo.registro) expect(c.registros.map(r => r.chave)).toContain(campo.registro)
    }
    expect(c.fontes_fixas.situacoes_atendimento).toContainEqual({ valor: 'COMPLETED', rotulo: 'Concluído' })
  })

  test('a sessão não lê nem grava os públicos, nem a Admin da rede', async () => {
    const { data: novo, error } = await db().from('publicos')
      .insert({ tenant_id: rede.tenantId, nome: `${PREFIXO} Fechado ${marca}` }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    const sessao: SupabaseClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${admin.accessToken}` } },
    })
    expect((await sessao.from('publicos').select('id')).data ?? []).toEqual([])
    expect((await sessao.from('publicos').insert({ tenant_id: rede.tenantId, nome: 'Pela sessão' })).error).not.toBeNull()
    await sessao.from('publicos').update({ nome: 'Mudou' }).eq('id', novo!.id)
    await sessao.from('publicos').delete().eq('id', novo!.id)
    const { data: depois } = await db().from('publicos').select('nome').eq('tenant_id', rede.tenantId)
    expect(depois).toEqual([{ nome: `${PREFIXO} Fechado ${marca}` }])
    expect((await sessao.rpc('publico_catalogo')).error).not.toBeNull()
  })

  test('dois públicos da mesma rede não têm o mesmo nome', async () => {
    const nome = `${PREFIXO} Repetido ${marca}`
    expect((await db().from('publicos').insert({ tenant_id: rede.tenantId, nome })).error).toBeNull()
    expect((await db().from('publicos').insert({ tenant_id: rede.tenantId, nome: nome.toUpperCase() })).error?.code).toBe('23505')
  })
})
