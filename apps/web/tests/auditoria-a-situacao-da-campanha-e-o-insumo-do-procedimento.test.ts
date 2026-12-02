import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A4 e A5 da 63ª simulação (plataforma AD-13: "a linha diz o fato"; AD-14).
 * Decisão do Claude, 02/12 (63ª), pela AD-13.
 *
 * - A4: ativar, pausar e arquivar a campanha saíam "Editou a campanha X
 *   (situação)". O gatilho de `notification_campaigns` já guarda a situação de
 *   antes e de depois (`status`, nos valores); a frase diz o fato: "Ativou",
 *   "Pausou", "Arquivou" e, quando ela sai (a imediata no "Ativar", a agendada
 *   pela rotina), "Enviou a campanha X". As situações são as que o banco grava
 *   (`actions/notification-campaigns.ts`, a rotina de campanhas): DRAFT,
 *   ACTIVE, PAUSED, ARCHIVED, COMPLETED.
 * - A5: "Criou o insumo do procedimento" e "Apagou o insumo do procedimento"
 *   não diziam qual produto nem de qual procedimento. Como a sala do
 *   procedimento (A6 da 62ª), o gatilho de `procedure_products` passa a guardar
 *   `procedure_id` e `product_id` (só os ids; os nomes e a medida se leem na
 *   hora de mostrar), e a frase diz "Pôs o insumo Ácido hialurônico (1 ml) em
 *   Preenchimento labial" / "Tirou o insumo … de …" / "Mudou a quantidade do
 *   insumo … em …: 1 ml → 2 ml". A gravação de antes, sem os ids, diz "um
 *   insumo" e "o procedimento". A gravação que põe e tira juntos segue "Criou 3
 *   insumos e apagou 3 insumos do procedimento" (R40, o Heitor, 27/11).
 */

let id = 7000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-02T12:00:00.000Z', branch_id: null, client_id: null, tabela: 'notification_campaigns', operacao: 'editou',
  registro_id: 'camp1', colunas: ['status'], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Socorro', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: {}, membros: {}, unidades: {},
  procedimentos: { pPr: 'Preenchimento labial', pBo: 'Botox' },
  produtos: { hA: 'Ácido hialurônico', tX: 'Toxina botulínica', lu: 'Luva' },
  medidasDosProdutos: { hA: 'ml', tX: 'U', lu: 'par' },
}
const campanha = (de: string, para: string, extra: Partial<RegistroDaAuditoria> = {}) =>
  r({ antes: { status: de }, depois: { name: 'Volta às aulas', status: para }, ...extra })

describe('A4 da 63ª: a situação da campanha é o fato', () => {
  it('ativar, pausar, ativar de novo e arquivar', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([campanha('DRAFT', 'ACTIVE')], nomes)).toBe('Ativou a campanha Volta às aulas')
    expect(fraseDoGrupo([campanha('ACTIVE', 'PAUSED')], nomes)).toBe('Pausou a campanha Volta às aulas')
    expect(fraseDoGrupo([campanha('PAUSED', 'ACTIVE')], nomes)).toBe('Ativou a campanha Volta às aulas')
    expect(fraseDoGrupo([campanha('PAUSED', 'ARCHIVED')], nomes)).toBe('Arquivou a campanha Volta às aulas')
  })
  it('a campanha que saiu: "Enviou", sem a última execução e as enviadas, que são o próprio envio', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([campanha('DRAFT', 'COMPLETED', { colunas: ['last_run_at', 'status', 'total_sent'] })], nomes))
      .toBe('Enviou a campanha Volta às aulas')
  })
  // A campanha de todo ano segue ATIVA: a rotina grava só a última execução e as enviadas (o envio do ano).
  it('a de todo ano que a rotina enviou: "Enviou", sem mudar a situação', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const doAno = (colunas: string[]) => r({ colunas, depois: { name: 'Dia das mães' }, ator_user_id: null, ator_nome: 'O sistema', ator_tipo: 'sistema' })
    expect(fraseDoGrupo([doAno(['last_run_at', 'total_sent'])], nomes)).toBe('Enviou a campanha Dia das mães')
    // Sem ninguém no público, as enviadas não mudam: só a última execução.
    expect(fraseDoGrupo([doAno(['last_run_at'])], nomes)).toBe('Enviou a campanha Dia das mães')
  })
  it('a situação com outro campo junto diz o resto', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([campanha('PAUSED', 'ACTIVE', { colunas: ['status', 'title'] })], nomes))
      .toBe('Ativou a campanha Volta às aulas (e editou: título)')
  })
  it('a edição sem mudar a situação segue "Editou a campanha"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([r({ colunas: ['title'], depois: { name: 'Volta às aulas' } })], nomes)).toBe('Editou a campanha Volta às aulas (título)')
  })
})

