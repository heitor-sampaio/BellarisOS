import type { Destino } from './campos'

/**
 * O título da tela de Importações é o do destino escolhido (A2 da 69ª;
 * crm-inbox IM-05; princípio 7): em clientes entra a ficha, em contatos do CRM
 * só a pessoa. "Importar contatos" fixo dizia contatos com o destino Clientes.
 */
export function tituloDaImportacao(destino: Destino): string {
  return destino === 'clientes' ? 'Importar clientes' : 'Importar contatos do CRM'
}
