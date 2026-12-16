import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Conferência 2, etapa 5.
 * - LG-11: "a cópia de cada PDF assinado vai junto". Ela era gravada no
 *   armazenamento e ninguém a entregava: o PDF e o JSON do pacote não diziam
 *   onde baixar. Vai com o link, como as fotos (LG-12), com a validade do pacote.
 * - IM-20: o "Cliente desde" do JSON era sempre a data do cadastro; o do PDF já
 *   era o da planilha importada. Uma conta só.
 */
const fonte = readFileSync(join(__dirname, '..', 'lib/lgpd/export.ts'), 'utf8')

describe('os PDFs assinados do pacote', () => {
  const termos = [
    { title: 'Termo', verification_code: 'ABC', signed_pdf_path: 'r/termo.pdf' },
    { title: 'Pendente', verification_code: null, signed_pdf_path: null },
  ]
  function armazenamento(falha?: string) {
    const gravados: string[] = []
    const admin = { storage: { from: (balde: string) => ({
      download: async () => falha === 'ler' ? { data: null, error: { message: 'x' } } : { data: new Blob(['pdf']), error: null },
      upload: async (caminho: string) => { gravados.push(`${balde}:${caminho}`); return { error: null } },
      createSignedUrl: async (caminho: string, validade: number) => ({ data: { signedUrl: `https://arq/${caminho}?v=${validade}` }, error: null }),
    }) } }
    return { admin, gravados }
  }
  it('copia cada um e devolve o link com a validade do pacote; o sem PDF não entra', async () => {
    const { copiarPdfsAssinados } = await import('@/lib/lgpd/pdfs-assinados')
    const { admin, gravados } = armazenamento()
    const links = await copiarPdfsAssinados(admin as never, termos, 'r/c/p', 60)
    expect([...links]).toEqual([['r/termo.pdf', 'https://arq/r/c/p/documentos/ABC.pdf?v=60']])
    expect(gravados).toHaveLength(1)
  })
  it('falhou a cópia, falha o pedido', async () => {
    const { copiarPdfsAssinados } = await import('@/lib/lgpd/pdfs-assinados')
    await expect(copiarPdfsAssinados(armazenamento('ler').admin as never, termos, 'r/c/p', 60)).rejects.toThrow(/PDF assinado "Termo"/)
  })
  it('o JSON e o PDF levam o link', () => {
    expect(fonte).toMatch(/pdfAssinado:\s+linkDoPdfAssinado\(t\)/)
    expect(fonte).toMatch(/PDF assinado: \$\{linkDoPdfAssinado\(t\)\}/)
  })
})

it('o "Cliente desde" do JSON é o mesmo do PDF, com o cadastro no sistema à parte', () => {
  expect(fonte).toMatch(/clienteDesde:\s+diaDeClienteDesde\(\{ clienteDesde: client\.cliente_desde, createdAt: client\.created_at \}, fuso\)/)
  expect(fonte).toMatch(/cadastroNoSistema:\s+client\.created_at/)
})
