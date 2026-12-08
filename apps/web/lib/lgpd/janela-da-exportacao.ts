import { formatDateTime } from '@estetica-os/utils'
import type { ExportacaoDaFicha } from '@/actions/lgpd'
import { fusoValido } from '@/lib/unidades/fuso'
import { relogioSeOutro } from '@/lib/unidades/hora-da-unidade'

/**
 * D2 da 72ª (FU-05: a LGPD é da rede e usa o fuso da rede; FU-04; princípio 3):
 * o pedido e o prazo do pacote no relógio da REDE, como o PDF ("gerado em"), e,
 * quando a tela é de outro relógio, qual é: "08/12/2026, 11:34 (horário de
 * Brasília)" no portal de Cassilândia. Era o relógio do portal, sem dizer.
 */
export function quandoDoPacoteDaFicha(instante: string, fusoDaRede: string | null | undefined, fusoDaTela: string | null | undefined): string {
  const quando = formatDateTime(instante, fusoValido(fusoDaRede))
  const outro = relogioSeOutro(fusoDaRede, fusoDaTela)
  return outro ? `${quando} (${outro})` : quando
}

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
