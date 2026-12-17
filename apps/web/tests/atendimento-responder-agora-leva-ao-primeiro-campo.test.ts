import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { irAoPrimeiroCampoMarcado, SELETOR_DO_CAMPO_MARCADO } from '@/lib/atendimento/primeiro-campo-marcado'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2 (etapa 3, Busca): "Corrigir".
 * Ao finalizar com a ficha de saúde incompleta, a janela diz que os campos
 * "estão marcados na página", e a página ficava num ponto em que eles não
 * aparecem: a rolagem até o primeiro acontecia por trás da janela aberta (e o
 * foco, num campo inerte, não pegava). Agora, fechada a janela, a página vai ao
 * primeiro campo marcado e põe o foco nele.
 */
const ler = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

function campoFalso() {
  const feito = { rolou: null as ScrollIntoViewOptions | null, focou: null as FocusOptions | null }
  const entrada = { focus: (o?: FocusOptions) => { feito.focou = o ?? {} } }
  const campo = {
    scrollIntoView: (o?: ScrollIntoViewOptions) => { feito.rolou = o ?? {} },
    querySelector: () => entrada,
  }
  return { campo, feito }
}

describe('"Responder agora" leva ao primeiro campo marcado', () => {
  it('rola até o primeiro marcado e põe o foco nele', () => {
    const { campo, feito } = campoFalso()
    let pedido = ''
    const raiz = { querySelector: (sel: string) => { pedido = sel; return campo } } as unknown as ParentNode
    expect(irAoPrimeiroCampoMarcado(raiz)).toBe(true)
    expect(pedido).toBe(SELETOR_DO_CAMPO_MARCADO)
    expect(feito.rolou).toMatchObject({ block: 'center' })
    expect(feito.focou).toMatchObject({ preventScroll: true })
  })

  it('o marcado é o campo das fichas com data-invalido; as dores (só do plano) ficam de fora', () => {
    expect(SELETOR_DO_CAMPO_MARCADO).toContain('[data-campo][data-invalido="true"]')
    expect(SELETOR_DO_CAMPO_MARCADO).toContain(':not([data-campo="dores"])')
  })

  it('sem campo marcado, a página fica onde está', () => {
    const raiz = { querySelector: () => null } as unknown as ParentNode
    expect(irAoPrimeiroCampoMarcado(raiz)).toBe(false)
  })

  it('a janela do que falta, ao fechar, leva ao primeiro campo marcado', () => {
    const fonte = ler('components/branch/appointment-session.tsx')
    expect(fonte).toMatch(/<OQueFaltaParaFinalizar grupos=\{oQueFalta\} onFechar=\{fecharOQueFalta\}/)
    const i = fonte.indexOf('function fecharOQueFalta')
    expect(i, 'fecharOQueFalta existe').toBeGreaterThan(-1)
    expect(fonte.slice(i, i + 600)).toMatch(/irAoPrimeiroCampoMarcado\(\)/)
  })
})
