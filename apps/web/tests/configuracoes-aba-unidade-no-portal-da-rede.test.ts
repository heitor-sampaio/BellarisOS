import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ABAS_DA_REDE, ABAS_DA_UNIDADE, motivoDaAbaFechada, linksDaAbaNaUnidade } from '@/lib/configuracoes/abas'

/**
 * D3 da 55ª (CU-08: a aba pedida que não abre diz por quê e ONDE ela está):
 * em `/admin/settings?tab=unidade` a tela dizia "A aba Unidade fica nas
 * Configurações da rede" — e a pessoa já estava nelas. A aba Unidade é do
 * portal de cada unidade (CU-04); a tela diz isso e leva até lá.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const naRede = {
  noPortal: ABAS_DA_REDE, gerencia: () => true, noPlano: () => true, unidadeFixa: false,
  nomeDoModulo: (m: string) => m, abriu: 'Geral', souAdmin: false, quemMuda: ['Edinalva'],
} as Parameters<typeof motivoDaAbaFechada>[1]

describe('D3: a aba Unidade pedida no portal da rede', () => {
  it('diz que fica nas Configurações de cada unidade, não "nas Configurações da rede"', () => {
    const motivo = motivoDaAbaFechada('unidade', naRede)!
    expect(motivo).not.toContain('fica nas Configurações da rede')
    expect(motivo).toBe('A aba Unidade fica nas Configurações de cada unidade. Você está na aba Geral.')
  })

  it('a aba que só a rede tem, pedida no portal da unidade, continua dizendo que fica nas Configurações da rede', () => {
    expect(motivoDaAbaFechada('comissoes', { ...naRede, noPortal: ABAS_DA_UNIDADE, abriu: 'Unidade' }))
      .toBe('A aba Comissões e taxas fica nas Configurações da rede. Você está na aba Unidade.')
  })

  it('leva à aba Unidade de cada unidade que a pessoa alcança', () => {
    expect(linksDaAbaNaUnidade('unidade', { noPortal: ABAS_DA_REDE, gerencia: () => true, unidades: [{ slug: 'penedo', name: 'Penedo' }] }))
      .toEqual([{ href: '/penedo/settings?tab=unidade', rotulo: 'Abrir Unidade em Penedo' }])
    expect(linksDaAbaNaUnidade('unidade', {
      noPortal: ABAS_DA_REDE, gerencia: () => true,
      unidades: [{ slug: 'santarem', name: 'Santarém' }, { slug: 'altamira', name: 'Altamira' }],
    }).map(l => l.href)).toEqual(['/santarem/settings?tab=unidade', '/altamira/settings?tab=unidade'])
  })

  it('sem link quando a aba abre aqui, é outra aba ou a pessoa não a abre (Configurações em Gerenciar)', () => {
    const unidades = [{ slug: 'penedo', name: 'Penedo' }]
    expect(linksDaAbaNaUnidade('unidade', { noPortal: ABAS_DA_UNIDADE, gerencia: () => true, unidades })).toEqual([])
    expect(linksDaAbaNaUnidade('comissoes', { noPortal: ABAS_DA_REDE, gerencia: () => true, unidades })).toEqual([])
    expect(linksDaAbaNaUnidade('unidade', { noPortal: ABAS_DA_REDE, gerencia: () => false, unidades })).toEqual([])
  })

  it('a tela de Configurações usa os links, com as unidades ao alcance da pessoa', () => {
    const tela = fonte('app/_shared/configuracoes.tsx')
    expect(tela).toMatch(/linksDaAbaNaUnidade\(requested, \{/)
    expect(tela).toMatch(/alcancaUnidade\(ctx, u\.id\)/)
  })
})
