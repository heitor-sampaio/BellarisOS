import { createAdminClient } from '@/lib/supabase/admin'
import { LGPD_BUCKET } from '@/lib/lgpd/export'

/**
 * O "Baixar" do pacote da LGPD (A11 da 67ª; o Heitor, 03/12, à R89: "Endereço
 * do sistema, que gera o link na hora (a proposta)"). A ficha da equipe e o
 * app da cliente apontam para um endereço do sistema
 * (`/api/lgpd/exportacoes/<id>/<pdf|json>`); a rota confere quem baixa
 * (`recusaDoBaixar`, as mesmas travas das actions) e só então assina o
 * arquivo, por 10 minutos, e redireciona. Aberto depois, o endereço baixa do
 * mesmo jeito: era o link assinado guardado desde a abertura da janela que,
 * clicado depois, abria um JSON cru do armazenamento.
 */

export type ArquivoDoPacote = 'pdf' | 'json'

export const ARQUIVOS_DO_PACOTE: readonly ArquivoDoPacote[] = ['pdf', 'json']

export function enderecoDoBaixar(id: string, arquivo: ArquivoDoPacote): string {
  return `/api/lgpd/exportacoes/${id}/${arquivo}`
}

export type RecusaDoBaixar = 'nao-encontrado' | 'sem-acesso' | 'com-prontuario' | 'em-preparo' | 'expirado'

export interface PedidoDoPacote {
  client_id:        string
  tenant_id:        string
  requested_via:    string | null
  status:           string
  expires_at:       string | null
  include_medical:  boolean | null
  medical_status:   string | null
  export_pdf_path:  string | null
  export_json_path: string | null
}

/** Quem baixa: a cliente (as fichas do login) ou a equipe (a rede e as permissões do cargo). */
export type QuemBaixa =
  | { cliente: { fichas: readonly string[] } }
  | { equipe: { tenantId: string; podeClientes: boolean; podeProntuario: boolean } }

export const COLUNAS_DO_PEDIDO = 'client_id, tenant_id, requested_via, status, expires_at, include_medical, medical_status, export_pdf_path, export_json_path'

/**
 * Por que não baixa, ou `null`. A equipe: Clientes em Gerenciar, o pacote da
 * rede gerado pela ficha e, com o prontuário dentro, o Prontuário em
 * Gerenciar (`baixarExportacaoPelaEquipe`). A cliente: o pacote de uma ficha
 * dela (`getExportDownloadUrls`). Os dois: pronto e no prazo.
 */
export function recusaDoBaixar(p: PedidoDoPacote | null, quem: QuemBaixa, agora: Date = new Date()): RecusaDoBaixar | null {
  if ('equipe' in quem) {
    if (!quem.equipe.podeClientes) return 'sem-acesso'
    if (!p || p.tenant_id !== quem.equipe.tenantId || p.requested_via !== 'equipe') return 'nao-encontrado'
    if (p.include_medical && p.medical_status === 'approved' && !quem.equipe.podeProntuario) return 'com-prontuario'
  } else if (!p || !quem.cliente.fichas.includes(p.client_id)) {
    return 'nao-encontrado'
  }
  if (p.status !== 'completed') return 'em-preparo'
  if (p.expires_at && new Date(p.expires_at) < agora) return 'expirado'
  return null
}

/** A frase da recusa nas actions (a mesma de antes, para a equipe e para a cliente). */
export function textoDaRecusaDoBaixar(r: RecusaDoBaixar, daCliente: boolean): string {
  switch (r) {
    case 'nao-encontrado': return daCliente ? 'Solicitação não encontrada.' : 'Pacote não encontrado.'
    case 'sem-acesso':     return 'Baixar o pacote pede o Clientes em Gerenciar.'
    case 'com-prontuario': return 'Este pacote tem o prontuário: baixar pede o Prontuário em Gerenciar.'
    case 'em-preparo':     return daCliente ? 'A solicitação ainda está sendo processada.' : 'O pacote ainda está sendo gerado.'
    case 'expirado':       return daCliente ? 'O prazo de download expirou. Faça uma nova solicitação.' : 'O prazo de download expirou. Gere de novo.'
  }
}

/** O caminho do arquivo no armazenamento. */
export function caminhoDoArquivo(p: PedidoDoPacote, arquivo: ArquivoDoPacote): string | null {
  return arquivo === 'pdf' ? p.export_pdf_path : p.export_json_path
}

/**
 * O link assinado, gerado na hora, por 10 minutos, que já diz "baixar" com o
 * nome do arquivo (2026-10-21: no app Android a tela navega para ele e o
 * arquivo baixa, sem janela nova). Só depois de `recusaDoBaixar` dar `null`.
 */
export async function assinarOArquivoDoPacote(caminho: string, arquivo: ArquivoDoPacote, daCliente: boolean): Promise<string | null> {
  const nome = `${daCliente ? 'meus-dados' : 'dados-da-cliente'}.${arquivo}`
  const { data, error } = await createAdminClient().storage.from(LGPD_BUCKET).createSignedUrl(caminho, 600, { download: nome })
  if (error) console.error('[lgpd] assinar o download:', error.message)
  return data?.signedUrl ?? null
}
