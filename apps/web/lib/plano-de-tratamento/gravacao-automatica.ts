/**
 * O plano de tratamento grava sozinho a cada mudança (R78, o Heitor, 02/12: "O
 * ideal é que sempre salve automaticamente a qualquer mudança, em ambos os
 * casos, assim evita que a profisisonal perca um plano só pq nao clicou em
 * salvar."; e, 02/12: "sim, o cartão da avaliação também grava sozinho").
 *
 * As regras da fila (decisão do Claude, 02/12, R78):
 * - espera curta entre teclas: várias mudanças seguidas viram UMA gravação;
 * - uma gravação por vez: a mudança que chega no meio espera a de agora acabar
 *   e grava em seguida, com o que estiver na tela (a última vence);
 * - a recusa fica na tela (`erro`) e nunca vira "Salvo"; o que não se grava
 *   ainda (o plano novo só com sessão sem procedimento, `espera`) também não.
 *   Nos dois, a mudança continua pendente: a próxima mudança, ou o `agora`,
 *   tenta de novo;
 * - gravou o resto e ficou de fora só a sessão sem procedimento (`aviso`): a
 *   tela diz o que falta, sem "Salvo", e nada fica pendente (não há o que
 *   gravar até a sessão ganhar um procedimento).
 *
 * Quem grava é quem hospeda (`gravar`): esta fila só decide QUANDO.
 */

import { recusaDaSessaoVazia } from '@/lib/plano-de-tratamento/textos'

export type EstadoDaGravacao =
  | { tipo: 'parado' }
  | { tipo: 'salvando' }
  | { tipo: 'salvo' }
  | { tipo: 'espera'; mensagem: string }
  | { tipo: 'erro'; mensagem: string }

export type ResultadoDaGravacao = { ok: true; aviso?: string } | { espera: string } | { erro: string }

/** A espera entre teclas: curta o bastante para nada se perder, longa para não gravar letra a letra. */
export const ESPERA_ENTRE_MUDANCAS_MS = 700

export interface GravacaoAutomatica {
  /** Houve mudança na tela: grava depois da espera. */
  mudou(): void
  /** Grava já o que está pendente (e espera a que está em curso). */
  agora(): Promise<EstadoDaGravacao>
  /** Há mudança que ainda não ficou gravada. */
  pendente(): boolean
  estado(): EstadoDaGravacao
}

export function criarGravacaoAutomatica(op: {
  gravar: () => Promise<ResultadoDaGravacao>
  aoMudar: (estado: EstadoDaGravacao) => void
  esperaMs?: number
}): GravacaoAutomatica {
  const esperaMs = op.esperaMs ?? ESPERA_ENTRE_MUDANCAS_MS
  let estado: EstadoDaGravacao = { tipo: 'parado' }
  let sujo = false
  let relogio: ReturnType<typeof setTimeout> | null = null
  let emCurso: Promise<EstadoDaGravacao> | null = null

  const mudar = (e: EstadoDaGravacao) => { estado = e; op.aoMudar(e) }

  function rodar(): Promise<EstadoDaGravacao> {
    // Uma por vez: quem chega no meio espera a de agora e, se ainda há mudança, grava.
    if (emCurso) return emCurso.then(() => (sujo ? rodar() : estado))
    if (!sujo) return Promise.resolve(estado)
    emCurso = (async (): Promise<EstadoDaGravacao> => {
      let aviso: string | null = null
      while (sujo) {
        sujo = false
        mudar({ tipo: 'salvando' })
        let r: ResultadoDaGravacao
        try {
          r = await op.gravar()
        } catch {
          r = { erro: 'Não foi possível salvar o plano. Confira a conexão.' }
        }
        if ('erro' in r) { sujo = true; mudar({ tipo: 'erro', mensagem: r.erro }); return estado }
        if ('espera' in r) { sujo = true; mudar({ tipo: 'espera', mensagem: r.espera }); return estado }
        aviso = r.aviso ?? null
      }
      mudar(aviso ? { tipo: 'espera', mensagem: aviso } : { tipo: 'salvo' })
      return estado
    })().finally(() => { emCurso = null })
    return emCurso
  }

  return {
    mudou() {
      sujo = true
      if (relogio) clearTimeout(relogio)
      relogio = setTimeout(() => { relogio = null; void rodar() }, esperaMs)
    },
    agora() {
      if (relogio) { clearTimeout(relogio); relogio = null }
      return rodar()
    },
    pendente: () => sujo || relogio !== null || emCurso !== null,
    estado: () => estado,
  }
}

/**
 * O que vai ao servidor (achado 2 da revisão da R78, decisão do Claude, 02/12):
 * a sessão ainda sem procedimento não segura o resto. No plano que existe, o
 * plano se grava sem as sessões vazias (elas ficam só na tela até ganharem um
 * procedimento) e a tela diz o que falta (`aviso`). O plano novo espera o
 * primeiro procedimento: com sessões e nenhuma delas com procedimento, nada
 * nasce (`espera`).
 */
export function sessoesParaGravar<S extends { procedures: unknown[] }>(
  sessions: S[], planoExiste: boolean,
): { sessoes: S[]; aviso: string | null } | { espera: string } {
  const aviso = recusaDaSessaoVazia(sessions)
  const sessoes = sessions.filter(s => s.procedures.length > 0)
  if (aviso && !planoExiste && sessoes.length === 0) return { espera: aviso }
  return { sessoes, aviso }
}

/**
 * A gravação de um plano que ainda está em voo depois de o editor sair da tela
 * (achado 4 da revisão da R78): reabrir o mesmo plano espera por ela, senão lê
 * a versão de antes e a próxima mudança a sobrescreve. Vale entre telas (o
 * cartão da avaliação e o Planejamento aberto por cima dele).
 */
const gravacoesEmVoo = new Map<string, Promise<unknown>>()

export function registrarGravacaoDoPlano(planId: string, gravacao: Promise<unknown>): void {
  if (!planId) return
  const anterior = gravacoesEmVoo.get(planId)
  const junta: Promise<unknown> = Promise.allSettled([anterior, gravacao])
  gravacoesEmVoo.set(planId, junta)
  void junta.then(() => { if (gravacoesEmVoo.get(planId) === junta) gravacoesEmVoo.delete(planId) })
}

export async function esperarGravacaoDoPlano(planId: string): Promise<void> {
  const emVoo = planId ? gravacoesEmVoo.get(planId) : undefined
  if (emVoo) await emVoo.catch(() => undefined)
}
