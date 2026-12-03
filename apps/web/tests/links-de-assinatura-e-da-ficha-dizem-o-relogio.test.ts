import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * A1 da 66ª simulação (indicadores FU-04: "Vale em toda tela que mostra hora";
 * FU-02: "as datas dos documentos"; princípio 3).
 *
 * Na rede de Mucajaí (horário de Boa Vista), o "Vale até 10/12/2026 às 05:5x"
 * do link de assinatura gerado pela janela do agendamento e do link da ficha
 * de saúde saía sem o relógio. A ficha (aba Documentos) já dizia "Horário de
 * Boa Vista" no mesmo dado (`termos-do-cliente.tsx`). Toda hora desses dois
 * blocos leva o mesmo rótulo curto (`NotaDoFuso`, que cala em Brasília): o
 * "vale até" do link novo e o "Já há um link valendo até" do que ainda vale.
 */
vi.mock('@/actions/documentos', () => ({ gerarLinkDeAssinatura: vi.fn() }))

const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')
const texto = (html: string) => html.replace(/<[^>]+>/g, '')
const BOA_VISTA = 'America/Boa_Vista'

describe('A1: o link de assinatura diz o relógio da unidade', () => {
  async function render(fuso: string | null) {
    const { FusoProvider } = await import('@/components/shared/fuso')
    const { EnviarLinkDeAssinatura } = await import('@/components/shared/enviar-link-de-assinatura')
    const el = createElement(EnviarLinkDeAssinatura, { documentoId: 'd1', jaEnviadoAte: '2026-12-10T09:55:00.000Z' })
    return texto(renderToStaticMarkup(fuso ? createElement(FusoProvider, { fuso } as Parameters<typeof FusoProvider>[0], el) : el))
  }

  it('"Já há um link valendo até …" diz "Horário de Boa Vista"', async () => {
    const t = await render(BOA_VISTA)
    // 09:55Z = 05:55 em Boa Vista (UTC−4).
    expect(t).toContain('Já há um link valendo até 10/12/2026 às 05:55')
    expect(t).toContain('Horário de Boa Vista')
  })

  it('em Brasília, nada a mais', async () => {
    expect(await render(null)).not.toContain('Horário de')
  })

  it('o link recém-gerado: "vale até … às …" leva a nota junto da hora', () => {
    const f = fonte('components', 'shared', 'enviar-link-de-assinatura.tsx')
    expect(f).toMatch(/vale até \{formatDate\(link\.expiraEm, fuso\)\} às \{formatTime\(link\.expiraEm, fuso\)\}<NotaDoFuso prefixo=" · " \/>\./)
  })
})

describe('A1: o link da ficha de saúde diz o relógio da unidade', () => {
  const f = fonte('components', 'branch', 'pre-atendimento-do-agendamento.tsx')

  it('"Vale até … às …" do link novo leva a nota', () => {
    expect(f).toMatch(/Vale até \{formatDate\(link\.expiraEm, fuso\)\} às \{formatTime\(link\.expiraEm, fuso\)\}<NotaDoFuso prefixo=" · " \/>\./)
  })

  it('"Já há um link valendo até …" também', () => {
    expect(f).toMatch(/Já há um link valendo até \{formatDate\(situacao\.linkValidoAte, fuso\)\} às \{formatTime\(situacao\.linkValidoAte, fuso\)\}<NotaDoFuso prefixo=" · " \/>\./)
  })
})
