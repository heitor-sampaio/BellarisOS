import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * A1 da 63ª simulação (indicadores FU-04: "Quando a unidade não está no horário
 * de Brasília, a tela diz qual é o relógio"; "Vale em toda tela que mostra
 * hora"). Na rede do Acre, as Execuções e as Versões da automação, os "Últimos
 * envios" da campanha e o histórico do card de oportunidade mostravam a hora de
 * Rio Branco sem dizer o relógio. O mesmo rótulo curto das outras telas
 * (`NotaDoFuso`, que cala em Brasília), no cabeçalho, como "O que já aconteceu".
 * Decisão do Claude, 02/12 (63ª), pela FU-04.
 */

vi.mock('sonner', () => ({ toast: { error: () => {}, success: () => {} } }))
vi.mock('@/actions/automacoes', () => ({
  listarExecucoes: async () => ({ execucoes: [] }),
  passosDaExecucao: async () => ({ passos: [] }),
  ensaiarAutomacao: async () => ({}),
  versoesDaAutomacao: async () => [],
  lerVersao: async () => null,
}))
vi.mock('@/actions/lead-events', () => ({
  getLeadEvents: async () => [], getContactEvents: async () => [], getClientEvents: async () => [],
}))

const WEB = join(__dirname, '..')
const texto = (html: string) => html.replace(/<[^>]+>/g, '')

async function noFuso(elemento: ReactElement, fuso: string | null): Promise<string> {
  const { FusoProvider } = await import('@/components/shared/fuso')
  return texto(renderToStaticMarkup(fuso ? createElement(FusoProvider, { fuso } as Parameters<typeof FusoProvider>[0], elemento) : elemento))
}

async function execucoes() {
  const { PainelDeExecucoes } = await import('@/components/admin/automacoes/painel-de-execucoes')
  return createElement(PainelDeExecucoes, { automacaoId: 'a1', podeEnsaiar: false, ensaioCabe: false, ligada: false, onFechar: () => {} })
}
async function versoes() {
  const { PainelDeVersoes } = await import('@/components/admin/automacoes/painel-de-versoes')
  return createElement(PainelDeVersoes, { automacaoId: 'a1', status: 'RASCUNHO', podeEditar: false, onFechar: () => {}, onRestaurar: () => {} })
}
async function historico() {
  const { LeadTimeline } = await import('@/components/branch/lead-timeline')
  return createElement(LeadTimeline, { leadId: 'l1' })
}

describe('A1 da 63ª: fora de Brasília, a tela diz o relógio', () => {
  it('as Execuções da automação: "Horário de Rio Branco" no cabeçalho', async () => {
    const t = await noFuso(await execucoes(), 'America/Rio_Branco')
    expect(t).toContain('Execuções')
    expect(t).toContain('Horário de Rio Branco')
  })
  it('as Versões da automação: "Horário de Rio Branco" no cabeçalho', async () => {
    const t = await noFuso(await versoes(), 'America/Rio_Branco')
    expect(t).toContain('Versões')
    expect(t).toContain('Horário de Rio Branco')
  })
  it('o histórico do card de oportunidade: "Horário de Rio Branco" no cabeçalho', async () => {
    const t = await noFuso(await historico(), 'America/Rio_Branco')
    expect(t).toContain('HISTÓRICO')
    expect(t).toContain('Horário de Rio Branco')
  })
  it('em Brasília, nada a mais nas três', async () => {
    for (const el of [await execucoes(), await versoes(), await historico()]) {
      expect(await noFuso(el, null)).not.toContain('Horário de')
    }
  })
  it('os "Últimos envios" da campanha: a coluna Data/hora diz o relógio da rede', () => {
    const f = readFileSync(join(WEB, 'app/admin/notificacoes/[id]/page.tsx'), 'utf8')
    const envios = f.slice(f.indexOf('Últimos envios'))
    expect(envios).toMatch(/h === 'Data\/hora' && <span[^>]*><NotaDoFuso fuso=\{fuso\} prefixo=" · " \/><\/span>/)
  })
})
