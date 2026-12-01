import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A Auditoria dos documentos (plataforma: AD-20, "a frase diz o fato"; documentos: DF-02).
 *
 * - D8: o agendamento cria os documentos do procedimento (o gatilho, DE-01), e a
 *   montagem do texto grava logo depois, noutra ida ao banco. `comAGeracaoNaVenda`
 *   juntava essa geração a QUALQUER gravação que tivesse criado o documento, e a do
 *   agendamento diz "Agendou X para …", sem citar documento: o "Gerou o documento X"
 *   sumia da lista. Pela AD-20, só a gravação que é o documento (a venda do pacote,
 *   que o adota; o documento criado sozinho) leva a geração; a do agendamento fica
 *   com a sua linha "Gerou o documento X".
 * - A11: o papel tinha a frase da assinatura na tela ("Colheu a assinatura de Y…").
 *   O canal se lê agora da evidência (`document_signatures.channel`), como o nome,
 *   e o papel é "Registrou a assinatura no papel de Y no documento X" — o /verificar
 *   e o PDF já dizem "no papel" (`frasesDaAssinatura`).
 *
 * O texto é decisão do Claude, 01/12 (54ª).
 */
let id = 7000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-01T13:00:00.000Z', branch_id: 'b1', client_id: 'cD', tabela: 'issued_documents',
  operacao: 'editou', registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Odelza Freitas',
  ator_tipo: 'membro', incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cD: 'Dalva Rocha', cM: 'Mel Rocha' }, membros: { uC: 'Clarisbela' }, unidades: { b1: 'Porto Velho' },
  fusos: { b1: 'America/Porto_Velho' }, procedimentos: { pL: 'Limpeza de pele' },
  assinaturasDosDocumentos: { dM: 'Dalva Rocha, responsável legal de Mel Rocha' },
  canaisDasAssinaturas: { dP: 'PAPEL', dM: 'PAPEL', dT: 'CLINICA' },
}
const em = (ms: number) => new Date(Date.parse('2026-12-01T13:00:00.000Z') + ms).toISOString()

describe('D8: a geração do documento nascido no agendamento tem a sua linha', () => {
  const agendou = [
    r({ id: 10, tabela: 'appointments', operacao: 'criou', registro_id: 'ap1',
      depois: { scheduled_at: '2026-12-02T14:00:00+00:00', procedure_id: 'pL', professional_id: 'uC', status: 'SCHEDULED' } }),
    r({ id: 9, operacao: 'criou', registro_id: 'd1', depois: { title: 'Termo da limpeza', status: 'A_GERAR' } }),
    r({ id: 8, operacao: 'criou', registro_id: 'd2', depois: { title: 'Autorização de imagem', status: 'A_GERAR' } }),
  ]
  const gerou = (n: number, ms: number, doc: string, titulo: string) => r({
    id: n, criado_em: em(ms), registro_id: doc, colunas: ['content', 'content_text', 'rendered_at', 'status'],
    antes: { title: titulo }, depois: { title: titulo, status: 'PENDENTE' },
  })

  it('o agendamento fica "Agendou …", e cada documento gerado logo depois é "Gerou o documento X"', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const grupos = gruposDaAuditoria([gerou(21, 2_000, 'd2', 'Autorização de imagem'), gerou(20, 1_000, 'd1', 'Termo da limpeza'), ...agendou],
      nomes, '/admin/auditoria', null)
    expect(grupos.map(g => g.oQue)).toEqual([
      'Gerou o documento Autorização de imagem — Dalva Rocha',
      'Gerou o documento Termo da limpeza — Dalva Rocha',
      'Agendou Dalva Rocha para 02/12/2026 10:00 — Limpeza de pele, com Clarisbela',
    ])
  })

  it('pela cliente no app, também', async () => {
    const { agruparAuditoria } = await import('@/lib/auditoria/frase')
    const pelaCliente = { ator_user_id: null, ator_nome: 'A cliente, pelo portal', ator_tipo: 'cliente' as const, ator_cliente_id: 'cD' }
    const grupos = agruparAuditoria([{ ...gerou(20, 1_000, 'd1', 'Termo da limpeza'), ...pelaCliente }, ...agendou.map(l => ({ ...l, ...pelaCliente }))])
    expect(grupos).toHaveLength(2)
  })

  it('a venda do pacote segue levando a geração do contrato (AD-20)', async () => {
    const { agruparAuditoria } = await import('@/lib/auditoria/frase')
    const venda = [
      r({ id: 10, operacao: 'criou', registro_id: 'd3', depois: { title: 'Contrato de pacote', status: 'A_GERAR' } }),
      r({ id: 9, tabela: 'client_packages', operacao: 'criou', registro_id: 'cp1', depois: { package_id: 'pk1', price: 540 } }),
    ]
    expect(agruparAuditoria([gerou(20, 1_000, 'd3', 'Contrato de pacote'), ...venda])).toHaveLength(1)
  })
})

describe('A11: a assinatura no papel diz que foi no papel', () => {
  const assinou = (doc: string, cliente = 'cD') => [
    r({ tabela: 'issued_documents', registro_id: doc, client_id: cliente, colunas: ['signed_at', 'status'],
      antes: { status: 'PENDENTE' }, depois: { title: 'Termo da limpeza', status: 'ASSINADO' } }),
    r({ tabela: 'document_signatures', client_id: null, operacao: 'criou' }),
  ]

  it('"Registrou a assinatura no papel de Dalva Rocha no documento Termo da limpeza"', async () => {
    const { gruposDaAuditoria, fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria(assinou('dP'), nomes, '/admin/auditoria', null)
    expect(g!.oQue).toBe('Registrou a assinatura no papel de Dalva Rocha no documento Termo da limpeza')
    expect(g!.quem).toBe('Odelza Freitas')
    expect(fraseDaAuditoria(assinou('dP')[0]!, nomes)).toBe('Registrou a assinatura no papel de Dalva Rocha no documento Termo da limpeza')
  })

  it('na menor, a responsável legal da evidência', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria(assinou('dM', 'cM'), nomes, '/admin/auditoria', null)
    expect(g!.oQue).toBe('Registrou a assinatura no papel de Dalva Rocha, responsável legal de Mel Rocha, no documento Termo da limpeza')
  })

  it('na tela (ou sem o canal lido) segue "Colheu a assinatura"', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(gruposDaAuditoria(assinou('dT'), nomes, '/admin/auditoria', null)[0]!.oQue).toBe('Colheu a assinatura de Dalva Rocha no documento Termo da limpeza')
    expect(gruposDaAuditoria(assinou('dX'), nomes, '/admin/auditoria', null)[0]!.oQue).toBe('Colheu a assinatura de Dalva Rocha no documento Termo da limpeza')
  })

  it('a leitura busca o canal da evidência junto do nome', () => {
    const fonte = readFileSync(path.join(__dirname, '..', 'lib', 'auditoria', 'assinaturas-dos-documentos.ts'), 'utf8')
    expect(fonte).toMatch(/\.select\('issued_document_id, signer_name, channel'\)/)
    expect(fonte).toMatch(/canaisDasAssinaturas/)
  })
})
