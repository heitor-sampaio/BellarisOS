import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ResumoDeDocumento } from '@/lib/documentos/leitura'

/**
 * Os documentos na janela do agendamento e na ficha (46ª simulação, Time E):
 * - D3 (documentos:DD-02): a janela dizia "Faltam dados: CPF" a quem não
 *   completa o cadastro (Clientes em Ver), sem dizer quem completa; na ficha a
 *   frase ficava escondida numa dica;
 * - D5 (documentos:DQ-07, princípio 3): o agendamento concluído sumia com os
 *   documentos da janela — o termo que só avisa, ainda por assinar, não
 *   aparecia mais;
 * - A4 (documentos:DE-15, "a tela mostra o motivo"): o dispensado dizia só
 *   "Dispensado";
 * - A5 (princípio 3): o contrato CANCELADO seguia dizendo "Falta definir o
 *   pagamento do contrato.";
 * - A6 (princípio 3): gerar o link num documento (o 2º link cancela o 1º) não
 *   relia a janela, e o documento ao lado seguia "Já há um link valendo" do
 *   link velho;
 * - A6b (documentos:DG-01, "o pagamento troca até a assinatura"; DQ-06): na
 *   janela, o "Definir pagamento" sumia depois de definido — o "Trocar
 *   pagamento" só existia na ficha.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/unidade/clients/c1' }))
vi.mock('@/actions/documentos', () => ({}))
vi.mock('@/components/shared/definir-pagamento', () => ({ DefinirPagamento: () => createElement('div', { 'data-definir-pagamento': '' }) }))

const raiz = join(__dirname, '..')
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), 'utf8').replace(/\r/g, '')

const termo: ResumoDeDocumento = {
  id: 'd1', titulo: 'Termo do peeling', tipo: 'TERMO', origem: 'EDITOR', status: 'INCOMPLETO', exigencia: 'BLOQUEIA',
  momento: 'AGENDAMENTO', faltando: ['Cliente · CPF'], agendamentoId: 'a1', agendamentoEm: '2026-11-30T13:00:00Z',
  procedimento: 'Peeling', criadoEm: '2026-11-29T13:00:00Z', assinadoEm: null, canal: null, codigo: null, motivo: null,
  linkAte: null, pedidoNoPortalEm: null, pedePagamento: false, pagamento: null, valorDoAtendimento: 300, vazias: [],
}
const contrato: ResumoDeDocumento = {
  ...termo, id: 'd2', titulo: 'Contrato do peeling', tipo: 'CONTRATO', status: 'PENDENTE', faltando: [], pedePagamento: true,
  pagamento: { rotulo: 'À vista, no Pix', valor: { forma: 'AVISTA', metodo: 'PIX' }, desconto: 0 },
}

describe('D3: quem não completa o cadastro lê quem completa (DD-02)', () => {
  it('na janela: falta dado do cadastro e a pessoa não edita os Clientes', async () => {
    const { documentoNaJanela } = await import('@/lib/documentos/na-janela')
    const d = documentoNaJanela(termo, { colhe: true, completa: false, clienteId: 'c1' })
    expect(d.podeCompletar).toBe(false)
    expect(d.quemCompleta).toBe('Quem tem os Clientes em Gerenciar completa o cadastro.')
  })

  it('quem edita os Clientes tem o "Completar o cadastro", não a frase; só o pagamento faltando, nenhum dos dois', async () => {
    const { documentoNaJanela } = await import('@/lib/documentos/na-janela')
    expect(documentoNaJanela(termo, { colhe: true, completa: true, clienteId: 'c1' }).quemCompleta).toBeNull()
    const soOPagamento = { ...contrato, status: 'INCOMPLETO' as const, faltando: ['Pagamento · Forma de pagamento'], pagamento: null }
    expect(documentoNaJanela(soOPagamento, { colhe: true, completa: false, clienteId: 'c1' }).quemCompleta).toBeNull()
  })

  it('a action põe os nomes de quem completa, e a janela mostra a frase à vista', () => {
    const acao = ler('actions/documentos-da-janela.ts')
    expect(acao).toMatch(/quemCompletaOCadastro\(ctx\.tenantId!, ap\.branch_id\)/)
    expect(acao).toContain('textoDeQuemCompletaOCadastro(')
    const tela = ler('components/branch/documentos-da-janela.tsx')
    expect(tela).toMatch(/d\.quemCompleta && [\s\S]{0,200}data-quem-completa/)
  })

  it('na ficha a frase fica à vista, não numa dica', () => {
    const ficha = ler('components/branch/client-profile.tsx')
    expect(ficha).not.toContain('<Dica rotulo="Quem completa o cadastro">')
    expect(ficha).toMatch(/<span data-quem-completa[^>]*>\{textoDeQuemCompletaOCadastro\(quemCompleta\)\}<\/span>/)
  })
})

describe('D5: o agendamento concluído continua mostrando os documentos (DQ-07)', () => {
  it('a janela desenha os documentos também no concluído (não no cancelado nem na falta)', () => {
    const janela = ler('components/branch/appointment-sheet.tsx')
    expect(janela).not.toMatch(/\{isActive && <DocumentosDaJanela/)
    expect(janela).toMatch(/\{\(isActive \|\| appointment\.status === 'COMPLETED'\) && <DocumentosDaJanela [^>]*concluido=\{appointment\.status === 'COMPLETED'\}/)
  })

  it('no concluído, o documento em aberto não diz "bloqueia o início"', () => {
    const tela = ler('components/branch/documentos-da-janela.tsx')
    expect(tela).toMatch(/!d\.assinado && d\.bloqueia && !concluido \? ' · bloqueia o início'/)
  })
})

describe('A4: o dispensado diz o motivo (DE-15)', () => {
  it('"Dispensado — <motivo>"; sem motivo, só "Dispensado"', async () => {
    const { documentoNaJanela } = await import('@/lib/documentos/na-janela')
    const quem = { colhe: true, completa: true, clienteId: 'c1' }
    expect(documentoNaJanela({ ...termo, status: 'DISPENSADO', faltando: [], motivo: 'Assinou no papel' }, quem).situacao)
      .toBe('Dispensado — Assinou no papel')
    expect(documentoNaJanela({ ...termo, status: 'DISPENSADO', faltando: [], motivo: null }, quem).situacao).toBe('Dispensado')
  })
})

describe('A5: o contrato cancelado não diz que falta o pagamento', () => {
  const item = {
    id: 'd2', titulo: 'Contrato do peeling', tipo: 'CONTRATO' as const, status: 'CANCELADO' as const, exigencia: 'AVISA' as const,
    faltando: [], agendamentoEm: null, procedimento: 'Peeling', criadoEm: '2026-11-29T13:00:00Z', assinadoEm: null, canal: null,
    codigo: null, motivo: 'Agendamento cancelado', pedePagamento: true, pagamento: null, valorDoAtendimento: 300,
  }

  it('cancelado (e substituído): nada de "Falta definir o pagamento"', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    for (const status of ['CANCELADO', 'SUBSTITUIDO', 'DISPENSADO'] as const) {
      const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens: [{ ...item, status }], slug: 'unidade' }))
      expect(html, status).not.toContain('Falta definir o pagamento do contrato.')
      expect(html, status).not.toContain('Definir pagamento')
    }
  })

  it('controle: em aberto, segue dizendo e oferecendo', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens: [{ ...item, status: 'INCOMPLETO' }], slug: 'unidade' }))
    expect(html).toContain('Falta definir o pagamento do contrato.')
    expect(html).toContain('Definir pagamento')
  })
})

describe('A6: gerar o link relê a janela', () => {
  it('o "Enviar link de assinatura" avisa quem o usa, e a janela relê os documentos', () => {
    const enviar = ler('components/shared/enviar-link-de-assinatura.tsx')
    expect(enviar).toMatch(/aoGerar\?: \(\) => void/)
    expect(enviar).toMatch(/setLink\(r\.link\)\s*\n\s*aoGerar\?\.\(\)/)
    const tela = ler('components/branch/documentos-da-janela.tsx')
    expect(tela).toMatch(/<EnviarLinkDeAssinatura [^>]*aoGerar=\{recarregar\}/)
  })
})

describe('A6b: na janela, o pagamento definido se troca até a assinatura (DG-01)', () => {
  it('o contrato em aberto com o pagamento combinado: "Trocar pagamento", a quem colhe', async () => {
    const { documentoNaJanela } = await import('@/lib/documentos/na-janela')
    const quem = { colhe: true, completa: true, clienteId: 'c1' }
    const d = documentoNaJanela(contrato, quem)
    expect(d.podeTrocarPagamento).toBe(true)
    expect(d.podeDefinirPagamento).toBe(false)
    expect(d.pagamento?.rotulo).toBe('À vista, no Pix')
    expect(documentoNaJanela({ ...contrato, status: 'ASSINADO' }, quem).podeTrocarPagamento).toBe(false)
    expect(documentoNaJanela(contrato, { ...quem, colhe: false }).podeTrocarPagamento).toBe(false)
    expect(documentoNaJanela({ ...contrato, pagamento: null }, quem).podeTrocarPagamento).toBe(false)
  })

  it('a janela mostra o combinado e abre o mesmo formulário', () => {
    const tela = ler('components/branch/documentos-da-janela.tsx')
    expect(tela).toMatch(/d\.podeTrocarPagamento && pagando !== d\.id[\s\S]{0,600}Trocar pagamento/)
    expect(tela).toMatch(/\(d\.podeDefinirPagamento \|\| d\.podeTrocarPagamento\) && pagando === d\.id/)
  })
})
