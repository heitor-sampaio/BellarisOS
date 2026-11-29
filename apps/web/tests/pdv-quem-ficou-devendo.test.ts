import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDasComandasAbertas, linkDasComandasAbertas, linkDosConcluidos } from '@/lib/pdv/quem-deve'

/**
 * A10 da 45ª simulação (Time D, D10, objetivos T5 e F3: travou no A receber):
 * a cliente concluiu e não pagou (R$ 130). O Fechamento dizia só "Há 1
 * comanda aberta", e o A receber, "Nada em aberto" com a linha miúda
 * "Concluídos sem pagamento" sem nome nem caminho (o A receber não contar a
 * comanda é a AT-11). Princípio 7: a linha diz QUEM deve e QUANTO, e leva à
 * comanda — sem parágrafo. Os valores são os do banco (`pdv_comandas`,
 * `atendimentos_a_receber`): a tela não soma.
 */
const sp = (s: string) => s.replace(/[  ]/g, ' ')
const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8')

describe('o Fechamento diz quem ficou devendo', () => {
  it('uma comanda: o nome e o valor', () => {
    expect(sp(textoDasComandasAbertas(1, [{ id: 'c1', cliente: 'Jamile Azedo', valor: 130 }])))
      .toBe('Há 1 comanda aberta: Jamile Azedo, R$ 130,00.')
  })
  it('várias: cada uma com o seu valor, até três, e quantas mais', () => {
    const lista = [
      { id: 'a', cliente: 'Ana', valor: 80 }, { id: 'b', cliente: 'Bia', valor: 50 },
      { id: 'c', cliente: 'Cida', valor: 20 }, { id: 'd', cliente: 'Dora', valor: 10 }, { id: 'e', cliente: 'Eva', valor: 5 },
    ]
    expect(sp(textoDasComandasAbertas(2, lista.slice(0, 2)))).toBe('Há 2 comandas abertas: Ana (R$ 80,00), Bia (R$ 50,00).')
    expect(sp(textoDasComandasAbertas(5, lista))).toBe('Há 5 comandas abertas: Ana (R$ 80,00), Bia (R$ 50,00), Cida (R$ 20,00) e mais 2.')
  })
  it('sem a lista, a frase de sempre', () => {
    expect(textoDasComandasAbertas(1, [])).toBe('Há 1 comanda aberta.')
  })
  it('o link de uma leva à comanda; o de várias, às abertas', () => {
    expect(linkDasComandasAbertas('/espaco/pdv', null, [{ id: 'c1', cliente: 'J', valor: 1 }])).toBe('/espaco/pdv?ver=ABERTAS&comanda=c1')
    expect(linkDasComandasAbertas('/admin/pdv', 'u1', [{ id: 'c1', cliente: 'J', valor: 1 }])).toBe('/admin/pdv?ver=ABERTAS&unidade=u1&comanda=c1')
    expect(linkDasComandasAbertas('/admin/pdv', 'u1', [{ id: 'a', cliente: 'A', valor: 1 }, { id: 'b', cliente: 'B', valor: 1 }])).toBe('/admin/pdv?ver=ABERTAS&unidade=u1')
  })
  it('a tela usa o texto, e a página passa a lista do PDV', () => {
    expect(ler('components/shared/fechamento-do-dia-tela.tsx')).toContain('textoDasComandasAbertas(')
    expect(ler('components/shared/fechamento-do-dia-tela.tsx')).toContain('linkDasComandasAbertas(')
    expect(ler('app/_shared/fechamento-do-dia.tsx')).toMatch(/quemDeve=\{abertas\.map/)
  })
})

describe('o A receber diz quem deve dos concluídos sem pagamento', () => {
  it('um atendimento: a comanda dele; vários: as abertas do PDV', () => {
    expect(linkDosConcluidos('/espaco/pdv', { n: 1, valor: 130, unico: { cliente: 'Jamile Azedo', comandaId: 'c1', branchId: 'u1' } }))
      .toBe('/espaco/pdv?ver=ABERTAS&unidade=u1&comanda=c1')
    expect(linkDosConcluidos('/admin/pdv', { n: 3, valor: 300 })).toBe('/admin/pdv?ver=ABERTAS')
    expect(linkDosConcluidos('/admin/pdv', { n: 3, valor: 300 }, 'u2')).toBe('/admin/pdv?ver=ABERTAS&unidade=u2')
    // Sem o PDV (quem não recebe), sem link.
    expect(linkDosConcluidos(null, { n: 1, valor: 130 })).toBeNull()
  })
  it('a linha mostra o nome e o link; a métrica devolve quem é, com um só', () => {
    const nota = ler('components/shared/nota-do-vencimento.tsx')
    const linha = nota.slice(nota.indexOf('export function NotaDosConcluidosSemPagamento'))
    expect(linha).toContain('concluidos.unico')
    expect(linha).toContain('linkDosConcluidos(')
    expect(ler('lib/metrics/a-receber.ts')).toMatch(/return \{ n, valor: [^}]*unico \}/)
    // Os dois Financeiros passam o PDV à linha.
    expect(ler('components/admin/admin-financial-view.tsx')).toMatch(/pdvDosConcluidos/)
    expect(ler('components/branch/financial-hub.tsx')).toMatch(/pdvDosConcluidos/)
  })
})
