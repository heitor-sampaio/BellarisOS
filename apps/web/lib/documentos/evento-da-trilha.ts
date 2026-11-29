import { VARIAVEIS_DE_DOCUMENTO } from './variaveis'
import { ROTULO_DO_EVENTO } from './situacao'
import { oQueFalta } from './o-que-falta'

const CATALOGO = VARIAVEIS_DE_DOCUMENTO as Record<string, { grupo: string; rotulo: string }>

/** O que falta no documento, como a pessoa lê: `cliente.cpf` → "Cliente · CPF". */
export function rotuloDoQueFalta(variavel: string): string {
  const v = CATALOGO[variavel]
  return v ? `${v.grupo} · ${v.rotulo}` : variavel
}

/**
 * O rótulo de um passo da trilha do documento. A4 da 49ª simulação
 * (documentos:DD-02): o passo "faltam dados" diz o que faltava — "Faltam dados:
 * CPF · …" —, pelo que o banco guardou nele (`details.faltando`, as variáveis
 * vazias, de `documento_registrar_texto`). Era "Aguardando dados do cadastro".
 */
export function rotuloDoEventoDaTrilha(kind: string, detalhes: unknown): string {
  if (kind === 'INCOMPLETO') {
    const lista = (detalhes as { faltando?: unknown } | null)?.faltando
    const faltando = Array.isArray(lista) ? lista.filter((v): v is string => typeof v === 'string') : []
    const falta = oQueFalta(faltando.map(rotuloDoQueFalta))
    return falta.length ? `${ROTULO_DO_EVENTO.INCOMPLETO}: ${falta.join(' · ')}` : ROTULO_DO_EVENTO.INCOMPLETO!
  }
  return ROTULO_DO_EVENTO[kind] ?? kind
}
