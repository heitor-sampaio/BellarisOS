import { rotuloDoRegistro, autorDoRegistro } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { contemSemAcento } from '@estetica-os/nucleo/lib/texto'
import { ehSimulacao } from '@/lib/redes/simulacao'

/** A busca da Auditoria. O texto do registro é da tela, não do banco: por isso se lê por partes e se compara aqui. */
export interface RegistroDaLista {
  id: string; kind: string; at: string; dados: Record<string, unknown> | null
  tenant_id: string | null; platform_staff: { name: string } | null; tenants: { name: string } | null
}

export function registroCasa(r: RegistroDaLista, { termo, sim }: { termo: string; sim?: string }): boolean {
  if (sim !== '1' && ehSimulacao(r.tenants?.name)) return false
  return contemSemAcento([rotuloDoRegistro(r.kind, r.dados), autorDoRegistro(r), r.tenants?.name], termo)
}

/** Os mais recentes que casam, lendo página a página até encher a tela ou acabar. */
export async function recentesQueCasam<T>(
  lerPagina: (de: number, ate: number) => Promise<T[]>, casa: (r: T) => boolean, { maximo, porVez = 1000 }: { maximo: number; porVez?: number },
): Promise<T[]> {
  const achados: T[] = []
  for (let de = 0; achados.length < maximo; de += porVez) {
    const linhas = await lerPagina(de, de + porVez - 1)
    achados.push(...linhas.filter(casa))
    if (linhas.length < porVez) break
  }
  return achados.slice(0, maximo)
}
