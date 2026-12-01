/**
 * Quem PODE fazer o que a pessoa não pode — pelo nome, por permissão (19ª
 * simulação, 2026-11-16; princípio 3: a tela diz o nome, como o PDV já dizia).
 * Puro: a tela e o teste usam o mesmo. Os nomes vêm de `lib/equipe/quem-desfaz.ts`
 * (ativos, ao alcance da unidade; a Admin da rede entra sempre). Lista nula ou
 * vazia: o texto diz só a permissão.
 */

const emLista = (itens: string[]) => itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
const entreParenteses = (quem: string[] | null | undefined) => quem?.length ? ` (${emLista(quem)})` : ''

/** A10: o atendimento "Agendado" de quem não marca a chegada. */
export function textoDeQuemMarcaAChegada(quem: string[] | null | undefined): string {
  return `Quem tem a Agenda em Gerenciar faz o check-in${entreParenteses(quem)}; depois você inicia.`
}

/**
 * A11: o avulso concluído "Aguardando o pagamento no PDV", a quem não recebe.
 * A8 da 20ª (princípio 3): quando só quem é da REDE recebe (ninguém da unidade
 * tem o PDV em Gerenciar), a frase diz — a comanda ficava
 * parada esperando alguém da unidade.
 */
export function textoDeQuemRecebe(quem: string[] | null | undefined, opcoes: { soDaRede?: boolean } = {}): string {
  if (opcoes.soDaRede && quem?.length) {
    return `Ninguém desta unidade tem o PDV em Gerenciar; quem recebe, pela rede: ${emLista(quem)}.`
  }
  // Receber é só do PDV (PV-04; cada passo, um módulo — o Heitor, 23/11).
  return `Quem recebe é quem tem o PDV em Gerenciar${quem?.length ? `: ${emLista(quem)}` : ''}.`
}

/**
 * Se só quem é da REDE recebe na unidade (A8 da 20ª): ninguém com a unidade
 * marcada tem o PDV em Gerenciar. Puro: `quemRecebeNaUnidade` e o teste.
 */
export function soQuemEDaRedeRecebe(daUnidade: readonly string[], daRede: readonly string[], unidadesAtivas: number): boolean {
  // A1 da 55ª (AT-11; CLAUDE.md §11 e §1; decisão do Claude, 01/12): com uma
  // unidade ativa, quem tem "A rede inteira" é DELA — não há "ninguém desta
  // unidade" a dizer.
  if (unidadesAtivas <= 1) return false
  return daUnidade.length > 0 && daUnidade.every(n => daRede.includes(n))
}

/**
 * Quem conclui (A9 da 20ª, princípio 3: a tela diz a permissão e os nomes).
 * Desde 2026-11-18 é o Atendimento em Gerenciar (o Heitor: "Só inicia e
 * conclui atendimento quem tem gerenciar no atendimento").
 */
export function textoDeQuemConclui(quem: string[] | null | undefined): string {
  return `Iniciar e concluir o atendimento é de quem tem o Atendimento em Gerenciar${entreParenteses(quem)}.`
}



/**
 * A8 da 25ª (princípio 7; atendimento.md, "Quem não vê o clínico"): a
 * obrigatória da ficha de saúde em branco barra quem conclui sem o
 * Prontuário, e a recusa diz quem a responde.
 */
export function textoDeQuemRespondeAFicha(quem: string[] | null | undefined, opcoes: { iniciado?: boolean } = {}): string {
  // A4 da 52ª (princípio 3): com o atendimento iniciado, o app não oferece mais
  // a ficha (só com o agendamento marcado ou confirmado, D6 da 48ª) — sem "pelo app".
  return `Quem responde a ficha de saúde é quem tem o Prontuário em Gerenciar${entreParenteses(quem)}, ou a cliente, ${opcoes.iniciado ? 'pelo link' : 'pelo app ou pelo link'}.`
}

/**
 * DP-08 (A6 da 52ª): onde o "Cancelar plano" não aparece a quem não cancela, a
 * frase de quem cancela — a permissão e os nomes (os de quem alcança a unidade
 * do plano, D5 da 42ª).
 */
export function textoDeQuemCancelaOPlano(quem: string[] | null | undefined): string {
  return `Cancelar o plano é de quem tem o Financeiro em Gerenciar${quem?.length ? `: ${emLista(quem)}` : ''}.`
}

/**
 * A1 da 41ª (AT-05): a faixa "Só para ler" do clínico diz quem escreve — quem
 * tem o Prontuário em Gerenciar. Sem nomes, nada (a faixa já diz a permissão).
 */
export function textoDeQuemEscreveOClinico(quem: string[] | null | undefined): string {
  return quem?.length ? `Quem escreve: ${emLista(quem)}.` : ''
}

/**
 * A10 da 20ª (princípio 3): "Completar o cadastro" é de quem edita os
 * Clientes; quem colhe a assinatura sem editar lê quem completa.
 */
export function textoDeQuemCompletaOCadastro(quem: string[] | null | undefined): string {
  return `Quem tem os Clientes em Gerenciar completa o cadastro${entreParenteses(quem)}.`
}
