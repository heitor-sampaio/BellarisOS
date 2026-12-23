import { describe, it, expect } from 'vitest'
import { regraIncompleta, type Regra } from '@/lib/publicos/tipos'
import { CATALOGO } from './apoio-publicos'

/**
 * O construtor só conta e só salva com as regras completas (o Heitor, 18/12:
 * "damos os meios para eles construam suas proprias logicas"). A recusa que
 * vale é a do banco (`publico_conferir`); esta diz à tela o que ainda falta.
 */
const falta = (r: Regra) => regraIncompleta(r, CATALOGO)

describe('a regra incompleta', () => {
  it('a completa passa, com e sem valor', () => {
    expect(falta({ campo: 'cliente.nascimento', operador: 'mes_do_disparo' })).toBeNull()
    expect(falta({ campo: 'cliente.cidade', operador: 'contem', valor: 'Floripa' })).toBeNull()
    expect(falta({ campo: 'cliente.nascimento', operador: 'dia_mes_igual', valor: { dia: 29, mes: 2 } })).toBeNull()
    expect(falta({ campo: 'visitas.numero', operador: 'maior', valor: 0 })).toBeNull()
  })
  it('sem o dado, sem a comparação ou com a de outro tipo, falta', () => {
    expect(falta({ campo: '', operador: '' })).toBe('Escolha o dado.')
    expect(falta({ campo: 'cliente.inventado', operador: 'em', valor: ['x'] })).toBe('Escolha o dado.')
    expect(falta({ campo: 'cliente.cidade', operador: 'maior', valor: 2 })).toBe('Escolha a comparação.')
    expect(falta({ campo: 'atendimento.data', operador: 'mes_do_disparo' }), 'dado do registro fora dele').toBe('Escolha o dado.')
  })
  it('sem o valor que a comparação pede, falta', () => {
    expect(falta({ campo: 'cliente.cidade', operador: 'contem', valor: '  ' })).toBe('Preencha o texto.')
    expect(falta({ campo: 'visitas.numero', operador: 'maior' })).toBe('Preencha o número.')
    expect(falta({ campo: 'cliente.tags', operador: 'tem_todas', valor: [] })).toBe('Escolha ao menos uma opção.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'ha_mais_de_n_dias', valor: 1.5 })).toBe('Preencha o número de dias.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'ha_mais_de_n_dias', valor: -1 })).toBe('Preencha o número de dias.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'mes_igual', valor: 13 })).toBe('Escolha o mês.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'dia_do_mes_igual', valor: 32 })).toBe('Preencha o dia, de 1 a 31.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'dia_mes_igual', valor: { dia: 31, mes: 4 } })).toBe('Preencha um dia que existe no mês.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'antes_de', valor: '2026-02-30' })).toBe('Preencha a data.')
  })
  it('a faixa que começa depois de onde termina, falta', () => {
    expect(falta({ campo: 'visitas.numero', operador: 'entre', valor: { de: 5, ate: 2 } })).toBe('A faixa começa depois de onde termina.')
    expect(falta({ campo: 'visitas.numero', operador: 'entre', valor: { de: 2, ate: 2 } })).toBeNull()
    expect(falta({ campo: 'cliente.nascimento', operador: 'entre', valor: { de: '2026-03-01', ate: '2026-02-01' } })).toBe('A faixa começa depois de onde termina.')
    expect(falta({ campo: 'cliente.nascimento', operador: 'entre', valor: { de: '2026-03-01', ate: '' } })).toBe('Preencha as duas datas.')
  })
  it('o registro: "pelo menos" sem o número falta, e cada condição também se confere', () => {
    expect(falta({ registro: 'atendimento', quantos: 'ao_menos_um', condicoes: [] })).toBeNull()
    expect(falta({ registro: 'atendimento', quantos: 'pelo_menos', condicoes: [] })).toBe('Preencha quantos.')
    expect(falta({ registro: 'atendimento', quantos: 'pelo_menos', n: 2, condicoes: [] })).toBeNull()
    expect(falta({ registro: 'atendimento', quantos: 'nenhum', condicoes: [{ campo: 'atendimento.procedimento', operador: 'em', valor: [] }] }))
      .toBe('Escolha ao menos uma opção.')
    expect(falta({ registro: 'atendimento', quantos: 'nenhum', condicoes: [{ campo: 'cliente.cidade', operador: 'vazio' }] }), 'dado da cliente dentro do registro')
      .toBe('Escolha o dado.')
  })
})
