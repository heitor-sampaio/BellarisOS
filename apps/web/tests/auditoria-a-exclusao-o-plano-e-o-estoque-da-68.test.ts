import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A Auditoria da 68ª simulação (plataforma AD-13: "a gravação se lê pelo FATO").
 *
 * D5: a exclusão da própria conta saía "O sistema — Editou a ficha de … (login)"
 * (a cliente) e "Desativou Jucélia (e editou: conta excluida em e e-mail)" (o
 * membro). O fato é "Excluiu a própria conta". O "O sistema" da cliente vinha
 * do gatilho: ele acha a ficha de quem agiu pelo `auth_id`, e a exclusão o
 * apaga na mesma gravação.
 *
 * D6: salvar o plano que só regrava as sessões (sem mudar o plano) dizia
 * "Criou 3 sessões do plano e apagou 2 sessões do plano". O fato é o saldo.
 *
 * A7: o "Desfazer perda" se lia como perda (AD-19: "Desfez a entrada de N X" é
 * o modelo do desfazer), e mudar o estoque mínimo pela aba da unidade não
 * aparecia (AD-04: mudar configuração entra).
 */
const MIGRATIONS = path.resolve(__dirname, '../../../supabase/migrations')
const WEB = path.resolve(__dirname, '..')

let id = 68000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-03T15:29:16.639Z', branch_id: 'b1', client_id: null, tabela: 'users',
  operacao: 'editou', registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: null, ator_nome: 'O sistema',
  ator_tipo: 'sistema', incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { c1: 'Dona Cida' }, membros: { u9: 'Jucélia' }, unidades: { b1: 'Centro' }, fusos: { b1: 'America/Sao_Paulo' },
  produtos: { p1: 'Toxina' }, medidasDosProdutos: { p1: 'frasco' }, embalagensDosProdutos: { p1: { unidade: 'frasco', fator: 1 } },
}

/** A migration desta área que remenda o gatilho (a mais nova a partir da faixa da 68ª). */
function migrationDaArea(): string {
  const nome = fs.readdirSync(MIGRATIONS).filter(n => n.endsWith('.sql') && n >= '20270117100001' && n <= '20270117199999').sort()
    .filter(n => /trocar_no_corpo/.test(fs.readFileSync(path.join(MIGRATIONS, n), 'utf8')))
    .pop()
  return nome ? fs.readFileSync(path.join(MIGRATIONS, nome), 'utf8') : ''
}

describe('D5 da 68ª: a exclusão da própria conta se lê pelo fato', () => {
  const membro = r({
    tabela: 'users', registro_id: 'u9', colunas: ['conta_excluida_em', 'email', 'is_active'],
    antes: { is_active: true }, depois: { is_active: false }, ator_user_id: 'u9', ator_nome: 'Jucélia', ator_tipo: 'membro',
  })
  const ficha = r({
    tabela: 'clients', registro_id: 'c1', client_id: 'c1', colunas: ['auth_id'],
    ator_cliente_id: 'c1', ator_nome: 'A cliente, pelo portal', ator_tipo: 'cliente',
  })

  it('o membro: "Excluiu a própria conta", não "Desativou"', async () => {
    const { fraseDaAuditoria, fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDaAuditoria(membro, nomes)).toBe('Excluiu a própria conta')
    const autorizacao = r({ tabela: 'support_grants', registro_id: 'g1', colunas: ['revoked_at', 'revoked_by_user_id'],
      ator_user_id: 'u9', ator_nome: 'Jucélia', ator_tipo: 'membro' })
    expect(fraseDoGrupo([membro, autorizacao], nomes)).toBe('Excluiu a própria conta')
  })

  it('a cliente: "Excluiu a própria conta", não "Editou a ficha (login)"', async () => {
    const { fraseDaAuditoria, fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDaAuditoria(ficha, nomes)).toBe('Excluiu a própria conta')
    expect(fraseDoGrupo([ficha], nomes)).toBe('Excluiu a própria conta')
  })

  it('o login tirado da ficha por outra pessoa não vira exclusão', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const pelaEquipe = { ...ficha, ator_cliente_id: null, ator_user_id: 'u1', ator_nome: 'Iracema', ator_tipo: 'membro' as const }
    expect(fraseDaAuditoria(pelaEquipe, nomes)).not.toBe('Excluiu a própria conta')
  })

  it('o gatilho acha a ficha de quem agiu pelo login de ANTES da gravação, na ficha que ela mesma muda', () => {
    const sql = migrationDaArea()
    expect(sql, 'nenhuma migration da 68ª remenda private.auditar()').not.toBe('')
    // A revisão da 68ª: um OR no join tirava a garantia de 20261116300002 (toda
    // busca do gatilho por chave com índice, no plano genérico). Dois joins,
    // um por (tenant_id, auth_id) e outro pela chave da ficha, e o coalesce.
    expect(sql).toMatch(/left join public\.clients ca_login on[\s\S]*?ca_login\.tenant_id = tn\.id and ca_login\.auth_id = v_auth/)
    expect(sql).toMatch(/left join public\.clients ca_antes on[\s\S]*?v_tab = 'clients' and ca_antes\.id = z\.c and ca_antes\.tenant_id = tn\.id and z\.o ->> 'auth_id' = v_auth/)
    expect(sql).toMatch(/cross join lateral \(select coalesce\(ca_login\.id, ca_antes\.id\) as id\) ca/)
    expect(sql).not.toMatch(/ca\.auth_id\s*=\s*v_auth\s+or/)
    expect(sql).toMatch(/plan_cache_mode\s*=\s*force_generic_plan/i)
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
})

describe('D6 da 68ª: as sessões do plano regravadas sem o plano dizem o saldo', () => {
  const sessao = (n: number, operacao: RegistroDaAuditoria['operacao']) => r({
    tabela: 'treatment_plan_sessions', registro_id: `s${operacao}${n}`, operacao, client_id: 'c1',
    ator_user_id: 'u2', ator_nome: 'Dra. Hosana', ator_tipo: 'membro',
  })
  const apagadas = (n: number) => Array.from({ length: n }, (_, i) => sessao(i, 'apagou'))
  const criadas = (n: number) => Array.from({ length: n }, (_, i) => sessao(i, 'criou'))

  it('3 apagadas e 2 criadas: tirou 1, agora 2', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const frase = fraseDoGrupo([...apagadas(3), ...criadas(2)], nomes)
    expect(frase).toBe('Tirou 1 sessão do plano de tratamento (agora 2 sessões) — Dona Cida')
  })

  it('2 apagadas e 3 criadas: pôs 1, agora 3', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([...apagadas(2), ...criadas(3)], nomes))
      .toBe('Pôs 1 sessão no plano de tratamento (agora 3 sessões) — Dona Cida')
  })

  it('as mesmas 2: editou as sessões, sem "Criou" nem "apagou"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const frase = fraseDoGrupo([...apagadas(2), ...criadas(2)], nomes)
    expect(frase).toBe('Editou as sessões do plano de tratamento (2 sessões) — Dona Cida')
  })
})

