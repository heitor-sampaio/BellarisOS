import { CODIGO_SEM_PAGAMENTO } from '@/lib/whatsapp/cobranca'

/**
 * O que uma falha faz com a fila. A do número ou da conta não é da cliente: a
 * campanha pausa ou espera, e ela volta para a fila. Só a falha que é dela
 * (não tem WhatsApp, a Meta segurou o marketing) fica como falha.
 */
export type EfeitoDaFalha = 'cliente' | 'pausar' | 'esperar' | 'saiu'

/** Quantas falhas seguidas de clientes diferentes já não são coincidência. */
export const FALHAS_SEGUIDAS_QUE_PAUSAM = 5
export const ESPERA_DO_EXCESSO_MS = 5 * 60_000

const PAUSAM = new Set([
  190,                       // a conexão com a Meta expirou
  CODIGO_SEM_PAGAMENTO,      // a conta sem forma de pagamento
  131048,                    // a Meta segurou o número por reclamações
  132001, 132015, 132016,    // o modelo não existe mais, foi pausado ou desativado
])
const ESPERAM = new Set([130429, 131056, 4, 80007])

export function efeitoDaFalha(codigo: number | null, texto: string, oficial: boolean): EfeitoDaFalha {
  if (oficial) {
    if (codigo === null) return 'cliente'
    if (codigo === 131050) return 'saiu'
    return PAUSAM.has(codigo) ? 'pausar' : ESPERAM.has(codigo) ? 'esperar' : 'cliente'
  }
  // O WhatsApp Web não tem código: a frase do provedor (`uazapi <caminho> <status>: <motivo>`).
  if (/disconnected|not connected|invalid token|unauthorized|no session/i.test(texto)) return 'pausar'
  if (/\b429\b|too many|rate limit/i.test(texto)) return 'esperar'
  return 'cliente'
}

/** Sem WhatsApp, fora da janela, a Meta segurou o marketing: a falha é DELA, e o número funciona. */
const DA_CLIENTE = new Set([131026, 131047, 131049])
export const SEM_WHATSAPP = 131026

/** O WhatsApp Web não tem código: a frase dele ganha o da Meta, que a tela e o reenvio leem. */
export function codigoDaFalha(codigo: number | null, texto: string): number | null {
  return codigo ?? (/not on whatsapp|not a whatsapp|isn'?t on whatsapp|not registered on whatsapp/i.test(texto) ? SEM_WHATSAPP : null)
}
export const falhaEhDaCliente = (codigo: number | null) => codigo !== null && DA_CLIENTE.has(codigo)
