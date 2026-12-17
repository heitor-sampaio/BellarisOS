import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): quem não tem o Prontuário lia
 * em Documentos "Há 1 anexo clínico desta cliente … que a sua permissão não
 * abre". Quem não pode ver o clínico não fica sabendo que ele existe: a frase
 * some, e a contagem nem sai do servidor.
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('o anexo clínico que a permissão não abre não se anuncia', () => {
  it('a aba Documentos não tem a frase nem a contagem', () => {
    const aba = fonte('components/branch/client-documents-tab.tsx')
    expect(aba).not.toMatch(/anexos? clínicos? desta cliente/)
    expect(aba).not.toMatch(/AvisoDosAnexosClinicosFora|anexosClinicosFora|data-anexos-clinicos-fora/)
  })

  it('as fichas (unidade e rede) não contam o que a pessoa não vê', () => {
    for (const p of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx', 'components/branch/client-profile.tsx']) {
      expect(fonte(p), p).not.toMatch(/anexosClinicosFora/)
    }
  })

  it('sem anexo à vista, o vazio diz "Nenhum anexo"', () => {
    const aba = fonte('components/branch/client-documents-tab.tsx')
    const vazio = aba.slice(aba.indexOf('{/* Empty state */}'))
    expect(vazio.indexOf('<span>Nenhum anexo</span>')).toBeGreaterThan(-1)
    expect(aba).toMatch(/localDocs\.length === 0 && !showForm && \(/)
  })
})
