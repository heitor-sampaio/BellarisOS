import { describe, it, expect } from 'vitest'
import { fraseDaRegra, fraseDoPublico } from '@/lib/publicos/frase'
import type { Regra } from '@/lib/publicos/tipos'
import { CATALOGO } from './apoio-publicos'

/** A regra por extenso, como a tela a mostra (princípio 3: o que a tela mostra é o que vale na conta). */
const nomes = {
  procedimentos: [{ valor: 'p1', rotulo: 'Botox' }, { valor: 'p2', rotulo: 'Peeling' }],
  clientes: [{ valor: 'c1', rotulo: 'Ana' }],
}
const frase = (r: Regra) => fraseDaRegra(r, CATALOGO, nomes).replace(/\u00a0/g, ' ')

describe('a regra por extenso', () => {
  const casos: [Regra, string][] = [
    [{ campo: 'cliente.nascimento', operador: 'mes_do_disparo' }, 'Data de nascimento: mês igual ao do disparo'],
    [{ campo: 'cliente.nascimento', operador: 'ha_mais_de_n_dias', valor: 60 }, 'Data de nascimento: há mais de 60 dias'],
    [{ campo: 'cliente.nascimento', operador: 'ha_mais_de_n_dias', valor: 1 }, 'Data de nascimento: há mais de 1 dia'],
    [{ campo: 'cliente.nascimento', operador: 'mes_daqui_n_meses', valor: 1 }, 'Data de nascimento: mês daqui a 1 mês'],
    [{ campo: 'cliente.nascimento', operador: 'mes_igual', valor: 12 }, 'Data de nascimento: mês igual a dezembro'],
    [{ campo: 'cliente.nascimento', operador: 'dia_do_mes_igual', valor: 5 }, 'Data de nascimento: dia do mês igual a 5'],
    [{ campo: 'cliente.nascimento', operador: 'dia_mes_igual', valor: { dia: 8, mes: 3 } }, 'Data de nascimento: dia e mês iguais a 08/03'],
    [{ campo: 'cliente.nascimento', operador: 'antes_de', valor: '1990-02-01' }, 'Data de nascimento: antes de 01/02/1990'],
    [{ campo: 'cliente.nascimento', operador: 'entre', valor: { de: '1990-02-01', ate: '1991-02-01' } }, 'Data de nascimento: entre 01/02/1990 e 01/02/1991'],
    [{ campo: 'cliente.cidade', operador: 'contem', valor: 'Floripa' }, 'Cidade: contém “Floripa”'],
    [{ campo: 'cliente.cidade', operador: 'vazio' }, 'Cidade: está vazio'],
    [{ campo: 'cliente.tem_app', operador: 'sim' }, 'Tem acesso ao app: sim'],
    [{ campo: 'visitas.numero', operador: 'maior', valor: 2 }, 'Número de visitas: é maior que 2'],
    [{ campo: 'dinheiro.total_pago', operador: 'maior', valor: 1500 }, 'Total pago: é maior que R$ 1.500,00'],
    [{ campo: 'visitas.numero', operador: 'entre', valor: { de: 2, ate: 5 } }, 'Número de visitas: está entre 2 e 5'],
    [{ campo: 'cliente.tags', operador: 'tem_todas', valor: ['VIP', 'Noiva'] }, 'Tags: tem todas: VIP e Noiva'],
    [{ campo: 'cliente.tags', operador: 'tem_alguma', valor: ['VIP', 'Noiva'] }, 'Tags: tem alguma: VIP ou Noiva'],
    [{ campo: 'cliente.id', operador: 'em', valor: ['c1', 'c9'] }, 'Cliente: é Ana ou removida da rede'],
  ]
  for (const [regra, esperado] of casos) it(esperado, () => expect(frase(regra)).toBe(esperado))

  it('o registro se lê como frase', () => {
    expect(frase({ registro: 'atendimento', quantos: 'ao_menos_um', condicoes: [
      { campo: 'atendimento.procedimento', operador: 'em', valor: ['p1'] },
      { campo: 'atendimento.situacao', operador: 'em', valor: ['COMPLETED'] },
      { campo: 'atendimento.data', operador: 'ha_mais_de_n_dias', valor: 120 },
    ] })).toBe('Tem ao menos um atendimento em que procedimento é Botox, situação é Concluído e data há mais de 120 dias')
    expect(frase({ registro: 'venda_produto', quantos: 'nenhum', condicoes: [] })).toBe('Não tem nenhuma venda de produto')
    expect(frase({ registro: 'atendimento', quantos: 'pelo_menos', n: 3, condicoes: [] })).toBe('Tem pelo menos 3 atendimentos')
    expect(frase({ registro: 'atendimento', quantos: 'no_maximo', n: 1, condicoes: [{ campo: 'atendimento.procedimento', operador: 'nao_em', valor: ['p1', 'p2'] }] }))
      .toBe('Tem no máximo 1 atendimento em que procedimento não é Botox nem Peeling')
  })
  it('o campo que saiu do catálogo não quebra a tela', () => {
    expect(frase({ campo: 'cliente.antigo', operador: 'em', valor: ['x'] })).toBe('Regra que não existe mais')
  })
  it('o público: uma frase por regra; sem regra, todas as clientes ativas', () => {
    expect(fraseDoPublico({ juncao: 'e', regras: [] }, CATALOGO, nomes)).toEqual(['Todas as clientes ativas'])
    expect(fraseDoPublico({ juncao: 'ou', regras: [{ campo: 'cliente.tem_app', operador: 'sim' }, { campo: 'cliente.cidade', operador: 'vazio' }] }, CATALOGO, nomes))
      .toEqual(['Tem acesso ao app: sim', 'Cidade: está vazio'])
  })
})
