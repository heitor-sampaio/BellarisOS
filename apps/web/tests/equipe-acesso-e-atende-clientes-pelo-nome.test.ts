import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * AG-61 (o Heitor, 17/12, fora da lista: "Corrigir"): a Equipe não deixava
 * óbvio que "Unidades" (o acesso) e "Atende clientes" (onde agenda) são dois
 * controles, e o aviso das Unidades dizia "marque-a no “Atende” de quem
 * atende". Pelo nome, sem frase explicativa: o rótulo do acesso diz que é
 * acesso, e os avisos das outras telas citam "Atende clientes".
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('os dois controles da Equipe pelo nome', () => {
  it('o rótulo do campo das unidades diz que é acesso (no editável e no travado da Admin)', () => {
    const u = fonte('components/shared/unidades-do-membro.tsx')
    expect(u.match(/className="overline"[^>]*>Acesso às unidades<\/span>/g)?.length).toBe(2)
    expect(u).not.toMatch(/className="overline"[^>]*>Unidades<\/span>/)
  })

  it('os avisos das outras telas citam “Atende clientes”', () => {
    expect(fonte('components/admin/settings-branches.tsx')).toMatch(/“Atende clientes” de quem atende/)
    expect(fonte('components/admin/settings-branches.tsx')).not.toMatch(/no “Atende” de quem atende/)
    expect(fonte('components/branch/profissional-do-plano.tsx')).not.toMatch(/o “Atende” em Equipe/)
    expect(fonte('components/branch/profissional-do-plano.tsx')).toMatch(/“Atende clientes”/)
  })

  it('a recusa do "Atende" fora das unidades cita os dois controles pelo nome da tela', () => {
    expect(fonte('actions/team.ts')).toMatch(/marque em “Acesso às unidades” ou tire do “Atende clientes”\./)
  })
})
