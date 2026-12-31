import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { mesDeBrasilia, nomeDoMes } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { dolares, reaisEstimados } from '@estetica-os/nucleo/lib/planos/custo-do-copilot'
import { FiltroNaUrl } from '@/components/sistema/filtro-na-url'
import { CustosDoMes, LancarCusto } from '@/components/sistema/custos-do-sistema'
import { lerCustos, mesesDosCustos } from '@/lib/custos/ler'
import { faltaDe, semOsVaziosDoFim, SERVICOS_FIXOS } from '@/lib/custos/montar'

/**
 * Os CUSTOS da plataforma (o Heitor, 26/12/2026: "alem dos custos com o
 * copilot, temos como ter os custos da infra toda? com railway e supabase?"):
 * o mês por fornecedor, o total, o custo por rede pagante e os últimos 12
 * meses. A Railway vem do serviço Custos Cron, o Supabase e a OpenAI são lidos
 * daqui, e o ADMIN digita o resto. O GERENTE vê.
 */
export default async function CustosPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await getPlatformContext({ verSistema: true })
  const { mes: pedido } = await searchParams
  const atual = mesDeBrasilia()
  const meses = mesesDosCustos(atual)
  const mes = meses.includes(pedido ?? '') ? pedido! : atual
  const { custos, cotacao } = await lerCustos(atual, meses)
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
