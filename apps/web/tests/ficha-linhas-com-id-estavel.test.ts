import { describe, expect, it } from 'vitest'
import { normalizeFormSchema } from '@/lib/anamnesis'

// A linha da ficha é a chave do React no formulário (`key={row.id}` em
// AnamnesisFormRenderer). `normalizeFormSchema` dava um id ALEATÓRIO a cada
// linha em toda chamada, e o servidor normaliza a ficha a cada desenho da
// página: toda atualização da árvore (a action que revalida, o recarregar dos
// sinais) trocava as chaves e remontava os campos. No planejador de injetáveis,
// o ponto marcado logo depois de "Novo planejamento" sumia quando a resposta
// do criar chegava: o mapa remontava, relia o planejamento vazio do servidor e
// o "Salvar planejamento" gravava sem o ponto (e2e
// atendimento-ficha-planejador-injetaveis:174, contra o build).

const SCHEMA = {
  rows: [
    { id: 'r1', fields: [{ id: 'regiao', type: 'text', label: 'Região tratada' }, { id: 'lado', type: 'text', label: 'Lado' }] },
    { id: 'r2', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis' }] },
  ],
}

const ids = (raw: unknown) => normalizeFormSchema(raw).rows.map(r => r.id)

describe('as linhas da ficha têm o mesmo id a cada normalização', () => {
  it('normalizar duas vezes a mesma ficha dá os mesmos ids', () => {
    expect(ids(SCHEMA)).toEqual(ids(SCHEMA))
  })

  it('a linha gravada com id fica com ele', () => {
    expect(ids(SCHEMA)).toEqual(['r1', 'r2'])
  })

  it('a linha partida (o planejador no meio de outros campos) dá ids estáveis e diferentes', () => {
    const misturada = { rows: [{ id: 'r1', fields: [
      { id: 'a', type: 'text', label: 'A' },
      { id: 'mapa', type: 'injectable_map', label: 'Mapa' },
      { id: 'b', type: 'text', label: 'B' },
    ] }] }
    const primeira = ids(misturada)
    expect(primeira).toHaveLength(3)
    expect(new Set(primeira).size).toBe(3)
    expect(ids(misturada)).toEqual(primeira)
  })

  it('sem id gravado (a ficha antiga, de campos soltos), o id também não muda', () => {
    const legado = { fields: [{ id: 'nome', type: 'text', label: 'Nome' }, { id: 'obs', type: 'textarea', label: 'Obs' }] }
    expect(ids(legado)).toEqual(ids(legado))
    const semIdDaLinha = { rows: [{ fields: [{ id: 'x', type: 'text', label: 'X' }] }] }
    expect(ids(semIdDaLinha)).toEqual(ids(semIdDaLinha))
  })

  it('duas linhas gravadas com o mesmo id não repetem a chave', () => {
    const repetida = { rows: [
      { id: 'r1', fields: [{ id: 'a', type: 'text', label: 'A' }] },
      { id: 'r1', fields: [{ id: 'b', type: 'text', label: 'B' }] },
    ] }
    const r = ids(repetida)
    expect(new Set(r).size).toBe(2)
    expect(ids(repetida)).toEqual(r)
  })
})
