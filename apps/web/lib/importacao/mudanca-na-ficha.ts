import { ehMenorDeIdade } from '@/lib/clients/menor'
import { ehUuid } from '@/lib/id-da-rota'
import { pacotesDaLinha, telefoneDaFichaImportada, CAMPOS_DO_RESPONSAVEL, type DadosDaLinha, type PacoteDaPlanilha } from './normalizar'

/**
 * O que uma linha de clientes muda na ficha: a regra da importação
 * (`gravarCliente`) e da prévia (`semMudancaNaPrevia`), numa função só (R82, o
 * Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)").
 * Pura: a gravação lhe dá os fatos do banco; a prévia, os fatos que o servidor
 * leu em lote, mais o que as linhas de cima já gravaram (a importação é linha
 * a linha).
 */

/**
 * O que vai para a ficha, pelo nome da COLUNA (unidade, situação, responsável
 * e pacote são tratados à parte). A migração (F35): "cliente desde" e a
 * "última visita" do sistema de antes (`ultima_visita_antes` — não é
 * atendimento).
 */
export const CAMPOS_DO_CLIENTE = [
  'name', 'phone', 'document', 'email', 'birth_date', 'gender', 'zip_code', 'address', 'address_number',
  'address_complement', 'neighborhood', 'city', 'state', 'referred_by', 'notes', 'tags',
  'cliente_desde', 'ultima_visita_antes',
] as const

/** Os campos que a ficha recebe: o responsável legal só na da menor (A5). */
export function camposPelaIdade(menor: boolean): readonly string[] {
  return menor ? [...CAMPOS_DO_CLIENTE, ...CAMPOS_DO_RESPONSAVEL] : CAMPOS_DO_CLIENTE
}

/**
 * A linha como a ficha a grava: o telefone no formato do cadastro (o de fora
 * com o "+", cli-06) e a "última visita" da planilha na coluna
 * `ultima_visita_antes` (a de antes do sistema).
 */
export function dadosDaFicha(linha: DadosDaLinha): Record<string, unknown> {
  const digitos = linha.phone as string | undefined
  return { ...linha, ...(digitos ? { phone: telefoneDaFichaImportada(digitos) } : {}), ultima_visita_antes: linha.ultima_visita }
}

/** A unidade dos pacotes de antes: a da LINHA ou a escolhida na tela (nula sem a coluna do pacote: a ficha é da REDE, H5/H16). */
export function unidadeDosPacotes(linha: DadosDaLinha, daTela: string | null): string | null {
  return (linha.unidade as string | undefined) ?? daTela
}

/** O pacote de fora como a conta o compara: o procedimento, o total e as usadas. */
export function chaveDoPacote(p: { procedureId: string; total: number; usadas: number }): string {
  return `${p.procedureId}|${p.total}|${p.usadas}`
}

/** "Indicado por" liga quando o nome acha UMA ficha (decisão do Heitor, 2026-11-10). */
export function indicacaoLiga(fichasComONome: number): boolean {
  return fichasComONome === 1
}

/** A ficha como a conta a vê: o que está preenchido (não o valor), as tags, a indicação, a idade e os pacotes de fora. */
export interface FichaAtual {
  id: string
  preenchidos: ReadonlySet<string>
  tags: readonly string[]
  indicada: boolean
  /** Pelo nascimento da ficha; sem ele, nulo (vale o da linha). */
  menor: boolean | null
  /** `chaveDoPacote` dos pacotes de fora que ela tem. */
  pacotes: ReadonlySet<string>
}

const vazio = (v: unknown) => v === null || v === undefined || v === ''

/** A ficha do banco (`clients`), com os pacotes de fora dela. */
export function fichaAtualDoRegistro(r: Record<string, unknown>, pacotes: ReadonlySet<string> = new Set()): FichaAtual {
  const campos = camposPelaIdade(true)
  return {
    id: r.id as string,
    preenchidos: new Set(campos.filter(c => !vazio(r[c]))),
    tags: (r.tags as string[] | null) ?? [],
    indicada: !vazio(r.indicada_por),
    menor: r.birth_date ? ehMenorDeIdade(r.birth_date as string) : null,
    pacotes,
  }
}

/** O que a conta pergunta ao banco: as fichas ativas da rede com o nome de quem indicou (`fichas_pelo_nome`). */
export interface FatosDaMudanca {
  fichasComONome(nome: string): readonly { id: string }[]
}

/** O que a linha faz na ficha (a que já existe, ou a que nasce). */
export interface MudancaNaFicha {
  /** Só o vazio da ficha que já existe (D-10); as tags se juntam. Na que nasce, nada. */
  patch: Record<string, unknown>
  /** "Indicado por" que liga: a ficha de quem indicou. */
  indicaQuem: string | null
  avisoDaIndicacao: string | null
  /** Os pacotes de antes que a ficha ainda não tem. */
  pacotes: PacoteDaPlanilha[]
  avisosDosPacotes: string[]
}

