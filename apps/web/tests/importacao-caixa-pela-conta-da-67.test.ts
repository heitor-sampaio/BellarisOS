import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D1 e A1 da 67ª, e o limite anotado na 66ª (IM-12: a prévia e o botão pela
 * mesma conta; IM-13; IM-15; R82, o Heitor, 03/12: "A prévia diz \"sem
 * mudança\", como o placar (a proposta)"; princípio 3). A decisão da caixa é a
 * DC4 do relatório da 67ª (decisão do Claude, 03/12):
 *
 * - a caixa diz o que acontece com ela marcada, pela conta em série
 *   (`contaDaPrevia`): a linha cuja ficha ganha o CPF de uma linha de cima vira
 *   ficha nova marcada ou não, e a caixa não aparece (a linha diz o destino);
 *   a que, marcada, vai a outra ficha diz qual ("Juntar X com Y");
 * - o "Vai completar N" conta só as linhas que completam, como o botão;
 * - o que a caixa faz fica à vista ("Juntar Lorena Porto com Laudiceia Porto"),
 *   não só no aria-label (A1);
 * - o limite: a gravação acha, pelo telefone, QUALQUER ficha sem CPF da rede
 *   (`cliente_por_telefone`: a do mesmo nome; sem ela, a mais antiga). A
 *   prévia só conhecia a que o cruzamento trouxe e as que a planilha cria, e
 *   dizia "ficha nova" para a linha que a gravação junta com outra ficha da
 *   rede. O servidor passa a devolver as fichas sem CPF do telefone (só o id e
 *   o nome, mais os fatos de sempre).
 */

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')
const FONE = '48988880000'
const semCpf = { preenchidos: ['name', 'phone'], tags: [], indicada: false, menor: null, pacotes: [] }

type Pronta = { numero: number; dados: Record<string, unknown>; mesmoTelefone?: { numero: number; nome: string }; completaAFichaDaLinha?: { numero: number; nome: string } }
type Cruzado = { numero: number; nome: string; como: 'cpf' | 'telefone'; id: string }
type Args = {
  prontas: Pronta[]; cruzados?: Cruzado[]; naoCompletar?: Set<number>; fichas?: Record<string, unknown>
  semCpfNoTelefoneDaRede?: Record<string, { id: string; nome: string }[]>
}
const args = (a: Args) => ({
  prontas: a.prontas, cruzados: a.cruzados ?? [], naoCompletar: a.naoCompletar ?? new Set<number>(),
  fichas: (a.fichas ?? {}) as never, indicacoes: {}, branchId: null,
  ...(a.semCpfNoTelefoneDaRede ? { semCpfNoTelefoneDaRede: a.semCpfNoTelefoneDaRede } : {}),
})

