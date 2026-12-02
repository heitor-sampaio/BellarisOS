import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { rotuloDaSituacaoNaLinha, ROTULO_DA_SITUACAO } from '@/lib/documentos/situacao'

/**
 * O mesmo documento, por assinar, tinha três nomes: "A enviar" na tela
 * Documentos, "Para assinar" na ficha (e na tela do atendimento) e "Falta
 * assinar" na janela da agenda (A11 da 58ª; princípios 3 e 7). O nome é o da
 * janela, o que `docs/regras/documentos.md` e o catálogo (DQ-07, DE-15) usam:
 * "Falta assinar", com "· bloqueia o início" no que bloqueia. A tela Documentos
 * diz, depois dele, se já foi mandado ("· a enviar", "· enviado"). Decisão do
 * Claude, 01/12.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/unidade/clients/c1' }))
vi.mock('@/actions/documentos', () => ({}))
vi.mock('@/components/shared/definir-pagamento', () => ({ DefinirPagamento: () => null }))

const item = {
  id: 'd1', titulo: 'Termo do peeling', tipo: 'TERMO' as const, status: 'PENDENTE' as const, exigencia: 'BLOQUEIA' as const,
  faltando: [], agendamentoEm: null, procedimento: 'Peeling', criadoEm: '2026-11-25T23:00:00Z', assinadoEm: null,
  canal: null, codigo: null, motivo: null,
}

describe('a ficha e a tela do atendimento: o nome da janela', () => {
  it('o que bloqueia: "Falta assinar · bloqueia o início"', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens: [item], slug: 'unidade' }))
    expect(html).toContain('>Falta assinar · bloqueia o início<')
    expect(html).not.toContain('Para assinar')
  })
  it('o que só avisa: "Falta assinar"', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens: [{ ...item, exigencia: 'AVISA' as const }], slug: 'unidade' }))
    expect(html).toContain('>Falta assinar<')
  })
})

describe('a tela Documentos: o mesmo nome, e se já foi mandado', () => {
  it('a linha do documento por assinar começa por "Falta assinar"', () => {
    expect(rotuloDaSituacaoNaLinha('A_ENVIAR')).toBe('Falta assinar · a enviar')
    expect(rotuloDaSituacaoNaLinha('ENVIADO')).toBe('Falta assinar · enviado')
  })
  it('as outras situações seguem como são', () => {
    for (const s of ['FALTAM_DADOS', 'ASSINADO', 'DISPENSADO', 'CANCELADO', 'SUBSTITUIDO'] as const) {
      expect(rotuloDaSituacaoNaLinha(s)).toBe(ROTULO_DA_SITUACAO[s])
    }
  })
  it('a linha do painel usa o rótulo da linha', () => {
    const f = readFileSync(join(__dirname, '..', 'components', 'shared', 'painel-de-documentos.tsx'), 'utf8')
    expect(f).toMatch(/<span className=\{CHIP\[l\.situacao\]\}>\{rotuloDaSituacaoNaLinha\(l\.situacao\)\}/)
  })
})
