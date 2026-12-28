import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { reaisDe } from '@estetica-os/nucleo/lib/redes/valor'
import { cotacaoDoDolar, dolares, reaisEstimados } from '@estetica-os/nucleo/lib/planos/custo-do-copilot'
import { custoRealDaOpenai } from '@estetica-os/nucleo/lib/planos/custo-real-da-openai'
import { historicoDoCopilot, mesDeBrasilia, mesesAte } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { gastoDoCopilotPorMes } from '@/lib/custos/copilot'
import { montarRelatorio, porcentagem, type RelatorioDoBanco } from '@/lib/relatorios/comercial'

/** Quantas redes há em cada situação: eram do Painel, antes do Início de 28/12/2026. */
interface IndicadoresDasRedes {
  ativas: number; suspensas: number; desligadas: number; novas_mes: number; canceladas: number; canceladas_mes: number
}

/**
 * Os relatórios comerciais: as assinaturas do BellarisOS (o Heitor, 02/12:
 * "quero saber MMR, LTV e todas as informações de controle comercial do
 * sistema em relação a assinantes"). O banco agrega
 * (`plataforma_relatorio_comercial`), sem as redes de teste ([e2e]) nem as de
 * simulação ([sim]); as contas saem de `lib/relatorios/comercial.ts`. O E2E vê
 * as dele com `?teste=1`, e só as de um grupo com `&grupo=…`.
 * O gasto com tokens do Copilot é o dos Custos (o real da OpenAI quando há), em
 * reais pela `COTACAO_DOLAR`; com `?teste=1`, o estimado das redes do cenário.
 */
