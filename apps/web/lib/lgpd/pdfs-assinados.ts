import type { createAdminClient } from '@/lib/supabase/admin'
import { DOCUMENTOS_ASSINADOS_BUCKET, LGPD_BUCKET } from '@/lib/storage'

type Admin = ReturnType<typeof createAdminClient>

interface TermoComPdf { title: unknown; verification_code: unknown; signed_pdf_path: unknown }

/**
 * A cópia de cada PDF assinado do pacote (LG-11: "a cópia de cada PDF assinado
 * vai junto"), com o link para baixá-la, por caminho do original. O link vale o
 * que vale o pacote, como o das fotos (LG-12, `lib/lgpd/fotos.ts`): a cópia era
 * gravada e nenhuma tela a entregava (Conferência 2, etapa 5).
 *
 * Falhou uma, falha o pedido: o titular receberia um pacote que parece
 * completo e não é.
 */
export async function copiarPdfsAssinados(
  admin: Admin, termos: readonly TermoComPdf[], base: string, validadeEmSegundos: number,
): Promise<Map<string, string>> {
  const links = new Map<string, string>()
  for (const t of termos) {
    if (!t.signed_pdf_path) continue
    const original = t.signed_pdf_path as string
    const { data: arquivo, error: erroLeitura } = await admin.storage.from(DOCUMENTOS_ASSINADOS_BUCKET).download(original)
    if (erroLeitura || !arquivo) throw new Error(`Falha ao ler o PDF assinado "${t.title}": ${erroLeitura?.message}`)
    const destino = `${base}/documentos/${String(t.verification_code ?? 'documento')}.pdf`
    const copia = await admin.storage.from(LGPD_BUCKET).upload(destino, Buffer.from(await arquivo.arrayBuffer()),
      { contentType: 'application/pdf', upsert: true })
    if (copia.error) throw new Error(`Falha ao copiar o PDF assinado "${t.title}": ${copia.error.message}`)
    const { data: link, error } = await admin.storage.from(LGPD_BUCKET).createSignedUrl(destino, validadeEmSegundos)
    if (error || !link?.signedUrl) throw new Error(`Falha ao assinar o link do PDF "${t.title}": ${error?.message}`)
    links.set(original, link.signedUrl)
  }
  return links
}
