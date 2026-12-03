import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * D2 da 66ª simulação (documentos:DD-02). Onde um documento está em "faltam
 * dados", "Completar o cadastro" (que leva à aba Dados) aparece a quem tem os
 * Clientes em Gerenciar; quem não edita lê "Quem tem os Clientes em Gerenciar
 * completa o cadastro (…)". A janela do agendamento já cumpria; a ficha (aba
 * Documentos) não dava o caminho a ninguém, e a tela Documentos não dizia a
 * quem só lê quem completa.
 */
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/cagaita/clients/c1',
  useSearchParams: () => new URLSearchParams(''),
}))
vi.mock('sonner', () => ({ toast: { success: () => {}, warning: () => {}, error: () => {} } }))
vi.mock('@/actions/documentos', () => ({
  dispensarDocumento: async () => ({}), montarDocumentoDeNovo: async () => ({}), pedirAssinaturaNoPortal: async () => ({}),
  gerarLinkDeAssinatura: async () => ({}), revogarLinkDeAssinatura: async () => ({}), enviarLinkPelaConversa: async () => ({}),
  substituirPelaVersaoNova: async () => ({}), trilhaDoDocumento: async () => null, definirPagamentoDoContrato: async () => ({}),
}))

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const QUEM = 'Quem tem os Clientes em Gerenciar completa o cadastro (Ana Buriti).'

const termo = (faltando: string[]) => ({
  id: 'd1', titulo: 'Termo de consentimento', tipo: 'TERMO' as const, status: 'INCOMPLETO' as const, exigencia: 'BLOQUEIA' as const,
  faltando, agendamentoEm: null, procedimento: 'Peeling', criadoEm: '2026-12-01T13:00:00Z', assinadoEm: null,
  canal: null, codigo: null, motivo: null,
})

describe('D2 da 66ª: a ficha (aba Documentos) dá o caminho do "faltam dados"', () => {
  it('quem tem os Clientes em Gerenciar tem "Completar o cadastro", para a aba Dados', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    const { comOCaminhoDoCadastro } = await import('@/lib/documentos/caminho-do-cadastro')
    const itens = comOCaminhoDoCadastro([termo(['Cliente · CPF'])], { clienteId: 'c1', podeCompletar: true, quemCompleta: null })
    const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens, slug: 'cagaita' }))
    expect(html).toContain('Falta no cadastro: CPF.')
    expect(html).toMatch(/<a[^>]*href="\/cagaita\/clients\/c1\?aba=dados"[^>]*data-completar-cadastro|<a[^>]*data-completar-cadastro[^>]*href="\/cagaita\/clients\/c1\?aba=dados"/)
    expect(html).toContain('Completar o cadastro')
    expect(html).not.toContain('data-quem-completa')
  })

  it('quem não edita lê quem completa, sem o link', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    const { comOCaminhoDoCadastro } = await import('@/lib/documentos/caminho-do-cadastro')
    const itens = comOCaminhoDoCadastro([termo(['Cliente · CPF'])], { clienteId: 'c1', podeCompletar: false, quemCompleta: QUEM })
    const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens, slug: 'cagaita' }))
    expect(html).toContain('data-quem-completa')
    expect(html).toContain(QUEM)
    expect(html).not.toContain('data-completar-cadastro')
  })

  it('controle: só o pagamento do contrato faltando não é cadastro (nem link, nem quem completa)', async () => {
    const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')
    const { comOCaminhoDoCadastro } = await import('@/lib/documentos/caminho-do-cadastro')
    const itens = comOCaminhoDoCadastro([termo(['Pagamento · forma'])], { clienteId: 'c1', podeCompletar: false, quemCompleta: QUEM })
    const html = renderToStaticMarkup(createElement(TermosDoCliente, { itens, slug: 'cagaita' }))
    expect(html).not.toContain('data-completar-cadastro')
    expect(html).not.toContain('data-quem-completa')
  })

  it('as duas fichas (unidade e rede) levam o caminho aos itens, pela permissão de Clientes em Gerenciar', () => {
    for (const p of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const f = fonte(p)
      expect(f, p).toMatch(/itens: comOCaminhoDoCadastro\(termosItens, \{[^}]*podeCompletar: can\(ctx, 'clients', 'MANAGE'\)/)
    }
  })
})

describe('D2 da 66ª: a tela Documentos diz a quem só lê quem completa', () => {
  const linha = (podeCompletar: boolean, quemCompleta: string | null) => ({
    id: 'd1', titulo: 'Termo de consentimento', tipo: 'TERMO' as const, status: 'INCOMPLETO', situacao: 'FALTAM_DADOS' as const,
    exigencia: 'BLOQUEIA' as const, faltando: ['CPF'], clienteId: 'c1', cliente: 'Bia Pequi', branchId: 'b1', procedimento: 'Peeling',
    agendamentoEm: null, planoId: null, criadoEm: '2026-12-01T13:00:00Z', assinadoEm: null, canal: null, envio: null, enviadoEm: null,
    abertoEm: null, linkAte: null, motivo: null, codigo: null, unidade: 'Cagaita', slug: 'cagaita', podeCompletar, quemCompleta,
  })
  const props = (l: ReturnType<typeof linha>) => ({
    escopo: 'Rede', periodo: { chave: 'month', rotulo: 'Este mês' }, unidades: null, unidadeEscolhida: null,
    filtros: { situacao: null, tipo: null, busca: null }, pagina: 1, paginas: 1, total: 1,
    resumo: { total: 1, abertos: 1, faltamDados: 1, aEnviar: 0, enviados: 0, assinados: 0, dispensados: 0, cancelados: 0 },
    linhas: [l], comUnidade: false,
  })

  it('quem não tem os Clientes em Gerenciar lê "Quem tem os Clientes em Gerenciar completa o cadastro (…)"', async () => {
    const { PainelDeDocumentos } = await import('@/components/shared/painel-de-documentos')
    const html = renderToStaticMarkup(createElement(PainelDeDocumentos, props(linha(false, QUEM)) as Parameters<typeof PainelDeDocumentos>[0]))
    expect(html).toContain('Falta: CPF')
    expect(html).toContain('data-quem-completa')
    expect(html).toContain(QUEM)
    expect(html).not.toContain('data-completar-cadastro')
  })

  it('controle: quem tem os Clientes em Gerenciar tem o link, sem a frase', async () => {
    const { PainelDeDocumentos } = await import('@/components/shared/painel-de-documentos')
    const html = renderToStaticMarkup(createElement(PainelDeDocumentos, props(linha(true, null)) as Parameters<typeof PainelDeDocumentos>[0]))
    expect(html).toContain('data-completar-cadastro')
    expect(html).not.toContain('data-quem-completa')
  })

  it('o servidor da tela diz quem completa a quem não tem os Clientes em Gerenciar', () => {
    const f = fonte('app/_shared/documentos-emitidos.tsx')
    expect(f).toMatch(/quemCompletaOCadastro\(/)
    expect(f).toMatch(/quemCompleta:/)
  })
})
