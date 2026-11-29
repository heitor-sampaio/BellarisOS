import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D11 da 48ª: no PDV, o "Ver ficha" da comanda aparecia a quem não abre a
 * ficha da cliente (sem os Clientes e sem o Prontuário), e o clique dava "Você
 * não tem acesso". CLAUDE.md §14: o botão que a pessoa não pode usar, a tela
 * esconde. A ficha abre com os Clientes em Ver ou o Prontuário em Ver
 * (`abreAFicha`, a mesma régua da trava da página, `assertAbreAFicha`).
 */
const raiz = join(__dirname, '..')
const fonte = (arq: string) => readFileSync(join(raiz, arq), 'utf8')

describe('D11 da 48ª: o "Ver ficha" do PDV só a quem abre a ficha', () => {
  it('a régua é a da trava da ficha', async () => {
    const { abreAFicha } = await import('@/lib/clientes/ficha-so-do-prontuario')
    const ctx = (perms: Record<string, 'NONE' | 'VIEW' | 'MANAGE'>) => ({ isNetworkAdmin: false, permissions: perms }) as never
    expect(abreAFicha(ctx({ clients: 'VIEW' }))).toBe(true)
    expect(abreAFicha(ctx({ medical_records: 'VIEW' }))).toBe(true)
    expect(abreAFicha(ctx({ cashier: 'MANAGE' }))).toBe(false)
  })

  it('o PDV passa a régua à tela, e a tela só mostra o link com ela', () => {
    expect(fonte('app/_shared/pdv.tsx')).toMatch(/podeAbrirAFicha=\{abreAFicha\(ctx\)\}/)
    const tela = fonte('components/shared/pdv/pdv-tela.tsx')
    expect(tela).toMatch(/fichaHref=\{podeAbrirAFicha \? rotaCliente\(/)
    expect(tela).toMatch(/\{fichaHref && \(?\s*<Link href=\{fichaHref\}[^>]*>Ver ficha<\/Link>/)
  })
})
