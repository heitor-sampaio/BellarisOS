import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pacoteDeAntesLegivel } from '@/lib/importacao/pacote-legivel'

/**
 * FU-02 (o Heitor, 2026-11-11: "Não, deixa a clinica configurar o seu fuso"):
 * o "vencido em" do pacote de antes, na prévia, comparava a validade com o
 * dia de Brasília. Às 23:30 de 01/12 em Rio Branco (02/12 em Brasília), o
 * pacote que vale até 01/12 ainda vale. Achado na correção do D2 da 59ª
 * (decisão do Claude, 02/12).
 */
const agora = new Date('2026-12-02T04:30:00Z') // 23:30 de 01/12 em Rio Branco
const pacote = { procedimentoId: 'p', total: 4, usadas: 1, valor: null, validade: '2026-12-01' }

describe('o pacote de antes vence no dia do relógio da tela', () => {
  it('em Rio Branco, a validade de hoje ainda vale', () => {
    expect(pacoteDeAntesLegivel(pacote, 'Drenagem', agora, 'America/Rio_Branco')).toMatch(/validade 01\/12\/2026$/)
  })
  it('em Brasília, já passou', () => {
    expect(pacoteDeAntesLegivel(pacote, 'Drenagem', agora, 'America/Sao_Paulo')).toMatch(/vencido em 01\/12\/2026$/)
  })
  it('a prévia passa o fuso da tela', () => {
    const t = readFileSync(join(__dirname, '..', 'components/branch/importador-de-contatos.tsx'), 'utf8')
    expect(t).toMatch(/pacoteDeAntesLegivel\(pc, nomeDoProcedimento\(pc\.procedimentoId\), undefined, fuso\)/)
  })
})
