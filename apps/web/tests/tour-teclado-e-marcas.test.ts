import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { teclaDoTour } from '@/lib/tour/maquina'

/**
 * Revisão do branch do tour (14/12). O teclado do tour não rouba tecla da
 * tela: a seta digitada num campo não troca de tela, e o Esc de um diálogo
 * aberto fecha o diálogo, não o tour. E o destaque nunca cai sobre dado
 * (o desenho: "Nunca uma linha de dado").
 */
const base = { defaultPrevented: false, editavel: false, dialogoAberto: false }

describe('o teclado do tour', () => {
  it('Esc fecha; as setas passam, só guiando', () => {
    expect(teclaDoTour('guiando', { ...base, key: 'Escape' })).toEqual({ tipo: 'fechar' })
    expect(teclaDoTour('guiando', { ...base, key: 'ArrowRight' })).toEqual({ tipo: 'proximo' })
    expect(teclaDoTour('guiando', { ...base, key: 'ArrowLeft' })).toEqual({ tipo: 'anterior' })
    expect(teclaDoTour('boas-vindas', { ...base, key: 'ArrowRight' })).toBeNull()
  })
  it('num campo, as setas e o Esc são do campo', () => {
    for (const key of ['ArrowRight', 'ArrowLeft', 'Escape'])
      expect(teclaDoTour('guiando', { ...base, editavel: true, key }), key).toBeNull()
  })
  it('com um diálogo aberto, ou a tecla já usada pela tela, o tour não reage', () => {
    expect(teclaDoTour('boas-vindas', { ...base, dialogoAberto: true, key: 'Escape' })).toBeNull()
    expect(teclaDoTour('guiando', { ...base, defaultPrevented: true, key: 'ArrowRight' })).toBeNull()
  })
})

describe('a marca do funil', () => {
  it('não fica no quadro das oportunidades (os cards são dado)', () => {
    const src = readFileSync(path.resolve(__dirname, '../components/branch/crm-board.tsx'), 'utf8')
    const quadro = src.split('\n').find(l => l.includes('className="crm-board-cols"'))!
    expect(quadro).toBeTruthy()
    expect(quadro).not.toContain('data-tour')
  })
})
