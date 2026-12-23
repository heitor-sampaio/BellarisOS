/**
 * O público de uma campanha (o Heitor, 18/12): regras que a rede monta sobre os
 * dados da cliente, juntas por E ou por OU. Os dados e as comparações vêm do
 * catálogo do banco (`publico_catalogo`), que é também quem confere
 * (`publico_conferir`) e quem executa (`publico_clientes`). Puro: a tela e o
 * servidor leem daqui.
 */
export type Juncao = 'e' | 'ou'
export type Faixa = { de: string | number; ate: string | number }
export type DiaEMes = { dia: number; mes: number }
export type ValorDaRegra = string | number | boolean | string[] | Faixa | DiaEMes

export interface RegraDeCampo { campo: string; operador: string; valor?: ValorDaRegra }
export type Quantos = 'ao_menos_um' | 'nenhum' | 'pelo_menos' | 'no_maximo'
export type ChaveDoRegistro = 'atendimento' | 'pacote' | 'pre_pago' | 'plano' | 'venda_produto'
export interface RegraDeRegistro {
  registro: ChaveDoRegistro
  quantos: Quantos
  n?: number
  /** Todas valem juntas, no mesmo registro. */
  condicoes: RegraDeCampo[]
}
export type Regra = RegraDeCampo | RegraDeRegistro
export interface Publico { juncao: Juncao; regras: Regra[] }

/** Sem regra nenhuma: as clientes ativas da rede. */
export const TODAS_AS_CLIENTES: Publico = { juncao: 'e', regras: [] }

export type TipoDoValor = 'nenhum' | 'numero' | 'texto' | 'lista' | 'faixa' | 'faixa_de_datas' | 'dia_mes' | 'mes' | 'dia' | 'dias' | 'meses' | 'data'
export interface CampoDoCatalogo { chave: string; registro: ChaveDoRegistro | null; assunto: string; rotulo: string; tipo: string; fonte: string | null }
export interface OperadorDoCatalogo { tipo: string; operador: string; rotulo: string; valor: TipoDoValor }
export interface RegistroDoCatalogo { chave: ChaveDoRegistro; rotulo: string; plural: string; genero: 'm' | 'f' }
export interface Opcao {
  valor: string; rotulo: string
  /** Só para dar nome ao que já foi escolhido: não aparece para escolher. */
  soNome?: boolean
}
export interface Catalogo {
  campos: CampoDoCatalogo[]
  operadores: OperadorDoCatalogo[]
  registros: RegistroDoCatalogo[]
  fontes_fixas: Record<string, Opcao[]>
}
/** As opções de cada fonte da rede (procedimentos, tags, unidades…). */
export type OpcoesDaRede = Record<string, Opcao[]>

export const ehDeRegistro = (r: Regra): r is RegraDeRegistro => 'registro' in r
export const campoDe = (c: Catalogo, chave: string, registro: string | null) =>
  c.campos.find(x => x.chave === chave && x.registro === registro)
export const operadorDe = (c: Catalogo, tipo: string, operador: string) =>
  c.operadores.find(x => x.tipo === tipo && x.operador === operador)

const inteiro = (v: unknown, de: number, ate: number) => typeof v === 'number' && Number.isInteger(v) && v >= de && v <= ate
function dataQueExiste(v: unknown): v is string {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}
const DIAS_DO_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function faltaNoValor(tipo: TipoDoValor, v: ValorDaRegra | undefined): string | null {
  const par = (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {}) as { de?: unknown; ate?: unknown; dia?: unknown; mes?: unknown }
  switch (tipo) {
    case 'nenhum': return null
    case 'texto':  return typeof v === 'string' && v.trim() ? null : 'Preencha o texto.'
    case 'numero': return typeof v === 'number' && Number.isFinite(v) ? null : 'Preencha o número.'
    case 'lista':  return Array.isArray(v) && v.length ? null : 'Escolha ao menos uma opção.'
    case 'dias':   return inteiro(v, 0, 36500) ? null : 'Preencha o número de dias.'
    case 'meses':  return inteiro(v, 0, 1200) ? null : 'Preencha o número de meses.'
    case 'mes':    return inteiro(v, 1, 12) ? null : 'Escolha o mês.'
    case 'dia':    return inteiro(v, 1, 31) ? null : 'Preencha o dia, de 1 a 31.'
    case 'data':   return dataQueExiste(v) ? null : 'Preencha a data.'
    case 'dia_mes':
      return inteiro(par.mes, 1, 12) && inteiro(par.dia, 1, DIAS_DO_MES[(par.mes as number) - 1]!) ? null : 'Preencha um dia que existe no mês.'
    case 'faixa':
      if (typeof par.de !== 'number' || typeof par.ate !== 'number' || !Number.isFinite(par.de) || !Number.isFinite(par.ate)) return 'Preencha os dois números.'
      return par.de <= par.ate ? null : 'A faixa começa depois de onde termina.'
    case 'faixa_de_datas':
      if (!dataQueExiste(par.de) || !dataQueExiste(par.ate)) return 'Preencha as duas datas.'
      return par.de <= par.ate ? null : 'A faixa começa depois de onde termina.'
  }
}

function faltaNaCondicao(r: RegraDeCampo, registro: string | null, c: Catalogo): string | null {
  const campo = campoDe(c, r.campo, registro)
  if (!campo) return 'Escolha o dado.'
  const op = operadorDe(c, campo.tipo, r.operador)
  if (!op) return 'Escolha a comparação.'
  return faltaNoValor(op.valor, r.valor)
}

/** O que falta para a regra valer; nulo quando está completa. */
export function regraIncompleta(regra: Regra, catalogo: Catalogo): string | null {
  if (!ehDeRegistro(regra)) return faltaNaCondicao(regra, null, catalogo)
  if (['pelo_menos', 'no_maximo'].includes(regra.quantos) && !inteiro(regra.n, 0, 1_000_000)) return 'Preencha quantos.'
  for (const cond of regra.condicoes) {
    const falta = faltaNaCondicao(cond, regra.registro, catalogo)
    if (falta) return falta
  }
  return null
}
