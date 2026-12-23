import 'server-only'
import type { CanalResolvido } from '@/lib/channels/factory'
import { baixarDoBucket } from '@/lib/inbox/media'

export const ESCOLHA_A_IMAGEM = 'Escolha a imagem deste template.'

/**
 * O id da imagem na Meta. Uma campanha manda a mesma a centenas de pessoas: o
 * id vale para o número inteiro, então sobe uma vez e se repete por uma hora.
 */
const guardados = new Map<string, { id: string; ate: number }>()

export async function idDaImagemNaMeta(canal: CanalResolvido, path: string): Promise<string> {
  const chave = `${canal.numeroId}|${path}`
  const agora = Date.now()
  const g = guardados.get(chave)
  if (g && g.ate > agora) return g.id
  const arquivo = await baixarDoBucket(path)
  if (!arquivo) throw new Error('A imagem do template não está mais guardada. Escolha outra.')
  if (!canal.provider.subirMidia) throw new Error('Este número não envia template com imagem.')
  const id = await canal.provider.subirMidia(arquivo)
  for (const [k, v] of guardados) if (v.ate <= agora) guardados.delete(k)
  guardados.set(chave, { id, ate: agora + 3_600_000 })
  return id
}
