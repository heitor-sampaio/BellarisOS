/**
 * O serviço "Custos Cron" (desenho de 2026-12-26): uma vez por dia lê na API
 * da Railway o consumo do ciclo aberto e dos dois últimos fechados, e entrega
 * ao Sistema SÓ os números (`POST /api/cron/custos-railway`).
 *
 * É o único lugar com `RAILWAY_API_TOKEN`: a Railway não tem chave só de
 * leitura, e esta também altera e apaga serviços. Por isso o serviço não tem
 * endereço na internet, só faz consultas, e a chave não vai ao Sistema, ao app
 * da rede, ao log nem à mensagem de erro (tests/custos-servico-da-railway).
 *
 * As consultas e as medidas são as do CLI oficial (railwayapp/cli).
 * Sai com código 1 na falha, para a execução ficar vermelha no painel.
 */
const API = 'https://backboard.railway.com/graphql/v2'
const MEDIDAS = ['MEMORY_USAGE_GB', 'CPU_USAGE', 'NETWORK_TX_GB', 'DISK_USAGE_GB', 'BACKUP_USAGE_GB']
const CICLOS_FECHADOS = 2
/** A Railway não responde consumo que começou há mais de 90 dias (o CLI recusa o período). */
const NOVENTA_DIAS = 90 * 24 * 60 * 60 * 1000

const DO_CICLO = `query CicloDaConta($ws: String!) {
  workspace(workspaceId: $ws) { customer {
    billingPeriod { start end }
    invoices { periodStart periodEnd total status }
  } }
}`
const DO_CONSUMO = `query Consumo($ws: String!, $medidas: [MetricMeasurement!]!, $startDate: DateTime!, $endDate: DateTime!) {
  usage(workspaceId: $ws, measurements: $medidas, groupBy: [PROJECT_ID], startDate: $startDate, endDate: $endDate, includeDeleted: true) {
    measurement value tags { projectId }
  }
}`

const semSegredo = (texto, env) => [env.RAILWAY_API_TOKEN, env.CRON_SECRET].filter(Boolean)
  .reduce((t, s) => t.split(s).join('***'), String(texto)).slice(0, 300)

async function consultar(env, buscar, query, variables) {
  const r = await buscar(API, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RAILWAY_API_TOKEN}` },
    body: JSON.stringify({ query, variables }),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j?.data || j.errors?.length) {
    throw new Error(semSegredo(`a Railway recusou a consulta (${r.status}): ${j?.errors?.[0]?.message ?? 'sem detalhe'}`, env))
  }
  return j.data
}

/** Meses para trás no mesmo dia (ou no último do mês, se ele não existe). */
function mesesAntes(iso, n) {
  const d = new Date(iso)
  const dia = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - n)
  d.setUTCDate(Math.min(dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()))
  return d.toISOString()
}

/** A data da fatura vem como texto: ISO ou segundos desde 1970. */
const diaDe = v => {
  const d = /^\d+$/.test(String(v)) ? new Date(Number(v) * 1000) : new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

export async function lerRailway(env, buscar = fetch, agora = new Date()) {
  const { workspace } = await consultar(env, buscar, DO_CICLO, { ws: env.CUSTOS_WORKSPACE_ID })
  const { billingPeriod, invoices } = workspace.customer
  const janelas = [{ inicio: new Date(billingPeriod.start).toISOString(), fim: new Date(billingPeriod.end).toISOString(), fechado: false }]
  for (let i = 1; i <= CICLOS_FECHADOS; i++) {
    janelas.push({ inicio: mesesAntes(billingPeriod.start, i), fim: mesesAntes(billingPeriod.start, i - 1), fechado: true })
  }
  const ler = async j => {
    const { usage } = await consultar(env, buscar, DO_CONSUMO, {
      ws: env.CUSTOS_WORKSPACE_ID, medidas: MEDIDAS, startDate: j.inicio, endDate: j.fechado ? j.fim : agora.toISOString(),
    })
    const projeto = {}
    const conta = {}
    for (const u of usage) {
      conta[u.measurement] = (conta[u.measurement] ?? 0) + u.value
      if (u.tags?.projectId === env.CUSTOS_PROJETO_ID) projeto[u.measurement] = (projeto[u.measurement] ?? 0) + u.value
    }
    const fatura = j.fechado
      ? invoices.find(f => f.status !== 'void' && diaDe(f.periodStart) === j.inicio.slice(0, 10) && diaDe(f.periodEnd) === j.fim.slice(0, 10))
      : null
    return { ...j, projeto, conta, faturaCentavos: Number.isInteger(fatura?.total) ? fatura.total : null }
  }
  const lidos = await Promise.all(janelas
    .filter(j => agora.getTime() - Date.parse(j.inicio) <= NOVENTA_DIAS)
    // O fechado que falha fica para amanhã, com o valor que já tem; o aberto falha a execução.
    .map(j => j.fechado ? ler(j).catch(() => null) : ler(j)))
  return lidos.filter(c => c && Object.values(c.projeto).some(v => v > 0))
}

/** @param {Record<string, string | undefined>} env @param {typeof fetch} buscar @param {{ log: (t: string) => void, error: (t: string) => void }} log */
export async function rodar(env, buscar = fetch, log = console, agora = new Date()) {
  const faltam = ['RAILWAY_API_TOKEN', 'CUSTOS_WORKSPACE_ID', 'CUSTOS_PROJETO_ID', 'SISTEMA_URL', 'CRON_SECRET'].filter(v => !env[v]?.trim())
  if (faltam.length) {
    log.error(`[erro] faltam as variáveis: ${faltam.join(', ')}`)
    return 1
  }
  try {
    const ciclos = await lerRailway(env, buscar, agora)
    if (!ciclos.length) throw new Error('a Railway não devolveu consumo do projeto')
    const r = await buscar(`${env.SISTEMA_URL.replace(/\/+$/, '')}/api/cron/custos-railway`, {
      method: 'POST', signal: AbortSignal.timeout(60_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CRON_SECRET}` },
      body: JSON.stringify({ ciclos }),
    })
    const corpo = (await r.text()).slice(0, 300)
    if (!r.ok) throw new Error(`o Sistema respondeu ${r.status}: ${corpo}`)
    log.log(`[ok] ${ciclos.length} ciclo(s) entregue(s) ao Sistema ${corpo}`)
    return 0
  } catch (e) {
    log.error(`[erro] ${semSegredo(e instanceof Error ? e.message : e, env)}`)
    return 1
  }
}

const chamadoDireto = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())
if (chamadoDireto) process.exit(await rodar(process.env))
