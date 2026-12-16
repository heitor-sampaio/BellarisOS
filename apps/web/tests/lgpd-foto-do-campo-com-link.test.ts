import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as legivel from '@/lib/lgpd/prontuario-legivel'

/**
 * LG-12 (Conferência 2, etapa 5): "Cada foto vai no pacote para a cliente abrir
 * (o arquivo ou o link para baixá-lo), não só a contagem". A foto do CAMPO da
 * ficha de atendimento ("Foto do antes") saía só "Foto anexada".
 */
const ROWS = [{ id: 'r', fields: [{ id: 'foto', type: 'photo', label: 'Foto do antes' }, { id: 'obs', type: 'text', label: 'Obs' }] }]
const FICHA = { name: 'Ficha', rows: ROWS, answers: { foto: 'rede/atd/antes.jpg', obs: 'ok' } }
const lerFicha = legivel.fichaDoProcedimentoLegivel as (f: unknown, links?: ReadonlyMap<string, string>) => legivel.FichaLegivel | null
const caminhos = (legivel as Record<string, unknown>).caminhosDasFotosDaFicha as (f: unknown) => string[]

describe('a foto do campo da ficha no pacote', () => {
  it('acha o caminho de cada foto da ficha gravada', () => {
    expect(caminhos(FICHA)).toEqual(['rede/atd/antes.jpg'])
    expect(caminhos({ ...FICHA, answers: { foto: '' } })).toEqual([])
    expect(caminhos(null)).toEqual([])
  })
  it('vai com o link no JSON e no PDF', () => {
    const f = lerFicha(FICHA, new Map([['rede/atd/antes.jpg', 'https://arq/antes']]))
    expect(f?.respostas[0]).toEqual({ pergunta: 'Foto do antes', resposta: 'Foto anexada', link: 'https://arq/antes' })
    expect(legivel.linhasDaFichaNoPdf(f)).toEqual(['   Ficha:', '      Foto do antes: https://arq/antes', '      Obs: ok'])
  })
  it('o arquivo que não existe mais diz isso, sem mostrar o caminho', () => {
    const f = lerFicha(FICHA, new Map())
    expect(f?.respostas[0]).toEqual({ pergunta: 'Foto do antes', resposta: 'Foto anexada', aviso: 'o arquivo não foi encontrado' })
    expect(legivel.linhasDaFichaNoPdf(f)[1]).toBe('      Foto do antes: Foto anexada (o arquivo não foi encontrado)')
  })
  it('o pacote assina as fotos da ficha e das versões dela', () => {
    const fonte = readFileSync(join(__dirname, '..', 'lib/lgpd/export.ts'), 'utf8')
    expect(fonte).toMatch(/linksDasFotosDasFichas\(/)
    expect(fonte).toMatch(/fichaDoProcedimentoLegivel\(v\.ficha, /)
  })
})
