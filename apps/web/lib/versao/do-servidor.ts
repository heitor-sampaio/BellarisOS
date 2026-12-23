import 'server-only'
import { readFileSync } from 'node:fs'
import path from 'node:path'

let lida: string | null | undefined

/**
 * A versão que este servidor roda: o BUILD_ID que o Next grava a cada build
 * (o servidor standalone muda para a pasta do app ao subir). No `next dev` não
 * há um: nulo, e o aviso não aparece.
 */
export function versaoDoServidor(): string | null {
  if (lida === undefined) {
    try {
      lida = process.env.NODE_ENV === 'production'
        ? readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim() || null
        : null
    } catch (e) {
      console.error('[versao] ler o BUILD_ID:', e instanceof Error ? e.message : e)
      lida = null
    }
  }
  return lida
}
