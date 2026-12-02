import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mostraACaixaNaFila } from '@/lib/inbox/caixa-na-fila'

/**
 * O nome da caixa na fila do inbox vale quando a REDE tem mais de uma
 * (crm-inbox:IN-09: "cada uma com o nome da caixa quando a rede tem mais de
 * uma").
 *
 * Na 58ª simulação (A6, Time B) a fila contava as caixas pelas conversas
 * carregadas: com as conversas à vista todas de uma caixa, o nome sumia, numa
 * rede com duas.
 */

const DUAS = [{ id: 'a', label: 'Recepção' }, { id: 'b', label: 'Comercial' }]

describe('mostraACaixaNaFila', () => {
  it('a rede com duas caixas mostra o nome, mesmo com as conversas à vista de uma só', () => {
    expect(mostraACaixaNaFila(DUAS, ['Recepção', 'Recepção'])).toBe(true)
  })
  it('a rede com uma caixa não repete o nome', () => {
    expect(mostraACaixaNaFila([DUAS[0]!], ['Recepção'])).toBe(false)
  })
  it('a lista carregada com duas caixas (uma já removida) segue mostrando', () => {
    expect(mostraACaixaNaFila([DUAS[0]!], ['Recepção', 'Antiga'])).toBe(true)
  })
})

it('a fila decide pelas caixas da rede (numerosDaRede), não só pelas conversas carregadas', () => {
  const inbox = readFileSync(join(__dirname, '..', 'components/admin/crm-inbox.tsx'), 'utf8')
  expect(inbox).toMatch(/mostraACaixaNaFila\(\s*numerosDaRede/)
})
