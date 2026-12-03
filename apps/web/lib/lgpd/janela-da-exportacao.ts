import type { ExportacaoDaFicha } from '@/actions/lgpd'

/**
 * A janela do "Exportar dados (LGPD)" da ficha (LG-10, "com o download na
 * janela"). D13 da 48ª: reaberta, ela dizia "Pronto" e o "Baixar" só aparecia
 * depois de "Atualizar" — o pacote ia à tela antes de os links chegarem. Aqui
 * o pacote, os links e a recusa saem JUNTOS, e a janela os põe na tela de uma
 * vez; "Pronto" só se diz com o download à mão (decisão do Claude, 29/11,
 * pelo princípio 3).
 */

export interface EstadoDaJanelaDaExportacao {
  pacote: ExportacaoDaFicha | null
  links:  { pdf?: string; json?: string } | null
  erro:   string | null
}

const SEM_O_DOWNLOAD = 'Não foi possível preparar o download. Tente de novo em "Atualizar".'

export async function lerAJanelaDaExportacao(
  buscar: () => Promise<ExportacaoDaFicha | null>,
  baixar: (id: string) => Promise<{ pdf?: string; json?: string; error?: string }>,
): Promise<EstadoDaJanelaDaExportacao> {
  const pacote = await buscar()
  if (!pacote || pacote.status !== 'completed') return { pacote, links: null, erro: null }
  if (!pacote.temArquivos) return { pacote, links: null, erro: SEM_O_DOWNLOAD }
  const r = await baixar(pacote.id)
  if (r.error) return { pacote, links: null, erro: r.error }
  if (!r.pdf && !r.json) return { pacote, links: null, erro: SEM_O_DOWNLOAD }
  return { pacote, links: { pdf: r.pdf, json: r.json }, erro: null }
}

/** O título do pacote (em preparo, o prazo e onde ele fica pronto: o Heitor, 03/12, "Era bom avisar que vai estar disponivel no mesmo lugar quando pronto."): "Pronto" só com o download na janela; gerado sem ele, "Gerado" (a recusa diz por quê). */
export function tituloDoPacote(e: EstadoDaJanelaDaExportacao): string {
  const s = e.pacote?.status
  if (s === 'pending' || s === 'processing') return 'Em preparo: costuma ficar pronto em poucos minutos, e o download aparece aqui.'
  if (s === 'completed') return e.links ? 'Pronto' : 'Gerado'
  return 'Não foi gerado'
}
