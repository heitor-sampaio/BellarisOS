import { describe, it, expect } from 'vitest'
import { recentesQueCasam, registroCasa, type RegistroDaLista } from '@/lib/auditoria'

/** A Auditoria com busca e filtro por rede (plano de 28/12/2026): procura em tudo, não só nos 200 da tela. */
const reg = (id: string, r: Partial<RegistroDaLista> = {}): RegistroDaLista => ({
  id, kind: 'rede.visualizada', at: '2026-12-28T12:00:00Z', dados: {}, tenant_id: 't', platform_staff: { name: 'Bia' }, tenants: { name: 'Clínica Flor' }, ...r,
})

describe('o registro casa com a busca', () => {
  const casa = (termo: string, r = reg('1'), sim?: string) => registroCasa(r, { termo, sim })
  it('pelo que fez, por quem fez e pela rede, sem acento nem caixa', () => {
    expect(casa('')).toBe(true)
    expect(casa('PAINEL')).toBe(true)
    expect(casa('bia')).toBe(true)
    expect(casa('clinica flor')).toBe(true)
    expect(casa('desligou')).toBe(false)
  })
  it('a simulação só com ?sim=1; o registro sem rede aparece', () => {
    const sim = reg('2', { tenants: { name: '[sim] Rede' } })
    expect(casa('', sim)).toBe(false)
    expect(casa('', sim, '1')).toBe(true)
    expect(casa('', reg('3', { tenant_id: null, tenants: null }))).toBe(true)
  })
})

describe('recentesQueCasam', () => {
  const linhas = Array.from({ length: 25 }, (_, i) => reg(String(i)))
  const pagina = (lidas: string[]) => async (de: number, ate: number) => { lidas.push(`${de}-${ate}`); return linhas.slice(de, ate + 1) }
  it('segue lendo até achar, também o que está longe do começo', async () => {
    const lidas: string[] = []
    expect((await recentesQueCasam(pagina(lidas), r => r.id === '23', { maximo: 5, porVez: 10 })).map(r => r.id)).toEqual(['23'])
    expect(lidas).toEqual(['0-9', '10-19', '20-29'])
  })
  it('para quando enche a tela', async () => {
    const lidas: string[] = []
    expect(await recentesQueCasam(pagina(lidas), () => true, { maximo: 5, porVez: 10 })).toHaveLength(5)
    expect(lidas).toEqual(['0-9'])
  })
})
