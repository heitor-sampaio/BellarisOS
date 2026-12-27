import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { historicoDoCopilot, mesDeBrasilia, mesesAte, nomeDoMes } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { cotacaoDoDolar, dolares, reaisEstimados } from '@estetica-os/nucleo/lib/planos/custo-do-copilot'
import { custoRealDaOpenai } from '@estetica-os/nucleo/lib/planos/custo-real-da-openai'
import { FiltroNaUrl } from '@/components/sistema/filtro-na-url'
import { CustosDoMes, LancarCusto } from '@/components/sistema/custos-do-sistema'
import { custosDoSupabase } from '@/lib/custos/ler-supabase'
import { mesDoCiclo } from '@/lib/custos/railway'
import { custoPeloServidor } from '@/lib/custos/servidor-do-supabase'
import { faltaDe, montarCustos, semOsVaziosDoFim, SERVICOS_FIXOS, type Automatico, type Digitado } from '@/lib/custos/montar'
import type { RelatorioDoBanco } from '@/lib/relatorios/comercial'

/**
 * Os CUSTOS da plataforma (o Heitor, 26/12/2026: "alem dos custos com o
 * copilot, temos como ter os custos da infra toda? com railway e supabase?"):
 * o mês por fornecedor, o total, o custo por rede pagante e os últimos 12
 * meses. A Railway vem do serviço Custos Cron, o Supabase e a OpenAI são lidos
 * daqui, e o ADMIN digita o resto. O GERENTE vê.
 */
const MESES = 12

/** O projeto do BellarisOS no Supabase é o deste banco (`https://<ref>.supabase.co`). */
const projetoDoSupabase = () => new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0]!

type LinhaDaRailway = { ciclo_fim: string; usd: number; origem: Automatico['origem']; lido_em: string }

