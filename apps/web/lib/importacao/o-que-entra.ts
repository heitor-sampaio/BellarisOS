import { recusadasComMotivo } from '@/lib/importacao/motivo-da-recusa'
import { camposDoDestino, sugerirMapeamento, type ChaveDeCampo, type Destino } from '@/lib/importacao/campos'
import { nomeDiferente, variantesDoTelefone, type DadosDaLinha } from '@/lib/importacao/normalizar'
import { mudancaNaFicha, mudaAFicha, fichaDepoisDaLinha, fichaQueNasce, fichaAtualDaPrevia, unidadeDosPacotes, type FichaAtual, type FichaDaPrevia, type FatosDaMudanca } from '@/lib/importacao/mudanca-na-ficha'

/**
 * A22 da 25ª simulação (princípio 3: nada de regra escondida): sem uma coluna
 * em "Cliente desde", a ficha nova conta como cliente nova a partir de hoje —
 * os novos clientes e o selo "Novo" contam por coalesce(cliente_desde,
 * created_at) (indicadores.md). A prévia diz, antes de importar.
 */
export function avisoSemClienteDesde(destino: Destino, mapa: readonly (ChaveDeCampo | null)[]): string | null {
  if (destino !== 'clientes' || mapa.includes('cliente_desde')) return null
  // A ficha com a "Última visita" de antes é cliente de antes, na lista e no
  // painel (o Heitor, 28/11, à R48): com a coluna, o aviso fala só das outras.
  const quais = mapa.includes('ultima_visita') ? 'as fichas novas sem “Última visita”' : 'as fichas novas'
  return `Sem uma coluna em “Cliente desde”, ${quais} contam como clientes novas a partir de hoje (em “Novos clientes” e no selo “Novo”).`
}

/**
 * A linha que JUNTOU com quem já existe (A30 da 22ª simulação; princípio 3):
 * o resultado dizia só "1 sem mudança", e a prévia tinha dito "completa o que
 * está em branco". A linha diz em quem entrou e o que dela ficou de fora —
 * só o vazio se completa (D-10), e o nome e o e-mail de quem já existe ficam.
 * Nada de fora, nada a dizer.
 */
export function avisoDaLinhaJuntada(j: {
  como: 'telefone' | 'email' | 'cpf'
  /**
   * A linha mudou a ficha (completou algo)? A9 da 55ª (princípio 3, IM-10;
   * decisão do Claude, 01/12): a que não mudou nada (importar de novo) já
   * estava nela, e "Entrou em" dizia o contrário. Sem ele, mudou.
   */
  mudou?: boolean
  existente: { nome: string | null; email: string | null }
  linha: { nome: string | null; email: string | null }
}): string | null {
  const quem = j.existente.nome?.trim() || 'quem já existia'
  const fora: string[] = []
  if (j.existente.nome?.trim() && nomeDiferente(j.linha.nome, j.existente.nome)) fora.push(`o nome “${j.linha.nome!.trim()}”`)
  const email = j.linha.email?.trim()
  if (email && j.existente.email?.trim() && email.toLowerCase() !== j.existente.email.trim().toLowerCase()) fora.push(`o e-mail ${email}`)
  if (!fora.length) return null
  const pelo = j.como === 'email' ? 'o mesmo e-mail' : j.como === 'cpf' ? 'o mesmo CPF' : 'o mesmo telefone'
  return `${j.mudou === false ? 'Já estava em' : 'Entrou em'} ${quem} (${pelo}). ${fora.length === 1 ? 'Ficou de fora' : 'Ficaram de fora'}: ${fora.join(' e ')} — ${quem} já tem.`
}

/**
 * O que a importação faz com as linhas prontas, contado ANTES de importar
 * (A14 da 17ª simulação; princípio 3): a prévia dizia "10 linhas prontas" e o
 * botão "Importar 10 linhas", e entravam 9 contatos — uma linha juntava com
 * outra. O aviso existia; o número do botão prometia outra coisa. Puro: a
 * prévia e o teste dividem a conta.
 */

interface LinhaPronta {
  numero: number
  dados: { phone?: unknown }
  /** Clientes: o telefone desta linha já veio numa anterior, com outro nome. */
  mesmoTelefone?: { numero: number; nome: string }
  /** Clientes: a linha com CPF que completa a ficha sem CPF de uma linha anterior (o mesmo telefone e nome). */
  completaAFichaDaLinha?: { numero: number; nome: string }
}

/**
 * As linhas que juntam com OUTRA linha da planilha (não viram pessoa nova):
 * - contatos: o mesmo telefone de uma linha anterior — a que cruza com quem já
 *   existe conta como "completa quem já existe", não aqui;
 * - clientes: a do mesmo telefone com outro nome, a não ser que a rede a tenha
 *   desmarcado ("vira uma ficha separada").
 */
export function linhasQueJuntamNaPlanilha(
  destino: Destino, prontas: readonly LinhaPronta[], cruzadas: ReadonlySet<number>, separadas: ReadonlySet<number>,
): number[] {
  if (destino === 'clientes') {
    return prontas.filter(l => !cruzadas.has(l.numero)
      && ((l.mesmoTelefone && !separadas.has(l.numero)) || l.completaAFichaDaLinha)).map(l => l.numero)
  }
  const primeira = new Set<string>()
  const juntam: number[] = []
  for (const l of prontas) {
    const fone = typeof l.dados.phone === 'string' ? l.dados.phone : ''
    if (!fone) continue
    if (!primeira.has(fone)) primeira.add(fone)
    else if (!cruzadas.has(l.numero)) juntam.push(l.numero)
  }
  return juntam
}

