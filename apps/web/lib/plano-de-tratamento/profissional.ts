/**
 * A profissional responsável pelo plano (R109, o Heitor, 16/12: "O plano mostra
 * e deixa trocar a profissional (a proposta)"): quem monta e atende na unidade
 * já vem escolhida; quem monta sem atender deixa por escolher; troca-se entre
 * quem atende na unidade, até o contrato ser assinado. Regra pura: serve à tela
 * e ao servidor.
 */
import { RECUSA_DO_PLANO_FECHADO } from './fechado'

export interface OpcaoDeProfissional { id: string; name: string }

/** Quem monta, se atende na unidade do plano; senão, por escolher (`null`). */
export function profissionalDeQuemMonta(quem: { internalUserId?: string | null; atendeEm?: string[] | null }, unidade: string): string | null {
  return quem.internalUserId && (quem.atendeEm ?? []).includes(unidade) ? quem.internalUserId : null
}

export const RECUSA_DO_CONTRATO_ASSINADO = 'O contrato deste plano já foi assinado: a profissional dele não muda mais.'

/** O motivo de não trocar, ou null. O plano aceito troca até o contrato (a R109 é a exceção da PL-15). */
export function recusaDeTrocarAProfissional(plano: { status: string; contratoAssinado: boolean }): string | null {
  if (plano.status === 'COMPLETED' || plano.status === 'CANCELLED' || plano.status === 'REJECTED') return RECUSA_DO_PLANO_FECHADO
  return plano.contratoAssinado ? RECUSA_DO_CONTRATO_ASSINADO : null
}

/** Quem atende na unidade, mais a do plano que já existe e não atende ali ("ficam como estão"). */
export function opcoesDeProfissional(atendem: OpcaoDeProfissional[], atual: OpcaoDeProfissional | null): OpcaoDeProfissional[] {
  return atual && !atendem.some(a => a.id === atual.id) ? [atual, ...atendem] : atendem
}
