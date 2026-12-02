import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * FU-04 (Indicadores: "Quando a unidade não está no horário de Brasília, a tela diz
 * qual é o relógio"; "Vale em toda tela que mostra hora") e FU-02 ("as datas dos
 * documentos"). Na 58ª simulação, em Cuiabá e em Manaus, quatro telas mostravam a hora
 * sem o relógio: Documentos (a tela e a janela do documento), "Acessos ao prontuário",
 * "O que já aconteceu" das Automações e o Histórico do app da cliente. O mesmo rótulo
 * curto das outras telas (`NotaDoFuso`, que cala em Brasília), sem nota que explique.
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')

describe('as telas com hora dizem o relógio', () => {
  it('Documentos: no subtítulo da tela', () => {
    const f = fonte('components', 'shared', 'painel-de-documentos.tsx')
    const tela = f.slice(f.indexOf('export function PainelDeDocumentos'))
    expect(tela).toMatch(/Documentos emitidos · \{p\.periodo\.rotulo\}<NotaDoFuso prefixo=" · " \/>/)
  })
  it('Documentos: na janela do documento, junto da linha do atendimento', () => {
    const f = fonte('components', 'shared', 'painel-de-documentos.tsx')
    const janela = f.slice(f.indexOf('function JanelaDoDocumento'), f.indexOf('export function PainelDeDocumentos'))
    expect(janela).toMatch(/atendimento em \$\{diaEHora\(l\.agendamentoEm\)\}` : ''\}<NotaDoFuso prefixo=" · " \/>/)
  })
  it('a lista "Acessos ao prontuário"', () => {
    expect(fonte('components', 'branch', 'acessos-ao-prontuario.tsx')).toMatch(/<NotaDoFuso \/>/)
  })
  it('"O que já aconteceu" das Automações, no cabeçalho dos eventos', () => {
    const f = fonte('components', 'admin', 'settings-eventos.tsx')
    const cabecalho = f.slice(f.indexOf('Eventos do sistema'), f.indexOf('{falha &&'))
    expect(cabecalho).toMatch(/<NotaDoFuso \/>/)
  })
  it('o Histórico do app: cada atendimento com o relógio da unidade dele', () => {
    const f = fonte('app', '[slug]', 'cliente', 'historico', 'page.tsx')
    expect(f).toMatch(/relogioForaDeBrasilia\(fusoDoAtendimento\)/)
  })
})