/**
 * As linhas de clientes que NÃO juntam (o `naoCompletar` que vai ao servidor):
 * a ficha sem CPF do mesmo telefone que a linha completaria (IM-13) e a linha
 * anterior do mesmo telefone com que ela juntaria (IM-15). O padrão é o nome:
 * só junta quando ele casa (`nomeDiferente`, a comparação da importação) — o
 * Heitor, 25/11, escolheu "Vem desmarcada, a não ser que o nome case"
 * (princípio 4: mãe e filha dividem o número). `escolhas` é o que a pessoa
 * marcou ou desmarcou na prévia (true = juntar), e vence o padrão. O mesmo
 * CPF junta sempre (é a mesma pessoa): não tem caixa.
 */
interface EscolhasDaPrevia {
  prontas: readonly { numero: number; dados: { name?: unknown }; mesmoTelefone?: { numero: number; nome: string } }[]
  cruzados: readonly { numero: number; nome: string; como: 'cpf' | 'telefone' | 'email' }[]
  escolhas: ReadonlyMap<number, boolean>
}

/** Cada linha com caixa de juntar: se junta, e se o nome casa. */
function decisoesDaPrevia(p: EscolhasDaPrevia): { numero: number; juntar: boolean; nomeCasa: boolean }[] {
  const nomeDa = new Map(p.prontas.map(l => [l.numero, typeof l.dados.name === 'string' ? l.dados.name : undefined]))
  const comQuem = new Map<number, string>()
  for (const l of p.prontas) if (l.mesmoTelefone) comQuem.set(l.numero, l.mesmoTelefone.nome)
  // A que cruza com uma ficha da rede é decidida por ela (a prévia a mostra ali).
  for (const c of p.cruzados) if (c.como === 'telefone') comQuem.set(c.numero, c.nome)
  for (const c of p.cruzados) if (c.como !== 'telefone') comQuem.delete(c.numero)
  return [...comQuem].map(([numero, nome]) => {
    const nomeCasa = !nomeDiferente(nomeDa.get(numero), nome)
    return { numero, nomeCasa, juntar: p.escolhas.get(numero) ?? nomeCasa }
  })
}

export function linhasQueNaoJuntam(p: EscolhasDaPrevia): Set<number> {
  return new Set(decisoesDaPrevia(p).filter(d => !d.juntar).map(d => d.numero))
}

/**
 * As linhas de OUTRO nome que a pessoa marcou para juntar (`importacoes.juntar`):
 * sem essa marca, o servidor não junta pelo telefone a linha cujo nome não casa
 * com o da ficha (`gravarCliente`) — a regra vale mesmo que a prévia não tenha
 * conseguido cruzar a planilha.
 */
export function linhasDeOutroNomeQueJuntam(p: EscolhasDaPrevia): number[] {
  return decisoesDaPrevia(p).filter(d => d.juntar && !d.nomeCasa).map(d => d.numero).sort((a, b) => a - b)
}

