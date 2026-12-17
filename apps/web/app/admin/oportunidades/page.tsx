import { assertPermission, can, assertRecurso, temRecurso } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { motivosDaRede } from '@/lib/crm/motivos-perda'
import { origensDaRede } from '@/lib/crm/origens'
import { createAdminClient } from '@/lib/supabase/admin'
import { unidadesAtivas } from '@/lib/branches'
import { seedDefaultFunnel, listAllStages } from '@/lib/crm/funis'
import { getFunilDoQuadro } from '@/lib/metrics/queries'
import { funilDoDashboard } from '@/lib/crm/funil-do-dashboard'
import { funilLembrado } from '@/lib/crm/funil-lembrado-no-servidor'
import { resumoDoFunil } from '@/lib/metrics/resultado'
import { getCachedNetworkProcedures } from '@/lib/cached-queries'
import { atividadeDasPessoas } from '@/lib/crm/atividade-da-pessoa'
import { nomesDasPessoas, nomeNoCard, emailsDasPessoas } from '@/lib/crm/nome-da-pessoa'
import { sinaisDasClientes, compraNoCard } from '@/lib/crm/sinais-do-card'
import type { ComponentProps } from 'react'
import { CRMBoard } from '@/components/branch/crm-board'
import { tagsAtivasDaRede, comAsArquivadasEmUso } from '@/lib/tags/vocabulario'
import { EMBED_TAGS_DA_PESSOA, tagsDaPessoaDaOportunidade } from '@/lib/tags/pessoa'
import { CRMLeadModal } from '@/components/branch/crm-lead-modal'
import { pessoaParaNovoLead } from '@/lib/crm/pessoa-para-novo-lead'
import { CRMStageSettings } from '@/components/branch/crm-stage-settings'
import { ResumoDoQuadro } from '@/components/branch/crm-resumo-do-quadro'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { UserPlus } from 'lucide-react'
import { lerTodas } from '@/lib/db'
import { avisoDosFunis, mexeNaConfigDaRede, PEDIDO_DE_CONFIGURAR_FUNIS } from '@/lib/configuracao-da-rede'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** O que a tela lê do lead; o resto do select passa adiante como veio. */
type LeadLido = Record<string, unknown> & {
  contato_id: string
  client_id:  string | null
  // As tags são da PESSOA (crm-inbox.md §9.2.1): a ficha, ou o contato.
  pessoa_ficha?:   { tags: string[] | null } | null
  pessoa_contato?: { tags: string[] | null } | null
  users:      { name: string; is_active: boolean } | null
}

