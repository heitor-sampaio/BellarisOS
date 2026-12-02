import { dayKeyTZ } from '@/lib/datetime'

/**
 * Anexos do cliente que são PRONTUÁRIO: exame, laudo, foto clínica, receita e
 * termo de consentimento.
 *
 * Ficavam sob o módulo de clientes — quem só tinha a recepção via e anexava
 * laudo de paciente (corrigido em 2026-10-03). Ver, baixar, anexar e apagar
 * um destes pede o módulo de prontuário, como o resto do dado clínico.
 */
export const CATEGORIAS_CLINICAS: ReadonlySet<string> = new Set([
  'termo_consentimento', 'exame', 'laudo', 'foto_clinica', 'receita',
])

export function ehAnexoClinico(categoria: string | null | undefined): boolean {
  return !!categoria && CATEGORIAS_CLINICAS.has(categoria)
}

/**
 * As categorias do anexo, numa lista só: a da aba Documentos (o comum), a dos
 * Anexos clínicos do Prontuário e a do pacote da LGPD. O comum é RG,
 * comprovante, contrato e outro (atendimento:PT-06): faltavam RG e
 * comprovante, e o RG ficava gravado como "Contrato", o primeiro da lista.
 */
export const CATEGORIAS_DE_ANEXO: readonly { value: string; label: string }[] = [
  { value: 'termo_consentimento', label: 'Termo de consentimento' },
  { value: 'exame',               label: 'Exame' },
  { value: 'laudo',               label: 'Laudo médico' },
  { value: 'foto_clinica',        label: 'Foto clínica' },
  { value: 'receita',             label: 'Receita' },
  { value: 'rg',                  label: 'RG' },
  { value: 'comprovante',         label: 'Comprovante' },
  { value: 'contrato',            label: 'Contrato' },
  { value: 'outro',               label: 'Outro' },
]

/** O nome da categoria; a que não está na lista é "Outro". */
export function rotuloDaCategoria(categoria: string | null | undefined): string {
  return CATEGORIAS_DE_ANEXO.find(c => c.value === categoria)?.label ?? 'Outro'
}

/** O atendimento de onde o anexo veio (a foto pela tela do atendimento). */
export interface AtendimentoDoAnexo { id: string; rotulo: string }

/**
 * "Atendimento de 27/10/2026 · Toxina" — o dia no fuso da unidade do
 * atendimento (FU-02; D1 da 59ª: era sempre o de Brasília; o servidor roda em
 * UTC). Sem a unidade, o de Brasília. Nulo quando o anexo foi posto pela ficha.
 */
export function atendimentoDoAnexo(
  ag: { id: string; scheduled_at: string; branch_id?: string | null; procedures: { name: string } | null } | null | undefined,
  /** O fuso de cada unidade da rede (`fusosDasUnidades`). */
  fusos: Record<string, string> = {},
): AtendimentoDoAnexo | null {
  if (!ag) return null
  const [ano, mes, dia] = dayKeyTZ(ag.scheduled_at, ag.branch_id ? fusos[ag.branch_id] : undefined).split('-')
  const proc = ag.procedures?.name
  return { id: ag.id, rotulo: `Atendimento de ${dia}/${mes}/${ano}${proc ? ` · ${proc}` : ''}` }
}
