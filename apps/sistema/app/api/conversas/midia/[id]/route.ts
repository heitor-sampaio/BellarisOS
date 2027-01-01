import { NextResponse } from 'next/server'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { BUCKET_DO_CHAT } from '@/lib/conversas/gravar'
import { ehUuid } from '@/lib/conversas/ler'

/** O documento que chega pelo WhatsApp vem sem o nome: a extensão sai do tipo, para o computador saber abrir. */
const EXTENSAO: Record<string, string> = {
  'application/pdf': '.pdf', 'text/plain': '.txt', 'text/csv': '.csv', 'application/zip': '.zip',
  'application/msword': '.doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
}

/** O arquivo da mensagem, por um link de uma hora. O endereço daqui não muda: a foto e o áudio não recarregam a cada aviso. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await getPlatformContext({ verSistema: true })
  const { id } = await params
  const naoHa = new NextResponse('Arquivo não encontrado.', { status: 404 })
  if (!ehUuid(id)) return naoHa
  const admin = createAdminClient()
  const m = await ler(admin.from('platform_chat_mensagens').select('tipo, midia_path, midia_nome, midia_mime').eq('id', id)
    .maybeSingle<{ tipo: string; midia_path: string | null; midia_nome: string | null; midia_mime: string | null }>(), 'ler o arquivo')
  if (!m?.midia_path) return naoHa
  // O documento baixa; aberto, um HTML mandado por alguém viraria página.
  const { data } = await admin.storage.from(BUCKET_DO_CHAT)
    .createSignedUrl(m.midia_path, 3600, m.tipo === 'document' ? { download: m.midia_nome ?? `documento${EXTENSAO[m.midia_mime ?? ''] ?? ''}` } : undefined)
  return data ? NextResponse.redirect(data.signedUrl) : naoHa
}
