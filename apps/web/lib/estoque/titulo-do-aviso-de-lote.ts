/**
 * "Lote vencendo em Timbaúva Porto União" (atrito da 83ª simulação; ES-30, princípio 3; o padrão da A2 da 80ª, o
 * aviso do mínimo): numa rede de duas unidades, o sino dizia "Lote vencendo" sem dizer onde, e o mesmo lote
 * existia nas duas. Puro.
 */
export function tituloDoAvisoDoLote(vencido: boolean, unidade: string | null): string {
  return `${vencido ? 'Lote vencido' : 'Lote vencendo'}${unidade ? ` em ${unidade}` : ''}`
}
