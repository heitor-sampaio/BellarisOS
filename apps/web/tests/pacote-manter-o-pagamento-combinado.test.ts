import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { trocaSoPeloPagamento } from '@/lib/documentos/contrato-da-venda'

/**
 * A5 da 54ª, a parte do pacote (DG-03: "a tela pergunta antes …, com 'Substituir
 * o contrato' ou 'Manter o pagamento combinado'. … Vale em todo caminho que
 * recebe o combinado no contrato — o plano, o pacote e a comanda"): a venda do
 * pacote com o contrato assinado para outro pagamento só oferecia "Voltar e
 * escolher". Quando a troca é pelo pagamento (ou o desconto), o secundário é
 * "Manter o pagamento combinado" e devolve aos campos a forma, as vezes, o
 * crediário e o desconto assinados. Quando o contrato foi assinado noutra
 * unidade, manter o pagamento não evita a troca: segue "Voltar e escolher".
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8').replace(/\r/g, '')

describe('a troca do contrato do pacote é só pelo pagamento?', () => {
  it('assinado nesta unidade (ou sem unidade): sim — manter o combinado evita a troca', () => {
    expect(trocaSoPeloPagamento({ branch_id: 'u1' }, 'u1')).toBe(true)
    expect(trocaSoPeloPagamento({ branch_id: null }, 'u1')).toBe(true)
  })
  it('assinado noutra unidade: não', () => {
    expect(trocaSoPeloPagamento({ branch_id: 'u2' }, 'u1')).toBe(false)
  })
})

describe('"Manter o pagamento combinado" na venda do pacote', () => {
  it('o servidor devolve o combinado assinado só quando a troca é pelo pagamento', () => {
    const lib = ler('lib/documentos/pacote.ts')
    expect(lib).toMatch(/trocaSoPeloPagamento\(/)
    expect(lib).toMatch(/combinado:\s*\{\s*pagamento:/)
    const action = ler('actions/pacotes.ts')
    expect(action).toMatch(/combinadoDoContrato/)
  })
  it('a pergunta do contrato troca o secundário e volta os campos ao assinado', () => {
    const tela = ler('components/shared/vender-pacote.tsx')
    expect(tela).toMatch(/rotuloVoltar=\{[^}]*'Manter o pagamento combinado'/)
    expect(tela).toMatch(/estadoDoPagamento\([^)]*combinado\.pagamento/)
    expect(tela).toMatch(/estadoDoDesconto\(/)
  })
  it('a pergunta da venda tem o secundário configurável, "Voltar e escolher" por padrão', () => {
    const p = ler('components/shared/pergunta-da-venda.tsx')
    expect(p).toMatch(/rotuloVoltar = 'Voltar e escolher'/)
    expect(p).toMatch(/onClick=\{aoVoltar\} disabled=\{pendente\}>\{rotuloVoltar\}</)
  })
})
