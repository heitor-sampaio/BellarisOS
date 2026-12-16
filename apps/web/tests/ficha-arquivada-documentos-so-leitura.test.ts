import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fichaArquivadaSoParaLer } from '@/lib/clientes/ficha-arquivada'

/**
 * LG-15 (Conferência 2, etapa 5): a ficha arquivada abre só para leitura,
 * também na aba Documentos. Ela seguia oferecendo "Colher assinatura", "Pedir
 * no portal" e "Enviar link" no termo pendente.
 */
vi.mock('next/navigation', () => ({ usePathname: () => '/u/clients/c', useRouter: () => ({ refresh: () => {} }) }))
const { TermosDoCliente } = await import('@/components/shared/termos-do-cliente')

const item = (o: Record<string, unknown>) => ({
  id: 'd', titulo: 'Termo de botox', tipo: 'TERMO', status: 'PENDENTE', exigencia: 'BLOQUEIA', faltando: [], agendamentoEm: null,
  procedimento: null, criadoEm: '2026-12-01T12:00:00Z', assinadoEm: null, canal: null, codigo: null, motivo: null, ...o,
})
const ITENS = [
  item({ linkAte: '2026-12-30T12:00:00Z', pedePagamento: true, versaoNova: 2 }),
  item({ id: 'e', titulo: 'Contrato', status: 'INCOMPLETO', faltando: ['Cliente · CPF'], cadastro: { clienteId: 'c', podeCompletar: true, quemCompleta: null } }),
  item({ id: 'f', titulo: 'Termo assinado', status: 'ASSINADO', assinadoEm: '2026-12-02T12:00:00Z', canal: 'CLINICA' }),
]
const html = (isActive: boolean) => {
  const p = fichaArquivadaSoParaLer({ client: { isActive }, termos: { itens: ITENS, podeDispensar: true, pelaConversa: true } } as never) as
    { termos: Record<string, unknown> }
  return renderToStaticMarkup(createElement(TermosDoCliente as never, { slug: 'u', temAcessoAoApp: true, ...p.termos }))
}
const GESTOS = ['Colher assinatura', 'Pedir no portal', 'Gerar outro link', 'Enviar pela conversa', 'Substituir pela versão', 'Dispensar',
  'Revogar link', 'Gerar de novo', 'Completar o cadastro', 'Definir pagamento']

describe('os documentos da ficha arquivada', () => {
  it('na ativa, os gestos estão lá (o controle)', () => {
    for (const g of GESTOS) expect(html(true), g).toContain(g)
  })
  it('na arquivada não há gesto nenhum, e o documento se lê', () => {
    const h = html(false)
    for (const g of GESTOS) expect(h, g).not.toContain(g)
    expect(h).toContain('Termo de botox')
    expect(h).toContain('>Ver<')
    expect(h).toContain('>PDF<')
  })
})
