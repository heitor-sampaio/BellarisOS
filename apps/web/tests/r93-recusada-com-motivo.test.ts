import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * R93 (o Heitor, 04/12): "Somente recusada não fica claro que foi recusada pq
 * já existia. Pode levar a pessoa a achar que é um erro e ficar tentando de
 * novo. Então pode usar o recusada, mas com motivo junto." A Auditoria da
 * importação e o placar das Importações anteriores dizem "recusada" com o
 * motivo. O motivo se guarda contado, sem nome nem telefone (a lista das
 * linhas, com o nome, some em 7 dias).
 */

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')

describe('R93: o motivo de cada linha recusada, sem dado da pessoa', () => {
  it('cada mensagem da importação vira um motivo', async () => {
    const { motivoDaRecusa } = await import('@/lib/importacao/motivo-da-recusa')
    expect(motivoDaRecusa('Repetida na planilha (igual à linha 3).')).toBe('repetida')
    expect(motivoDaRecusa('Nome vazio.')).toBe('sem_nome')
    expect(motivoDaRecusa('Telefone vazio.')).toBe('sem_telefone')
    expect(motivoDaRecusa('Nome vazio. Telefone vazio.')).toBe('sem_nome')
    expect(motivoDaRecusa('Telefone sem DDD ou inválido: "1234".')).toBe('telefone_invalido')
    expect(motivoDaRecusa('Sem telefone nem e-mail: o contato precisa de um dos dois.')).toBe('sem_contato')
    expect(motivoDaRecusa('Sem telefone nem e-mail válido: o contato precisa de um dos dois.')).toBe('sem_contato')
    expect(motivoDaRecusa('Já existe um cliente com este CPF nesta rede.')).toBe('cpf_de_outra')
    expect(motivoDaRecusa('Cadastrar o cliente: timeout')).toBe('erro_ao_gravar')
  })

  it('a contagem por motivo das linhas recusadas', async () => {
    const { contarMotivos } = await import('@/lib/importacao/motivo-da-recusa')
    expect(contarMotivos([
      { motivo: 'Repetida na planilha (igual à linha 3).' }, { motivo: 'Nome vazio.' },
      { motivo: 'Repetida na planilha (igual à linha 9).' },
    ])).toEqual({ repetida: 2, sem_nome: 1 })
    expect(contarMotivos([])).toEqual({})
  })

  it('"recusada" e o motivo junto; sem a contagem inteira, só "recusada"', async () => {
    const { recusadasComMotivo } = await import('@/lib/importacao/motivo-da-recusa')
    expect(recusadasComMotivo(1, { repetida: 1 })).toEqual({ texto: '1 recusada', motivos: 'repetida na planilha' })
    expect(recusadasComMotivo(2, { repetida: 2 })).toEqual({ texto: '2 recusadas', motivos: 'repetidas na planilha' })
    expect(recusadasComMotivo(4, { sem_nome: 1, repetida: 2, cpf_de_outra: 1 }))
      .toEqual({ texto: '4 recusadas', motivos: '2 repetidas na planilha, 1 sem nome, 1 com o CPF de outra ficha da rede' })
    expect(recusadasComMotivo(2, {})).toEqual({ texto: '2 recusadas', motivos: null })
    expect(recusadasComMotivo(3, { repetida: 1 })).toEqual({ texto: '3 recusadas', motivos: null })
    expect(recusadasComMotivo(0, {})).toEqual({ texto: null, motivos: null })
  })

  it('o placar diz o motivo entre parênteses, como o "sem mudança (com aviso)"', async () => {
    const { placarDaImportacao } = await import('@/lib/importacao/o-que-entra')
    const base = { novas: 8, completadas: 0, semMudanca: 0, comAviso: 0, recusadas: 1, oportunidades: 0 }
    expect(placarDaImportacao({ ...base, motivosDasRecusas: { repetida: 1 } })).toBe('8 novos · 0 completados · 1 recusada (repetida na planilha)')
    expect(placarDaImportacao(base)).toBe('8 novos · 0 completados · 1 recusada')
  })

  it('a Auditoria: "recusada" com o motivo; a importação de antes, sem a contagem, diz só "recusada"', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const reg = (id: string) => ({
      id: 1, criado_em: '2026-12-07T12:00:00.000Z', branch_id: null, client_id: null, tabela: 'importacoes', operacao: 'editou' as const,
      registro_id: id, colunas: ['status', 'concluida_em'], antes: { status: 'importando' }, depois: { status: 'concluida' },
      ator_user_id: 'u1', ator_nome: 'Dona', ator_tipo: 'membro', incompleto: false,
    })
    const nomes = { importacoes: {
      a: { arquivo: 'a.csv', destino: 'clientes', total: 10, novas: 7, completadas: 1, comErro: 2, recusasPorMotivo: { repetida: 1, sem_telefone: 1 } },
      b: { arquivo: 'b.csv', destino: 'clientes', total: 10, novas: 7, completadas: 1, comErro: 2 },
    } }
    expect(fraseDaAuditoria(reg('a') as never, nomes as never)).toBe('Concluiu a importação a.csv (7 novas, 1 completada, 2 recusadas: 1 repetida na planilha, 1 sem telefone)')
    expect(fraseDaAuditoria(reg('b') as never, nomes as never)).toBe('Concluiu a importação b.csv (7 novas, 1 completada, 2 recusadas)')
  })

  it('a importação guarda a contagem ao terminar, e as telas a leem', () => {
    const proc = fonte('lib/importacao/processar.ts')
    expect(proc.match(/recusas_por_motivo: contarMotivos\(erros\)/g)?.length ?? 0, 'na conclusão e na falha').toBe(2)
    expect(fonte('lib/importacao/historico.ts')).toMatch(/recusas_por_motivo/)
    expect(fonte('lib/auditoria/leitura.ts')).toMatch(/com_erro, recusas_por_motivo/)
    const tela = fonte('components/branch/importador-de-contatos.tsx')
    expect(tela).toMatch(/motivosDasRecusas: contarMotivos\(a\.erros/)
    expect(tela).toMatch(/motivosDasRecusas: i\.recusasPorMotivo/)
  })

  it('a migration põe a coluna e recarrega o esquema', () => {
    const dir = path.resolve(raiz, '../../supabase/migrations')
    const sql = readdirSync(dir).filter(n => n.endsWith('.sql')).sort()
      .map(n => readFileSync(path.join(dir, n), 'utf8')).find(s => /add column if not exists recusas_por_motivo/.test(s))
    expect(sql, 'nenhuma migration põe recusas_por_motivo').toBeTruthy()
    expect(sql).toMatch(/jsonb not null default '\{\}'::jsonb/)
    expect(sql).toMatch(/notify pgrst, 'reload schema';\s*$/)
  })
})