/** O número com o milhar ("1.235"), como o resto do sistema (A1 e D13 da 40ª). */
const numero = (n: number) => n.toLocaleString('pt-BR')
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`

/**
 * Quantas fichas (ou contatos) a importação cria: as prontas menos as que
 * juntam com outra linha e as que completam quem já existe. O botão conta por
 * ela, e o aviso sem "Cliente desde" só sai com alguma (A8 da 63ª, IM-12 e
 * princípio 3: a mesma planilha de novo avisava das "fichas novas" sem nenhuma).
 */
export function quantasNovas(p: { prontas: number; juntamNaPlanilha: number; completam: number }): number {
  return Math.max(0, p.prontas - p.juntamNaPlanilha - p.completam)
}

/**
 * Quem a planilha encontra na rede, como o placar conta (R82, o Heitor, 03/12:
 * "A prévia diz \"sem mudança\", como o placar (a proposta)"): `completam` são
 * todas as linhas que vão para quem já existe (a desmarcada nos clientes vira
 * ficha nova), e `semMudanca` as delas que não mudam nada na ficha (só nos
 * clientes: o servidor diz quais).
 */
export function contagemDeQuemJaExiste(p: {
  destino: Destino
  cruzados: readonly { numero: number; como: 'cpf' | 'telefone' | 'email'; semMudanca?: boolean }[]
  naoCompletar: ReadonlySet<number>
}): { completam: number; semMudanca: number } {
  const vao = p.destino === 'clientes' ? p.cruzados.filter(i => i.como === 'cpf' || !p.naoCompletar.has(i.numero)) : p.cruzados
  return { completam: vao.length, semMudanca: vao.filter(i => i.semMudanca).length }
}

/** As linhas de clientes que não mudam nada na ficha em que entram (`contaDaPrevia`). */
export function semMudancaNaPrevia(p: Parameters<typeof contaDaPrevia>[0]): Set<number> {
  return contaDaPrevia(p).semMudanca
}

/**
 * A conta da prévia das fichas, LINHA A LINHA como a importação (R82, o
 * Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)";
 * IM-12: o destino de cada linha pela mesma conta do botão). Para cada linha:
 * - `para`: aonde ela vai (`nova`, `rede` = quem já existe, `planilha` = a
 *   ficha que uma linha de cima cria);
 * - `semMudanca`: as que não mudam nada na ficha em que entram, pela conta da
 *   gravação (`mudancaNaFicha`): o que a linha de cima grava (o vazio que
 *   completa, as tags, a indicação que liga, o pacote que traz) vale para a
 *   seguinte da mesma ficha, e a ficha nova de uma linha de cima conta no
 *   "Indicado por" de uma linha seguinte;
 * - `redirecionadas`: as que a gravação NÃO põe na ficha com que a prévia as
 *   cruzou. Pelo telefone, a gravação só acha a ficha SEM CPF
 *   (`cliente_por_telefone`, `p_sem_cpf`: telefone de ficha com CPF pode ser de
 *   outra pessoa — crm-inbox.md); quando uma linha de cima preenche o CPF da
 *   ficha, a seguinte vai à ficha sem CPF desse telefone que a planilha criou
 *   (a de mesmo nome; sem ela, a mais antiga — se o nome não casa, só com a
 *   marca de juntar) ou vira ficha nova.
 * Os fatos do banco vêm do servidor (`fatosDaPrevia`); as escolhas da prévia
 * (`naoCompletar`) decidem quem junta com quem. Puro.
 */
export type Redirecionada = { nova: true; deQuem: string; linhaDoCpf: number } | { linha: number; nome: string }
  /** O limite da 66ª (67ª): a outra ficha sem CPF da rede no telefone, que a gravação acha (`cliente_por_telefone`). */
  | { rede: string; nome: string; deQuem: string; linhaDoCpf: number }
export interface ContaDaPrevia {
  semMudanca: Set<number>
  para: Map<number, 'nova' | 'rede' | 'planilha'>
  redirecionadas: Map<number, Redirecionada>
}

export function contaDaPrevia(p: {
  prontas: readonly { numero: number; dados: DadosDaLinha; mesmoTelefone?: { numero: number; nome: string }; completaAFichaDaLinha?: { numero: number; nome: string } }[]
  cruzados: readonly { numero: number; nome?: string; como: 'cpf' | 'telefone' | 'email'; id?: string }[]
  naoCompletar: ReadonlySet<number>
  fichas: Readonly<Record<string, FichaDaPrevia>>
  indicacoes: Readonly<Record<string, readonly string[]>>
  /** A unidade dos pacotes de antes escolhida na tela. */
  branchId: string | null
  /**
   * As fichas SEM CPF da rede no telefone da linha, da mais antiga à mais nova
   * (o servidor as lê para as linhas que dividem a ficha ou o telefone:
   * `linhasQuePedemAsFichasDoTelefone`). A gravação acha qualquer uma delas
   * pelo telefone; sem elas, a prévia só conhecia a que o cruzamento trouxe.
   */
  semCpfNoTelefoneDaRede?: Readonly<Record<string, readonly { id: string; nome: string }[]>>
}): ContaDaPrevia {
  // Quem vai para uma ficha que já existe (a desmarcada pelo telefone vira ficha nova).
  const daRede = new Map<number, string>()
  const cruzado = new Map(p.cruzados.map(c => [c.numero, c]))
  for (const c of p.cruzados) if (c.id && (c.como === 'cpf' || !p.naoCompletar.has(c.numero))) daRede.set(c.numero, c.id)
  const juntam = new Set(linhasQueJuntamNaPlanilha('clientes', p.prontas, new Set(daRede.keys()), p.naoCompletar))
  const comQuem = new Map(p.prontas.map(l => [l.numero, l.mesmoTelefone?.numero ?? l.completaAFichaDaLinha?.numero]))
  const alvo = (numero: number, passos = 0): string => {
    const id = daRede.get(numero)
    if (id) return id
    const de = comQuem.get(numero)
    return juntam.has(numero) && de !== undefined && passos < 50 ? alvo(de, passos + 1) : `linha:${numero}`
  }
  const nomeDaLinha = (l: { dados: DadosDaLinha }) => typeof l.dados.name === 'string' ? l.dados.name.trim() : ''
  const foneDaLinha = (l: { dados: DadosDaLinha }) => typeof l.dados.phone === 'string' ? l.dados.phone : ''

  const fichas = new Map<string, FichaAtual>()
  const novas: { id: string; nome: string }[] = []
  const fatos: FatosDaMudanca = {
    fichasComONome: nome => [
      ...(p.indicacoes[nome] ?? []).map(id => ({ id })),
      ...novas.filter(n => !nomeDiferente(n.nome, nome)).map(n => ({ id: n.id })),
    ],
  }
  // As fichas sem CPF que a planilha cria, por telefone, na ordem em que nascem
  // (a gravação as acha pelo telefone, como `cliente_por_telefone`).
  const semCpfNoTelefone = new Map<string, { chave: string; nome: string }[]>()
  const registrar = (fone: string, chave: string, nome: string) => {
    for (const v of variantesDoTelefone(fone)) semCpfNoTelefone.set(v, [...(semCpfNoTelefone.get(v) ?? []), { chave, nome }])
  }
  const tirar = (chave: string) => {
    for (const [v, lista] of semCpfNoTelefone) semCpfNoTelefone.set(v, lista.filter(f => f.chave !== chave))
  }
  // A ficha que uma linha da planilha deixou com CPF: a linha.
  const cpfDaLinha = new Map<string, number>()
  const nomeDaFicha = new Map<string, string>()

  const conta: ContaDaPrevia = { semMudanca: new Set(), para: new Map(), redirecionadas: new Map() }
  for (const l of [...p.prontas].sort((a, b) => a.numero - b.numero)) {
    const propria = `linha:${l.numero}`
    let chave = alvo(l.numero)
    const c = cruzado.get(l.numero)
    // Pelo telefone (não pelo CPF): a ficha de antes tem de seguir sem CPF.
    const linhaDoCpf = chave !== propria && c?.como !== 'cpf' ? cpfDaLinha.get(chave) : undefined
    if (linhaDoCpf !== undefined) {
      const deQuem = nomeDaFicha.get(chave) ?? c?.nome ?? l.mesmoTelefone?.nome ?? l.completaAFichaDaLinha?.nome ?? ''
      const nome = nomeDaLinha(l)
      const vistas = new Set<string>()
      // A ordem de `cliente_por_telefone`: a do mesmo nome; sem ela, a mais antiga. As
      // da rede são mais antigas que as que a planilha cria.
      const daRede = (p.semCpfNoTelefoneDaRede?.[String(l.numero)] ?? [])
        .filter(f => !cpfDaLinha.has(f.id)).map(f => ({ chave: f.id, nome: f.nome }))
      const candidatas = [...daRede, ...variantesDoTelefone(foneDaLinha(l)).flatMap(v => semCpfNoTelefone.get(v) ?? [])]
        .filter(f => f.chave !== chave && !vistas.has(f.chave) && vistas.add(f.chave))
      const achada = candidatas.find(f => !nomeDiferente(f.nome, nome) && f.nome && nome) ?? candidatas[0]
      // O nome que não casa só junta com a marca da prévia (a linha marcada para juntar com a ficha de antes).
      const marcada = nomeDiferente(nome, deQuem)
      if (achada && (marcada || !nomeDiferente(nome, achada.nome))) {
        chave = achada.chave
        if (!nomeDaFicha.has(chave)) nomeDaFicha.set(chave, achada.nome)
        conta.redirecionadas.set(l.numero, achada.chave.startsWith('linha:')
          ? { linha: Number(achada.chave.slice('linha:'.length)), nome: achada.nome }
          : { rede: achada.chave, nome: achada.nome, deQuem, linhaDoCpf })
      } else {
        chave = propria
        conta.redirecionadas.set(l.numero, { nova: true, deQuem, linhaDoCpf })
      }
    }
    const branchId = unidadeDosPacotes(l.dados, p.branchId)
    if (chave === propria) {
      // A ficha nasce: a linha seguinte que junta com ela a encontra assim.
      conta.para.set(l.numero, 'nova')
      const m = mudancaNaFicha(null, l.dados, branchId, fatos)
      fichas.set(chave, fichaQueNasce(chave, l.dados, m))
      const nome = nomeDaLinha(l)
      nomeDaFicha.set(chave, nome)
      if (nome && l.dados.ativo !== 'false') novas.push({ id: chave, nome })
      if (!l.dados.document && foneDaLinha(l)) registrar(foneDaLinha(l), chave, nome)
      continue
    }
    conta.para.set(l.numero, chave.startsWith('linha:') ? 'planilha' : 'rede')
    if (c?.nome && !nomeDaFicha.has(chave)) nomeDaFicha.set(chave, c.nome)
    const atual = fichas.get(chave) ?? (p.fichas[chave] ? fichaAtualDaPrevia(chave, p.fichas[chave]!) : null)
    // A ficha que o servidor não leu (sem os dados da linha) fica fora da conta.
    if (!atual) continue
    const m = mudancaNaFicha(atual, l.dados, branchId, fatos)
    if (!mudaAFicha(m)) conta.semMudanca.add(l.numero)
    if (m.patch.document && !cpfDaLinha.has(chave)) {
      cpfDaLinha.set(chave, l.numero)
      tirar(chave)
    }
    fichas.set(chave, fichaDepoisDaLinha(atual, m))
  }
  return conta
}

type ArgsDaConta = Parameters<typeof contaDaPrevia>[0]

/**
 * O que a caixa de juntar da linha faz MARCADA (D1 da 67ª; DC4, decisão do
 * Claude, 03/12; IM-12, IM-13, IM-15): a mesma conta em série da prévia, com a
 * linha marcada. Desmarcada, a linha vira ficha nova. Devolve:
 * - `null`: marcada, ela vai aonde a caixa diz (a ficha cruzada, ou a da linha
 *   do mesmo telefone);
 * - `{ nova }`: marcada, vira ficha nova do mesmo jeito (a ficha ganha o CPF de
 *   uma linha de cima): a caixa não muda nada e não aparece;
 * - `{ linha }` ou `{ rede }`: marcada, vai a OUTRA ficha, e a caixa diz qual.
 * Só as linhas até ela contam (as de baixo não mudam o destino dela).
 */
export function oQueAMarcaFaz(p: ArgsDaConta, numero: number): Redirecionada | null {
  const naoCompletar = new Set(p.naoCompletar)
  naoCompletar.delete(numero)
  const conta = contaDaPrevia({ ...p, prontas: p.prontas.filter(l => l.numero <= numero), naoCompletar })
  return conta.redirecionadas.get(numero) ?? null
}

/**
 * As linhas cujas fichas sem CPF do telefone o servidor lê para a prévia (o
 * limite da 66ª, 67ª): as cruzadas pelo telefone que dividem a ficha com outra
 * linha ou o telefone com outra linha. Só nelas uma linha de cima pode dar o
 * CPF à ficha e mandar a de baixo a outra ficha do telefone. Pura.
 */
export function linhasQuePedemAsFichasDoTelefone(
  achados: readonly { numero: number; id: string; como: string }[],
  linhas: readonly { numero: number; fone: string }[],
): number[] {
  const porFicha = new Map<string, number>()
  for (const a of achados) porFicha.set(a.id, (porFicha.get(a.id) ?? 0) + 1)
  const porVariante = new Map<string, Set<number>>()
  for (const l of linhas) {
    if (!l.fone) continue
    for (const v of variantesDoTelefone(l.fone)) porVariante.set(v, (porVariante.get(v) ?? new Set()).add(l.numero))
  }
  const foneDa = new Map(linhas.map(l => [l.numero, l.fone]))
  return achados.filter(a => {
    if (a.como !== 'telefone') return false
    if ((porFicha.get(a.id) ?? 0) > 1) return true
    const fone = foneDa.get(a.numero)
    return !!fone && variantesDoTelefone(fone).some(v => (porVariante.get(v)?.size ?? 0) > 1)
  }).map(a => a.numero).sort((a, b) => a - b)
}

/**
 * Os números do botão pela conta da prévia: as que vão a uma ficha que a
 * planilha cria juntam com outra linha (a sem mudança conta como "sem
 * mudança", como no placar), e as que vão a quem já existe completam.
 */
export function contagemDaPrevia(conta: ContaDaPrevia): { juntamNaPlanilha: number; completam: number; semMudanca: number } {
  let juntamNaPlanilha = 0
  let completam = 0
  for (const [n, para] of conta.para) {
    if (para === 'rede' || (para === 'planilha' && conta.semMudanca.has(n))) completam++
    else if (para === 'planilha') juntamNaPlanilha++
  }
  return { juntamNaPlanilha, completam, semMudanca: conta.semMudanca.size }
}

/**
 * "Importar 10 linhas: 9 contatos novos, 1 linha junta com outra" — só o "Importar N linhas" quando todas viram pessoa nova.
 * `completam` são as linhas que vão para quem já existe, e `semMudanca` as
 * delas que não mudam nada (R82): o botão conta como o placar, "1 completa
 * quem já existe, 2 sem mudança".
 */
export function textoDoBotaoDeImportar(p: { destino: Destino; prontas: number; juntamNaPlanilha: number; completam: number; semMudanca?: number }): string {
  const base = `Importar ${plural(p.prontas, 'linha', 'linhas')}`
  if (!p.juntamNaPlanilha && !p.completam) return base
  const novos = quantasNovas(p)
  const semMudanca = Math.min(p.semMudanca ?? 0, p.completam)
  const completam = p.completam - semMudanca
  const partes = [
    novos === 0
      ? (p.destino === 'clientes' ? 'nenhuma ficha nova' : 'nenhum contato novo')
      : p.destino === 'clientes' ? plural(novos, 'ficha nova', 'fichas novas') : plural(novos, 'contato novo', 'contatos novos'),
    completam ? `${numero(completam)} ${completam === 1 ? 'completa' : 'completam'} quem já existe` : null,
    semMudanca ? `${numero(semMudanca)} sem mudança` : null,
    p.juntamNaPlanilha ? `${plural(p.juntamNaPlanilha, 'linha junta', 'linhas juntam')} com outra` : null,
  ]
  return `${base}: ${partes.filter(Boolean).join(', ')}`
}

/**
 * As colunas da planilha que ficam de fora — as em "Não importar" (A19 da 20ª
 * simulação; princípio 3): a coluna "origem" de uma importação sem
 * oportunidade sumia calada (a origem não vira tag — T3). A prévia diz quais,
 * pelo cabeçalho; sem cabeçalho, "Coluna N", como o passo das colunas.
 */
export function colunasQueNaoEntram(cabecalho: readonly string[], mapa: readonly (string | null)[]): string[] {
  return cabecalho.map((h, i) => (mapa[i] ? null : h.trim() || `Coluna ${i + 1}`)).filter((h): h is string => !!h)
}

/**
 * As colunas em "Não importar" que a OPORTUNIDADE levaria (A20 da 21ª
 * simulação; princípio 3): "A coluna “origem” não será importada" não dizia
 * que, importando com oportunidade, ela vira a origem da oportunidade. É a
 * sugestão de colunas com a oportunidade ligada, só nas colunas de fora.
 */
export function colunasQueAOportunidadeLeva(
  cabecalho: readonly string[], mapa: readonly (string | null)[], destino: Destino,
): { coluna: string; chave: ChaveDeCampo; rotulo: string }[] {
  const campos = camposDoDestino(destino, { oportunidade: true })
  const sugestao = sugerirMapeamento([...cabecalho], destino, { oportunidade: true })
  return cabecalho.flatMap((h, i) => {
    const chave = sugestao[i]
    const campo = chave ? campos.find(c => c.chave === chave) : null
    if (mapa[i] || !campo || campo.grupo !== 'oportunidade') return []
    return [{ coluna: h.trim() || `Coluna ${i + 1}`, chave: campo.chave, rotulo: campo.rotulo }]
  })
}

/**
 * "Importando com oportunidade (passo 1), ela vira a origem da oportunidade."
 * `deFora` é quantas colunas ficaram de fora: com mais de uma, o "ela" não
 * diria qual — a frase cita a coluna.
 */
export function avisoDasColunasDaOportunidade(
  levadas: readonly { coluna: string; chave: ChaveDeCampo; rotulo: string }[], deFora = levadas.length,
): string | null {
  if (!levadas.length) return null
  const base = 'Importando com oportunidade (passo 1)'
  const l = levadas[0]
  if (l && levadas.length === 1) {
    const quem = deFora > 1 ? `“${l.coluna}”` : 'ela'
    return l.chave === 'op_origem'
      ? `${base}, ${quem} vira a origem da oportunidade.`
      : `${base}, ${quem} entra no card como ${l.rotulo}.`
  }
  const itens = levadas.map(l => `“${l.coluna}” como ${l.rotulo}`)
  return `${base}, elas entram no card: ${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}.`
}

/**
 * Onde estão os importados, no fim da importação (A19 da 21ª simulação; a
 * sobra do A15 da 6ª): os contatos sem oportunidade não aparecem em Clientes,
 * Oportunidades nem Inbox — só na busca, em "Contatos do CRM", e só para quem
 * cria oportunidade (`busca.md`). Sem isso, quem importava achava que nada
 * tinha entrado.
 */
export function ondeEstaoOsImportados(p: { destino: Destino; comOportunidade: boolean; podeCriarOportunidade: boolean }): {
  texto: string; link: 'clientes' | 'oportunidades' | 'busca' | null
} {
  if (p.destino === 'clientes') return { texto: 'As fichas estão em Clientes.', link: 'clientes' }
  if (p.comOportunidade) return { texto: 'Os contatos estão no quadro de Oportunidades, cada um com a sua.', link: 'oportunidades' }
  if (!p.podeCriarOportunidade) {
    return { texto: 'Os contatos sem oportunidade ficam no CRM e aparecem no Inbox quando a conversa começar.', link: null }
  }
  return {
    texto: 'Os contatos sem oportunidade não aparecem em Clientes, Oportunidades nem Inbox: ache cada um na busca do topo (Ctrl K), em “Contatos do CRM” — abrir cria a oportunidade dele.',
    link: 'busca',
  }
}

/**
 * O placar de uma importação, numa linha (o resultado e o histórico dizem
 * igual). A5 da 23ª simulação (princípio 3): "8 novos · 0 completados · 1 sem
 * mudança · 1 com aviso · 1 recusada" somava 11 de 10 linhas — "com aviso" é
 * parte das linhas, não uma situação a mais.
 *
 * R72 (o Heitor, 01/12: "A linha sem mudança fica fora das que entraram (a
 * proposta)"): ENTRARAM só as novas e as completadas. A sem mudança conta só
 * como "sem mudança", e o aviso dela vai junto dela ("3 sem mudança (2 com
 * aviso)"). `semMudancaComAviso` é a parte de `comAviso` que é das linhas sem
 * mudança (a importação de antes da R72 não a guardava: vale 0).
 */
export function placarDaImportacao(a: {
  novas: number; completadas: number; semMudanca: number; comAviso: number; semMudancaComAviso?: number
  recusadas: number; oportunidades: number
  /** R93: a contagem por motivo das recusadas (`contarMotivos`), para dizer o motivo junto. */
  motivosDasRecusas?: Partial<Record<string, number>> | null
}): string {
  const recusa = recusadasComMotivo(a.recusadas, a.motivosDasRecusas)
  const entraram = a.novas + a.completadas
  // A9 da 55ª (decisão do Claude, 01/12): sem nada novo nem completado (o
  // mesmo arquivo de novo), "das 11 que entraram" dizia o que não aconteceu;
  // ali todo aviso é de linha sem mudança, e o placar diz "N com aviso".
  const semMudancaComAviso = entraram === 0 ? 0 : Math.min(a.semMudancaComAviso ?? 0, a.comAviso)
  const entraramComAviso = a.comAviso - semMudancaComAviso
  return [
    plural(a.novas, 'novo', 'novos'), plural(a.completadas, 'completado', 'completados'),
    !a.semMudanca ? null
      : semMudancaComAviso ? `${numero(a.semMudanca)} sem mudança (${numero(semMudancaComAviso)} com aviso)`
      : `${numero(a.semMudanca)} sem mudança`,
    // R93 (o Heitor, 04/12): "pode usar o recusada, mas com motivo junto".
    recusa.texto ? `${recusa.texto}${recusa.motivos ? ` (${recusa.motivos})` : ''}` : plural(a.recusadas, 'recusada', 'recusadas'),
    a.oportunidades ? plural(a.oportunidades, 'oportunidade', 'oportunidades') : null,
    !entraramComAviso ? null
      : entraram === 0 ? `${numero(entraramComAviso)} com aviso`
      : entraram === 1 ? 'a que entrou, com aviso' : `das ${numero(entraram)} que entraram, ${numero(entraramComAviso)} com aviso`,
  ].filter(Boolean).join(' · ')
}

/**
 * O título das linhas com aviso no resultado (A9 da 55ª, a mesma conta do
 * placar): sem nada novo nem completado, nenhuma linha "entrou". R72 (o
 * Heitor, 01/12): a linha sem mudança não entrou — com alguma delas na lista,
 * o título é "N linhas com aviso" (cada uma diz "Já estava em X" ou "Entrou em X").
 */
export function rotuloDasLinhasComAviso(a: { novas: number; completadas: number; comAviso: number; semMudancaComAviso?: number }): string {
  return a.novas + a.completadas === 0 || (a.semMudancaComAviso ?? 0) > 0
    ? `${plural(a.comAviso, 'linha com aviso', 'linhas com aviso')}:`
    : `${plural(a.comAviso, 'linha entrou', 'linhas entraram')} com aviso:`
}

/**
 * O rótulo do campo da etapa da importação (A40 da 23ª; princípio 3): com mais
 * de um funil, as etapas vêm agrupadas por funil, e "Etapa" não dizia que a
 * escolha é também a do funil.
 */
export function rotuloDaEtapaDaImportacao(funis: number): string {
  return funis > 1 ? 'Funil e etapa' : 'Etapa'
}

/**
 * O destino de CADA linha pronta, na prévia (A13 da 33ª simulação; IM-12:
 * "quem cada linha encontra na rede e por quê"): a prévia mostrava só as três
 * primeiras, sem o destino. Pela mesma conta do botão (`linhasQueJuntamNaPlanilha`
 * e o "completa quem já existe"): o que a prévia diz de cada linha é o que o
 * número do botão soma. Puro.
 */
export function destinoDeCadaLinha(p: {
  destino: Destino
  prontas: readonly { numero: number; dados: { phone?: unknown; email?: unknown; name?: unknown }; mesmoTelefone?: { numero: number; nome: string }; mesmoTelefoneComCpf?: { numero: number; nome: string }; completaAFichaDaLinha?: { numero: number; nome: string } }[]
  cruzados: readonly { numero: number; nome: string; como: 'cpf' | 'telefone' | 'email'; semMudanca?: boolean }[]
  naoCompletar: ReadonlySet<number>
  /** A linha que não cria card diz por quê (`linhasSemCardNovo`); sem ele, nada muda. */
  semCardNovo?: ReadonlyMap<number, SemCardNovo>
  /** As linhas que juntam com a ficha de uma linha de cima sem mudar nada nela (`semMudancaNaPrevia`). */
  juntasSemMudanca?: ReadonlySet<number>
  /** As linhas que a gravação não põe na ficha com que foram cruzadas (`contaDaPrevia`). */
  redirecionadas?: ReadonlyMap<number, Redirecionada>
}): Map<number, string> {
  const saida = destinoDaPessoa(p)
  if (!p.semCardNovo) return saida
  for (const [n, s] of p.semCardNovo) {
    const texto = saida.get(n)
    if (texto === undefined) continue
    if ('aberta' in s) saida.set(n, `${texto} · já tem oportunidade aberta neste funil`)
    // "junta com a linha N" já diz que a pessoa (e o card) é a daquela linha.
    else if (!texto.startsWith('junta com a linha') && !texto.startsWith('completa a ficha da linha') && !texto.startsWith('sem mudança na ficha da linha')) saida.set(n, `${texto} · a oportunidade é a da linha ${s.linha}`)
  }
  return saida
}

function destinoDaPessoa(p: {
  destino: Destino
  prontas: readonly { numero: number; dados: { phone?: unknown; email?: unknown; name?: unknown }; mesmoTelefone?: { numero: number; nome: string }; mesmoTelefoneComCpf?: { numero: number; nome: string }; completaAFichaDaLinha?: { numero: number; nome: string } }[]
  cruzados: readonly { numero: number; nome: string; como: 'cpf' | 'telefone' | 'email'; semMudanca?: boolean }[]
  naoCompletar: ReadonlySet<number>
  juntasSemMudanca?: ReadonlySet<number>
  redirecionadas?: ReadonlyMap<number, Redirecionada>
}): Map<number, string> {
  const pelo = (como: 'cpf' | 'telefone' | 'email') => como === 'cpf' ? 'o mesmo CPF' : como === 'email' ? 'o mesmo e-mail' : 'o mesmo telefone'
  const cruzado = new Map(p.cruzados.map(c => [c.numero, c]))
  const saida = new Map<number, string>()
  if (p.destino === 'clientes') {
    for (const l of p.prontas) {
      const c = cruzado.get(l.numero)
      // A linha de cima deu CPF à ficha: pelo telefone, a gravação não a acha mais (R82, IM-12).
      const r = p.redirecionadas?.get(l.numero)
      if (r) {
        saida.set(l.numero, 'nova' in r ? `ficha nova (a ficha de ${r.deQuem} ganha o CPF da linha ${r.linhaDoCpf})`
          : 'rede' in r ? `${c?.semMudanca ? 'sem mudança na ficha de' : 'completa a ficha de'} ${r.nome} (o mesmo telefone; a ficha de ${r.deQuem} ganha o CPF da linha ${r.linhaDoCpf})`
          : p.juntasSemMudanca?.has(l.numero) ? `sem mudança na ficha da linha ${r.linha} · ${r.nome} (o mesmo telefone)`
          : `junta com a linha ${r.linha} · ${r.nome} (o mesmo telefone)`)
      } else if (c) {
        // R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)").
        saida.set(l.numero, c.como !== 'cpf' && p.naoCompletar.has(l.numero)
          ? `ficha nova (o mesmo telefone de ${c.nome})`
          : c.semMudanca ? `sem mudança na ficha de ${c.nome} (${pelo(c.como)})`
          : `completa a ficha de ${c.nome} (${pelo(c.como)})`)
      } else if (l.mesmoTelefone) {
        saida.set(l.numero, p.naoCompletar.has(l.numero)
          ? `ficha nova (o mesmo telefone da linha ${l.mesmoTelefone.numero})`
          : p.juntasSemMudanca?.has(l.numero) ? `sem mudança na ficha da linha ${l.mesmoTelefone.numero} · ${l.mesmoTelefone.nome} (o mesmo telefone)`
          : `junta com a linha ${l.mesmoTelefone.numero} · ${l.mesmoTelefone.nome} (o mesmo telefone)`)
      } else if (l.completaAFichaDaLinha) {
        // Achado da 59ª (IM-12): a mesma conta de `gravarCliente` (decisão do Claude, 02/12).
        saida.set(l.numero, p.juntasSemMudanca?.has(l.numero)
          ? `sem mudança na ficha da linha ${l.completaAFichaDaLinha.numero} · ${l.completaAFichaDaLinha.nome} (o mesmo telefone)`
          : `completa a ficha da linha ${l.completaAFichaDaLinha.numero} · ${l.completaAFichaDaLinha.nome} (o mesmo telefone)`)
      } else if (l.mesmoTelefoneComCpf) {
        // D5 da 59ª (IM-12): outro CPF no mesmo telefone é outra pessoa (Decisão do Claude 10, 02/12).
        saida.set(l.numero, `ficha nova (o mesmo telefone da linha ${l.mesmoTelefoneComCpf.numero} · ${l.mesmoTelefoneComCpf.nome})`)
      } else {
        saida.set(l.numero, 'ficha nova')
      }
    }
    return saida
  }
  const primeiraDoTelefone = new Map<string, number>()
  for (const l of p.prontas) {
    const fone = typeof l.dados.phone === 'string' ? l.dados.phone : ''
    const primeira = fone ? primeiraDoTelefone.get(fone) : undefined
    if (fone && primeira === undefined) primeiraDoTelefone.set(fone, l.numero)
    const c = cruzado.get(l.numero)
    // R84 (o Heitor, 03/12: "Igual à ficha: \"sem mudança\" na prévia dos contatos (a proposta)").
    if (c) saida.set(l.numero, c.semMudanca ? `sem mudança em ${c.nome} (${pelo(c.como)})` : `junta com ${c.nome} (${pelo(c.como)})`)
    else if (primeira !== undefined) saida.set(l.numero, `junta com a linha ${primeira} (o mesmo telefone)`)
    else if (!fone) saida.set(l.numero, 'contato novo, sem telefone (entra só com o e-mail)')
    else saida.set(l.numero, 'contato novo')
  }
  return saida
}

/**
 * Por que a linha pronta NÃO cria card, na prévia (IM-12: "A prévia diz o que
 * vai acontecer"; A10 da 51ª, decisão do Claude, 30/11). A importação não cria
 * a segunda oportunidade aberta da pessoa no funil escolhido (IM-06,
 * `contatosComOportunidadeAberta`). Daí as duas:
 * - `aberta`: a pessoa que a linha encontra já tem uma (o servidor diz quais,
 *   em `cruzamentoDaImportacao`);
 * - `linha`: uma linha anterior da mesma pessoa (o mesmo telefone, com ou sem o
 *   nono dígito; no contato só com e-mail, o mesmo e-mail) cria o card — a não
 *   ser que o card dela vá para uma etapa fechada (ganho, perdido), que não
 *   conta como aberta. Puro.
 */
export type SemCardNovo = { aberta: true } | { linha: number }

export function linhasSemCardNovo(p: {
  destino: Destino
  prontas: readonly { numero: number; dados: { phone?: unknown; email?: unknown; op_etapa?: unknown } }[]
  comOportunidadeAberta: ReadonlySet<number>
  /** A etapa da tela: a do card da linha sem a coluna "Etapa". */
  etapaDaTela?: string | null
  /** As etapas abertas do funil (do servidor); sem elas, toda etapa conta como aberta. */
  etapasAbertas?: ReadonlySet<string> | null
}): Map<number, SemCardNovo> {
  const saida = new Map<number, SemCardNovo>()
  const doCard = new Map<string, number>()
  for (const l of p.prontas) {
    const fone = typeof l.dados.phone === 'string' ? l.dados.phone : ''
    const email = p.destino === 'contatos' && typeof l.dados.email === 'string' ? l.dados.email.trim().toLowerCase() : ''
    const doFone = fone ? variantesDoTelefone(fone).map(v => `f:${v}`) : []
    if (p.comOportunidadeAberta.has(l.numero)) { saida.set(l.numero, { aberta: true }); continue }
    // A importação acha a pessoa pelo telefone; sem ele, pelo e-mail.
    const anterior = (fone ? doFone : email ? [`e:${email}`] : []).map(c => doCard.get(c)).find(n => n !== undefined)
    if (anterior !== undefined) { saida.set(l.numero, { linha: anterior }); continue }
    const etapa = typeof l.dados.op_etapa === 'string' ? l.dados.op_etapa : p.etapaDaTela
    if (p.etapasAbertas && !(etapa && p.etapasAbertas.has(etapa))) continue
    for (const c of [...doFone, ...(email ? [`e:${email}`] : [])]) if (!doCard.has(c)) doCard.set(c, l.numero)
  }
  return saida
}

/**
 * Os avisos da linha na prévia: os do CARD (`avisosDoCard`) só na linha que
 * cria card — como no resultado (`processar.ts`).
 */
export function avisosDaLinhaNaPrevia(
  l: { numero: number; avisos?: string[]; avisosDoCard?: string[] },
  semCardNovo: ReadonlyMap<number, SemCardNovo>, criaCard = true,
): string[] {
  return [...(l.avisos ?? []), ...(criaCard && !semCardNovo.has(l.numero) ? l.avisosDoCard ?? [] : [])]
}

/**
 * O acompanhamento da importação (a leitura do andamento a cada 2 s) que não
 * consegue ler (adendo da D2 da 62ª; CLAUDE.md §14): uma ou duas falhas
 * seguidas são passageiras e se tentam no próximo intervalo; a partir da
 * terceira, a tela diz que não consegue acompanhar.
 */
export function acompanhamentoFalhou(falhasSeguidas: number): boolean {
  return falhasSeguidas >= 3
}