/**
 * - O vazio da ficha se completa, e as tags se juntam.
 * - O pacote de antes, na unidade da linha; o que a ficha já tem não entra de
 *   novo, sem unidade nenhum entra, e o procedimento que não é um id não entra.
 * - "Indicado por" (decisão do Heitor, 2026-11-10): o nome que bate com UMA
 *   ficha da rede (sem caixa nem acento) LIGA a indicação; senão, o texto fica
 *   como sempre e a linha diz que não ligou. A ficha que já tem quem a indicou
 *   não muda (só o vazio se completa).
 */
export function mudancaNaFicha(
  existente: FichaAtual | null, linha: DadosDaLinha, branchId: string | null, fatos: FatosDaMudanca,
): MudancaNaFicha {
  const dados = dadosDaFicha(linha)
  const patch: Record<string, unknown> = {}
  if (existente) {
    const menor = existente.menor ?? ehMenorDeIdade((dados.birth_date as string | undefined) ?? null)
    for (const c of camposPelaIdade(menor)) {
      if (c === 'tags') continue
      if (dados[c] && !existente.preenchidos.has(c)) patch[c] = dados[c]
    }
    const juntas = [...new Set([...existente.tags, ...((dados.tags as string[] | undefined) ?? [])])]
    if (juntas.length !== existente.tags.length) patch.tags = juntas
  }

  const m: MudancaNaFicha = { patch, indicaQuem: null, avisoDaIndicacao: null, pacotes: [], avisosDosPacotes: [] }
  const vistos = new Set<string>()
  for (const pacote of pacotesDaLinha(linha)) {
    if (!branchId) { m.avisosDosPacotes.push('Pacote de antes não registrado: escolha a unidade.'); continue }
    if (!ehUuid(pacote.procedimentoId)) { m.avisosDosPacotes.push('Pacote de antes não registrado: o procedimento não foi reconhecido.'); continue }
    const chave = chaveDoPacote({ procedureId: pacote.procedimentoId, total: pacote.total, usadas: pacote.usadas })
    if (vistos.has(chave)) continue
    vistos.add(chave)
    if (existente?.pacotes.has(chave)) continue
    m.pacotes.push(pacote)
  }

  const indicadoPor = typeof dados.referred_by === 'string' ? dados.referred_by.trim() : ''
  if (indicadoPor && !existente?.indicada) {
    const outras = fatos.fichasComONome(indicadoPor).filter(f => f.id !== existente?.id)
    if (indicacaoLiga(outras.length)) m.indicaQuem = outras[0]!.id
    else {
      m.avisoDaIndicacao = outras.length === 0
        ? `Indicada por “${indicadoPor}”: nenhuma ficha com esse nome — ficou o texto, sem ligar.`
        : `Indicada por “${indicadoPor}”: ${outras.length} fichas com esse nome — ficou o texto, sem ligar (escolha na ficha, aba Dados).`
    }
  }
  return m
}

/** A linha muda a ficha que já existe? Sem nada disto, é "sem mudança" (no placar e na prévia). */
export function mudaAFicha(m: MudancaNaFicha): boolean {
  return Object.keys(m.patch).length > 0 || !!m.indicaQuem || m.pacotes.length > 0
}

/** A ficha depois da linha: o que a gravação deixa nela para a linha seguinte. */
export function fichaDepoisDaLinha(f: FichaAtual, m: MudancaNaFicha): FichaAtual {
  return {
    ...f,
    preenchidos: new Set([...f.preenchidos, ...Object.keys(m.patch).filter(c => c !== 'tags')]),
    tags: (m.patch.tags as string[] | undefined) ?? f.tags,
    indicada: f.indicada || !!m.indicaQuem,
    pacotes: new Set([...f.pacotes, ...m.pacotes.map(p => chaveDoPacote({ procedureId: p.procedimentoId, total: p.total, usadas: p.usadas }))]),
  }
}

/** A ficha que a linha cria (o `insert` de `gravarCliente`), para a linha seguinte que junta com ela. */
export function fichaQueNasce(id: string, linha: DadosDaLinha, m: MudancaNaFicha): FichaAtual {
  const dados = dadosDaFicha(linha)
  const menor = dados.birth_date ? ehMenorDeIdade(dados.birth_date as string) : null
  const campos = camposPelaIdade(menor ?? false).filter(c => c !== 'tags' && !!dados[c])
  return fichaDepoisDaLinha({
    id, preenchidos: new Set(campos), tags: [...new Set((dados.tags as string[] | undefined) ?? [])],
    indicada: false, menor, pacotes: new Set(),
  }, { ...m, patch: {} })
}

/** A ficha como o servidor a manda à prévia (sem os valores: só o que está preenchido). */
export interface FichaDaPrevia {
  preenchidos: string[]
  tags: string[]
  indicada: boolean
  menor: boolean | null
  pacotes: string[]
}

export function fichaDaPrevia(f: FichaAtual): FichaDaPrevia {
  return { preenchidos: [...f.preenchidos], tags: [...f.tags], indicada: f.indicada, menor: f.menor, pacotes: [...f.pacotes] }
}

export function fichaAtualDaPrevia(id: string, f: FichaDaPrevia): FichaAtual {
  return { id, preenchidos: new Set(f.preenchidos), tags: f.tags, indicada: f.indicada, menor: f.menor, pacotes: new Set(f.pacotes) }
}
