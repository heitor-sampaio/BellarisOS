import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O link de assinatura é do MOMENTO: vai com todos os documentos abertos do
 * plano, e o novo cancela o velho (`criarLink`, actions/documentos.ts). No
 * passo Documentação do checkout, gerar o link num documento deixava o outro
 * com a data do link velho — o mesmo atraso que a janela do agendamento tinha
 * (princípio 3). Gerou, o checkout relê os documentos com o mesmo pagamento.
 */
const ler = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8').replace(/\r/g, '')

describe('o checkout relê os documentos depois de gerar o link', () => {
  it('o botão do link avisa o checkout, que monta os documentos de novo', () => {
    const tela = ler('components/branch/checkout-wizard.tsx')
    expect(tela).toMatch(/<EnviarLinkDeAssinatura documentoId=\{d\.id\} jaEnviadoAte=\{d\.linkAte\} aoGerar=\{\(\) => irParaDocumentos\(\)\} \/>/)
  })
})
