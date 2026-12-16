import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { avisoDasVazias } from '@/lib/documentos/variaveis'

/**
 * Conferência 2, Documentos (16/12): o que as regras dizem e o sistema não fazia.
 */

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8').replace(/\r\n/g, '\n')
const migrations = path.join(raiz, '..', '..', 'supabase', 'migrations')

function ultimaDefinicao(nome: string): string {
  const re = new RegExp(String.raw`function\s+public\.${nome}\s*\(`, 'i')
  const arquivo = readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()
    .filter(f => re.test(readFileSync(path.join(migrations, f), 'utf8'))).pop()!
  const texto = readFileSync(path.join(migrations, arquivo), 'utf8')
  return texto.slice(texto.search(re))
}

describe('DT-01: "aberto em" é do link que está valendo', () => {
  it('a abertura de antes do último link gerado não conta', () => {
    const corpo = ultimaDefinicao('documentos_emitidos')
    expect(corpo).toMatch(/e\.kind in \('VISUALIZADO', 'IDENTIDADE_OK'\)\s+and not exists \(\s*select 1 from public\.issued_document_events g\s+where g\.issued_document_id = d\.id and g\.kind = 'LINK_GERADO' and g\.created_at > e\.created_at\s*\)/)
  })
})

describe('DV-08: o aviso das variáveis vazias fala do documento que é', () => {
  it('no termo do plano diz "documento"; no contrato, "contrato"', () => {
    expect(avisoDasVazias(['profissional.registro'], 'plano', 'TERMO')).toContain('Confira se o texto do documento fica certo sem ela')
    expect(avisoDasVazias(['profissional.registro'], 'plano', 'DOCUMENTO')).toContain('texto do documento')
    expect(avisoDasVazias(['pagamento.entrada'], 'plano', 'CONTRATO_PLANO')).toContain('texto do contrato')
    expect(avisoDasVazias(['pagamento.entrada'])).toContain('texto do contrato')
  })
  it('a frase da forma de pagamento só sai no contrato (o termo não cita pagamento)', () => {
    expect(avisoDasVazias(['profissional.registro'], 'plano', 'TERMO')).not.toContain('forma de pagamento')
  })
  it('a documentação do plano passa o tipo do documento', () => {
    expect(fonte('components/branch/checkout-wizard.tsx')).toContain("avisoDasVazias(d.vazias, 'plano', d.tipo)")
  })
})

describe('DE-07: fechar ou trocar de página também é sair do editor do plano', () => {
  it('as duas telas do editor avisam o servidor ao deixar a página', () => {
    for (const f of ['components/branch/planejamento-tratamento.tsx', 'components/branch/appointment-session.tsx']) {
      expect(fonte(f), f).toMatch(/useEncerrarAoDeixarAPagina\(/)
    }
    expect(fonte('lib/plano-de-tratamento/encerrar-ao-deixar-a-pagina.ts')).toMatch(/addEventListener\('pagehide'/)
  })
  it('a rota confere a origem e usa a trava de quem monta', () => {
    const r = fonte('app/api/planos/encerrar-edicao/route.ts')
    expect(r).toMatch(/origemConfere\(/)
    expect(r).toMatch(/encerrarEdicaoDoPlano\(/)
  })
})

describe('DQ-08: na sessão de suporte nada vai à cliente, e o suporte não colhe, não registra papel nem dispensa', () => {
  const acoes = fonte('actions/documentos.ts')
  const corpo = (nome: string) => {
    const i = acoes.indexOf(`export async function ${nome}(`)
    expect(i, nome).toBeGreaterThan(-1)
    const fim = acoes.indexOf('\nexport async function ', i + 10)
    return acoes.slice(i, fim < 0 ? undefined : fim)
  }
  it.each([
    'assinarNaTela', 'assinarJuntosNaTela', 'marcarAssinadoEmPapel', 'pedirAssinaturaNoPortal',
    'gerarLinkDeAssinatura', 'enviarLinkPelaConversa', 'dispensarDocumento',
  ])('%s passa por bloqueioDoSuporte e devolve a recusa', nome => {
    expect(corpo(nome)).toMatch(/const travado = bloqueioDoSuporte\(ctx, '[^']+'\)\s+if \(travado\) return \{ error: travado \}/)
  })
})
