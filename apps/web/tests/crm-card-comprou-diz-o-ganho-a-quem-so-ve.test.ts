import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D8 da 51ª (princípio 3: a tela não diz o que não é). No card que comprou,
 * quem tem o CRM em Ver lia "A oportunidade segue aberta (este funil não tem
 * etapa de ganho)", e o funil TINHA a etapa Fechado: sem a permissão de mover,
 * o quadro zerava as etapas de desfecho, e o texto supunha que o funil não as
 * tinha. As etapas de desfecho são do FUNIL (`desfechosDoFunil`); mover é que
 * pede o CRM em Gerenciar (o botão "Mover para…" e o menu seguem só com
 * `onMoverPara`, que o quadro só passa a quem move).
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('D8 da 51ª: as etapas de desfecho são do funil, não da permissão', () => {
  it('desfechosDoFunil acha o ganho e o perdido do funil', async () => {
    const { desfechosDoFunil } = await import('@/lib/crm/desfechos-do-funil')
    const etapas = [
      { id: 'n', name: 'Novo', outcome: 'OPEN' },
      { id: 'f', name: 'Fechado', outcome: 'WON' },
      { id: 'p', name: 'Perdido', outcome: 'LOST' },
    ]
    expect(desfechosDoFunil(etapas)).toEqual({ ganho: etapas[1], perdido: etapas[2] })
    expect(desfechosDoFunil([etapas[0]!])).toEqual({ ganho: null, perdido: null })
  })

  it('o quadro não zera as etapas de desfecho de quem só vê', () => {
    const f = fonte('components/branch/crm-board.tsx')
    expect(f).not.toMatch(/const desfechos = podeMover/)
    expect(f).toMatch(/const desfechos = desfechosDoFunil\(stages\)/)
    // Mover continua só de quem move: o botão e o menu pedem `onMoverPara`.
    expect(f).toMatch(/desfechos\?\.ganho && onMoverPara && \(/)
    expect(f).toMatch(/onMoverPara=\{podeMover \? /)
  })
})
