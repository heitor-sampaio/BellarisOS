import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D3 da 69ª simulação (atendimento PC-07: "Sem modelo do tipo, o campo diz só
 * 'Nenhum termo cadastrado.'"; princípio 3). O "Termo de consentimento" do
 * Peeling dizia "Nenhum termo cadastrado." com o "Termo do peeling [sim]" na
 * rede. O valor gravado está certo (o SELECT de `document_templates`: `kind =
 * 'TERMO'`, ativo) e o filtro também (`opcoesDeModeloParaProcedimento`,
 * `kind = 'TERMO'`): a lista é a da hora em que a página abriu. O cadastro só
 * se relia quando a aba voltava a ficar visível, e só depois do link "Abrir
 * Configurações → Documentos" (A16 da 17ª): com o termo criado em outra janela,
 * ou por outro caminho que não o link, a volta não relia nada.
 *
 * Agora: a página que perdeu a vista ou o foco (ou que mandou criar) se relê
 * na volta: a aba visível de novo, a janela com o foco, ou o primeiro clique
 * nela.
 */
const FORM = readFileSync(join(__dirname, '../components/admin/procedure-form.tsx'), 'utf8')

describe('D3 da 69ª: o termo criado com o cadastro aberto entra na lista na volta', () => {
  it('a volta relê uma vez só, e só depois de sair', async () => {
    const { voltaQueReleia } = await import('@/lib/releitura-na-volta')
    const reler = vi.fn()
    const volta = voltaQueReleia(reler)
    volta.voltou()
    expect(reler, 'releu sem ter saído').not.toHaveBeenCalled()
    volta.saiu()
    volta.voltou()
    volta.voltou()
    expect(reler).toHaveBeenCalledTimes(1)
    volta.saiu()
    volta.voltou()
    expect(reler).toHaveBeenCalledTimes(2)
  })

  it('o cadastro do procedimento relê na volta pela aba, pelo foco da janela e pelo primeiro clique', () => {
    expect(FORM).toContain("addEventListener('visibilitychange'")
    expect(FORM).toContain("window.addEventListener('focus'")
    expect(FORM).toContain("window.addEventListener('blur'")
    expect(FORM).toContain("document.addEventListener('pointerdown'")
    expect(FORM).toMatch(/voltaQueReleia\(/)
  })

  it('a lista do termo é a dos modelos do tipo Termo (o filtro certo)', () => {
    const modelos = readFileSync(join(__dirname, '../lib/documentos/modelos.ts'), 'utf8')
    expect(modelos).toContain("termos:    opcoes.filter(o => o.tipo === 'TERMO')")
  })
})
