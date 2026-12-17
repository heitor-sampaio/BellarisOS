import { afterEach, describe, expect, it, vi } from 'vitest'
import { custoEmDolar } from '@estetica-os/nucleo/lib/planos/custo-do-copilot'

/**
 * O modelo do Copilot (o Heitor, 2026-12-16: "é pra usar o gpt-6-luna em tudo").
 *
 * A OpenAI desligou o `gpt-5-mini` em 11/12/2026: todo pedido voltava 404
 * (`model_not_found`) e o Copilot dizia "Não consegui falar com o assistente
 * agora". A voz fica no modelo de transcrição: o gpt-6-luna não recebe áudio.
 */
type Pedido = { model: string; reasoning?: { effort: string }; include?: string[] }

async function pedidoFeito(): Promise<Pedido> {
  let corpo = ''
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    corpo = String(init.body)
    const fim = { type: 'response.completed', response: { output: [], usage: { input_tokens: 1, output_tokens: 1 } } }
    return new Response(`data: ${JSON.stringify(fim)}\n\n`, { status: 200 })
  })
  const { perguntarAoModelo } = await import('@/lib/copilot/openai')
  await perguntarAoModelo({ instrucoes: '', itens: [], ferramentas: [] })
  return JSON.parse(corpo) as Pedido
}

describe('o modelo do Copilot', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it('sem configuração, o pedido vai ao gpt-6-luna, com o raciocínio baixo', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-teste')
    vi.stubEnv('OPENAI_MODEL', '')
    vi.stubEnv('OPENAI_RACIOCINIO', '')
    const p = await pedidoFeito()
    expect(p.model).toBe('gpt-6-luna')
    expect(p.reasoning).toEqual({ effort: 'low' })
    expect(p.include).toContain('reasoning.encrypted_content')
  })

  it('a instalação que ainda tem o modelo desligado na variável também vai ao gpt-6-luna', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-teste')
    for (const desligado of ['gpt-5-mini', 'gpt-5-mini-2025-08-07', 'gpt-5-nano', 'gpt-5']) {
      vi.stubEnv('OPENAI_MODEL', desligado)
      expect((await pedidoFeito()).model, desligado).toBe('gpt-6-luna')
    }
  })

  it('outro modelo configurado continua valendo', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-teste')
    vi.stubEnv('OPENAI_MODEL', 'gpt-6.1-terra')
    expect((await pedidoFeito()).model).toBe('gpt-6.1-terra')
  })

  it('o preço do gpt-6-luna: US$ 0,10 o milhão de entrada e US$ 0,50 o de saída', () => {
    expect(custoEmDolar('gpt-6-luna', 1_000_000, 0)).toBeCloseTo(0.1, 6)
    expect(custoEmDolar('gpt-6-luna', 0, 1_000_000)).toBeCloseTo(0.5, 6)
  })
})
