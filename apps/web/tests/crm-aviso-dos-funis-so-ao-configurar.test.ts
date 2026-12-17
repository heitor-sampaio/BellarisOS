import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * O quadro de oportunidades dizia "Esta configuração é só da Admin da rede."
 * no topo a todo mundo que não é a Admin da rede, mesmo sem a pessoa tentar
 * configurar nada (Conferência 2, CR2). A frase só aparece onde a pessoa tenta
 * configurar os funis e as etapas (o Heitor, 17/12, fora da lista: "Corrigir").
 * No quadro, o pedido de configurar é o `?configurar=funis` (o link da busca e
 * o que alguém guardou). O texto é o da R91 (04/12): a frase e quem muda.
 */

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')

describe('a frase dos funis só onde a pessoa tenta configurar', () => {
  it('o pedido é o da busca ("Oportunidades → Configurar funis")', async () => {
    const { PEDIDO_DE_CONFIGURAR_FUNIS } = await import('@/lib/configuracao-da-rede')
    expect(PEDIDO_DE_CONFIGURAR_FUNIS).toBe('funis')
    expect(fonte('lib/busca/paginas.ts')).toMatch(/\?configurar=funis/)
  })

  it('os dois quadros leem o pedido da URL e só com ele montam a frase', () => {
    for (const f of ['app/[slug]/oportunidades/page.tsx', 'app/admin/oportunidades/page.tsx']) {
      const corpo = fonte(f)
      expect(corpo, f).toMatch(/configurar\?: string/)
      expect(corpo, f).toMatch(/const avisoFunis = rawConfigurar === PEDIDO_DE_CONFIGURAR_FUNIS\s*\?\s*avisoDosFunis\(ctx, /)
      expect(corpo, f).not.toMatch(/const avisoFunis = avisoDosFunis\(/)
    }
  })
})
