import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { faltaAssinarNaJanela } from '@/lib/appointments/falta-assinar-na-janela'

/**
 * D12 (= A5) da 51ª simulação (CLAUDE.md §14: "Botão que a pessoa não pode usar: a tela esconde"): com o termo que
 * BLOQUEIA o início ainda por assinar, a janela da agenda mostrava "Iniciar atendimento" ativo — a recusa só vinha
 * depois do clique —, e a tela do atendimento tem o mesmo botão desligado, com "Falta assinar: …" à vista (A7 da 45ª).
 * A janela faz igual: os documentos que ela já lê desligam o "Iniciar atendimento" e o "Check-in e iniciar", e o
 * motivo fica ao lado. O "Check-in" sozinho segue: a chegada não espera a assinatura.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const doc = (titulo: string, bloqueia: boolean, assinado: boolean) => ({ titulo, bloqueia, assinado })

describe('D12 da 51ª: o Iniciar da janela desliga com o termo que bloqueia por assinar', () => {
  it('o motivo é o da tela do atendimento: só os que bloqueiam e faltam assinar', () => {
    expect(faltaAssinarNaJanela([doc('Termo de consentimento', true, false), doc('Contrato', true, true), doc('Ciência', false, false)]))
      .toBe('Falta assinar: Termo de consentimento')
    expect(faltaAssinarNaJanela([doc('Termo B', true, false), doc('Termo A', true, false)])).toBe('Falta assinar: Termo B, Termo A')
    expect(faltaAssinarNaJanela([doc('Contrato', true, true), doc('Ciência', false, false)])).toBeNull()
    expect(faltaAssinarNaJanela(null)).toBeNull()
  })

  it('a lista dos documentos da janela chega à janela', () => {
    const docs = fonte('components/branch/documentos-da-janela.tsx')
    expect(docs).toMatch(/aoLer\?: \(docs: DocumentoDaJanela\[\]\) => void/)
    expect(docs).toMatch(/if \(vivo\) \{ setDocs\(r\); aoLer\?\.\(r\) \}/)
    const janela = fonte('components/branch/appointment-sheet.tsx')
    expect(janela).toMatch(/<DocumentosDaJanela [^>]*concluido=\{appointment\.status === 'COMPLETED'\} aoLer=\{setDocumentosDaJanela\}/)
    expect(janela).toContain('const faltaAssinar = faltaAssinarNaJanela(documentosDaJanela)')
  })

  it('o "Check-in e iniciar" e o "Iniciar atendimento" desligam, com o motivo à vista; o "Check-in" não', () => {
    const janela = fonte('components/branch/appointment-sheet.tsx')
    expect(janela).toMatch(/disabled=\{loading \|\| !!faltaAssinar\} onClick=\{\(\) => chegarEComecar\(\)\}/)
    expect(janela).toMatch(/disabled=\{loading \|\| !!faltaAssinar\} onClick=\{\(\) => changeStatus\('IN_PROGRESS'\)\}/)
    expect(janela).toMatch(/<button disabled=\{loading\} onClick=\{\(\) => changeStatus\('ARRIVED'\)\}/)
    const motivo = janela.indexOf('data-motivo-do-iniciar')
    expect(motivo).toBeGreaterThan(-1)
    expect(motivo).toBeLessThan(janela.indexOf('<Play size={14} /> Check-in e iniciar'))
    expect(janela.slice(motivo, motivo + 300)).toContain('{faltaAssinar}')
  })
})
