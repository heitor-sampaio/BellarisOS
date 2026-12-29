import { FUNCIONALIDADES_DE_USO, temAbertura } from '@estetica-os/nucleo/lib/uso/catalogo'

/**
 * Os números e a leitura de cada funcionalidade, por REDE: com poucas redes, o
 * total de cliques diria só quem clica mais (o Heitor, 29/12/2026; os cortes são
 * decisão do Claude, no desenho).
 */
export interface LinhaDeUso {
  tenant_id: string; chave: string
  /** O último dia de abertura e de uso no período. */
  abriu_em: string | null; usou_em: string | null
  /** O primeiro uso que a função enxerga (180 dias). */
  usou_desde: string | null
  semanas: number; pessoas: number
}
export interface RedeDoUso { id: string; nome: string; tem: string[] }
export interface UsoNaRede { id: string; nome: string; abriu: boolean; usou: boolean; voltou: boolean; pessoas: number; ultimo: string | null }

/** Na ordem do que pede atenção. */
export const LEITURAS = ['Poucas abrem', 'Poucas usam', 'Abrem e não usam', 'Usam e não voltam', 'Medindo', 'Em uso', 'Poucas redes ainda'] as const
export type Leitura = (typeof LEITURAS)[number]

export interface UsoDaFuncionalidade {
  chave: string; rotulo: string; grupo: string
  /** `abriram` nulo: não tem tela própria. */
  tem: number; abriram: number | null; usaram: number; voltaram: number; pessoas: number
  leitura: Leitura; redes: UsoNaRede[]
}

const REDES_PARA_JULGAR = 5
const PARTE_QUE_ABRE = 0.3
export const DIAS_PARA_JULGAR = 14
const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000)

export function resumoDoUso(linhas: LinhaDeUso[], redes: RedeDoUso[], hoje: string, contaDesde: string | null): UsoDaFuncionalidade[] {
  const noPeriodo = linhas.filter(l => l.abriu_em || l.usou_em)
  const ativas = new Set(noPeriodo.map(l => l.tenant_id))
  const porRede = new Map(noPeriodo.map(l => [`${l.tenant_id} ${l.chave}`, l]))
  const jaMediu = !!contaDesde && dias(contaDesde, hoje) >= DIAS_PARA_JULGAR
  const doPlano = redes.filter(r => ativas.has(r.id))

  return FUNCIONALIDADES_DE_USO.map((f): UsoDaFuncionalidade => {
    let novatas = 0
    const dela = doPlano.filter(r => r.tem.includes(f.chave)).map((r): UsoNaRede => {
      const l = porRede.get(`${r.id} ${f.chave}`)
      const usou = !!l?.usou_em, voltou = usou && l!.semanas > 1
      if (usou && !voltou && l!.usou_desde && dias(l!.usou_desde, hoje) < DIAS_PARA_JULGAR) novatas++
      return {
        id: r.id, nome: r.nome, abriu: usou || !!l?.abriu_em, usou, voltou, pessoas: l?.pessoas ?? 0,
        ultimo: [l?.usou_em, l?.abriu_em].filter(Boolean).sort().at(-1) ?? null,
      }
    }).sort((a, b) => Number(b.voltou) - Number(a.voltou) || Number(b.usou) - Number(a.usou) || Number(b.abriu) - Number(a.abriu) || a.nome.localeCompare(b.nome, 'pt-BR'))

    const quantas = (k: 'abriu' | 'usou' | 'voltou') => dela.filter(r => r[k]).length
    const tem = dela.length, abriram = quantas('abriu'), usaram = quantas('usou'), voltaram = quantas('voltou')
    const comTela = temAbertura(f)
    const leitura = ((): Leitura => {
      if (tem < REDES_PARA_JULGAR) return 'Poucas redes ainda'
      if (!comTela && usaram < tem * PARTE_QUE_ABRE) return 'Poucas usam'
      if (comTela && !jaMediu && usaram < tem * PARTE_QUE_ABRE) return 'Medindo'
      if (comTela && jaMediu && abriram < tem * PARTE_QUE_ABRE) return 'Poucas abrem'
      if (comTela && jaMediu && usaram < abriram / 2) return 'Abrem e não usam'
      if (voltaram < (usaram - novatas) / 2) return 'Usam e não voltam'
      return 'Em uso'
    })()
    return {
      chave: f.chave, rotulo: f.rotulo, grupo: f.grupo, tem, abriram: comTela ? abriram : null, usaram, voltaram,
      pessoas: dela.reduce((s, r) => s + r.pessoas, 0), leitura, redes: dela,
    }
  }).sort((a, b) => LEITURAS.indexOf(a.leitura) - LEITURAS.indexOf(b.leitura) || b.tem - a.tem || b.usaram - a.usaram || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
}
