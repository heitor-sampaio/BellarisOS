import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { textosEmVigor } from '@estetica-os/nucleo/lib/emails-do-teste/textos'

/** Os sete como saem hoje, e quando cada um foi editado. */
export async function lerTextosDosEmails() {
  const linhas = await ler(createAdminClient().from('platform_emails_textos').select('numero, conteudo, updated_at'),
    'ler os textos dos e-mails') as { numero: number; conteudo: unknown; updated_at: string }[] | null
  return { textos: textosEmVigor(linhas), editados: Object.fromEntries((linhas ?? []).map(l => [l.numero, l.updated_at])) as Record<number, string> }
}
