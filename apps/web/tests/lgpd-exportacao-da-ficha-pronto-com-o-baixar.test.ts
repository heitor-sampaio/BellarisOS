import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ExportacaoDaFicha } from '@/actions/lgpd'

/**
 * D13 da 48ª (LG-10, "com o download na janela"): a janela do "Exportar dados
 * (LGPD)" da ficha, reaberta, dizia "Pronto" e o "Baixar" só aparecia depois
 * de "Atualizar". A janela punha o pacote na tela ANTES de pedir os links
 * (`setPacote` antes do `await baixarExportacaoPelaEquipe`): o "Pronto" vinha
 * sozinho, e o download dependia de uma segunda resposta. Agora o pacote, os
 * links e a recusa chegam à tela juntos, e "Pronto" só se diz com o download
 * à mão (decisão do Claude, 29/11, pelo princípio 3).
 */
const raiz = join(__dirname, '..')
const fonte = (arq: string) => readFileSync(join(raiz, arq), 'utf8')

const pacote = (o: Partial<ExportacaoDaFicha> = {}): ExportacaoDaFicha => ({
  id: '00000000-0000-4000-8000-000000000001', status: 'completed', requestedAt: '2026-11-29T11:23:00.000Z',
  completedAt: '2026-11-29T11:24:00.000Z', expiresAt: '2026-12-29T11:24:00.000Z', incluiProntuario: false,
  pedidoPor: 'Fulana', temArquivos: true, erro: null, ...o,
})

describe('D13 da 48ª: a janela da exportação diz "Pronto" com o "Baixar" na tela', () => {
  it('pronto: o pacote vem com os links, de uma vez', async () => {
    const { lerAJanelaDaExportacao, tituloDoPacote } = await import('@/lib/lgpd/janela-da-exportacao')
    const e = await lerAJanelaDaExportacao(async () => pacote(), async () => ({ pdf: 'https://x/pdf', json: 'https://x/json' }))
    expect(e.links).toEqual({ pdf: 'https://x/pdf', json: 'https://x/json' })
    expect(e.erro).toBeNull()
    expect(tituloDoPacote(e)).toBe('Pronto')
  })

  it('gerado e sem o download (a recusa, o prazo, o link que não veio): não diz "Pronto", diz por quê', async () => {
    const { lerAJanelaDaExportacao, tituloDoPacote } = await import('@/lib/lgpd/janela-da-exportacao')
    const recusa = await lerAJanelaDaExportacao(async () => pacote({ incluiProntuario: true }),
      async () => ({ error: 'Este pacote tem o prontuário: baixar pede o Prontuário em Gerenciar.' }))
    expect(recusa.links).toBeNull()
    expect(recusa.erro).toBe('Este pacote tem o prontuário: baixar pede o Prontuário em Gerenciar.')
    expect(tituloDoPacote(recusa)).not.toBe('Pronto')

    const semLink = await lerAJanelaDaExportacao(async () => pacote(), async () => ({}))
    expect(semLink.links).toBeNull()
    expect(semLink.erro).toBeTruthy()
    expect(tituloDoPacote(semLink)).not.toBe('Pronto')
  })

  it('em preparo e sem pacote: não pede o download', async () => {
    const { lerAJanelaDaExportacao, tituloDoPacote } = await import('@/lib/lgpd/janela-da-exportacao')
    let pediu = false
    const baixar = async () => { pediu = true; return {} }
    const preparo = await lerAJanelaDaExportacao(async () => pacote({ status: 'processing', temArquivos: false }), baixar)
    expect(preparo.links).toBeNull()
    expect(tituloDoPacote(preparo)).toMatch(/^Em preparo/)
    const nenhum = await lerAJanelaDaExportacao(async () => null, baixar)
    expect(nenhum.pacote).toBeNull()
    expect(pediu).toBe(false)
  })

  it('a janela põe na tela o resultado inteiro, e o título é o da regra', () => {
    const c = fonte('components/branch/exportar-lgpd-da-ficha.tsx')
    expect(c).toMatch(/lerAJanelaDaExportacao\(\s*\(\) => exportacaoDaFicha\(clientId\), baixarExportacaoPelaEquipe/)
    // Nada de pôr o pacote na tela antes dos links.
    expect(c).not.toMatch(/setPacote\(p\)/)
    expect(c).toMatch(/tituloDoPacote\(/)
    expect(c).not.toMatch(/'Pronto'/)
  })
})