const insumo = (x: Partial<RegistroDaAuditoria>) => r({ tabela: 'procedure_products', operacao: 'criou', registro_id: 'pp1', colunas: [], ...x })

describe('A5 da 63ª: o insumo do procedimento diz qual produto e de qual procedimento', () => {
  it('pôr um insumo', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([insumo({ depois: { procedure_id: 'pPr', product_id: 'hA', quantity: 1 } })], nomes))
      .toBe('Pôs o insumo Ácido hialurônico (1 ml) em Preenchimento labial')
  })
  it('tirar um insumo', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([insumo({ operacao: 'apagou', antes: { procedure_id: 'pPr', product_id: 'hA', quantity: 1 } })], nomes))
      .toBe('Tirou o insumo Ácido hialurônico de Preenchimento labial')
  })
  it('vários de uma vez, cada um com a quantidade e a medida dele', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = [
      insumo({ registro_id: 'pp1', depois: { procedure_id: 'pBo', product_id: 'tX', quantity: 50 } }),
      insumo({ registro_id: 'pp2', depois: { procedure_id: 'pBo', product_id: 'lu', quantity: 2 } }),
    ]
    expect(fraseDoGrupo(linhas, nomes)).toBe('Pôs os insumos Toxina botulínica (50 U) e Luva (2 pares) em Botox')
  })
  it('a quantidade mudada diz de quanto para quanto', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([insumo({
      operacao: 'editou', colunas: ['quantity', 'unit_cost'],
      antes: { quantity: 1 }, depois: { procedure_id: 'pPr', product_id: 'hA', quantity: 2 },
    })], nomes)).toBe('Mudou a quantidade do insumo Ácido hialurônico em Preenchimento labial: 1 ml → 2 ml (e editou: custo)')
  })
  it('a gravação de antes (sem os ids) diz "um insumo" e "o procedimento"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([insumo({ depois: { quantity: 1 } })], nomes)).toBe('Pôs um insumo no procedimento')
    expect(fraseDoGrupo([insumo({ operacao: 'apagou', antes: { quantity: 1 } })], nomes)).toBe('Tirou um insumo do procedimento')
  })
  it('pôr e tirar na mesma gravação segue cada parte com o seu plural (R40)', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = [
      ...['a', 'b', 'c'].map(x => insumo({ registro_id: x, depois: { procedure_id: 'pBo', product_id: 'tX', quantity: 1 } })),
      ...['d', 'e', 'f'].map(x => insumo({ registro_id: x, operacao: 'apagou', antes: { procedure_id: 'pBo', product_id: 'lu', quantity: 1 } })),
    ]
    expect(fraseDoGrupo(linhas, nomes)).toBe('Criou 3 insumos e apagou 3 insumos do procedimento')
  })
  it('a leitura busca o nome do produto e do procedimento do insumo', () => {
    const leitura = readFileSync(path.join(__dirname, '..', 'lib/auditoria/leitura.ts'), 'utf8')
    expect(leitura).toMatch(/r\.tabela === 'procedure_products'[\s\S]{0,120}product_id/)
    expect(leitura).toMatch(/r\.tabela === 'procedure_products'[\s\S]{0,120}procedure_id/)
  })
  it('o gatilho de procedure_products passa a guardar o procedimento e o produto (a migration da faixa da Auditoria)', () => {
    const pasta = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')
    const arquivo = readdirSync(pasta).find(f => /^202701122\d{5}_auditoria_o_insumo_do_procedimento\.sql$/.test(f))
    expect(arquivo, 'a migration da faixa 20270112200001–20270112299999').toBeTruthy()
    const sql = readFileSync(path.join(pasta, arquivo!), 'utf8')
    for (const op of ['ins', 'upd', 'del']) {
      expect(sql).toMatch(new RegExp(`create trigger auditoria_${op}[\\s\\S]*?on public\\.procedure_products[\\s\\S]*?private\\.auditar\\('normal', 'procedure_id,product_id', 'quantity', 'procedures:procedure_id', ''\\)`))
    }
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