export default async function AdminOportunidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ funil?: string; lead?: string; contato?: string; configurar?: string }>
}) {
  const ctx = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'oportunidades')
  assertPermission(ctx, 'crm', 'VIEW')

  const { funil: rawFunil, lead: rawLead, contato: rawContato, configurar: rawConfigurar } = await searchParams
  // `?lead=` abre o card (a busca universal entra por aqui). Só serve se for um
  // id; o alcance é o da lista abaixo — lead que ela não carrega não abre.
  const leadAberto = rawLead && UUID.test(rawLead) ? rawLead : null

  // Unidades da rede
  const admin    = createAdminClient()
  const branches = await unidadesAtivas(ctx.tenantId!)

  const canEdit = can(ctx, 'crm', 'MANAGE')
  // `?contato=` (a busca universal, A15): o "Novo lead" abre com a pessoa do
  // CRM sem oportunidade — os dados dela vêm daqui, da rede da sessão.
  const novoDaPessoa = canEdit && rawContato && UUID.test(rawContato)
    ? await pessoaParaNovoLead(ctx.tenantId!, rawContato) : null
  // Configurar funis (funis, etapas, motivos de perda) é configuração da
  // rede: Configurações em Gerenciar (D-1, decisão do Heitor, 2026-10-29) e,
  // desde 18/11, só a Admin da rede ("só pela conta admin").
  const podeConfigurar = can(ctx, 'settings', 'MANAGE') && mexeNaConfigDaRede(ctx)
  // R91 (o Heitor, 04/12): a nota diz a frase da configuração da rede e quem muda.
  // Só onde a pessoa tenta configurar os funis, o `?configurar=funis` (o Heitor, 17/12, fora da lista).
  const avisoFunis = rawConfigurar === PEDIDO_DE_CONFIGURAR_FUNIS
    ? avisoDosFunis(ctx, mexeNaConfigDaRede(ctx) ? [] : await adminsAtivasDaRede(ctx.tenantId!)) : null

  // -- Funis e etapas --
  const funnels     = await seedDefaultFunnel(ctx.tenantId!)
  // Os motivos de perda: levar o card à etapa perdida pergunta o motivo.
  // Todos (a configuração reativa os desligados); o quadro pergunta só os ativos.
  const motivosTodos  = await motivosDaRede(createAdminClient(), ctx.tenantId!, true)
  const motivosDePerda = motivosTodos.filter(m => m.ativo)
  const ativos      = funnels.filter(f => f.archived_at === null)
  // A28 da 23ª: sem `?funil=`, o último escolhido (A34) e, sem ele, o padrão
  // — que, vazio, cede ao primeiro funil com oportunidade (a regra do
  // Dashboard, A30 da 20ª).
  const { funil: escolhido, etapas: doQuadro } = await funilDoDashboard({
    funis: ativos, pedido: rawFunil, lembrado: await funilLembrado(),
    lerFunil: funnelId => getFunilDoQuadro({ tenantId: ctx.tenantId!, funnelId }),
    total: e => resumoDoFunil(e).total,
  })
  const selecionado = escolhido ?? funnels[0]

  const allStages = await listAllStages(ctx.tenantId!)
  const stages    = allStages.filter(s => s.funnel_id === selecionado?.id)
  const stageIds  = stages.map(s => s.id)

  const allProcs = await getCachedNetworkProcedures(ctx.tenantId!)

  const procedures = allProcs.map(p => ({ id: p.id as string, name: p.name as string }))

  // O lead é da REDE (`branch_id` nulo). Filtra pelas etapas do funil aberto —
  // funil sem etapa não tem o que buscar, e `.in()` com lista vazia vira
  // condição inválida no PostgREST.
  let leadsRaw: LeadLido[] = []
  if (stageIds.length > 0) {
    // Todas, em páginas (2026-10-22): o PostgREST corta em 1000, e os cards
    // mais antigos sumiam das colunas — e os números do topo, contados daqui.
    leadsRaw = (await lerTodas((de, ate) =>
      admin
        .from('leads')
        .select(`
          id, name, phone, email, social_media, source,
          crm_stage_id, notes, client_id, created_at, value, ${EMBED_TAGS_DA_PESSOA},
          owner_id, users(name, is_active), contato_id,
          motivo_perda_id, motivo_perda_obs, crm_motivos_perda(nome), retornar_em, retornar_obs,
          lead_procedures(procedure_id, procedures(name, price))
        `)
        .eq('tenant_id', ctx.tenantId!)
        .in('crm_stage_id', stageIds)
        .order('created_at', { ascending: false }).order('id').range(de, ate),
    'carregar as oportunidades')) as unknown as LeadLido[]
  }

  // A atividade da PESSOA dona de cada lead — de todas as threads dela, não só
  // da que a oportunidade nasceu (ver `atividadeDasPessoas`).
  const atividade = await atividadeDasPessoas(
    ctx.tenantId!, leadsRaw.map(l => l.contato_id),
  )
  // A18 da 27ª (o Heitor, 24/11, "1"): o nome do card é o da PESSOA, não a cópia.
  const nomes = await nomesDasPessoas(ctx.tenantId!, leadsRaw.map(l => l.contato_id))
  // A9 da 51ª: o e-mail da PESSOA, para o "Cadastrar como cliente" do card (o card mostra a cópia dele).
  const emails = await emailsDasPessoas(ctx.tenantId!, leadsRaw.map(l => l.contato_id))
  // A18 da 7ª simulação: o próximo agendamento e a compra da cliente ligada —
  // o card diz "Agendado…" e SUGERE o Ganho (nenhum card anda sozinho).
  const sinais = await sinaisDasClientes(ctx.tenantId!, leadsRaw.map(l => l.client_id as string | null).filter((x): x is string => !!x))
  const desfechoDaEtapa = (etapa: unknown) => allStages.find(st => st.id === etapa)?.outcome ?? null
  const leads = leadsRaw.map(l => {
    const { users: dono, contato_id: pessoa, ...rest } = l
    // As tags da pessoa vão em `tags`; os embeds não seguem para a tela.
    delete rest.pessoa_ficha
    delete rest.pessoa_contato
    const ativ = atividade.get(pessoa)
    const compra = l.client_id ? compraNoCard(l as unknown as { created_at: string }, sinais.get(l.client_id as string), desfechoDaEtapa(l.crm_stage_id)) : null
    return {
      ...rest,
      name:                nomeNoCard(nomes.get(pessoa), rest.name as string),
      tags:                tagsDaPessoaDaOportunidade(l),
      email_da_pessoa:     emails.get(pessoa) ?? null,
      owner_name:          dono?.name ?? null,
      owner_ativo:         dono ? dono.is_active : null,
      last_interaction_at: ativ?.last_interaction_at ?? null,
      awaiting_since:      ativ?.awaiting_since ?? null,
      // A18: o que o card diz da cliente ligada (lib/crm/sinais-do-card).
      proximo_agendamento: l.client_id ? sinais.get(l.client_id as string)?.proximoAgendamento ?? null : null,
      proximo_agendamento_fuso: l.client_id ? sinais.get(l.client_id as string)?.proximoAgendamentoFuso ?? null : null,
      // D2 da 30ª: o vendido vale também com o card GANHO (só a sugestão é do aberto).
      compra:              compra?.compra ?? null,
      compra_valor:        compra?.compraValor ?? null,
      branch_slug:         null,
    }
  })

  // Os números do topo vêm de lib/metrics — a mesma conta do dashboard e dos
  // Relatórios (D10, 2026-10-28) —, no recorte do quadro: o funil de agora.
  // Contados no banco, não na lista.
  const stats = resumoDoFunil(selecionado && stageIds.length > 0
    ? doQuadro ?? await getFunilDoQuadro({ tenantId: ctx.tenantId!, funnelId: selecionado.id })
    : [])

  return (
    <div className="crm-page" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* O SINAL do quadro, não os dados: leads, etapas e funis marcam
          `crm_quadro_sinais` por gatilho, e a página recarrega pelo servidor,
          com o alcance de sempre (migration 20260928000006). */}
      <RealtimeRefresher tables={['crm_quadro_sinais']} filter={`tenant_id=eq.${ctx.tenantId}`} />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
            Oportunidades
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>
            <ResumoDoQuadro stats={stats} />
            {' · '}{branches.length} {branches.length === 1 ? 'unidade' : 'unidades'}
          </p>
          {/* A18 da 18ª: sem o "Configurar funis", a frase diz de quem são os funis; só a quem pediu para configurá-los (17/12). */}
          {avisoFunis && (
            <p data-aviso-dos-funis style={{ color: 'var(--text-faint)', fontSize: 'var(--text-2xs)', marginTop: 4 }}>
              {avisoFunis}
            </p>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {podeConfigurar && branches.length > 0 && (
            <CRMStageSettings
              motivos={motivosTodos}
              origens={podeConfigurar ? await origensDaRede(createAdminClient(), ctx.tenantId!, true) : []}
              slug=""
              funnels={funnels}
              stages={allStages}
              activeFunnelId={selecionado?.id ?? ''}
            />
          )}
          {canEdit && branches.length > 0 && (
            <>
              <CRMLeadModal
                branches={branches}
                stages={allStages}
                funnels={ativos}
                funnelId={selecionado?.id ?? ''}
                initialStageId={stages[0]?.id}
                procedures={procedures}
                novoDaPessoa={novoDaPessoa}
                trigger={
                  <button type="button" className="btn-primary" data-tour="oportunidades-nova">
                    <UserPlus size={15} />
                    Nova oportunidade
                  </button>
                }
              />
            </>
          )}
        </div>
      </div>

      {branches.length === 0 ? (
        <div className="card" style={{ padding: '56px 24px', textAlign: 'center' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
            Nenhuma unidade ativa cadastrada.
          </p>
        </div>
      ) : (
        <>
          <CRMBoard
        motivos={motivosDePerda}
            initialLeads={leads as unknown as ComponentProps<typeof CRMBoard>['initialLeads']}
            stages={stages}
            allStages={allStages}
            funnels={ativos}
            funnelId={selecionado?.id ?? ''}
            procedures={procedures}
            branchId=""
            slug=""
            networkMode
            branches={branches}
            leadAberto={leadAberto}
            podeAgendar={can(ctx, 'crm', 'MANAGE') && can(ctx, 'agenda', 'MANAGE') && temRecurso(ctx, 'agenda')}
            podeMover={can(ctx, 'crm', 'MANAGE')}
            tagsDaRede={await comAsArquivadasEmUso(ctx.tenantId!, tagsAtivasDaRede(ctx.tenantId!))}
            podeCadastrarCliente={can(ctx, 'clients', 'MANAGE')}
          />
        </>
      )}
    </div>
  )
}
