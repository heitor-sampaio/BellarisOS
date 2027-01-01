import type { NextRequest } from 'next/server'
import { rotaDoToken } from '@estetica-os/nucleo/lib/supabase/rota-do-token'

/** O access token para o Realtime das Conversas — a regra mora no núcleo (`rotaDoToken`). */
export const dynamic = 'force-dynamic'

export function GET(req: NextRequest) {
  return rotaDoToken(req)
}
