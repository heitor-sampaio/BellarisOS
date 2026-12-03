import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { limparSessaoAntigaDoAparelho, preferenciasDoCapacitor, CHAVE_DA_SESSAO_ANTIGA } from '@/lib/sessao-antiga-do-aparelho'

/**
 * Achado no celular do Heitor (2026-12-03, logcat): "Preferences.then() is not
 * implemented on android". O plugin do Capacitor é um Proxy que responde a
 * QUALQUER método, inclusive `then`: devolvido de uma função async, o
 * JavaScript o trata como promessa, chama o `then` dele, e a espera nunca
 * termina. A limpeza do espelho antigo da sessão (06/10) nunca rodou, nem o
 * que vinha depois dela no NativeShell (a barra de status).
 */
function pluginDoCapacitor(remove: (o: { key: string }) => Promise<void>) {
  return new Proxy({} as { remove: typeof remove }, {
    get: (_, metodo) => metodo === 'remove'
      ? remove
      : () => Promise.reject(new Error(`"Preferences.${String(metodo)}()" is not implemented on android`)),
  })
}

describe('preferenciasDoCapacitor', () => {
  it('apaga a chave antiga com o plugin de verdade (que responde até ao then)', async () => {
    const remove = vi.fn(async () => {})
    await limparSessaoAntigaDoAparelho({
      nativo: true,
      preferencias: preferenciasDoCapacitor(async () => ({ Preferences: pluginDoCapacitor(remove) })),
    })
    expect(remove).toHaveBeenCalledWith({ key: CHAVE_DA_SESSAO_ANTIGA })
  })

  it('o NativeShell entrega o plugin por ela, nunca o plugin de dentro de um async', () => {
    const casca = readFileSync(path.resolve(__dirname, '../components/native-shell.tsx'), 'utf8')
    expect(casca).toMatch(/preferenciasDoCapacitor\(\(\) => import\('@capacitor\/preferences'\)\)/)
    expect(casca).not.toMatch(/\)\)\.Preferences/)
  })
})
