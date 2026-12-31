import { Suspense, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { contar, ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { mesDeBrasilia } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { reaisDe } from '@estetica-os/nucleo/lib/redes/valor'
import { faltaDe, type MesDeCustos } from '@/lib/custos/montar'
import { lerCustos } from '@/lib/custos/ler'
import { gruposDeAtencao, type ChamadoAberto, type GrupoDeAtencao } from '@/lib/inicio/atencao'
import { lerSituacaoDaInfra } from '@/lib/infra/ler'
import { saudeDaInfra } from '@/lib/infra/situacao'
import { acessosRecentes, novasNaSemana, resultadoDoMes } from '@/lib/inicio/numeros'
import { saudeDosCustos, saudeDosEmails, saudeDosWebhooks, saudeDoWhatsapp, type Saude } from '@/lib/inicio/saude'
import { fatosDoCadastro, type RedeEmTesteDoBanco } from '@/lib/redes/em-teste'
import { DIAS_DO_FUNIL, funilDoCadastro, inicioDoFunil, type ChaveDaEtapa } from '@/lib/redes/funil-do-cadastro'
import type { ContatoCombinado, FaturaDaRede, RedeDaLista } from '@/lib/redes/lista-de-trabalho'
import { apareceNaLista, ehSimulacao } from '@/lib/redes/simulacao'
import type { RelatorioDoBanco } from '@/lib/relatorios/comercial'

/**
 * O INÍCIO: o painel do estado do sistema (o Heitor, 31/12/2026: "um dashboard de
 * resumo geral do estado do sistema"). Cada bloco usa a conta da aba dele e leva a
 * ela. Fora de todo número: [e2e], [sim] e as redes internas. `?teste=1&grupo=…`
 * mostra só as [e2e] daquele grupo: é por onde o E2E confere cada número.
 */
interface Indicadores { total: number; em_teste: number; mrr_centavos: number; recebido_mes_centavos: number }
type NumeroOficial = {
  tenant_id: string; whatsapp_saude: { situacao: string; motivos: { curto: string }[] } | null
}
type CustosDoMes = { mes: MesDeCustos; cotacao: number } | null

const ETAPAS_NO_INICIO: ChaveDaEtapa[] = ['abriu', 'cadastro', 'unidade', 'assinou']
const SETE_DIAS = 7 * 86_400_000

/** Os custos vêm de serviços de fora: a falha deles fica no log e no bloco, sem derrubar o Início. */
async function custosDoMes(): Promise<CustosDoMes> {
  try {
    const atual = mesDeBrasilia()
    const { custos, cotacao } = await lerCustos(atual)
    return { mes: custos.find(c => c.mes === atual)!, cotacao }
  } catch (e) {
    console.error('[inicio] não consegui ler os custos', e)
    return null
  }
}

export default async function InicioPage({ searchParams }: {
  searchParams: Promise<{ teste?: string; grupo?: string }>
}) {
  const ctx = await getPlatformContext({ verSistema: true })
  const params = await searchParams
  const comTeste = params.teste === '1'
  const grupo = comTeste && params.grupo ? params.grupo : null
  const quais = { p_somente_teste: comTeste, p_grupo: grupo }
  const admin = createAdminClient()
  const agora = new Date()
  const desde = new Date(agora.getTime() - SETE_DIAS).toISOString()
  const custos = custosDoMes()

  const [ind, relatorio, todas, internas, contatos, faturas, chamados, numeros, emTeste, abandonaram, config, enviados, comFalha, webhooks, enviosComFalha, infra] = await Promise.all([
    ler(admin.rpc('plataforma_indicadores', quais), 'calcular os indicadores da plataforma') as Promise<Indicadores | null>,
    ler(admin.rpc('plataforma_relatorio_comercial', quais), 'contar as redes pagantes') as Promise<RelatorioDoBanco | null>,
    lerTodas<RedeDaLista & { created_at: string }>((de, ate) => admin.from('tenants')
      .select('id, name, is_active, plan_status, trial_ends_at, em_atraso_desde, created_at')
      .like('name', comTeste ? '[e2e]%' : '%').order('id').range(de, ate), 'listar as redes'),
    lerTodas<{ tenant_id: string }>((de, ate) => admin.from('platform_redes_internas').select('tenant_id')
      .order('tenant_id').range(de, ate), 'listar as redes internas'),
    lerTodas<ContatoCombinado>((de, ate) => admin.from('platform_trial_notes').select('tenant_id, proximo_contato, created_at')
      .order('id').range(de, ate), 'carregar os contatos combinados'),
    lerTodas<FaturaDaRede>((de, ate) => admin.from('subscription_invoices').select('tenant_id, situacao, tenants!inner(plan_status)')
      .eq('removida', false).in('tenants.plan_status', ['past_due', 'suspended']).order('id').range(de, ate), 'carregar as faturas em aberto'),
    lerTodas<ChamadoAberto>((de, ate) => admin.from('support_tickets').select('id, numero, tenant_id, last_message_at')
      .eq('status', 'aberto').order('id').range(de, ate), 'carregar os chamados abertos'),
    lerTodas<NumeroOficial>((de, ate) => admin.from('whatsapp_numbers').select('tenant_id, whatsapp_saude(situacao, motivos)')
      .eq('provider', 'official').eq('is_active', true).is('removido_em', null).order('id').range(de, ate) as never, 'ver a saúde do WhatsApp'),
    lerTodas<RedeEmTesteDoBanco>((de, ate) => admin.rpc('plataforma_redes_em_teste')
      .order('entrou_em', { ascending: false }).order('id').range(de, ate), 'carregar as redes em teste'),
    ler(admin.rpc('plataforma_cadastros_abandonados', { p_desde: inicioDoFunil(agora).toISOString() }),
      'contar quem abriu o cadastro e não enviou') as Promise<number | null>,
    ler(admin.from('platform_settings').select('emails_do_teste_ligados').eq('id', 1).maybeSingle<{ emails_do_teste_ligados: boolean }>(), 'ler a configuração dos e-mails'),
    contar(admin.from('platform_emails_do_teste').select('numero', { count: 'exact', head: true })
      .eq('situacao', 'enviado').gte('enviado_em', desde), 'contar os e-mails enviados'),
    contar(admin.from('platform_emails_do_teste').select('numero', { count: 'exact', head: true })
      .in('situacao', ['falhou', 'recusado']).gte('reservado_em', desde), 'contar os e-mails que falharam'),
    contar(admin.from('platform_webhooks').select('id', { count: 'exact', head: true }).eq('ativo', true), 'contar os webhooks'),
    contar(admin.from('platform_webhook_envios').select('id', { count: 'exact', head: true })
      .eq('situacao', 'falhou').not('webhook_id', 'is', null).gte('created_at', desde), 'contar os webhooks que falharam'),
    lerSituacaoDaInfra(admin),
  ])

  const interna = new Set(internas.map(i => i.tenant_id))
  const conta = (id: string, nome: string) => !interna.has(id) && !ehSimulacao(nome)
    && (comTeste ? nome.startsWith('[e2e]') && (!grupo || nome.includes(grupo)) : apareceNaLista(nome, {}))
  const redes = todas.filter(r => conta(r.id, r.name))
  const daConta = new Set(redes.map(r => r.id))
  const oficiais = numeros.filter(n => daConta.has(n.tenant_id))
  const testes = emTeste.filter(r => conta(r.id, r.nome))

  const grupos = gruposDeAtencao({
    redes, contatos, faturas, chamados, agora,
    parados: oficiais.flatMap(n => n.whatsapp_saude?.situacao === 'parado' ? [{ tenant_id: n.tenant_id, motivos: n.whatsapp_saude.motivos }] : []),
  })
  const quantos = (chave: GrupoDeAtencao['chave']) => grupos.find(g => g.chave === chave)?.linhas.length ?? 0
  const funil = funilDoCadastro(testes.map(fatosDoCadastro), abandonaram ?? 0, agora)
  const etapa = (chave: ChaveDaEtapa) => funil.find(e => e.chave === chave)!
  const pagantes = relatorio?.agora.pagantes ?? 0
  const novas = novasNaSemana(redes.map(r => r.created_at), agora)
  const total = ind?.total ?? 0

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Início</h1>
          <p className="suporte-sub">{total} {total === 1 ? 'rede' : 'redes'}, {novas} {novas === 1 ? 'nova' : 'novas'} em 7 dias</p>
        </div>
        {ctx.podeEditar && <Link href="/redes/nova" className="btn-primary">Nova rede</Link>}
      </div>

      <div className="sistema-kpis inicio-kpis">
        <Numero chave="mrr" href="/relatorios" marca nome="Receita recorrente (MRR)" valor={reaisDe(ind?.mrr_centavos ?? 0)}
          nota={`${pagantes} ${pagantes === 1 ? 'rede pagante' : 'redes pagantes'}`} />
        <Numero chave="em-teste" href="/em-teste" nome="Em teste" valor={ind?.em_teste ?? 0} nota={`${quantos('teste-acabando')} acabam em 7 dias`} />
        <Numero chave="cadastros" href="/em-teste/funil" nome={`Cadastros em ${DIAS_DO_FUNIL} dias`} valor={etapa('cadastro').chegaram}
          nota={`${etapa('abriu').pararam} abriram e desistiram`} />
        <Numero chave="acessaram" href="/em-teste" nome="Acessaram em 7 dias" valor={`${acessosRecentes(testes.map(r => r.ultimo_acesso), agora)} de ${testes.length}`}
          nota="em teste ou recém-saídas" />
      </div>

      <div className="inicio-par">
        <div>
          <Bloco titulo="Precisam de atenção">
            {grupos.every(g => !g.linhas.length) ? <p className="suporte-vazio">Nada pendente.</p> : grupos.map(g => <Motivo key={g.chave} grupo={g} />)}
          </Bloco>
          <Bloco titulo={`Do cadastro à assinatura, ${DIAS_DO_FUNIL} dias`} href="/em-teste/funil">
            <div className="funil-cadastro inicio-funil">
              <ol>
                {ETAPAS_NO_INICIO.map(etapa).map(e => (
                  <li key={e.chave} data-etapa-do-funil={e.chave}>
                    <span className="funil-cadastro-nome">{e.nome}</span>
                    <span className="funil-cadastro-trilho" aria-hidden="true"><span style={{ width: `${e.parte * 100}%` }} /></span>
                    <span className="funil-cadastro-numero">{e.chegaram}</span>
                  </li>
                ))}
              </ol>
            </div>
          </Bloco>
        </div>
        <div>
          <Bloco titulo="Saúde do sistema">
            <LinhaDeSaude chave="infra" nome="Infra" href="/infra" saude={saudeDaInfra(infra.rodada, infra.abertas, agora)} />
            <LinhaDeSaude chave="emails" nome="E-mails do teste" href="/emails"
              saude={saudeDosEmails({ ligados: config?.emails_do_teste_ligados ?? false, enviados, falhas: comFalha })} />
            <LinhaDeSaude chave="whatsapp" nome="WhatsApp oficial" saude={saudeDoWhatsapp(oficiais.map(n => n.whatsapp_saude?.situacao ?? null))} />
            <LinhaDeSaude chave="webhooks" nome="Webhooks" href="/webhooks" saude={saudeDosWebhooks({ ligados: webhooks, falhas: enviosComFalha })} />
            <Suspense fallback={<LinhaDeSaude chave="custos" nome="Leitura dos custos" href="/custos" saude={{ texto: 'lendo…', tom: 'neutro' }} />}>
              <SaudeDosCustos custos={custos} />
            </Suspense>
          </Bloco>
          <Bloco titulo="Dinheiro do mês">
            <Dinheiro chave="recebido" nome="Recebido" href="/relatorios" valor={reaisDe(ind?.recebido_mes_centavos ?? 0)} />
            <Suspense fallback={<><Dinheiro chave="custos" nome="Custos" href="/custos" valor="lendo…" /><Dinheiro chave="resultado" nome="Resultado" valor="lendo…" /></>}>
              <CustosEResultado custos={custos} recebido={ind?.recebido_mes_centavos ?? 0} />
            </Suspense>
          </Bloco>
        </div>
      </div>
    </div>
  )
}

function Numero({ chave, href, nome, valor, nota, marca }: { chave: string; href: string; nome: string; valor: ReactNode; nota: string; marca?: boolean }) {
  return (
    <Link href={href} className={`${marca ? 'card-brand' : 'card'} sistema-kpi`} data-kpi={chave}>
      <p className="overline">{nome}</p>
      <p className="sistema-kpi-valor">{valor}</p>
      <p className="sistema-kpi-nota">{nota}</p>
    </Link>
  )
}

function Bloco({ titulo, href, children }: { titulo: string; href?: string; children: ReactNode }) {
  return (
    <section className="card inicio-bloco" aria-label={titulo}>
      <h2 className="overline suporte-secao-titulo">{href ? <Link href={href}>{titulo}</Link> : titulo}</h2>
      {children}
    </section>
  )
}

function Motivo({ grupo: g }: { grupo: GrupoDeAtencao }) {
  const conteudo = <span><strong className="inicio-quantos">{g.linhas.length}</strong> {g.titulo}</span>
  if (!g.linhas.length) return <div className="inicio-linha" data-motivo={g.chave} data-vazio>{conteudo}</div>
  return (
    <details className="inicio-motivo" data-motivo={g.chave}>
      <summary className="inicio-linha">
        {conteudo}
        <span className="inicio-nota">{g.nota}<ChevronRight size={16} aria-hidden="true" /></span>
      </summary>
      <ul>
        {g.linhas.map(l => (
          <li key={l.id}>
            <Link href={`/redes/${l.rede}`} className="suporte-link-forte">{l.nome}</Link>
            <span className="suporte-texto-fraco">{l.texto}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function LinhaDeSaude({ chave, nome, saude, href }: { chave: string; nome: string; saude: Saude; href?: string }) {
  return (
    <div className="inicio-linha" data-saude={chave}>
      {href ? <Link href={href}>{nome}</Link> : <span>{nome}</span>}
      <span className="sistema-selo" data-tom={saude.tom}>{saude.texto}</span>
    </div>
  )
}

function Dinheiro({ chave, nome, valor, nota, href }: { chave: string; nome: string; valor: string; nota?: string | null; href?: string }) {
  return (
    <div className="inicio-linha" data-dinheiro={chave}>
      {href ? <Link href={href}>{nome}</Link> : <span>{nome}</span>}
      <span className="inicio-nota">{nota}<strong className="inicio-valor">{valor}</strong></span>
    </div>
  )
}

async function SaudeDosCustos({ custos }: { custos: Promise<CustosDoMes> }) {
  return <LinhaDeSaude chave="custos" nome="Leitura dos custos" href="/custos" saude={saudeDosCustos((await custos)?.mes ?? null)} />
}

async function CustosEResultado({ custos, recebido }: { custos: Promise<CustosDoMes>; recebido: number }) {
  const lido = await custos
  const conta = resultadoDoMes(recebido, lido?.mes.total ?? null, lido?.cotacao ?? 0)
  const falta = lido && conta.custos !== null ? faltaDe(lido.mes.faltando) : null
  const valor = (centavos: number | null) => centavos === null ? '—' : `≈ ${reaisDe(centavos)}`
  return (
    <>
      <Dinheiro chave="custos" nome="Custos" href="/custos" valor={valor(conta.custos)} nota={falta} />
      <Dinheiro chave="resultado" nome="Resultado" valor={valor(conta.resultado)} />
    </>
  )
}
