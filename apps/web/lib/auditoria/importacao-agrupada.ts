import type { NomesDaAuditoria, RegistroDaAuditoria } from './tipos'

/**
 * As fichas criadas por uma importação aparecem agrupadas na Auditoria: uma
 * linha da importação que abre as fichas, sem perder cada registro (o Heitor,
 * 17/12, fora da lista: "Corrigir"). Cada ficha é gravada sozinha
 * (`processarImportacao`); o que as junta é a `via` da linha, que o gatilho
 * grava a partir de `comViaDaImportacao` (migration `20270207500002`).
 */

const VIA = /^importacao:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/** O id da importação marcada na via da linha, ou nulo. */
export function importacaoDaVia(via: string | null | undefined): string | null {
  return via ? VIA.exec(via)?.[1] ?? null : null
}

/** A chave do grupo da linha escrita por uma importação, ou nula (as outras se agrupam pela gravação). */
export function chaveDaImportacao(r: RegistroDaAuditoria): string | null {
  const id = importacaoDaVia(r.via)
  return id ? `importacao:${id}` : null
}

const quantas = (n: number, uma: string, varias: string) => `${n} ${n === 1 ? uma : varias}`
const juntar = (partes: readonly string[]) =>
  partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`

/** A frase do grupo de uma importação: o arquivo e o que ela criou e completou. Nula fora dele. */
export function fraseDaImportacaoAgrupada(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const id = importacaoDaVia(linhas[0]?.via)
  if (!id || !linhas.every(l => l.via === linhas[0]!.via)) return null
  const arquivo = nomes.importacoes?.[id]?.arquivo
  const criadas = new Set(linhas.filter(l => l.tabela === 'clients' && l.operacao === 'criou').map(l => l.registro_id ?? `#${l.id}`))
  const completadas = new Set(linhas.filter(l => l.tabela === 'clients' && l.operacao === 'editou' && !criadas.has(l.registro_id ?? ''))
    .map(l => l.registro_id ?? `#${l.id}`))
  const oportunidades = linhas.filter(l => l.tabela === 'leads' && l.operacao === 'criou').length
  const partes = [
    criadas.size ? `criou ${quantas(criadas.size, 'ficha', 'fichas')}` : null,
    completadas.size ? `completou ${quantas(completadas.size, 'ficha', 'fichas')}` : null,
    oportunidades ? `criou ${quantas(oportunidades, 'oportunidade', 'oportunidades')}` : null,
  ].filter((p): p is string => !!p)
  return `Importou ${arquivo ? `a planilha ${arquivo}` : 'uma planilha'}${partes.length ? `: ${juntar(partes)}` : ''}`
}

/**
 * A linha do grupo da importação é da importação, não de uma das fichas: sem a
 * cliente (o link e o nome de uma ficha só diriam outra coisa). Nula fora dele.
 */
export function principalDaImportacao(linhas: readonly RegistroDaAuditoria[]): RegistroDaAuditoria | null {
  if (linhas.length < 2 || !importacaoDaVia(linhas[0]?.via) || !linhas.every(l => l.via === linhas[0]!.via)) return null
  const base = linhas.find(l => l.tabela === 'importacoes') ?? linhas[0]!
  return { ...base, client_id: null }
}
