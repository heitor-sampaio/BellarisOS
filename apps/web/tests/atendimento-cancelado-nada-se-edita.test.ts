import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fotoDoAtendimentoAbre, RECUSA_DA_FOTO_FORA_DO_ATENDIMENTO } from '@/lib/atendimento/registro-travado'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): no atendimento cancelado o
 * "Anexar foto" e três caixas de texto continuavam ativos, e o "Anexar foto"
 * funcionava antes de iniciar. No cancelado nada se edita; antes de iniciar, o
 * "Anexar foto" não aparece, e a action recusa também.
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('a foto do atendimento: só depois de iniciado, e nunca no cancelado', () => {
  it('abre no iniciado e no concluído', () => {
    expect(fotoDoAtendimentoAbre('IN_PROGRESS')).toBe(true)
    expect(fotoDoAtendimentoAbre('COMPLETED')).toBe(true)
  })

  it('não abre antes de iniciar, no cancelado nem na falta', () => {
    for (const s of ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'CANCELLED', 'NO_SHOW']) expect(fotoDoAtendimentoAbre(s), s).toBe(false)
  })

  it('a tela do atendimento só oferece o "Anexar foto" quando ele abre', () => {
    const t = fonte('components/branch/appointment-session.tsx')
    expect(t).toMatch(/podeAnexar=\{canEditRecords && fotoDoAtendimentoAbre\(status\)\}/)
  })

  it('a action recusa a foto de atendimento que não abre', () => {
    const a = fonte('actions/client-documents.ts')
    expect(a).toMatch(/fotoDoAtendimentoAbre\(/)
    expect(a).toMatch(/RECUSA_DA_FOTO_FORA_DO_ATENDIMENTO/)
    expect(RECUSA_DA_FOTO_FORA_DO_ATENDIMENTO).toBe('A foto entra no atendimento iniciado ou concluído.')
  })
})

describe('no cancelado (e na falta, que também diz "não há registro a editar"), nada se edita', () => {
  it('a ficha de saúde e a ficha de atendimento da tela não se editam sem atendimento', () => {
    const t = fonte('components/branch/appointment-session.tsx')
    const ficha = t.slice(t.indexOf('const renderFichaCard'), t.indexOf('const fichaNaAvaliacao'))
    expect(ficha).toMatch(/AnamneseGeralCartao[^>]*canEdit=\{canEditRecords && !semAtendimento\}/)
    expect(ficha).toMatch(/canEdit=\{canEditRecords && !semAtendimento\}\s*\n\s*saveAction=\{salvarFicha\}/)
    expect(t).toMatch(/const semAtendimento\s*=\s*status === 'CANCELLED' \|\| status === 'NO_SHOW'/)
  })
})
