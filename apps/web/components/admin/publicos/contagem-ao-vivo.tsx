'use client'

import { contarPublicoNaTela } from '@/actions/publicos'
import { AlcanceAoVivo } from '@/components/admin/audience-preview'
import type { Publico } from '@/lib/publicos/tipos'

/** Quantas clientes as regras alcançam agora, ainda sem salvar. */
export function ContagemAoVivo({ publico, incompleto = false, semCelular }: { publico: Publico; incompleto?: boolean; semCelular?: boolean }) {
  return (
    <AlcanceAoVivo
      chave={JSON.stringify(publico)}
      pedir={incompleto ? null : () => contarPublicoNaTela(publico)}
      semCelular={semCelular}
      aviso="Complete as regras para contar"
    />
  )
}
