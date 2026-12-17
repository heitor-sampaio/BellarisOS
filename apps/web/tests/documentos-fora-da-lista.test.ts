import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { valoresDoDocumento, type DadosDoDocumento } from '@/lib/documentos/valores'
import { oQueFalta, semODocumentoRepetido } from '@/lib/documentos/o-que-falta'
import { rotuloDoQueFalta } from '@/lib/documentos/evento-da-trilha'

/**
 * Documentos, o que os agentes viram fora da lista na Conferência 2 (para-o-heitor §77). O Heitor, 17/12, fora da
 * lista: "Corrigir" em cada um.
 */

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8').replace(/\r\n/g, '\n')

const hoje = new Date('2026-12-17T15:00:00Z')
const base = { agora: hoje, rede: { name: 'Rede', document: null, phone: null, email: null }, unidade: null, procedimento: { name: 'Toxina' }, agendamento: null }
const menor: DadosDoDocumento['cliente'] = {
  name: 'Beatriz Lima', document: null, birth_date: '2010-03-14', phone: '71999990000', email: null,
  zip_code: null, address: null, address_number: null, address_complement: null, neighborhood: null, city: null, state: null,
  responsavel_nome: 'Marta Lima', responsavel_cpf: '52998224725', responsavel_parentesco: 'Mãe', responsavel_telefone: '71988887777',
}

describe('1: o documento da menor usa o CPF do responsável', () => {
  it('a menor sem CPF, com o responsável: o CPF dele', () => {
    const v = valoresDoDocumento({ ...base, cliente: menor })
    expect(v['cliente.cpf']).toBe('529.982.247-25')
    expect(v['cliente.documento']).toBe('CPF 529.982.247-25')
  })
  it('a menor com CPF próprio e o responsável: ainda o do responsável', () => {
    const v = valoresDoDocumento({ ...base, cliente: { ...menor, document: '11144477735' } })
    expect(v['cliente.cpf']).toBe('529.982.247-25')
  })
  it('a menor sem responsável e a adulta: o documento dela', () => {
    const semResp = { ...menor, document: '11144477735', responsavel_nome: null, responsavel_cpf: null }
    expect(valoresDoDocumento({ ...base, cliente: semResp })['cliente.cpf']).toBe('111.444.777-35')
    const adulta = { ...menor, birth_date: '1990-03-14', document: '11144477735' }
    expect(valoresDoDocumento({ ...base, cliente: adulta })['cliente.cpf']).toBe('111.444.777-35')
  })
  it('o aviso "sai sem o documento da cliente" do checkout conta o CPF do responsável', () => {
    const plano = fonte('lib/documentos/plano.ts')
    const corpo = plano.slice(plano.indexOf('export async function contratoSemDocumentoDaCliente('))
    expect(corpo.slice(0, 900)).toContain('documentoDaCliente(')
    expect(fonte('lib/checkout/plano-para-checkout.ts')).toMatch(/clients\(name, document, documento_numero, documento_tipo, birth_date, responsavel_nome, responsavel_cpf, phone\)/)
  })
})