describe('A7 da 68ª: o desfazer da perda e o estoque mínimo da unidade', () => {
  const desfez = r({
    tabela: 'stock_movements', operacao: 'criou', registro_id: 'm2',
    depois: { type: 'LOSS', quantity: 2, product_id: 'p1', motivo_da_perda: 'vencido' },
    ator_user_id: 'u3', ator_nome: 'Gercina', ator_tipo: 'membro',
  })

  it('o movimento de perda ao contrário (quantidade positiva) é "Desfez a perda"', async () => {
    const { fraseDaAuditoria, fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDaAuditoria(desfez, nomes)).toBe('Desfez a perda de 2 frascos de Toxina')
    const original = r({ tabela: 'stock_movements', registro_id: 'm1', colunas: ['desfeita_em'],
      ator_user_id: 'u3', ator_nome: 'Gercina', ator_tipo: 'membro' })
    const lote = r({ tabela: 'product_batches', registro_id: 'l1', colunas: ['quantity'],
      ator_user_id: 'u3', ator_nome: 'Gercina', ator_tipo: 'membro' })
    expect(fraseDoGrupo([original, desfez, lote], nomes)).toBe('Desfez a perda de 2 frascos de Toxina')
  })

  it('a perda de verdade continua "Registrou a perda"', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(fraseDaAuditoria({ ...desfez, depois: { ...desfez.depois, quantity: -2 } }, nomes)).toMatch(/^Registrou a perda de 2 frascos de Toxina/)
  })

  it('o mínimo mudado na unidade: de quanto para quanto, de qual produto e em qual unidade', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const minimo = r({
      tabela: 'minimos_do_estoque', operacao: 'criou', registro_id: 'e1',
      depois: { product_id: 'p1', minimo_antes: 2, minimo: 5 },
      ator_user_id: 'u3', ator_nome: 'Gercina', ator_tipo: 'membro',
    })
    expect(fraseDaAuditoria(minimo, nomes)).toBe('Mudou o estoque mínimo de Toxina em Centro: de 2 para 5 frascos')
  })

  /**
   * A revisão da 68ª: o gatilho só de UPDATE perdia o mínimo gravado pelo
   * INSERT (a unidade sem a linha do produto: o `upsert` insere), e o gatilho
   * de comando com tabelas de transição em `branch_product_stock` montava as
   * tabelas em todo movimento de estoque. O mínimo passa por gatilhos de LINHA
   * (o de edição só com `min_stock` no SET e mudado; o de criação só quando o
   * mínimo não é o herdado do cadastro), que gravam o fato numa tabela própria
   * (`private.minimos_do_estoque`); a Auditoria é dela.
   */
  it('o estoque da unidade não tem gatilho de comando nem tabela de transição; o mínimo vai por gatilho de linha', () => {
    const sql = migrationDaArea()
    expect(sql).not.toMatch(/on public\.branch_product_stock\s+referencing/)
    expect(sql).not.toMatch(/'branch_product_stock'\s+or\s+k\s*=\s*'min_stock'/)
    expect(sql).toMatch(/after update of min_stock on public\.branch_product_stock\s+for each row\s+when \(old\.min_stock is distinct from new\.min_stock\)\s+execute function private\.minimo_da_unidade_mudou\(\)/)
    expect(sql).toMatch(/after insert on public\.branch_product_stock\s+for each row\s+execute function private\.minimo_da_unidade_mudou\(\)/)
    expect(sql).toMatch(/create table if not exists private\.minimos_do_estoque/)
    expect(sql).toMatch(/after insert on private\.minimos_do_estoque\s+referencing new table as novas\s+for each statement execute function private\.auditar\('normal', 'product_id', 'minimo_antes,minimo', '', ''\)/)
  })

  it('a leitura traz o nome do produto do mínimo da unidade', () => {
    const leitura = fs.readFileSync(path.join(WEB, 'lib', 'auditoria', 'leitura.ts'), 'utf8')
    expect(leitura).toMatch(/r\.tabela === 'minimos_do_estoque'/)
  })
})
