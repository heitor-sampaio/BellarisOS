import type { FichaDePreAtendimento } from '@/lib/anamnese-geral'

/**
 * As perguntas da ficha de saúde PENDENTE (D6 da 54ª; FI-07: "contam as
 * perguntas da ficha ATUAL" — decisão do Claude, 01/12). São as da ficha
 * atual da rede: a pergunta acrescentada depois que o pendente nasceu aparece
 * no app e no link, e a resposta se grava com ela. O retrato do envio
 * (`pre_atendimentos.ficha`) só vale quando a rede não tem ficha com pergunta
 * nenhuma: sem ele, a cliente ficaria sem o que responder.
 */
export function fichaDoPendente(retrato: FichaDePreAtendimento, atual: FichaDePreAtendimento): FichaDePreAtendimento {
  return atual.formId && atual.rows.length > 0 ? atual : retrato
}
