import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D2 da 48ª simulação (REGRESSÃO da D5 da 27ª e da A10 da 31ª; princípios 3 e
 * 7): no Estúdio Bergamota, o "Comercial com agenda" foi criado às 07:41:23 e,
 * 58 s depois, a agenda, os clientes e o CRM em Gerenciar foram gravados no
 * MODELO "Financeiro" (o primeiro editável) — o cargo novo ficou vazio até a
 * dona refazer. Os dois caminhos que tiravam a tela do cargo novo:
 *
 * 1. O endereço que volta sozinho (o roteador do Next reescreve `?cargo=` com
 *    o endereço de antes do pedido, quando a resposta de uma action chega
 *    depois de outra mudança). A A10 da 31ª faz a tela seguir o endereço — e
 *    ela seguia também essa volta, para o cargo de antes. Agora, depois que a
 *    tela escreveu um cargo no endereço, ela só segue o que ELA escreveu: o
 *    `replaceState` não cria entrada no histórico, então nenhum voltar/avançar
 *    da pessoa muda o `?cargo=` desta tela.
 * 2. A tela que remonta (a resposta da action descartada pelo roteador e a
 *    página refeita): o cargo criado vivia só no estado do componente, e a
 *    lista remontada, ainda sem ele, abria no primeiro editável. O criado e o
 *    último escolhido ficam lembrados enquanto a página está aberta.
 */
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

const lista = [
  { id: 'adm', is_system: true },
  { id: 'fin', is_system: false },
  { id: 'ger', is_system: false },
]
const comONovo = [...lista, { id: 'com', is_system: false }]

describe('D2: o endereço que volta sozinho não tira a tela do cargo novo [3, 7]', () => {
  it('a tela escreveu o cargo novo; o endereço voltou para o de antes: não troca', async () => {
    const { cargoPedidoPeloEndereco } = await import('@/lib/cargos/cargo-escolhido')
    expect(cargoPedidoPeloEndereco({ roles: comONovo, esperando: 'fin', selecionado: 'com', ocupado: false, escritoNestaTela: 'com' })).toBeNull()
  })
  it('o que a tela escreveu chega na lista: troca para ele', async () => {
    const { cargoPedidoPeloEndereco } = await import('@/lib/cargos/cargo-escolhido')
    expect(cargoPedidoPeloEndereco({ roles: comONovo, esperando: 'com', selecionado: 'fin', ocupado: false, escritoNestaTela: 'com' })).toBe('com')
  })
  it('nada escrito nesta tela (a que acabou de abrir): segue o endereço, como na A10', async () => {
    const { cargoPedidoPeloEndereco } = await import('@/lib/cargos/cargo-escolhido')
    expect(cargoPedidoPeloEndereco({ roles: comONovo, esperando: 'com', selecionado: 'fin', ocupado: false })).toBe('com')
  })
})

describe('D2: a tela que remonta abre no cargo criado [3, 7]', () => {
  beforeEach(async () => {
    const m = await import('@/lib/cargos/cargo-escolhido')
    m.esquecerOsCargosDaTela()
  })
  it('o criado fica lembrado e entra na lista remontada; o excluído nesta tela não volta', async () => {
    const { lembrarCargoCriado, cargosCriadosLembrados, comOsCriados, cargoEscolhido, esquecerCargoCriado, anotarCargoEscrito, cargoLembrado } = await import('@/lib/cargos/cargo-escolhido')
    lembrarCargoCriado({ id: 'com', is_system: false })
    const remontada = comOsCriados(lista, cargosCriadosLembrados())
    expect(cargoEscolhido(remontada, 'com')).toBe('com')
    // O servidor já o traz: não duplica.
    expect(comOsCriados(comONovo, cargosCriadosLembrados()).filter(r => r.id === 'com')).toHaveLength(1)
    // Excluído: sai da lembrança e do escolhido.
    anotarCargoEscrito('com')
    esquecerCargoCriado('com')
    expect(comOsCriados(lista, cargosCriadosLembrados())).toEqual(lista)
    expect(cargoLembrado()).toBeNull()
  })
  it('o endereço sem `?cargo=`: abre no último que a tela escreveu, se ele existe', async () => {
    const { anotarCargoEscrito, cargoLembrado, cargoEscolhido } = await import('@/lib/cargos/cargo-escolhido')
    expect(cargoLembrado()).toBeNull()
    anotarCargoEscrito('com')
    const semCargoNoEndereco: string | null = null
    expect(cargoEscolhido(comONovo, semCargoNoEndereco ?? cargoLembrado())).toBe('com')
    // O lembrado que não existe mais cai no primeiro editável, como sempre.
    expect(cargoEscolhido(lista, cargoLembrado())).toBe('fin')
  })
})

describe('D2: as duas juntas — o endereço voltou E a tela remontou [3, 7]', () => {
  beforeEach(async () => {
    const m = await import('@/lib/cargos/cargo-escolhido')
    m.esquecerOsCargosDaTela()
  })
  it('a tela remontada com `?cargo=` do cargo de antes abre no cargo que ela acabou de criar', async () => {
    const { lembrarCargoCriado, anotarCargoEscrito, cargoDaMontagem } = await import('@/lib/cargos/cargo-escolhido')
    lembrarCargoCriado({ id: 'com', is_system: false })
    anotarCargoEscrito('com')
    expect(cargoDaMontagem('fin')).toBe('com')
  })
  it('sem cargo criado nesta página, o endereço manda (A18 da 20ª)', async () => {
    const { anotarCargoEscrito, cargoDaMontagem } = await import('@/lib/cargos/cargo-escolhido')
    expect(cargoDaMontagem('ger')).toBe('ger')
    anotarCargoEscrito('fin')
    expect(cargoDaMontagem('ger')).toBe('ger')
    expect(cargoDaMontagem(null)).toBe('fin')
  })
})

describe('D2: o editor usa as duas defesas', () => {
  const tela = fonte('components/admin/roles-editor.tsx')
  it('escrever no endereço anota o cargo escrito', () => {
    expect(tela).toMatch(/function escreverCargoNoEndereco\(id: string \| null\) \{[\s\S]{0,300}anotarCargoEscrito\(id\)/)
  })
  it('a troca pelo endereço leva o que esta tela escreveu', () => {
    expect(tela).toMatch(/cargoPedidoPeloEndereco\(\{ roles, esperando, selecionado: selectedId, ocupado: dirty \|\| !!pendingSelect, escritoNestaTela \}\)/)
  })
  it('a lista nasce com os criados lembrados, e o escolhido sem endereço é o lembrado', () => {
    expect(tela).toMatch(/useState<EditorRole\[\]>\(\(\) => cargosCriadosLembrados\(\)/)
    expect(tela).toMatch(/esquecerCargoCriado\(id\)/)
    expect(tela).toMatch(/lembrarCargoCriado\(role\)/)
    expect(tela).toMatch(/cargoEscolhido\(roles, cargoDaMontagem\(pedido\)\)/)
  })
})