export default async function CustosPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await getPlatformContext({ verSistema: true })
  const { mes: pedido } = await searchParams
  const atual = mesDeBrasilia()
  const meses = mesesAte(atual, MESES)
  const mes = meses.includes(pedido ?? '') ? pedido! : atual
  const desde = [...meses].sort()[0]!
  const cotacao = cotacaoDoDolar(process.env.COTACAO_DOLAR)
  const admin = createAdminClient()

  const [digitados, ciclos, servidor, relatorio, supabase, real, estimado] = await Promise.all([
    ler(admin.from('platform_custos').select('id, mes, servico, centavos, moeda').gte('mes', desde).order('servico'), 'carregar os custos'),
    ler(admin.from('platform_custos_railway').select('ciclo_fim, usd, origem, lido_em').gte('ciclo_fim', desde).order('ciclo_fim'), 'carregar a Railway'),
    // Uma linha por dia, em 13 meses: cabe numa página.
    ler(admin.from('platform_custos_servidor').select('dia, conexoes, lido_em').gte('dia', mesesAte(atual, MESES + 1).sort()[0]!).order('dia'), 'carregar o servidor do Supabase'),
    ler(admin.rpc('plataforma_relatorio_comercial', { p_somente_teste: false, p_grupo: null }), 'contar as redes pagantes'),
    custosDoSupabase(desde, projetoDoSupabase()),
    custoRealDaOpenai(desde),
    // A fatura da OpenAI é de todas as redes, as de teste também.
    historicoDoCopilot(admin, atual, MESES, () => true),
  ])

  const railway: Record<string, Automatico> = {}
  for (const c of (ciclos ?? []) as LinhaDaRailway[]) {
    railway[mesDoCiclo(c.ciclo_fim)] = { usd: Number(c.usd), origem: c.origem, fecha: c.ciclo_fim, lidoEm: c.lido_em }
  }
  const supabaseCalculado = custoPeloServidor(((servidor ?? []) as { dia: string; conexoes: number; lido_em: string }[])
    .map(l => ({ dia: l.dia, conexoes: l.conexoes, lidoEm: l.lido_em })), new Date())
  const openai: Record<string, Automatico> = {}
  for (const h of estimado) {
    if (real && 'porMes' in real) {
      // A OpenAI devolve zero nos dias sem uso: o mês fechado sem gasto não é um custo.
      if (real.porMes[h.mes] || h.mes === atual) openai[h.mes] = { usd: real.porMes[h.mes] ?? 0, origem: h.mes === atual ? 'ate-agora' : 'real' }
    } else if (h.custoUsd !== null) openai[h.mes] = { usd: h.custoUsd, origem: 'estimado' }
  }
  const pagantes = Object.fromEntries(((relatorio as RelatorioDoBanco | null)?.meses ?? []).map(m => [`${m.mes}-01`, m.pagantes_fim]))

  const custos = montarCustos({ meses, cotacao, agora: new Date(), pagantes, railway, supabase, supabaseCalculado, openai, digitados: (digitados ?? []) as Digitado[] })
  const doMes = custos.find(c => c.mes === mes)!
  const opcoes = meses.map(m => ({ valor: m, rotulo: m === atual ? `Este mês (${nomeDoMes(m)})` : nomeDoMes(m) }))
  const emDolar = (v: number | null) => v === null ? '—' : dolares(v)
  const emReal = (v: number | null) => v === null ? null : `≈ ${reaisEstimados(v, cotacao)}`

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Custos</h1>
          <p className="suporte-sub">{nomeDoMes(mes)}</p>
        </div>
        <div className="suporte-filtros">
          <FiltroNaUrl nome="mes" valor={mes === atual ? '' : mes} rotulo="Mês" opcoes={opcoes.map(o => ({ ...o, valor: o.valor === atual ? '' : o.valor }))} />
          <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
            <LancarCusto mes={mes} meses={opcoes} />
          </fieldset>
        </div>
      </div>

      <div className="sistema-kpis">
        <div className="card-brand sistema-kpi" data-kpi="total" data-usd={doMes.total ?? undefined}>
          <p className="overline">Total no mês</p>
          <p className="sistema-kpi-valor">{emDolar(doMes.total)}</p>
          <p className="sistema-kpi-nota">
            {[emReal(doMes.total), faltaDe(doMes.faltando)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="card sistema-kpi" data-kpi="por-rede">
          <p className="overline">Por rede pagante</p>
          <p className="sistema-kpi-valor">{emDolar(doMes.porRede)}</p>
          <p className="sistema-kpi-nota">
            {[emReal(doMes.porRede), `${doMes.pagantes} ${doMes.pagantes === 1 ? 'rede pagante' : 'redes pagantes'}`].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>

      <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
        <CustosDoMes key={mes} mes={doMes} cotacao={cotacao} />
      </fieldset>

      <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <h2 className="overline suporte-secao-titulo">Histórico</h2>
        <table className="cards-mobile suporte-tabela" aria-label="Histórico">
          <thead>
            <tr><th>Mês</th>{SERVICOS_FIXOS.map(s => <th key={s}>{s}</th>)}<th>Outros</th><th>Total</th><th>Por rede</th></tr>
          </thead>
          <tbody>
            {semOsVaziosDoFim(custos).map(c => {
              const outros = c.linhas.slice(SERVICOS_FIXOS.length)
              return (
                <tr key={c.mes} aria-current={c.mes === mes ? 'true' : undefined}>
                  <td data-label=""><Link href={c.mes === atual ? '/custos' : `/custos?mes=${c.mes}`} className="suporte-link-forte">{nomeDoMes(c.mes)}</Link></td>
                  {c.linhas.slice(0, SERVICOS_FIXOS.length).map(l => <td key={l.servico} data-label={l.servico} data-par>{emDolar(l.usd)}</td>)}
                  <td data-label="Outros" data-par>{outros.length ? dolares(outros.reduce((s, l) => s + (l.usd ?? 0), 0)) : '—'}</td>
                  <td data-label="Total" data-par>
                    <span>
                      <strong>{emDolar(c.total)}</strong>
                      {c.total !== null && c.faltando.length > 0 && <span className="suporte-texto-fraco"> · incompleto</span>}
                    </span>
                  </td>
                  <td data-label="Por rede" data-par>{emDolar(c.porRede)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
