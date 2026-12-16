import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * Conferência 2, etapa 9 (16/12/2026), a Auditoria:
 * - AD-18 ("Pôs 1 Sérum na comanda", "Tirou … da comanda"): tirada a linha da
 *   comanda, as frases dela passavam a "Pôs 1 produto na comanda" — o nome se lia
 *   pela linha viva, que já não existe. O gatilho guarda o `product_id`.
 * - AD-20 ("Gerou o documento X"): o contrato colhido antes da venda do pacote,
 *   com o termo do procedimento, saía "Criou 2 documentos e editou 1 documento".
 * - AD-21 ("Criou o cargo X (N permissões)"): o "Duplicar" gravava o cargo e a
 *   matriz em duas transações, e a cópia saía "Criou o cargo Cópia de X" e
 *   "Mudou os acessos do cargo Cópia de X (…)".
 */
let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-16T18:20:59.000Z', branch_id: 'b1', client_id: 'cF', tabela: 'issued_documents',
  operacao: 'criou', registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Marieta',
  ator_tipo: 'membro', incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cF: 'Flavia Prado' }, membros: {}, unidades: { b1: 'Matriz' }, produtos: { pS: 'Sérum' },
  cargos: { rp1: 'Cópia de Financeiro', rp2: 'Cópia de Financeiro' },
}
const raiz = path.join(__dirname, '..', '..', '..')
const migration = () => readFileSync(path.join(raiz, 'supabase/migrations/20270204100001_auditoria_item_da_comanda_e_cargo_copiado.sql'), 'utf8')

describe('AD-18: o produto da comanda, também depois de a linha sair', () => {
  const item = (x: Partial<RegistroDaAuditoria>) => r({ tabela: 'comanda_itens', registro_id: 'it9', client_id: null, ...x })

  it('pôs, pôs mais, tirou e tirou de vez dizem o produto', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([item({ depois: { product_id: 'pS', quantidade: 1 } })], nomes)).toBe('Pôs 1 Sérum na comanda')
    expect(fraseDoGrupo([item({ operacao: 'editou', colunas: ['quantidade'],
      antes: { product_id: 'pS', quantidade: 1 }, depois: { product_id: 'pS', quantidade: 2 } })], nomes)).toBe('Pôs mais 1 Sérum na comanda (agora 2)')
    expect(fraseDoGrupo([item({ operacao: 'editou', colunas: ['quantidade'],
      antes: { product_id: 'pS', quantidade: 2 }, depois: { product_id: 'pS', quantidade: 1 } })], nomes)).toBe('Tirou 1 Sérum da comanda (agora 1)')
    expect(fraseDoGrupo([item({ operacao: 'apagou', antes: { product_id: 'pS', quantidade: 1 } })], nomes)).toBe('Tirou Sérum da comanda')
  })

  it('o gatilho da comanda guarda o produto em toda linha', () => {
    for (const op of ['ins', 'upd', 'del']) {
      expect(migration()).toMatch(new RegExp(`create trigger auditoria_${op}[\\s\\S]*?on public\\.comanda_itens[\\s\\S]*?private\\.auditar\\('normal', 'product_id', 'quantidade,valor,preco', '', ''\\)`))
    }
  })
})

describe('AD-20: o documento criado e gerado numa gravação só de documentos diz "Gerou"', () => {
  // Como no banco, o id cresce com o tempo: o contrato, o termo, a geração.
  const criou = (doc: string, title: string) => r({ id: doc === 'd1' ? 101 : 102, registro_id: doc, depois: { title, status: 'A_GERAR' } })
  const gerou = (doc: string, title: string) => r({
    id: 103, registro_id: doc, operacao: 'editou', colunas: ['content', 'rendered_at', 'status'], criado_em: '2026-12-16T18:20:59.092Z',
    antes: { title, status: 'A_GERAR' }, depois: { title, status: 'PENDENTE' },
  })

  it('o contrato e o termo do pacote, colhidos antes da venda', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const contrato = criou('d1', 'Contrato de pacote')
    const termo = criou('d2', 'Termo da limpeza')
    const grupos = gruposDaAuditoria([gerou('d1', 'Contrato de pacote'), termo, contrato].sort((a, b) => b.id - a.id), nomes, '/admin/auditoria', null)
    expect(grupos).toHaveLength(1)
    expect(grupos[0]!.oQue).toBe('Gerou os documentos Contrato de pacote e Termo da limpeza — Flavia Prado')
    expect(grupos[0]!.detalhes).toHaveLength(3)
  })

  it('um só', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const contrato = criou('d1', 'Contrato de pacote')
    const grupos = gruposDaAuditoria([gerou('d1', 'Contrato de pacote'), contrato], nomes, '/admin/auditoria', null)
    expect(grupos.map(g => g.oQue)).toEqual(['Gerou o documento Contrato de pacote — Flavia Prado'])
  })
})

describe('AD-21: duplicar o cargo é uma gravação', () => {
  it('o cargo e a matriz dele na mesma gravação: "Criou o cargo X (N permissões)"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const cargo = { branch_id: null, client_id: null }
    expect(fraseDoGrupo([
      r({ ...cargo, tabela: 'role_permissions', registro_id: 'rp2', depois: { module: 'stock', level: 'VIEW' } }),
      r({ ...cargo, tabela: 'role_permissions', registro_id: 'rp1', depois: { module: 'financial', level: 'MANAGE' } }),
      r({ ...cargo, tabela: 'tenant_roles', registro_id: 'c1', depois: { label: 'Cópia de Financeiro' } }),
    ], nomes)).toBe('Criou o cargo Cópia de Financeiro (2 permissões)')
  })

  it('a action cria a cópia numa função só, que grava o cargo e a matriz na mesma transação', () => {
    const fonte = readFileSync(path.join(__dirname, '..', 'actions/roles.ts'), 'utf8')
    const corpo = fonte.slice(fonte.indexOf('export async function duplicarCargo'))
    expect(corpo).toMatch(/\.rpc\('salvar_matriz_do_cargo', \{[\s\S]{0,200}p_cargo_novo:/)
    expect(corpo).not.toMatch(/\.insert\(/)
    const sql = migration()
    const funcao = sql.slice(sql.indexOf('function public.salvar_matriz_do_cargo'))
    expect(funcao).toMatch(/insert into tenant_roles[\s\S]*perform public\.salvar_matriz_do_cargo\(/)
    expect(sql).toMatch(/revoke execute on function public\.salvar_matriz_do_cargo\(uuid, uuid, jsonb, text, text\[\], jsonb\) from public, anon, authenticated;/)
    expect(sql).toMatch(/grant\s+execute on function public\.salvar_matriz_do_cargo\(uuid, uuid, jsonb, text, text\[\], jsonb\) to service_role;/)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