describe('2: "Falta no cadastro" diz cada campo uma vez', () => {
  const cpf = rotuloDoQueFalta('cliente.cpf')
  const doc = rotuloDoQueFalta('cliente.documento')
  it('o CPF e o "Documento, com o tipo" são o mesmo campo', () => {
    expect(oQueFalta([cpf, doc])).toEqual(['CPF'])
    expect(oQueFalta([doc, rotuloDoQueFalta('cliente.endereco'), cpf])).toEqual(['CPF', 'Endereço (rua, número e bairro)'])
    expect(oQueFalta([doc])).toEqual(['Documento, com o tipo (CPF, passaporte ou RNE)'])
  })
  it('na lista com o grupo (a tela de assinar, o "fora do link"), também', () => {
    expect(semODocumentoRepetido([cpf, doc])).toEqual([cpf])
    expect(semODocumentoRepetido([doc])).toEqual([doc])
    expect(fonte('components/shared/tela-de-assinatura.tsx')).toMatch(/const doDoCadastro = semODocumentoRepetido\(/)
    expect(fonte('lib/documentos/momento.ts')).toMatch(/semODocumentoRepetido\(\(d\.missing_fields \?\? \[\]\)\.map\(rotuloDoQueFalta\)\)/)
  })
})

describe('3: no app, a cliente completa a data de nascimento que falta para o documento', () => {
  it('o documento que pede o nascimento oferece o campo', async () => {
    const { pedeONascimentoNoApp } = await import('@/lib/clientes/nascimento-no-app')
    const nasc = rotuloDoQueFalta('cliente.nascimento')
    expect(pedeONascimentoNoApp({ status: 'INCOMPLETO', faltando: [nasc] })).toBe(true)
    expect(pedeONascimentoNoApp({ status: 'INCOMPLETO', faltando: [rotuloDoQueFalta('cliente.cpf')] })).toBe(false)
    expect(pedeONascimentoNoApp({ status: 'PENDENTE', faltando: [] })).toBe(false)
  })
  it('a data digitada: válida, não no futuro', async () => {
    const { nascimentoDigitado } = await import('@/lib/clientes/nascimento-no-app')
    expect(nascimentoDigitado('2010-03-14', hoje)).toEqual({ data: '2010-03-14' })
    expect(nascimentoDigitado('2027-01-01', hoje)).toHaveProperty('error')
    expect(nascimentoDigitado('2010-02-30', hoje)).toHaveProperty('error')
    expect(nascimentoDigitado('', hoje)).toHaveProperty('error')
    expect(nascimentoDigitado('1850-01-01', hoje)).toHaveProperty('error')
  })
  it('a action grava só a data que falta, para o documento que a pede, pelo núcleo da ficha', () => {
    const a = fonte('actions/documentos-portal.ts')
    const corpo = a.slice(a.indexOf('export async function completarMeuNascimento('))
    expect(corpo).toContain('assertClient(ctx)')
    expect(corpo).toMatch(/\.contains\('missing_fields', \['cliente\.nascimento'\]\)/)
    expect(corpo).toContain('atualizarClienteCore(')
  })
  it('a página do documento no app e a lista mostram o campo', () => {
    expect(fonte('app/[slug]/cliente/documentos/[id]/page.tsx')).toContain('pedeONascimentoNoApp(')
    expect(fonte('components/shared/tela-de-assinatura.tsx')).toContain('<CompletarNascimentoNoApp')
    expect(fonte('app/[slug]/cliente/documentos/page.tsx')).toContain('pedeONascimentoNoApp(')
  })
})

describe('4: o cartão do Início do app conta o documento com "faltam dados"', () => {
  it('os status do que espera a assinatura incluem o INCOMPLETO', async () => {
    const { STATUS_PARA_ASSINAR_NO_APP } = await import('@/lib/documentos/para-assinar-no-app')
    expect([...STATUS_PARA_ASSINAR_NO_APP]).toEqual(['A_GERAR', 'INCOMPLETO', 'PENDENTE'])
  })
  it('o Início e a tela Documentos contam pelos mesmos status', () => {
    const inicio = fonte('app/[slug]/cliente/home/page.tsx')
    expect(inicio).not.toMatch(/\.in\('status', \['A_GERAR', 'PENDENTE'\]\)/)
    expect(inicio.match(/STATUS_PARA_ASSINAR_NO_APP/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
    expect(fonte('app/[slug]/cliente/documentos/page.tsx')).toContain('STATUS_PARA_ASSINAR_NO_APP')
  })
})

describe('6: reabrir o Pagamento do plano mantém a forma do contrato ainda não assinado', () => {
  it('o checkout lê o combinado do contrato em aberto', () => {
    const plano = fonte('lib/documentos/plano.ts')
    const corpo = plano.slice(plano.indexOf('export async function contratoEmAbertoDoPlano('))
    expect(corpo).toMatch(/\.in\('status', \['A_GERAR', 'INCOMPLETO', 'PENDENTE'\]\)/)
    expect(corpo).toContain("eq('kind', 'CONTRATO_PLANO')")
    expect(fonte('lib/checkout/plano-para-checkout.ts')).toContain('contratoEmAbertoDoPlano(tenantId, planId)')
  })
  it('sem o passo guardado, a tela parte dele', () => {
    const w = fonte('components/branch/checkout-wizard.tsx')
    expect(w).toMatch(/\} else if \(plan\.contratoEmAberto\) \{\s*(\/\/[^\n]*\n\s*)*aplicarOPagamentoAssinado\(plan\.contratoEmAberto\.pagamento\)/)
  })
})

describe('7: o motivo da dispensa só a quem vê os documentos', () => {
  const dispensado = { id: 'd1', status: 'DISPENSADO', motivo: 'Assinou no papel' }
  const ctx = (clients: 'NONE' | 'VIEW') => ({
    isClient: false, isNetworkAdmin: false, plano: null,
    permissions: { clients, agenda: 'VIEW' }, scopes: {},
  }) as never
  it('quem vê a cliente recebe o motivo; quem só vê a agenda, não', async () => {
    const { semOMotivoSeNaoVe, veOsDocumentos } = await import('@/lib/documentos/acesso')
    expect(veOsDocumentos(ctx('VIEW'))).toBe(true)
    expect(semOMotivoSeNaoVe(ctx('VIEW'), [dispensado])[0]!.motivo).toBe('Assinou no papel')
    expect(veOsDocumentos(ctx('NONE'))).toBe(false)
    expect(semOMotivoSeNaoVe(ctx('NONE'), [dispensado])[0]!.motivo).toBeNull()
  })
  it('a janela, a tela do atendimento e a tela de assinar passam pela mesma régua', () => {
    expect(fonte('actions/documentos-da-janela.ts')).toMatch(/const docs = semOMotivoSeNaoVe\(ctx, await documentosDoAgendamento\(/)
    expect(fonte('app/_shared/sessao-de-atendimento.tsx')).toMatch(/semOMotivoSeNaoVe\(ctx, await documentosDoAgendamento\(/)
    expect(fonte('app/_shared/assinatura-de-documento.tsx')).toMatch(/motivo:\s+veOsDocumentos\(ctx\) \? doc\.resumo\.motivo : null/)
  })
})
