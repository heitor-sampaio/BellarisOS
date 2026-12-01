import { formatBRL } from '@estetica-os/utils'

/**
 * Pedaços da linha do fato em Automações → "O que já aconteceu" que saíam
 * crus do banco (A4 e A5 da 57ª; princípios 3 e 7; a decisão do A1 da 52ª no
 * mesmo feed: o nome da tela, nunca o código).
 */

/**
 * O campo do cadastro como a ficha da cliente o chama (A4). As chaves são as
 * colunas que `atualizarClienteCore` compara (`COLUNAS_DO_EVENTO`,
 * `lib/clients/atualizar.ts`) e as tags que o "Adicionar tag"/"Remover tag"
 * das automações mudam. O passaporte ou RNE (tipo e número) é o "Documento"
 * da ficha; o CPF, "CPF".
 */
export const ROTULO_DO_CAMPO_DA_FICHA: Record<string, string> = {
  name:             'nome',
  gender:           'gênero',
  document:         'CPF',
  documento_tipo:   'documento',
  documento_numero: 'documento',
  phone:            'telefone',
  birth_date:       'data de nascimento',
  email:            'e-mail',
  city:             'cidade',
  tags:             'tags',
  notes:            'anotações',
}

/** "telefone, CPF" — os campos alterados pelo nome da ficha, sem repetir. Nada: null. */
export function camposAlteradosNaTela(alterou: unknown): string | null {
  if (!Array.isArray(alterou)) return null
  const campos = [...new Set(alterou
    .filter((c): c is string => typeof c === 'string' && c.length > 0)
    .map(c => ROTULO_DO_CAMPO_DA_FICHA[c] ?? 'outro dado do cadastro'))]
  return campos.length ? campos.join(', ') : null
}

/**
 * O dinheiro do fato com os centavos, pelo `formatBRL` (A5; XF-03). O valor
 * vem número ou texto (o `numeric` do banco). O que não é número não vira
 * "R$ 0,00": devolve null.
 */
export function dinheiroDoFato(valor: unknown): string | null {
  if (typeof valor === 'string' && valor.trim() === '') return null
  const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor) : Number.NaN
  return Number.isFinite(n) ? formatBRL(n) : null
}