export default async function RelatoriosPage({ searchParams }: {
  searchParams: Promise<{ teste?: string; grupo?: string }>
}) {
  await getPlatformContext({ verSistema: true })
  const params = await searchParams
  const comTeste = params.teste === '1'
  const quais = { p_somente_teste: comTeste, p_grupo: comTeste && params.grupo ? params.grupo : null }
  const admin = createAdminClient()
  const atual = mesDeBrasilia()
  const [dados, indicadores, real, estimado] = await Promise.all([
    ler(admin.rpc('plataforma_relatorio_comercial', quais), 'calcular o relatório comercial') as Promise<RelatorioDoBanco | null>,
    ler(admin.rpc('plataforma_indicadores', quais), 'calcular os indicadores da plataforma') as Promise<Partial<IndicadoresDasRedes> | null>,
    comTeste ? null : custoRealDaOpenai(mesesAte(atual, 12).sort()[0]!),
    // A fatura da OpenAI é de todas as redes, as de teste também.
    comTeste ? null : historicoDoCopilot(admin, atual, 12, () => true),
  ])
  const i = indicadores ?? {}
  const r = montarRelatorio(dados ?? {
    agora: {
      mrr: 0, pagantes: 0, em_atraso: 0, mrr_em_atraso: 0, vencido: 0, cortesia: 0, sem_cobranca: 0,
      valor_sem_cobranca: 0, em_teste: 0, testes_encerrados_12m: 0, convertidas_12m: 0,
    },
    por_plano: [], meses: [],
  }, estimado ? {
    gasto: gastoDoCopilotPorMes(real, estimado, atual),
    estimado: Object.fromEntries(estimado.map(e => [e.mes, e.custoUsd])),
  } : undefined)
  const a = r.agora
  const cotacao = cotacaoDoDolar(process.env.COTACAO_DOLAR)
  const emReais = (usd: number | null) => usd == null ? '—' : reaisEstimados(usd, cotacao)

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Receita</h1>
          <p className="suporte-sub">As assinaturas do BellarisOS</p>
        </div>
      </div>

      <div className="sistema-kpis">
        <div className="card-brand sistema-kpi" data-kpi="mrr">
          <p className="overline">MRR</p>
          <p className="sistema-kpi-valor">{reaisDe(r.mrr)}</p>
          <p className="sistema-kpi-nota">ARR {reaisDe(r.arr)}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="pagantes">
          <p className="overline">Redes pagantes</p>
          <p className="sistema-kpi-valor">{r.pagantes}</p>
          <p className="sistema-kpi-nota">{a.em_teste} em teste</p>
        </div>
        <div className="card sistema-kpi" data-kpi="ticket">
          <p className="overline">Ticket médio</p>
          <p className="sistema-kpi-valor">{reaisDe(r.ticketMedio)}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="churn">
          <p className="overline">Churn mensal</p>
          <p className="sistema-kpi-valor">{porcentagem(r.churnMensal)}</p>
          <p className="sistema-kpi-nota">últimos 6 meses</p>
        </div>
        <div className="card sistema-kpi" data-kpi="ltv">
          <p className="overline">LTV</p>
          <p className="sistema-kpi-valor">{reaisDe(r.ltv)}</p>
          <p className="sistema-kpi-nota">ticket médio ÷ churn</p>
        </div>
        <div className="card sistema-kpi" data-kpi="conversao">
          <p className="overline">Conversão do teste</p>
          <p className="sistema-kpi-valor">{porcentagem(r.conversao)}</p>
          <p className="sistema-kpi-nota">{a.convertidas_12m} de {a.testes_encerrados_12m} em 12 meses</p>
        </div>
        <div className="card sistema-kpi" data-kpi="atraso">
          <p className="overline">MRR em atraso</p>
          <p className="sistema-kpi-valor">{reaisDe(a.mrr_em_atraso)}</p>
          <p className="sistema-kpi-nota">{a.em_atraso} {a.em_atraso === 1 ? 'rede' : 'redes'} · {reaisDe(a.vencido)} vencido</p>
        </div>
        <div className="card sistema-kpi" data-kpi="sem-cobranca">
          <p className="overline">Sem cobrança</p>
          <p className="sistema-kpi-valor">{a.cortesia + a.sem_cobranca}</p>
          <p className="sistema-kpi-nota">{a.cortesia} cortesia · {a.sem_cobranca} sem cobrança ({reaisDe(a.valor_sem_cobranca)})</p>
        </div>
        <div className="card sistema-kpi" data-kpi="em-dia">
          <p className="overline">Em dia</p>
          <p className="sistema-kpi-valor">{i.ativas ?? 0}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="suspensas">
          <p className="overline">Suspensas</p>
          <p className="sistema-kpi-valor">{i.suspensas ?? 0}</p>
          <p className="sistema-kpi-nota">{i.desligadas ?? 0} desligadas à mão</p>
        </div>
        <div className="card sistema-kpi" data-kpi="novas">
          <p className="overline">Novas no mês</p>
          <p className="sistema-kpi-valor">{i.novas_mes ?? 0}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="canceladas">
          <p className="overline">Canceladas no mês</p>
          <p className="sistema-kpi-valor">{i.canceladas_mes ?? 0}</p>
          <p className="sistema-kpi-nota">{i.canceladas ?? 0} no total</p>
        </div>
        <div className="card sistema-kpi" data-kpi="tokens">
          <p className="overline">Gasto com tokens no mês</p>
          <p className="sistema-kpi-valor" data-usd={r.copilot.usd ?? undefined}>{emReais(r.copilot.usd)}</p>
          <p className="sistema-kpi-nota">{r.copilot.usd == null ? 'sem custo registrado' : `${dolares(r.copilot.usd)}${r.copilotEstimado ? ' estimado' : ''}`} · {r.copilot.redes} {r.copilot.redes === 1 ? 'rede usou' : 'redes usaram'}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="tokens-medio">
          <p className="overline">Custo médio de tokens por rede</p>
          <p className="sistema-kpi-valor" data-usd={r.copilot.medioUsd ?? undefined}>{emReais(r.copilot.medioUsd)}</p>
          <p className="sistema-kpi-nota">{r.copilot.medioUsd == null ? 'nenhuma rede usou' : dolares(r.copilot.medioUsd)}</p>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <h2 className="overline suporte-secao-titulo">Mês a mês</h2>
        <table className="cards-mobile suporte-tabela" aria-label="Mês a mês">
          <thead>
            <tr>
              <th>Mês</th><th>MRR no fim</th><th>Novo</th><th>Expansão</th><th>Contração</th><th>Perdido</th>
              <th>Saldo</th><th>Pagantes</th><th>Entraram no teste</th><th>Converteram</th><th>Recebido</th>
              <th>Gasto com tokens</th><th>Médio por rede</th>
            </tr>
          </thead>
          <tbody>
            {r.meses.map(m => (
              <tr key={m.mes} data-mes={m.mes}>
                <td data-label="">{m.rotulo}{m.aberto ? ' (até hoje)' : ''}</td>
                <td data-label="MRR no fim" data-par>{reaisDe(m.mrr_fim)}</td>
                <td data-label="Novo" data-par>{reaisDe(m.novo + m.reativado)}</td>
                <td data-label="Expansão" data-par>{reaisDe(m.expansao)}</td>
                <td data-label="Contração" data-par>{reaisDe(m.contracao)}</td>
                <td data-label="Perdido" data-par>{reaisDe(m.perdido)}{m.perdidas ? ` (${m.perdidas})` : ''}</td>
                <td data-label="Saldo" data-par>{reaisDe(m.saldo)}</td>
                <td data-label="Pagantes" data-par>{m.pagantes_fim}</td>
                <td data-label="Entraram no teste" data-par>{m.testes_iniciados}</td>
                <td data-label="Converteram" data-par>{m.convertidas}</td>
                <td data-label="Recebido" data-par>{reaisDe(m.recebido)}</td>
                <td data-label="Gasto com tokens" data-par data-usd={m.copilot_usd ?? undefined}>{emReais(m.copilot_usd)}</td>
                <td data-label="Médio por rede" data-par data-usd={m.copilotMedioUsd ?? undefined}>{emReais(m.copilotMedioUsd)}{m.copilot_redes ? ` (${m.copilot_redes})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <h2 className="overline suporte-secao-titulo">Por plano</h2>
        {r.porPlano.length === 0 ? <p className="suporte-vazio">Nenhuma rede pagante.</p> : (
          <table className="cards-mobile suporte-tabela" aria-label="Por plano">
            <thead><tr><th>Plano</th><th>Pagantes</th><th>MRR</th><th>Parte do MRR</th><th>Ticket médio</th></tr></thead>
            <tbody>
              {r.porPlano.map(p => (
                <tr key={p.plano} data-plano={p.plano}>
                  <td data-label="">{p.plano}</td>
                  <td data-label="Pagantes" data-par>{p.pagantes}</td>
                  <td data-label="MRR" data-par>{reaisDe(p.mrr)}</td>
                  <td data-label="Parte do MRR" data-par>{porcentagem(p.parte)}</td>
                  <td data-label="Ticket médio" data-par>{reaisDe(p.ticketMedio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
