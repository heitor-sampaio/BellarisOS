import type { MotivoDePular } from './tipos'

/** Por que a cliente não recebe, no singular e no plural. Uma frase só, para a revisão e o resultado. */
const MOTIVO: Record<MotivoDePular, [string, string]> = {
  sem_telefone:      ['sem telefone', 'sem telefone'],
  saiu:              ['pediu para sair', 'pediram para sair'],
  sem_consentimento: ['não aceitou receber', 'não aceitaram receber'],
  celular_repetido:  ['celular repetido', 'celulares repetidos'],
  outra_ficha:       ['com o celular em outra ficha', 'com o celular em outra ficha'],
  inativa:           ['arquivada', 'arquivadas'],
  fora_da_janela:    ['fora da janela de 24 horas', 'fora da janela de 24 horas'],
}
export const MOTIVOS = Object.keys(MOTIVO) as MotivoDePular[]
export const ehMotivo = (m: string | null): m is MotivoDePular => !!m && m in MOTIVO
export const rotuloDoMotivo = (m: MotivoDePular, quantas = 1): string => MOTIVO[m][quantas === 1 ? 0 : 1]
export const contarMotivo = (m: MotivoDePular, quantas: number): string => `${quantas.toLocaleString('pt-BR')} ${rotuloDoMotivo(m, quantas)}`
