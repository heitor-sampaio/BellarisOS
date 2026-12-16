import { createClient } from '@supabase/supabase-js'
import { comMarcaDoSuporte, sessaoDeSuporteDaEscrita } from './marca-do-suporte'
import { atorDaEscrita, comAtor } from './ator-da-escrita'
import { comVia } from './via-da-escrita'

// Client com service role — usa HTTPS, não precisa de DATABASE_URL
// Nunca expor no client-side
//
// Toda ESCRITA numa requisição da sessão de suporte leva o cabeçalho que diz
// ao banco quem grava (C2, F71 — `marca-do-suporte.ts`): o fato que o gatilho
// SQL cria sai marcado com a sessão, e só ele deixa de disparar automação.
//
// E toda ESCRITA leva QUEM grava (`x-bellaris-ator`, CF3b — `ator-da-escrita.ts`):
// a auditoria diz o nome da pessoa que o servidor atendeu, não "o servidor".
//
// E a gravação do Confirmar do Copilot leva POR ONDE (`x-bellaris-via: copilot`,
// CP1 — `via-da-escrita.ts`): a auditoria diz "Nome (pelo Copilot)".
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      // Sem sessão para renovar nem guardar. Com a renovação automática (o padrão
      // da biblioteca), cada cliente deixava um setInterval de 30 s que ninguém
      // desliga e que o segura na memória para sempre (16/12: o servidor da
      // homologação caiu por falta de memória com 90 minutos de uso).
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: comVia(comAtor(comMarcaDoSuporte((input, init) => fetch(input, init), sessaoDeSuporteDaEscrita), atorDaEscrita)) },
    },
  )
}
