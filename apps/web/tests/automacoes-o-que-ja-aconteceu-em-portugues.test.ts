import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { ROTULOS_DE_EVENTO } from '@estetica-os/types'

/**
 * A1 da 52ª simulação (princípio 7; R1, vocabulário): em Automações → "O que
 * já aconteceu", a linha do fato dizia o status em inglês ("Ana · COMPLETED")
 * e o catálogo dizia "Cliente desativado", no masculino. A situação sai pelo
 * nome que o sistema dá a ela (o do agendamento, `ROTULO_DO_STATUS`; o do
 * plano, `situacaoDoPlano`), e os fatos da cliente falam dela no feminino,
 * com o verbo da ficha ("Arquivar cliente" → "Cliente arquivada"; decisão do
 * Claude, 30/11).
 */

const fonte = (arquivo: string) => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8')

describe('a situação do fato em português', () => {
  it('o agendamento: o nome da agenda', async () => {
    const { situacaoDoFato } = await import('@/lib/automacoes/situacao-do-fato')
    expect(situacaoDoFato('agendamento.concluido', 'COMPLETED')).toBe('Concluído')
    expect(situacaoDoFato('agendamento.cancelado', 'CANCELLED')).toBe('Cancelado')
    expect(situacaoDoFato('agendamento.nao_compareceu', 'NO_SHOW')).toBe('Não compareceu')
    expect(situacaoDoFato('agendamento.check_in', 'ARRIVED')).toBe('Check-in')
  })
  it('o plano: o nome da tela do plano', async () => {
    const { situacaoDoFato } = await import('@/lib/automacoes/situacao-do-fato')
    expect(situacaoDoFato('plano.aceito', 'ACCEPTED')).toBe('Fechado')
    expect(situacaoDoFato('plano.proposto', 'PROPOSED')).toBe('Proposto')
  })
  it('nada em inglês na lista', () => {
    const tela = fonte('components/admin/settings-eventos.tsx')
    expect(tela).not.toMatch(/pedacos\.push\(dados\.status\)/)
    expect(tela).toMatch(/situacaoDoFato\(/)
  })
})

describe('os fatos da cliente no feminino', () => {
  it('cadastrada, alterado o cadastro dela, arquivada e reativada', () => {
    expect(ROTULOS_DE_EVENTO['cliente.criado']).toBe('Cliente cadastrada')
    expect(ROTULOS_DE_EVENTO['cliente.dados_alterados']).toBe('Cadastro da cliente alterado')
    expect(ROTULOS_DE_EVENTO['cliente.desativado']).toBe('Cliente arquivada')
    expect(ROTULOS_DE_EVENTO['cliente.reativado']).toBe('Cliente reativada')
  })
})
