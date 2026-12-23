import { describe, expect, it } from 'vitest'
import { lerPalavra } from '@/lib/campanhas/palavras'

describe('a palavra que tira ou devolve a cliente às campanhas', () => {
  it.each(['PARAR!', 'pare', 'Sair.', ' stop ', 'Descadastrar', 'párar', '"sair"'])('%s sai', t => expect(lerPalavra(t)).toBe('sair'))
  it.each(['quero receber', 'Quero receber!', 'QUERO  RECEBER'])('%s volta', t => expect(lerPalavra(t)).toBe('aceitar'))
  it.each(['parar de doer', 'cancelar', 'quero parar o tratamento', 'sair mais cedo', '', '[image]', 'não quero receber'])('%s é mensagem comum', t => expect(lerPalavra(t)).toBeNull())
})
