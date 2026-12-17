import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fraseDaAuditoria } from '@/lib/auditoria/frase'
import type { RegistroDaAuditoria, NomesDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * AD-10, da conferência das regras sem teste (17/12): se o registro da
 * Auditoria falhar, a gravação da pessoa vale mesmo assim, e a Auditoria
 * mostra a linha "(registro incompleto)".
 *
 * A frase se prova pelo comportamento (`fraseDaAuditoria`). O "a gravação vale
 * mesmo assim" mora no gatilho `private.auditar()` (plpgsql): sem banco no
 * Vitest, ele se prova pela LEITURA da migration (o bloco `exception when
 * others` que grava a linha incompleta e não relança), e pela conferência de
 * que nenhuma migration seguinte mexe nesse bloco.
 */

const NOMES: NomesDaAuditoria = { clientes: {}, membros: {}, unidades: {} }
const linha = (r: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: 1, criado_em: '2026-12-17T13:00:00Z', branch_id: null, client_id: null,
  tabela: 'financial_transactions', operacao: 'criou', registro_id: null,
  colunas: [], antes: {}, depois: {}, ator_user_id: null,
  ator_nome: 'Não identificado', ator_tipo: 'sistema', incompleto: true, ...r,
})

describe('AD-10: a linha da Auditoria cujo registro falhou', () => {
  it('AD-10: a frase diz "(registro incompleto)", com o verbo e a coisa', () => {
    expect(fraseDaAuditoria(linha({}), NOMES)).toBe('Criou o lançamento (registro incompleto)')
    expect(fraseDaAuditoria(linha({ operacao: 'editou' }), NOMES)).toContain('(registro incompleto)')
  })

  it('AD-10: tabela sem nome na lista ainda diz "(registro incompleto)"', () => {
    expect(fraseDaAuditoria(linha({ tabela: 'tabela_que_nao_existe', operacao: 'apagou' }), NOMES))
      .toBe('Apagou um registro (registro incompleto)')
  })

  it('AD-10: a mesma linha completa não diz "(registro incompleto)"', () => {
    expect(fraseDaAuditoria(linha({ incompleto: false }), NOMES)).not.toContain('(registro incompleto)')
  })
})

describe('AD-10 (leitura da migration): a falha do registro não desfaz a gravação', () => {
  const PASTA = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
  const ORIGEM = '20261116000001_auditoria.sql'
  const sql = readFileSync(join(PASTA, ORIGEM), 'utf8')
  const corpo = sql.slice(sql.indexOf('create or replace function private.auditar()'), sql.indexOf('end $fn$;'))

  it('AD-10: o gatilho engole o erro, grava a linha incompleta e não relança', () => {
    const iExcecao = corpo.indexOf('  exception when others then')
    expect(iExcecao, 'o bloco exception do registro').toBeGreaterThan(0)
    const tratamento = corpo.slice(iExcecao)
    expect(tratamento).toMatch(/insert into public\.auditoria \([^)]*incompleto[^)]*\)/)
    expect(tratamento).toMatch(/'sistema', true/)
    // Só avisa (raise warning), nunca raise exception: a gravação principal segue.
    expect(tratamento).toMatch(/raise warning 'auditoria: o registro/)
    expect(tratamento).not.toMatch(/raise exception/)
    expect(sql.slice(sql.indexOf('end $fn$;') - 40, sql.indexOf('end $fn$;'))).toMatch(/return null;/)
  })

  it('AD-10: nenhuma migration seguinte troca o bloco do registro incompleto', () => {
    const seguintes = readdirSync(PASTA).filter(f => f > ORIGEM && f.endsWith('.sql'))
    for (const f of seguintes) {
      const texto = readFileSync(join(PASTA, f), 'utf8')
      if (!texto.includes('private.auditar()')) continue
      expect(texto, `${f} recria private.auditar() inteira`).not.toMatch(/create or replace function private\.auditar\(\)/)
      expect(texto, `${f} mexe no tratamento da falha`).not.toMatch(/exception when others|incompleto|raise warning 'auditoria/)
    }
  })
})
