import type { EscolhaDoPlano, ExcedenteDoPlano } from '@estetica-os/types'

/**
 * O plano com menos unidades, membros ou números do que a rede tem ativos
 * (R111-7, R120 e R122, o Heitor, 17/12). A regra pura: o portão e a escolha.
 *
 * - "precisa escolher qual manter, as outras são deletadas, com cuidado de não
 *   apagar nada alem dos acessos" (R111-7), e deletar é DESATIVAR (R120-1).
 * - Membros e números: "Igual às unidades: a Admin escolhe quais ficam" (R120-3).
 * - "A equipe inteira fica parada até a escolha" (R122-1): a Admin da rede cai
 *   na tela da escolha; o resto da equipe, no aviso.
 */

export const ROTA_DA_ESCOLHA = '/escolha-do-plano'

export type TipoDoExcedente = 'unidades' | 'membros' | 'whatsapp'
/** O que a rede tem ativo, por tipo (o que a escolha mostra). */
export type Ativos = Record<TipoDoExcedente, { id: string; nome: string }[]>

export const TIPOS_DO_EXCEDENTE: readonly TipoDoExcedente[] = ['unidades', 'membros', 'whatsapp']

export function temExcedente(e: ExcedenteDoPlano | null | undefined): boolean {
  return !!e && TIPOS_DO_EXCEDENTE.some(t => !!e[t])
}

/** O caminho anotado pelo proxy é "MÉTODO /caminho?…": a rota, sem o método e a busca. */
function rotaDoCaminho(caminho: string | null): string {
  const r = (caminho ?? '').split(' ')[1] ?? ''
  return r.split('?')[0] ?? ''
}

/**
 * Para onde vai a pessoa da equipe de uma rede acima do plano; nulo = segue.
 * A Admin da rede (o cargo de sistema gravado) passa só na tela da escolha (a
 * página e as actions dela, que vêm do mesmo endereço); o resto da equipe vai
 * sempre ao aviso. Sem nada acima do plano, ninguém é levado.
 */
export function destinoPeloPlano(p: {
  excede: ExcedenteDoPlano | null | undefined; ehAdminDaRede: boolean; caminho: string | null
}): string | null {
  if (!temExcedente(p.excede)) return null
  const rota = rotaDoCaminho(p.caminho)
  if (p.ehAdminDaRede && (rota === ROTA_DA_ESCOLHA || rota.startsWith(`${ROTA_DA_ESCOLHA}/`))) return null
  return ROTA_DA_ESCOLHA
}

const NOME: Record<TipoDoExcedente, [string, string]> = {
  unidades: ['unidade', 'unidades'],
  membros:  ['membro', 'membros'],
  whatsapp: ['número de WhatsApp', 'números de WhatsApp'],
}

export function nomeDoTipo(t: TipoDoExcedente, n: number): string {
  return n === 1 ? NOME[t][0] : NOME[t][1]
}

/** Os ids que saem, por tipo (o membro leva o repasse junto). */
export function idsQueSaem(escolha: EscolhaDoPlano, t: TipoDoExcedente): string[] {
  return t === 'membros' ? escolha.saem.membros.map(m => m.id) : escolha.saem[t]
}

/**
 * A escolha vale? O que FICA (os ativos menos os que saem) cabe no limite de
 * cada tipo que passa; fica pelo menos uma unidade; quem escolhe não se
 * desativa (ninguém desativa a si mesmo); e só sai o que é de um tipo que passa
 * do plano. Id que não está entre os ativos não conta.
 */
export function recusaDaEscolha(p: {
  excede: ExcedenteDoPlano
  ativos: Record<TipoDoExcedente, string[]>
  escolha: EscolhaDoPlano
  eu: string | null
}): string | null {
  for (const t of TIPOS_DO_EXCEDENTE) {
    if (!p.excede[t] && idsQueSaem(p.escolha, t).length) return 'Só se desativa por aqui o que passa do plano.'
  }
  if (p.eu && p.escolha.saem.membros.some(m => m.id === p.eu)) return 'Você não pode desativar o seu próprio acesso.'
  for (const t of TIPOS_DO_EXCEDENTE) {
    const e = p.excede[t]
    if (!e) continue
    const saem = new Set(idsQueSaem(p.escolha, t))
    const ficam = p.ativos[t].filter(id => !saem.has(id)).length
    if (t === 'unidades' && ficam < 1) return 'Fica pelo menos uma unidade.'
    if (ficam > e.limite) {
      return `Fica até ${e.limite} ${nomeDoTipo(t, e.limite)}: escolha mais ${ficam - e.limite} para desativar.`
    }
  }
  return null
}
