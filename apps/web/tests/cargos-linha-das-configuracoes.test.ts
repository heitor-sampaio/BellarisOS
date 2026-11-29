import { describe, it, expect } from 'vitest'

/**
 * A linha "Configurações da rede" da matriz de Cargos dizia "Dados da rede,
 * unidades e integrações" (A1 da 46ª) — o que é só da Admin da rede (o Heitor,
 * 2026-11-18: "Configuração da rede toda só pela conta admin"). Quem tem o
 * módulo em Gerenciar mexe na aba Unidade (dados, horário, salas) e nos
 * pedidos de LGPD (`LEVEL_COPY.settings.MANAGE`). O texto da linha diz o que o
 * módulo dá (roles:CG-14); nenhuma permissão muda por causa do texto.
 */
describe('a linha das Configurações na matriz de Cargos', () => {
  it('diz o que o módulo dá, não o que é só da Admin da rede', async () => {
    const { MODULE_HINTS } = await import('@/lib/permissions')
    expect(MODULE_HINTS.settings).not.toMatch(/integrações|Dados da rede/)
    expect(MODULE_HINTS.settings).toMatch(/horário/)
    expect(MODULE_HINTS.settings).toMatch(/salas/)
    expect(MODULE_HINTS.settings).toMatch(/LGPD/)
  })
})
