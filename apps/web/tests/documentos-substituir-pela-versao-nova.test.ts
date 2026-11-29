import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 30_000 })

/**
 * D2 da 49ª simulação (documentos:DA-07 — "a versão nova vale para o que se
 * emitir depois, e quem a quer no documento pendente o substitui"; plataforma:
 * AD-20 — "Substituiu o documento X"). Não havia "Substituir" em tela nenhuma:
 * a v2 do termo só chegava ao documento aberto cancelando o agendamento e
 * agendando de novo, e a Auditoria nunca dizia "Substituiu o documento".
 */

const WEB = join(__dirname, '..')
const RAIZ = join(WEB, '..', '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8')

function corpoDe(arquivo: string, funcao: string): string {
  const f = ler(arquivo)
  const i = f.indexOf(`export async function ${funcao}(`)
  expect(i, `${funcao} existe em ${arquivo}`).toBeGreaterThanOrEqual(0)
  const resto = f.slice(i + 10)
  const fim = resto.search(/\nexport /)
  return fim < 0 ? resto : resto.slice(0, fim)
}

describe('D2 da 49ª: substituir o documento pendente pela versão nova do modelo', () => {
  it('uma função no banco: o pendente vira SUBSTITUIDO, o link morre e o novo nasce na versão atual — numa transação', () => {
    const dir = join(RAIZ, 'supabase', 'migrations')
    const nome = readdirSync(dir).find(n => /^202612281\d{5}_.*\.sql$/.test(n) && readFileSync(join(dir, n), 'utf8').includes('documento_substituir_pela_versao_nova'))
    expect(nome, 'a migration da faixa da área D').toBeTruthy()
    const sql = readFileSync(join(dir, nome!), 'utf8')
    expect(sql).toMatch(/status not in \('A_GERAR', 'INCOMPLETO', 'PENDENTE'\)/)
    expect(sql).toMatch(/v\.version = t\.current_version/)
    expect(sql).toMatch(/status = 'SUBSTITUIDO'/)
    expect(sql).toMatch(/document_sign_links[\s\S]*revoked_at = now\(\)/)
    expect(sql).toMatch(/replaced_by = v_novo/)
    expect(sql).toMatch(/payment_snapshot/)
    expect(sql).toMatch(/revoke execute on function public\.documento_substituir_pela_versao_nova\(uuid, uuid, uuid\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.documento_substituir_pela_versao_nova\(uuid, uuid, uuid\) to service_role/)
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })

  it('a action: quem colhe substitui (como montar de novo), no documento ao alcance', () => {
    const corpo = corpoDe('actions/documentos.ts', 'substituirPelaVersaoNova')
    expect(corpo).toContain('assertColheOsDocumentos(ctx)')
    expect(corpo).toContain('documentoAoAlcance(ctx, id)')
    expect(corpo).toContain("'documento_substituir_pela_versao_nova'")
    expect(corpo).toContain('return { error: mensagemDoErro(e) }')
  })

  it('a ficha e o atendimento sabem quando há versão mais nova, e só aí oferecem o "Substituir"', () => {
    expect(ler('lib/documentos/leitura.ts')).toMatch(/versaoNova/)
    const tela = ler('components/shared/termos-do-cliente.tsx')
    expect(tela).toMatch(/aberto && item\.versaoNova/)
    expect(tela).toContain('substituirPelaVersaoNova(')
    expect(tela).toMatch(/Substituir pela versão \{item\.versaoNova\}/)
  })
})

let id = 7000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-11-29T15:00:00.000Z', branch_id: 'bA', client_id: 'cA', tabela: 'issued_documents', operacao: 'editou',
  registro_id: 'dVelho', colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Haydée', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = { clientes: { cA: 'Aurélia Prates' }, membros: {}, unidades: { bA: 'Mirtilo Botucatu' } }

describe('D2 da 49ª: a Auditoria da substituição', () => {
  it('a gravação inteira (o velho fechado, o novo criado, o link revogado) diz "Substituiu o documento X — Cliente"', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const titulo = 'Termo do peeling'
    // A ordem da leitura: o mais novo primeiro.
    const gravacao = [
      r({ tabela: 'document_sign_links', registro_id: 'l1', colunas: ['revoked_at'] }),
      r({ colunas: ['replaced_by'], antes: { title: titulo, status: 'SUBSTITUIDO' }, depois: { title: titulo, status: 'SUBSTITUIDO' } }),
      r({ operacao: 'criou', registro_id: 'dNovo', colunas: [], antes: {}, depois: { title: titulo, status: 'A_GERAR' } }),
      r({ colunas: ['status', 'closed_at', 'closed_by', 'closed_reason'], antes: { title: titulo, status: 'PENDENTE' }, depois: { title: titulo, status: 'SUBSTITUIDO' } }),
    ]
    const [g] = gruposDaAuditoria(gravacao, nomes, '/admin/auditoria', null)
    expect(g!.oQue).toBe('Substituiu o documento Termo do peeling — Aurélia Prates')
    expect(g!.unidade).toBe('Mirtilo Botucatu')
  })
})
