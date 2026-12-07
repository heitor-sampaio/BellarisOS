/**
 * O motivo de cada linha recusada na importação, sem dado da pessoa (R93, o
 * Heitor, 04/12: "Somente recusada não fica claro que foi recusada pq já
 * existia. Pode levar a pessoa a achar que é um erro e ficar tentando de novo.
 * Então pode usar o recusada, mas com motivo junto.").
 *
 * A lista das linhas recusadas (`importacoes.erros`, com o nome) some em 7
 * dias; a contagem por motivo (`importacoes.recusas_por_motivo`) fica, e é o
 * que a Auditoria e as Importações anteriores leem. Puro: o servidor e a tela
 * dizem o mesmo.
 */

export type MotivoDaRecusa =
  | 'repetida' | 'sem_nome' | 'sem_telefone' | 'telefone_invalido' | 'sem_contato' | 'cpf_de_outra' | 'erro_ao_gravar'

/** A ordem em que os motivos aparecem com a mesma contagem. */
const ORDEM: MotivoDaRecusa[] = ['repetida', 'sem_nome', 'sem_telefone', 'telefone_invalido', 'sem_contato', 'cpf_de_outra', 'erro_ao_gravar']

const ROTULO: Record<MotivoDaRecusa, [string, string]> = {
  repetida:          ['repetida na planilha', 'repetidas na planilha'],
  sem_nome:          ['sem nome', 'sem nome'],
  sem_telefone:      ['sem telefone', 'sem telefone'],
  telefone_invalido: ['com telefone inválido', 'com telefone inválido'],
  sem_contato:       ['sem telefone nem e-mail', 'sem telefone nem e-mail'],
  cpf_de_outra:      ['com o CPF de outra ficha da rede', 'com o CPF de outra ficha da rede'],
  erro_ao_gravar:    ['com erro ao gravar', 'com erro ao gravar'],
}

/** O motivo pela mensagem da linha (a primeira, quando são várias). */
export function motivoDaRecusa(mensagem: string): MotivoDaRecusa {
  const m = mensagem.trim()
  if (m.startsWith('Repetida na planilha')) return 'repetida'
  if (m.startsWith('Nome vazio')) return 'sem_nome'
  if (m.startsWith('Telefone vazio')) return 'sem_telefone'
  if (m.startsWith('Telefone sem DDD ou inválido')) return 'telefone_invalido'
  if (m.startsWith('Sem telefone nem e-mail')) return 'sem_contato'
  if (m.startsWith('Já existe um cliente com este CPF')) return 'cpf_de_outra'
  return 'erro_ao_gravar'
}

/** Quantas linhas recusadas por motivo. */
export function contarMotivos(erros: readonly { motivo: string }[] | null | undefined): Partial<Record<MotivoDaRecusa, number>> {
  const conta: Partial<Record<MotivoDaRecusa, number>> = {}
  for (const e of erros ?? []) {
    const m = motivoDaRecusa(e.motivo ?? '')
    conta[m] = (conta[m] ?? 0) + 1
  }
  return conta
}

const numero = (n: number) => n.toLocaleString('pt-BR')

/**
 * "2 recusadas" e o motivo junto ("repetidas na planilha", ou "2 repetidas na
 * planilha, 1 sem nome"). Sem a contagem inteira (a importação de antes da
 * R93, ou a lista cortada), o motivo fica nulo e a frase diz só "recusada".
 */
export function recusadasComMotivo(
  recusadas: number, motivos: Partial<Record<string, number>> | null | undefined,
): { texto: string | null; motivos: string | null } {
  if (!recusadas) return { texto: null, motivos: null }
  const texto = `${numero(recusadas)} ${recusadas === 1 ? 'recusada' : 'recusadas'}`
  const lidos = ORDEM.map(m => [m, Number(motivos?.[m] ?? 0)] as const).filter(([, n]) => n > 0)
  if (lidos.reduce((s, [, n]) => s + n, 0) !== recusadas) return { texto, motivos: null }
  const rotulo = (m: MotivoDaRecusa, n: number) => ROTULO[m][n === 1 ? 0 : 1]
  if (lidos.length === 1) return { texto, motivos: rotulo(lidos[0]![0], lidos[0]![1]) }
  const emOrdem = [...lidos].sort((a, b) => b[1] - a[1])
  return { texto, motivos: emOrdem.map(([m, n]) => `${numero(n)} ${rotulo(m, n)}`).join(', ') }
}
