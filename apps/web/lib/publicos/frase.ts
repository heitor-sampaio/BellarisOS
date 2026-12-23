import { formatBRL, formatDia } from '@estetica-os/utils'
import {
  campoDe, operadorDe, ehDeRegistro,
  type Catalogo, type DiaEMes, type Faixa, type OpcoesDaRede, type Publico, type Regra, type RegraDeCampo, type RegraDeRegistro, type ValorDaRegra, type TipoDoValor,
} from '@/lib/publicos/tipos'

/** A regra por extenso, igual na lista, no Revisar e no detalhe da campanha. */

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const dois = (n: number) => String(n).padStart(2, '0')
const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)

/** "A, B e C" (ou "ou", ou "nem"). */
function emLista(itens: string[], ultimo: string): string {
  return itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} ${ultimo} ${itens[itens.length - 1]}`
}

/** O nome do que foi escolhido. A tag e a categoria se guardam pelo próprio texto. */
export function nomeDaOpcao(fonte: string | null, valor: string, catalogo: Catalogo, nomes: OpcoesDaRede): string {
  const achada = [...(catalogo.fontes_fixas[fonte ?? ''] ?? []), ...(nomes[fonte ?? ''] ?? [])].find(o => o.valor === valor)
  if (achada) return achada.rotulo
  if (fonte === 'tags' || fonte === 'categorias') return valor
  return fonte === 'clientes' || fonte === 'unidades' ? 'removida da rede' : 'removido da rede'
}

function valorPorExtenso(tipo: TipoDoValor, dinheiro: boolean, v: ValorDaRegra | undefined, operador: string, nome: (x: string) => string): string {
  const num = (x: number) => dinheiro ? formatBRL(x) : x.toLocaleString('pt-BR')
  switch (tipo) {
    case 'nenhum': return ''
    case 'texto':  return `“${String(v)}”`
    case 'numero': return num(Number(v))
    case 'faixa':  return `${num(Number((v as Faixa).de))} e ${num(Number((v as Faixa).ate))}`
    case 'faixa_de_datas': return `${formatDia(String((v as Faixa).de))} e ${formatDia(String((v as Faixa).ate))}`
    case 'data':   return formatDia(String(v)) ?? ''
    case 'dias':   return `${v} ${v === 1 ? 'dia' : 'dias'}`
    case 'meses':  return `${v} ${v === 1 ? 'mês' : 'meses'}`
    case 'mes':    return MESES[Number(v) - 1] ?? ''
    case 'dia':    return String(v)
    case 'dia_mes': return `${dois((v as DiaEMes).dia)}/${dois((v as DiaEMes).mes)}`
    case 'lista':
      return emLista((v as string[]).map(nome), operador === 'tem_todas' ? 'e' : operador === 'nao_em' ? 'nem' : 'ou')
  }
}

/** Nulo quando o dado ou a comparação já não existem no catálogo. */
function partes(r: RegraDeCampo, registro: string | null, catalogo: Catalogo, nomes: OpcoesDaRede): { rotulo: string; resto: string } | null {
  const campo = campoDe(catalogo, r.campo, registro)
  const op = campo && operadorDe(catalogo, campo.tipo, r.operador)
  if (!campo || !op) return null
  if (op.valor !== 'nenhum' && (r.valor === undefined || r.valor === null)) return null
  const valor = valorPorExtenso(op.valor, campo.tipo === 'dinheiro', r.valor, r.operador, x => nomeDaOpcao(campo.fonte, x, catalogo, nomes))
  const liga = campo.tipo === 'lista' ? ': ' : ' '
  return { rotulo: campo.rotulo, resto: valor ? `${op.rotulo}${liga}${valor}` : op.rotulo }
}

const SUMIU = 'Regra que não existe mais'

function fraseDoRegistro(r: RegraDeRegistro, catalogo: Catalogo, nomes: OpcoesDaRede): string {
  const reg = catalogo.registros.find(x => x.chave === r.registro)
  if (!reg) return SUMIU
  const f = reg.genero === 'f'
  const contados = `${r.n} ${r.n === 1 ? reg.rotulo : reg.plural}`
  const comeco = {
    ao_menos_um: `Tem ao menos ${f ? 'uma' : 'um'} ${reg.rotulo}`,
    nenhum:      `Não tem ${f ? 'nenhuma' : 'nenhum'} ${reg.rotulo}`,
    pelo_menos:  `Tem pelo menos ${contados}`,
    no_maximo:   `Tem no máximo ${contados}`,
  }[r.quantos]
  const conds = r.condicoes.map(c => {
    const p = partes(c, r.registro, catalogo, nomes)
    return p ? `${minuscula(p.rotulo)} ${p.resto}` : minuscula(SUMIU)
  })
  return conds.length ? `${comeco} em que ${emLista(conds, 'e')}` : comeco
}

export function fraseDaRegra(regra: Regra, catalogo: Catalogo, nomes: OpcoesDaRede): string {
  if (ehDeRegistro(regra)) return fraseDoRegistro(regra, catalogo, nomes)
  const p = partes(regra, null, catalogo, nomes)
  return p ? `${p.rotulo}: ${p.resto}` : SUMIU
}

export const FRASE_DE_TODAS = 'Todas as clientes ativas'

/** Uma frase por regra; sem regra, todas. */
export function fraseDoPublico(publico: Publico, catalogo: Catalogo, nomes: OpcoesDaRede): string[] {
  return publico.regras.length ? publico.regras.map(r => fraseDaRegra(r, catalogo, nomes)) : [FRASE_DE_TODAS]
}

/** Numa linha só, com o E ou o OU do público à vista. */
export const juntarFrases = (frases: string[], juncao: Publico['juncao']) => frases.join(juncao === 'ou' ? ' · ou · ' : ' · e · ')