describe('D1: a caixa diz o que acontece com ela marcada', () => {
  // A reimportação da 67ª (B07): a linha 2 dá o CPF à ficha da Gilvanete; a 8,
  // de outro nome no mesmo telefone, vem desmarcada.
  const cruzados: Cruzado[] = [
    { numero: 2, nome: 'Gilvanete Souza', como: 'telefone', id: 'f1' },
    { numero: 8, nome: 'Gilvanete Souza', como: 'telefone', id: 'f1' },
  ]
  const prontas: Pronta[] = [
    { numero: 2, dados: { name: 'Gilvanete Souza', phone: FONE, document: '52998224725' } },
    { numero: 8, dados: { name: 'Rosa Lima', phone: FONE } },
  ]

  it('marcada, a linha vira ficha nova do mesmo jeito: a marca não muda nada', async () => {
    const { oQueAMarcaFaz } = await import('@/lib/importacao/o-que-entra')
    expect(oQueAMarcaFaz(args({ prontas, cruzados, naoCompletar: new Set([8]), fichas: { f1: semCpf } }), 8))
      .toEqual({ nova: true, deQuem: 'Gilvanete Souza', linhaDoCpf: 2 })
  })

  it('a caixa que vai aonde diz não é redirecionada', async () => {
    const { oQueAMarcaFaz } = await import('@/lib/importacao/o-que-entra')
    const semCpfNaLinha2 = [{ ...prontas[0]!, dados: { name: 'Gilvanete Souza', phone: FONE } }, prontas[1]!]
    expect(oQueAMarcaFaz(args({ prontas: semCpfNaLinha2, cruzados, naoCompletar: new Set([8]), fichas: { f1: semCpf } }), 8)).toBeNull()
  })

  it('na planilha: a primeira vira ficha nova; a seguinte, marcada, junta com a ficha que ela criou', async () => {
    const { oQueAMarcaFaz } = await import('@/lib/importacao/o-que-entra')
    const daPlanilha: Pronta[] = [
      { numero: 2, dados: { name: 'Ana', phone: FONE } },
      { numero: 3, dados: { name: 'Ana', phone: FONE, document: '52998224725' }, completaAFichaDaLinha: { numero: 2, nome: 'Ana' } },
      { numero: 4, dados: { name: 'Bia', phone: FONE }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
      { numero: 5, dados: { name: 'Carla', phone: FONE }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
    ]
    const desmarcadas = new Set([4, 5])
    expect(oQueAMarcaFaz(args({ prontas: daPlanilha, naoCompletar: desmarcadas }), 4)).toEqual({ nova: true, deQuem: 'Ana', linhaDoCpf: 3 })
    expect(oQueAMarcaFaz(args({ prontas: daPlanilha, naoCompletar: desmarcadas }), 5)).toEqual({ linha: 4, nome: 'Bia' })
  })

  it('o "Vai completar N" é a conta do botão (só as que completam quem já existe)', () => {
    const tela = ler('components/branch/importador-de-contatos.tsx')
    expect(tela).toMatch(/oQueAMarcaFaz\(/)
    // O bloco não conta mais pelo cruzamento cru, que ignora a linha que vira ficha nova.
    expect(tela).not.toMatch(/const quem = contagemDeQuemJaExiste\(\{ destino, cruzados: itens, naoCompletar \}\)/)
  })
})

describe('A1: o que a caixa faz fica à vista', () => {
  it('o texto "Juntar X com Y" e "Completar a ficha de X" está na tela, não só no aria-label', () => {
    const tela = ler('components/branch/importador-de-contatos.tsx')
    expect(tela).toMatch(/data-o-que-a-caixa-faz/)
  })
})

describe('o limite da 66ª: as outras fichas sem CPF do telefone', () => {
  // A rede tem duas fichas sem CPF no telefone: Gilvanete (a mais antiga) e Rosilda.
  // A linha 2 dá o CPF à Gilvanete; a 8 (Maria, marcada para juntar) não acha mais
  // a Gilvanete: a gravação a junta com a Rosilda (a mais antiga sem CPF que sobrou).
  const cruzados: Cruzado[] = [
    { numero: 2, nome: 'Gilvanete Souza', como: 'telefone', id: 'f1' },
    { numero: 8, nome: 'Gilvanete Souza', como: 'telefone', id: 'f1' },
  ]
  const prontas: Pronta[] = [
    { numero: 2, dados: { name: 'Gilvanete Souza', phone: FONE, document: '52998224725' } },
    { numero: 8, dados: { name: 'Maria Lima', phone: FONE, email: 'maria@exemplo.com' } },
  ]
  const daRede = { '8': [{ id: 'f1', nome: 'Gilvanete Souza' }, { id: 'f2', nome: 'Rosilda Araújo' }] }

  it('a linha marcada completa a outra ficha sem CPF da rede, como a gravação', async () => {
    const { contaDaPrevia, destinoDeCadaLinha, contagemDaPrevia } = await import('@/lib/importacao/o-que-entra')
    const conta = contaDaPrevia(args({ prontas, cruzados, fichas: { f1: semCpf, f2: semCpf }, semCpfNoTelefoneDaRede: daRede }))
    expect(conta.para.get(8)).toBe('rede')
    expect(conta.redirecionadas.get(8)).toEqual({ rede: 'f2', nome: 'Rosilda Araújo', deQuem: 'Gilvanete Souza', linhaDoCpf: 2 })
    expect(conta.semMudanca.has(8)).toBe(false)
    expect(contagemDaPrevia(conta).completam).toBe(2)
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados, naoCompletar: new Set(), redirecionadas: conta.redirecionadas })
    expect(d.get(8)).toBe('completa a ficha de Rosilda Araújo (o mesmo telefone; a ficha de Gilvanete Souza ganha o CPF da linha 2)')
  })

  it('a do mesmo nome vence a mais antiga', async () => {
    const { contaDaPrevia } = await import('@/lib/importacao/o-que-entra')
    const comTres = { '8': [...daRede['8'], { id: 'f3', nome: 'Maria Lima' }] }
    const conta = contaDaPrevia(args({ prontas, cruzados, fichas: { f1: semCpf, f2: semCpf, f3: semCpf }, semCpfNoTelefoneDaRede: comTres }))
    expect(conta.redirecionadas.get(8)).toEqual({ rede: 'f3', nome: 'Maria Lima', deQuem: 'Gilvanete Souza', linhaDoCpf: 2 })
  })

  it('a caixa diz com quem a linha junta', async () => {
    const { oQueAMarcaFaz } = await import('@/lib/importacao/o-que-entra')
    expect(oQueAMarcaFaz(args({ prontas, cruzados, naoCompletar: new Set([8]), fichas: { f1: semCpf, f2: semCpf }, semCpfNoTelefoneDaRede: daRede }), 8))
      .toEqual({ rede: 'f2', nome: 'Rosilda Araújo', deQuem: 'Gilvanete Souza', linhaDoCpf: 2 })
  })

  it('o servidor pede as fichas sem CPF do telefone das linhas que dividem a ficha ou o telefone', async () => {
    const { linhasQuePedemAsFichasDoTelefone } = await import('@/lib/importacao/o-que-entra')
    expect(linhasQuePedemAsFichasDoTelefone(
      [{ numero: 2, id: 'f1', como: 'telefone' }, { numero: 8, id: 'f1', como: 'telefone' }, { numero: 9, id: 'f9', como: 'telefone' }, { numero: 10, id: 'f8', como: 'cpf' }],
      [{ numero: 2, fone: FONE }, { numero: 8, fone: FONE }, { numero: 9, fone: '48977770000' }, { numero: 10, fone: '48977770000' }],
    )).toEqual([2, 8, 9])
    expect(ler('actions/importacao.ts')).toMatch(/outrasFichasDoTelefone\(/)
    const processar = ler('lib/importacao/processar.ts')
    expect(processar).toMatch(/linhasQuePedemAsFichasDoTelefone\(/)
    expect(processar).toMatch(/'fichas_do_telefone'/)
    expect(ler('components/branch/importador-de-contatos.tsx')).toMatch(/semCpfNoTelefoneDaRede/)
  })
})
