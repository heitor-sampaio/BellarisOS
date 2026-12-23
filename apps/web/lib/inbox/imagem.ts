import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { urlDaMidia, validarArquivo } from './media'

/** As imagens que a rede escolhe (campanha e template), no bucket privado do inbox. */
export type PastaDeImagem = 'campanhas' | 'templates'

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png' }

/** O tipo pelo conteúdo: a extensão e o que o navegador diz não bastam. */
function tipoReal(bytes: ArrayBuffer): string | null {
  const b = new Uint8Array(bytes.slice(0, 4))
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  return null
}

/** JPG ou PNG, até 5 MB: o que o WhatsApp aceita nas duas conexões. */
export async function guardarImagemDaRede(tenantId: string, pasta: PastaDeImagem, arquivo: unknown): Promise<{ path: string; url: string } | { error: string }> {
  if (!(arquivo instanceof File)) return { error: 'Escolha uma imagem.' }
  const grande = validarArquivo('image', 'image/png', arquivo.size)
  if (grande) return { error: grande }
  const bytes = await arquivo.arrayBuffer()
  const tipo = tipoReal(bytes)
  if (!tipo) return { error: 'Use uma imagem JPG ou PNG.' }
  const path = `${tenantId}/${pasta}/${crypto.randomUUID()}.${EXT[tipo]}`
  const { error } = await createAdminClient().storage.from('inbox-media').upload(path, bytes, { contentType: tipo, upsert: false })
  if (error) { console.error('[guardarImagemDaRede]', error.message); return { error: 'Não foi possível guardar a imagem. Tente de novo.' } }
  const url = await urlDaMidia(path)
  return url ? { path, url } : { error: 'Não foi possível abrir a imagem. Tente de novo.' }
}

/** O caminho que veio da tela é de uma imagem DESTA rede? */
export function imagemEhDaRede(tenantId: string, pasta: PastaDeImagem, path: string): boolean {
  const raiz = `${tenantId}/${pasta}/`
  return path.startsWith(raiz) && /^[\w-]+\.(jpe?g|png)$/i.test(path.slice(raiz.length))
}
