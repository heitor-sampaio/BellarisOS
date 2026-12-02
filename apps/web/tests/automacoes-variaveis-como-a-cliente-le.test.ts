import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODES, EVENTOS } from '@estetica-os/types'
import type { GrafoDeAutomacao, NomeDeEvento } from '@estetica-os/types'
import { variaveisDisponiveis, variaveisDoTexto } from '@/lib/automacoes/disponiveis'
import { interpolarTexto } from '@/lib/automacoes/variaveis'

/**
 * A2 da 63ª simulação (automacoes ED-08: "O editor fala português… As
 * situações aparecem pelo nome"; princípios 3 e 7). No editor, a lista de
 * campos e o "Inserir variável…" mostravam "Situação (do gatilho) — COMPLETED"
 * e "Id do cliente — <uuid>"; e a mensagem com {{evento.dados.status}} saía
 * "COMPLETED" para a cliente.
 *
 * Decisão do Claude, 02/12 (63ª), pela ED-08 e pelo princípio 3: a situação
 * sai pelo nome da tela (o da agenda; o do plano no fato de plano), no exemplo
 * do editor E na mensagem — o exemplo é o que a mensagem imprime. O id não
 * mostra o uuid; e, como ninguém lê um id num texto, sai do "Inserir
 * variável…" (no "Se" ele fica: "Id do cliente está vazio" é pergunta de
 * verdade — A25 da 25ª).
 */

const UUID = '6f1c2a9e-3b4d-4e5f-8a7b-1c2d3e4f5a6b'

function grafoCom(evento: NomeDeEvento): GrafoDeAutomacao {
  return {
    nos: [
      { id: 'g', tipo: NODES.GATILHO_EVENTO, pos: { x: 0, y: 0 }, nome: 'Quando', config: { evento } },
      { id: 'm', tipo: NODES.ACAO_MENSAGEM, pos: { x: 1, y: 0 }, nome: 'Mandar mensagem', config: {} },
    ],
    ligacoes: [{ id: 'l', de: 'g', para: 'm' }],
  }
}

const vistos = [
  { caminho: 'evento.dados.status', exemplo: 'COMPLETED' },
  { caminho: 'evento.dados.clienteId', exemplo: UUID },
]
const doGatilho = (evento: NomeDeEvento) =>
  variaveisDisponiveis(grafoCom(evento), 'm', { vistos }).find(g => g.grupo === 'O que chegou no gatilho')!.itens

describe('o exemplo do editor é o que a mensagem imprime', () => {
  it('a situação do gatilho de agendamento: "Concluído", nunca "COMPLETED"', () => {
    const situacao = doGatilho(EVENTOS.AGENDAMENTO_CONCLUIDO).find(i => i.caminho === 'evento.dados.status')!
    expect(situacao.exemplo).toBe('Concluído')
  })
  it('o id do cliente fica na lista do "Se", sem o uuid de exemplo', () => {
    const id = doGatilho(EVENTOS.AGENDAMENTO_CONCLUIDO).find(i => i.caminho === 'evento.dados.clienteId')!
    expect(id).toBeDefined()
    expect(id.exemplo).toBeUndefined()
  })
  it('o "Inserir variável…" não oferece id nenhum, e oferece a situação', () => {
    const grupos = variaveisDoTexto(variaveisDisponiveis(grafoCom(EVENTOS.AGENDAMENTO_CONCLUIDO), 'm', { vistos }))
    const caminhos = grupos.flatMap(g => g.itens.map(i => i.caminho))
    expect(caminhos).toContain('evento.dados.status')
    expect(caminhos).toContain('cliente.nome')
    expect(caminhos.filter(c => /Id$|\.id$/.test(c))).toEqual([])
    expect(grupos.every(g => g.itens.length > 0)).toBe(true)
  })
  it('o painel usa a lista sem ids no "Inserir variável…"', () => {
    const f = readFileSync(join(__dirname, '..', 'components/admin/automacoes/painel-do-no.tsx'), 'utf8')
    const texto = f.slice(f.indexOf('function TextoComVariaveis'), f.indexOf('function EditorDeGrupo'))
    expect(texto).toMatch(/variaveisDoTexto\(grupos\)/)
  })
})

describe('a mensagem diz a situação pelo nome', () => {
  it('{{evento.dados.status}} do agendamento concluído: "Concluído"', () => {
    const ctx = { evento: { nome: EVENTOS.AGENDAMENTO_CONCLUIDO, dados: { status: 'COMPLETED' } } }
    expect(interpolarTexto('Situação: {{evento.dados.status}}.', ctx)).toBe('Situação: Concluído.')
  })
  it('{{agendamento.status}}: "Não compareceu"', () => {
    expect(interpolarTexto('{{agendamento.status}}', { agendamento: { status: 'NO_SHOW' } })).toBe('Não compareceu')
  })
  it('no fato de plano, o nome do plano ("Fechado")', () => {
    const ctx = { evento: { nome: EVENTOS.PLANO_ACEITO, dados: { status: 'ACCEPTED' } } }
    expect(interpolarTexto('{{evento.dados.status}}', ctx)).toBe('Fechado')
  })
  it('a expressão escrita à mão compara o código, como sempre', () => {
    const ctx = { evento: { nome: EVENTOS.AGENDAMENTO_CONCLUIDO, dados: { status: 'COMPLETED' } } }
    expect(interpolarTexto("{{evento.dados.status == 'COMPLETED' ? 'veio' : 'não veio'}}", ctx)).toBe('veio')
  })
})
