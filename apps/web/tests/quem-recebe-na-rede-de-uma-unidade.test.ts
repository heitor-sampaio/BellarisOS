import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { soQuemEDaRedeRecebe, textoDeQuemRecebe } from '@/lib/equipe/textos-de-quem-pode'

/**
 * A1 da 55ª simulação (atendimento: AT-11, "A tela diz quem recebe NESTA unidade … ou, sem ninguém dali, quem
 * recebe pela rede"; CLAUDE.md §11, "A rede inteira" = todas as unidades; §1, otimize para a rede de uma unidade;
 * princípio 3): na rede de uma unidade só, com a abrangência no padrão "A rede inteira", o "Finalizar atendimento"
 * dizia "Ninguém desta unidade tem o PDV em Gerenciar; quem recebe, pela rede: …" e listava quem recebe ali mesmo.
 * Com uma unidade ativa, quem tem "A rede inteira" é dela: a frase diz quem recebe, sem o "ninguém desta unidade".
 * Com duas ou mais, segue a A8 da 20ª (a comanda de uma unidade sem ninguém dela esperava alguém de lá).
 * Decisão do Claude, 01/12 (55ª).
 */

const raiz = path.resolve(__dirname, '..')
const fonte = (arq: string) => readFileSync(path.join(raiz, arq), 'utf8')

describe('quem recebe na rede de uma unidade', () => {
  it('uma unidade ativa: quem tem "A rede inteira" é desta unidade', () => {
    expect(soQuemEDaRedeRecebe(['Edinalva', 'Lucimar'], ['Edinalva', 'Lucimar'], 1)).toBe(false)
    expect(textoDeQuemRecebe(['Edinalva', 'Lucimar'], { soDaRede: soQuemEDaRedeRecebe(['Edinalva', 'Lucimar'], ['Edinalva', 'Lucimar'], 1) }))
      .toBe('Quem recebe é quem tem o PDV em Gerenciar: Edinalva e Lucimar.')
  })
  it('duas ou mais unidades, só os da rede recebem: a frase da A8 da 20ª', () => {
    expect(soQuemEDaRedeRecebe(['Fábio'], ['Fábio'], 2)).toBe(true)
  })
  it('alguém só desta unidade recebe, ou ninguém recebe: não é "só a rede"', () => {
    expect(soQuemEDaRedeRecebe(['Fábio', 'Sabrina'], ['Fábio'], 2)).toBe(false)
    expect(soQuemEDaRedeRecebe([], [], 2)).toBe(false)
  })
  it('quemRecebeNaUnidade conta as unidades ativas da rede', () => {
    const q = fonte('lib/equipe/quem-desfaz.ts')
    expect(q).toContain('quantasUnidadesAtivas(tenantId)')
    expect(q).toContain('soQuemEDaRedeRecebe(')
  })
})
