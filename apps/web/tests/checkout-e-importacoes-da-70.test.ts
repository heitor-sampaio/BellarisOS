import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ler = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

/**
 * A 70ª simulação.
 *
 * D1 (documentos:DD-02, "Completar o cadastro" só a quem tem os Clientes em
 * Gerenciar; quem não edita lê quem completa): no "Receber o plano", o passo
 * Documentação mostrava o link a quem só tem o PDV, e o link abria "Você não
 * tem acesso a esta área". O aviso do passo Pagamento já respeitava a permissão.
 *
 * A1 (indicadores:FU-04, a hora diz o relógio em toda tela): a lista
 * "Importações anteriores" mostrava a hora de Boa Vista sem dizer "Horário de
 * Boa Vista".
 */
describe('70ª: o "Completar o cadastro" da Documentação e o relógio das Importações anteriores', () => {
  it('D1: na Documentação, o link só a quem completa; a quem não pode, quem completa', () => {
    const fonte = ler('components/branch/checkout-wizard.tsx')
    const trecho = fonte.slice(fonte.indexOf('Falta no cadastro:'), fonte.indexOf('Falta no cadastro:') + 700)
    expect(trecho).toMatch(/podeCompletarCadastro\s*\?/)
    expect(trecho).toContain('textoDeQuemCompletaOCadastro(quemCompletaOCadastro)')
    // Todo link "Completar o cadastro" do checkout passa pela permissão.
    const links = fonte.split('>Completar o cadastro</Link>').length - 1
    const condicionados = (fonte.match(/podeCompletarCadastro \? \(\s*<Link[^>]*>Completar o cadastro<\/Link>/g) ?? []).length
    expect(condicionados).toBe(links)
  })

  it('A1: as Importações anteriores dizem o relógio quando não é o de Brasília', () => {
    const fonte = ler('components/branch/importador-de-contatos.tsx')
    const lista = fonte.slice(fonte.indexOf('function ImportacoesAnteriores'), fonte.indexOf('function ImportacoesAnteriores') + 1500)
    expect(lista).toMatch(/<NotaDoFuso\b/)
    expect(fonte).toMatch(/import \{[^}]*NotaDoFuso[^}]*\} from '@\/components\/shared\/fuso'/)
  })
})
