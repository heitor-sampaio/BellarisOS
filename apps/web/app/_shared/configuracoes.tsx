import { getTenantContext, can, temRecurso, alcancaUnidade } from '@/lib/auth'
import { abasForaDoPlano, lerRecursos, limiteDe } from '@estetica-os/nucleo/lib/planos/recursos'
import { modulosForaDoPlanoNosCargos } from '@/lib/cargos/fora-do-plano'
import { usoDoCopilot } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { copilotNoPlano } from '@/lib/copilot/disponivel'
import { createAdminClient } from '@/lib/supabase/admin'
import { RolesEditor } from '@/components/admin/roles-editor'
import type { AppModule, PermissionLevel, ReportTab } from '@estetica-os/types'
import type { ComponentProps } from 'react'
import type { RoleModulePermission } from '@/components/admin/roles-editor'
import { SettingsIntegrations } from '@/components/admin/settings-integrations'
import { SettingsBranches } from '@/components/admin/settings-branches'
import { BranchEditForm } from '@/components/admin/branch-edit-form'
import { SalasDaUnidade, type SalaDaUnidade } from '@/components/admin/salas-da-unidade'
import { falaQueGuardaARecusa, mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { AvisoDaConfigDaRede } from '@/components/shared/aviso-da-config-da-rede'
import { unidadesParaCriar } from '@/lib/unidades/da-tela'
import { Lock } from 'lucide-react'
import { Dica } from '@/components/shared/dica'
import { AtivoAVista } from '@/components/shared/ativo-a-vista'
import { MODULE_LABELS } from '@/lib/permissions'
import { abasDoTopo } from '@/lib/configuracoes/abas-que-faltam'
import type { ItemDeFicha } from '@/components/admin/settings-fichas'
import { AbaDeFichas } from '@/components/admin/aba-de-fichas'
import { SettingsDocumentos } from '@/components/admin/settings-documentos'
import { modelosDaRede, urlsDasImagensDosModelos } from '@/lib/documentos/modelos'
import { envioPelaConversaLigado } from '@/lib/documentos/link-pela-conversa'
import { normalizeFormSchema } from '@/lib/anamnesis'
import type { IntegrationConfig } from '@/actions/integrations'
import { lerGastoNaTela } from '@/lib/whatsapp/gasto'
import { listarNumerosWhatsApp, opcoesDeVinculoDoNumero } from '@/actions/integrations'
import { SettingsLgpd } from '@/components/admin/settings-lgpd'
import { listDataRequests } from '@/actions/lgpd'
import { pedidosDaAbaLgpd } from '@/lib/lgpd/pedidos-da-aba'
import { SettingsAcoesEmLote } from '@/components/admin/settings-acoes-em-lote'
import { ImportarContatos } from '@/app/_shared/importar-contatos'
import { SettingsTags } from '@/components/admin/settings-tags'
import { listarTagsComUso } from '@/actions/tags'
import { acoesEmLote } from '@/lib/lotes/acoes'
import { SettingsGeral } from '@/components/admin/settings-geral'
import { enderecosDoAppDaRede } from '@/lib/unidades/app-da-cliente'
import { lerDadosDaRede } from '@/actions/rede'
import { lerCaixas } from '@/lib/inbox/visibilidade'
import { ler } from '@/lib/db'
import { mascararSegredos } from '@/lib/integracoes/sem-segredo'
import { dadosDaAbaSuporte } from '@/lib/suporte/painel-da-rede'
import { podeIncluirClinico } from '@/lib/suporte/regras'
import { SettingsSuporte } from '@/components/admin/settings-suporte'
import { SettingsAssinatura } from '@/components/admin/settings-assinatura'
import { pedidoVemDoApp } from '@/lib/app-nativo/pedido-do-app'
import { lerAssinatura } from '@/lib/redes/assinatura'
import { planosParaEscolher } from '@/lib/assinatura/planos-para-escolher'
import { falaDaTela, redeTemUmaUnidade } from '@/lib/unidades/uma-so'
import { FidelidadeConfig } from '@/components/admin/fidelidade-config'
import { FidelidadeCatalogo } from '@/components/admin/fidelidade-catalogo'
import { catalogoDeRecompensas } from '@/actions/fidelidade'
import { configDaRede } from '@/lib/fidelidade/leitura'
import { SettingsComissoes } from '@/components/admin/settings-comissoes'
import { configDeComissaoDaRede, profissionaisSemComissao, comissoesDosProdutos } from '@/lib/comissoes/leitura'
import { maquininhasDaRede, taxaDoPixDaRede } from '@/lib/financeiro/vezes-da-rede'
import { maximoDeParcelasDaRede } from '@/lib/financeiro/crediario-da-rede'
import {
  ABAS_DE_CONFIGURACAO, ABAS_DA_REDE, ABAS_DA_UNIDADE, ABAS_DA_REDE_TODA, abaNoPlano, abaLiberada, type ChaveDeAba,
  chaveDaAbaPedida, motivoDaAbaFechada, linkDaAbaNaRede, linksDaAbaNaUnidade, abasSoDaRede, abasEmGrupos, nivelQueAbreAAba, abaInicial, avisoDaRedeNaAba,
  oQueAAbaMostra,
} from '@/lib/configuracoes/abas'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'
import Link from 'next/link'

/**
 * Corpo de Configurações, usado pelos dois portais.
 *
 * Configuração é dado da REDE: cargos, modelos de ficha e integrações valem
 * para todas as unidades. Mesmo assim a tela precisa existir em `/[slug]`,
 * porque quem tem unidade fixa não entra no portal da rede
 * (`app/admin/layout.tsx` redireciona) — e era o que fazia `settings`, `roles`
 * ou `forms` em MANAGE não valerem nada numa gerente de unidade.
 *
 * Quais abas cada portal oferece é decisão da página, não daqui: `/admin` abre
 * todas, a unidade fica sem "Unidades" (o card leva a `/admin/branches`). A
 * "LGPD" está nos dois (D8 da 25ª): o pedido é da cliente, que é da rede, e
 * quem libera o prontuário pode ter só a unidade.
 *
 * Quem não é a Admin da rede (o Heitor, 18/11: a configuração da rede toda é
 * "só pela conta admin"; era quem tinha unidade fixa, H7 de 2026-11-01) abre
 * as abas da rede toda (`ABAS_DA_REDE_TODA`) e lê de quem elas são, sem o
 * editor — a action também recusa (`recusaDaConfigDaRede`). Fica com a
 * permissão a aba Unidade (os dados, o horário e as salas da unidade do portal).
 */

// A lista das abas (e o módulo de cada uma) mora em `lib/configuracoes/abas.ts`,
// que a busca universal também lê.
const TABS = ABAS_DE_CONFIGURACAO
export { ABAS_DA_REDE, ABAS_DA_UNIDADE }
export type { ChaveDeAba }

interface Props {
  /** Prefixo dos links de aba: `/admin/settings` ou `/${slug}/settings`. */
  basePath:         string
  /** Abas que este portal oferece, antes do filtro de permissão. */
  abas:             readonly ChaveDeAba[]
  /** `?tab=` da URL. */
  abaPedida?:       string
  subtitulo:        string
  /** Faixa de aviso acima das abas — a unidade lembra que o dado é da rede. */
  aviso?:           string
  /** Liga o atalho "ver quem tem este cargo", que leva a `/admin/team`. */
  atalhoParaEquipe: boolean
  metaStep?:        string
  metaError?:       string
  metaErrorReason?: string
  /** No portal da unidade: a unidade da tela (a de Importações cadastra nela). */
  unidadeDaTela?:   { id: string; nome: string }
}

type PermissionRow = {
  role_id: string | null
  module: string
  level: PermissionLevel
}

export async function Configuracoes({
  basePath, abas, abaPedida, subtitulo, aviso, atalhoParaEquipe,
  metaStep, metaError, metaErrorReason, unidadeDaTela,
}: Props) {
  const ctx = await getTenantContext()
  // Na rede de uma unidade (PO2), o rótulo que é só a rede é o nome dela, e o aviso de que "muda para
  // todas as unidades" não tem a quem avisar.
  const umaUnidade = await redeTemUmaUnidade(ctx.tenantId!)
  const fala = await falaDaTela(ctx.tenantId)

  const tabs = TABS.filter(t => abas.includes(t.key) && abaLiberada(t, (m, n = nivelQueAbreAAba(m)) => can(ctx, m, n)) && abaNoPlano(t, ctx.plano))

  // O pedido de LGPD esperando a liberação do prontuário aparece no NOME da
  // aba (2026-10-21): só dentro dela, ninguém sabia que havia pedido.
  const lgpdEsperando = tabs.some(t => t.key === 'lgpd')
    ? (await createAdminClient().from('lgpd_requests').select('id', { count: 'exact', head: true })
        .eq('tenant_id', ctx.tenantId!).eq('medical_status', 'pending')).count ?? 0
    : 0
  const rotuloDaAba = (t: (typeof tabs)[number]) => t.key === 'lgpd' && lgpdEsperando > 0 ? `${t.label} (${lgpdEsperando})` : t.label

  // O topo diz o que a pessoa vê: a SDR, que só mexe em Tags e Importações,
  // lia "Cargos, modelos de ficha e integrações" (2026-10-21).
  const subtituloDaTela = fala(tabs.some(t => t.key === 'permissions')
    ? subtitulo
    : abasDoTopo(tabs.map(t => t.label)))

  if (tabs.length === 0) {
    return (
      <div style={{ padding: 40, color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
        Nenhuma configuração disponível para o seu acesso.
      </div>
    )
  }

  const requested = chaveDaAbaPedida(abaPedida) as ChaveDeAba | undefined
  // Cai na primeira aba permitida quando o link aponta para uma que este cargo
  // não acessa — em vez de renderizar a tela vazia.
  // Sem aba pedida, quem não é a Admin da rede abre na primeira que é DELA (a
  // Unidade), não num aviso de que a aba é da rede toda — na ordem da TELA
  // (os grupos; A10 da 34ª: a Admin abria em Unidades com Geral antes).
  const chaveDaPrimeira = abaInicial(tabs, k => mexeNaConfigDaRede(ctx) || !ABAS_DA_REDE_TODA.includes(k))
  const primeira = tabs.find(t => t.key === chaveDaPrimeira) ?? tabs[0]!
  const activeTab: ChaveDeAba =
    requested && tabs.some(t => t.key === requested) ? requested : primeira.key
  // A11 da 12ª (princípio 3): a aba pedida que não abre diz por quê — antes a
  // tela trocava pela primeira, calada (a gerente lia as Tags no lugar das Comissões).
  const abaFechada = requested && requested !== activeTab
    ? motivoDaAbaFechada(requested, {
        noPortal: abas, gerencia: (m, n = nivelQueAbreAAba(m)) => can(ctx, m, n), noPlano: a => abaNoPlano(a, ctx.plano),
        unidadeFixa: ctx.branchId !== null, nomeDoModulo: m => MODULE_LABELS[m],
        abriu: tabs.find(t => t.key === activeTab)?.label ?? primeira.label,
        // A-CONF2 da 25ª: a aba da rede toda diz que é só da Admin da rede, e quem muda.
        souAdmin: mexeNaConfigDaRede(ctx),
        quemMuda: mexeNaConfigDaRede(ctx) ? [] : await adminsAtivasDaRede(ctx.tenantId!),
      })
    : null

  // A1 da 14ª: a aba que só a rede tem leva a /admin, para quem é da rede.
  const linkDaAbaNaRedeFechada = abaFechada && requested
    ? linkDaAbaNaRede(requested, { noPortal: abas, unidadeFixa: ctx.branchId !== null })
    : null
  // D3 da 55ª (CU-08): e a aba que só a unidade tem (a Unidade), pedida na rede,
  // leva à aba de cada unidade ao alcance da pessoa.
  const linksDaAbaFechada = linkDaAbaNaRedeFechada ? [linkDaAbaNaRedeFechada]
    : abaFechada && requested
      ? linksDaAbaNaUnidade(requested, {
          noPortal: abas, gerencia: (m, n = nivelQueAbreAAba(m)) => can(ctx, m, n),
          unidades: (await unidadesParaCriar(ctx.tenantId!)).filter(u => alcancaUnidade(ctx, u.id)),
        })
      : []
  // A1 da 14ª (CLAUDE.md §1, "otimize para a clínica única"): no portal da
  // unidade, quem é da rede tem à mão as abas que só a clínica toda tem
  // (Comissões e taxas, Fidelidade, LGPD…) — antes, só pela busca ou pelo /admin.
  // Quem tem "A rede inteira" sem ser a Admin da rede também: lá ela LÊ a aba (CU-09, CU-01).
  const abasDaRede = unidadeDaTela && ctx.branchId === null
    ? abasSoDaRede((m, n = nivelQueAbreAAba(m)) => can(ctx, m, n), ctx.plano)
    : []

  // Quem não é a Admin da rede (18/11; era a unidade fixa, H7) abre a aba da
  // configuração da rede toda e lê de quem ela é — sem o editor, e sem ler o
  // que só o editor usa. A Geral mostra os dados, só para ler; os Cargos e as
  // Fichas, a lista e a matriz, só para ler (D1 da 66ª; CG-17, o Heitor, 25/11:
  // "a pessoa abre a aba e lê"). Chegar aqui já pediu o módulo da aba no Ver
  // (`abaLiberada`, acima): a leitura é do servidor, depois da trava.
  const { conteudo, soLeitura, daRedeToda } = oQueAAbaMostra(activeTab, mexeNaConfigDaRede(ctx))
  // A5 da 14ª (princípios 3 e 7): a aba da rede toda diz QUEM muda, pelo
  // nome — como o estorno diz quem estorna (A33 da 8ª).
  // Desde 18/11 quem muda é só a Admin da rede ("só pela conta admin").
  const quemMuda = daRedeToda ? await adminsAtivasDaRede(ctx.tenantId!) : []

  // A sessão só lê sinais (o Heitor, 19/11, "vai na 2"): tudo pelo servidor.
  const admin    = createAdminClient()

  // Cada bloco só é buscado quando a aba correspondente está aberta: as demais
  // não usam o dado, e o admin client ignora RLS.
  const wantsRoles = conteudo === 'permissions'
  const wantsForms = conteudo === 'fichas'

  const [allRoles, overrides, abasDeRelatorio, integrationRows, formRows] = await Promise.all([
    // Admin client de propósito: a policy de SELECT em `users` limita quem não
    // é da rede à própria unidade, e a contagem sairia menor do que a real —
    // "0 pessoas" num cargo que tem gente em outra unidade é pior que nada.
    wantsRoles
      ? ler(admin
          .from('tenant_roles')
          .select('id, key, label, is_system, inbox_caixas, users(count)')
          .eq('tenant_id', ctx.tenantId!)
          .order('is_system', { ascending: false })
          .order('created_at')
          // A9 da 10ª: os modelos nascem na mesma transação (o mesmo
          // created_at), e salvar um trocava a ordem entre eles. O nome desempata.
          .order('label').order('id'), 'carregar os cargos')
      : [],
    // Matriz e abas de relatório: uma falha aqui mostraria o cargo SEM
    // permissão nenhuma, e salvar gravaria isso por cima do que existe.
    wantsRoles
      ? ler(admin
          .from('role_permissions')
          .select('role_id, module, level')
          .eq('tenant_id', ctx.tenantId!), 'carregar as permissões dos cargos')
      : [],
    wantsRoles
      ? ler(admin
          .from('role_report_tabs')
          .select('role_id, tab')
          .eq('tenant_id', ctx.tenantId!), 'carregar as abas de relatório dos cargos')
      : [],
    conteudo === 'integrations'
      ? ler(admin
          .from('integration_configs')
          .select('id, provider, config, is_active, updated_at')
          .eq('tenant_id', ctx.tenantId!), 'carregar as integrações')
      : [],
    wantsForms
      ? ler(admin
          .from('forms')
          .select('id, name, schema, is_active')
          .eq('tenant_id', ctx.tenantId!)
          .eq('tipo', 'PROCEDIMENTO')
          .order('created_at'), 'carregar as fichas')
      : [],
  ])

  // A ficha de saúde é da REDE (uma por rede), como as fichas de atendimento: quem
  // abre a aba Fichas a lê, de qualquer abrangência (CG-17, o Heitor, 25/11: "a
  // pessoa abre a aba e lê"; era só quem era da rede, a H7 que o "só pela conta
  // admin" de 18/11 trocou). Mudar segue só da Admin da rede (`soLeitura`, e a
  // action recusa).
  const preAtendimento = wantsForms
    ? await Promise.all([
        ler(admin.from('forms').select('id, name, schema')
          .eq('tenant_id', ctx.tenantId!).eq('tipo', 'PRE_ATENDIMENTO').maybeSingle(), 'carregar a ficha de saúde'),
        ler(admin.from('tenants').select('pre_atendimento_envio, pre_atendimento_validade_meses')
          .eq('id', ctx.tenantId!).single(), 'carregar o envio da ficha de saúde'),
      ])
    : null

  // Só carrega quando a aba está aberta: a lista não é usada nas outras.
  // A lista mostra nomes de clientes e pede Clientes (Ver): sem o módulo, a tela
  // inteira caía em "sem acesso" (2026-10-21). Sem ele, a aba diz o porquê.
  // Quem libera o prontuário (o Prontuário em Gerenciar) vê, sem Clientes, os
  // pedidos com ele à espera (D2 da 39ª; LG-06, LG-08).
  const pedidosDaAba = pedidosDaAbaLgpd((m, n) => can(ctx, m, n))
  const lgpdSemClientes = conteudo === 'lgpd' && pedidosDaAba === 'nenhum'
  const lgpdRequests = conteudo === 'lgpd' && !lgpdSemClientes ? await listDataRequests() : []
  const dadosDoSuporte = conteudo === 'suporte' && !ctx.suporte ? await dadosDaAbaSuporte(ctx.tenantId!) : null
  // A assinatura do BellarisOS (o plano, as faturas): só a aba dela lê.
  const assinatura = conteudo === 'assinatura' ? await lerAssinatura(ctx.tenantId!) : null
  const extrasDaAssinatura = assinatura ? await Promise.all([
    assinatura.assinatura?.planoId
      ? ler(admin.from('platform_plans').select('nome').eq('id', assinatura.assinatura.planoId).maybeSingle(), 'ler o plano')
      : null,
    ler(admin.from('platform_settings').select('dias_de_carencia').eq('id', 1).maybeSingle(), 'ler a carência'),
  ]) : null
  // Os planos para a Admin da rede escolher (só ela muda a assinatura: o Heitor, 18/11).
  const planosDaAba = assinatura && ctx.isNetworkAdmin && !ctx.suporte
    ? await planosParaEscolher(assinatura.assinatura?.planoId
      ? { planoId: assinatura.assinatura.planoId, recursos: assinatura.assinatura.recursos, valorCentavos: assinatura.assinatura.valorCentavos }
      : null)
    : null
  // O uso de cada limite do plano (os ATIVOS), para o "2 de 3" da aba.
  const usoDosLimites = assinatura ? Object.fromEntries(await Promise.all(
    ([['unidades', 'branches'], ['membros', 'users'], ['whatsapp', 'whatsapp_numbers']] as const).map(async ([chave, tabela]) => {
      const { count, error } = await admin.from(tabela).select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId!).eq('is_active', true)
      if (error) throw new Error(`contar ${chave}: ${error.message}`)
      return [chave, count ?? 0] as const
    }),
  )) as Record<'unidades' | 'membros' | 'whatsapp', number> : null

  // O consumo do Copilot no mês, para a aba (só com o Copilot no plano).
  const usoDoCopilotNaAba = assinatura && copilotNoPlano(ctx) ? await usoDoCopilot(admin, ctx.tenantId!, ctx.plano ?? null, ctx.emTeste) : null

  const modelosDeDocumento = conteudo === 'documentos' ? await modelosDaRede(ctx.tenantId!) : null
  const linkPelaConversa = conteudo === 'documentos' ? await envioPelaConversaLigado(ctx.tenantId!) : false
  const imagensDosModelos = modelosDeDocumento ? await urlsDasImagensDosModelos(modelosDeDocumento) : {}

  // Idem para os dados da própria rede.
  const dadosDaRede = conteudo === 'general' ? await lerDadosDaRede() : null
  // A unidade do portal (H7): os dados, o horário e as salas DELA — o que a
  // gerente de unidade fixa continua mexendo (updateBranch e as salas conferem o alcance).
  const unidadeParaEditar = conteudo === 'unidade' && unidadeDaTela
    ? await Promise.all([
        ler(admin.from('branches')
          .select('id, name, document, state_registration, email, phone, address, city, state, zip_code, horario, fuso')
          .eq('id', unidadeDaTela.id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'carregar a unidade'),
        ler(admin.from('rooms').select('id, name, is_active').eq('branch_id', unidadeDaTela.id).order('name'), 'carregar as salas'),
      ])
    : null
  // A fidelidade é da rede: a aba só existe no portal da rede (ABAS_DA_UNIDADE não a tem).
  const configFidelidade = conteudo === 'fidelidade' ? await configDaRede(ctx.tenantId!) : null
  const catalogo = conteudo === 'fidelidade' ? await catalogoDeRecompensas() : null
  // As comissões também são da rede (a aba não está em ABAS_DA_UNIDADE).
  const comissoes = conteudo === 'comissoes'
    ? await Promise.all([configDeComissaoDaRede(ctx.tenantId!), maquininhasDaRede(ctx.tenantId!), profissionaisSemComissao(ctx.tenantId!), taxaDoPixDaRede(ctx.tenantId!), comissoesDosProdutos(ctx.tenantId!), maximoDeParcelasDaRede(ctx.tenantId!), configDaRede(ctx.tenantId!)])
    : null

  const lotes = conteudo === 'lotes' ? await acoesEmLote(ctx.tenantId!) : null
  const tagsDaRede = conteudo === 'tags' ? await listarTagsComUso() : null

  // Credencial não vai ao navegador: o segredo guardado vira o marcador
  // (lib/integracoes/sem-segredo.ts), e salvar com ele mantém o do banco.
  const integrationConfigs = ((integrationRows ?? []) as IntegrationConfig[])
    .map(r => ({ ...r, config: mascararSegredos(r.config as Record<string, unknown>) })) as IntegrationConfig[]

  // As caixas de WhatsApp vêm da própria tabela delas, não de
  // `integration_configs`. Ler de um lugar e gravar no outro faria o formulário
  // reabrir com o valor antigo depois de salvar — e é exatamente o tipo de
  // divergência que não dá erro nenhum.
  const [numerosDeWhatsApp, opcoesDeVinculo] = conteudo === 'integrations'
    ? await Promise.all([listarNumerosWhatsApp(), opcoesDeVinculoDoNumero()])
    : [[], { unidades: [], pessoas: [] }]
  const gastoDoWhatsapp = numerosDeWhatsApp.some(n => n.provider === 'official') ? await lerGastoNaTela(ctx.tenantId!) : null
  // Quantas conexões de WhatsApp o plano dá (o efetivo: plano + adicionais) e
  // quantas estão em uso — os ATIVOS, a mesma conta de conferirLimite.
  const usoDoWhatsapp = conteudo === 'integrations'
    ? {
        emUso: numerosDeWhatsApp.filter(n => n.isActive).length,
        limite: limiteDe(lerRecursos(ctx.plano ?? null), 'whatsapp'),
      }
    : null
  const fichas: ItemDeFicha[] = ((formRows ?? []) as { id: string; name: string; schema: unknown; is_active: boolean | null }[]).map(r => ({
    id:       r.id,
    name:     r.name,
    rows:     normalizeFormSchema(r.schema).rows,
    isActive: !!r.is_active,
  }))

  // Falha na consulta de cargos não é "a rede não tem cargo": o `ler` acima
  // para a tela em vez de mostrar a lista vazia e convidar a recriar o que já
  // existe (antes o erro ia só para o log).

  type RawRole = {
    id: string; key: string; label: string; is_system: boolean; inbox_caixas?: string
    users?: { count: number }[] | null
  }
  const editorRoles = ((allRoles ?? []) as RawRole[]).map(r => ({
    id:          r.id,
    key:         r.key,
    label:       r.label,
    is_system:   r.is_system,
    memberCount: r.users?.[0]?.count ?? 0,
    inboxCaixas: lerCaixas(r.inbox_caixas),
  }))

  // Mapa cargo → abas de Relatórios. Cargo ausente fica sem nenhuma: é a
  // decisão de produto de começar fechado e abrir aba a aba.
  const tabsByRole: Record<string, ReportTab[]> = {}
  for (const linha of (abasDeRelatorio ?? []) as { role_id: string; tab: string }[]) {
    (tabsByRole[linha.role_id] ??= []).push(linha.tab as ReportTab)
  }

  // Mapa cargo → { módulo: { nível } } para o editor
  const permsByRole: Record<string, Partial<Record<AppModule, RoleModulePermission>>> = {}
  for (const o of (overrides ?? []) as PermissionRow[]) {
    if (!o.role_id) continue
    ;(permsByRole[o.role_id] ??= {})[o.module as AppModule] = {
      level: o.level,
    }
  }

  return (
    <div>
      {/* O subtítulo (o que a pessoa vê aqui) mora na dica do título (2026-11-16);
          fora do <h1>, para o nome do título continuar só "Configurações". */}
      <div style={{ marginBottom: 28, display: 'flex', alignItems: 'center', gap: 6 }}>
        <h1 style={{
          fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
          letterSpacing: 'var(--tracking-tight)', color: 'var(--text)',
        }}>
          Configurações
        </h1>
        <Dica rotulo="Sobre as Configurações">
          <span data-subtitulo-da-tela>{subtituloDaTela}</span>
        </Dica>
      </div>

      {aviso && !umaUnidade && avisoDaRedeNaAba(activeTab, mexeNaConfigDaRede(ctx)) && (
        <div style={{
          display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 24,
          background: 'var(--warning-soft)', borderRadius: 'var(--radius-field-token)', padding: '10px 14px',
        }}>
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
            {aviso}
          </p>
        </div>
      )}

      {/* As abas em grupos (CF1, 2026-11-14 — princípio 7: nada saiu, mudou a
          organização). Cada grupo é um segmentado (a escolha é exclusiva, como
          era o `<SegSelect>`), com o nome do grupo em cima; o grupo sem aba
          visível não aparece. A aba mora na URL (`?tab=`): esta tela é Server
          Component, e cada chip é um link. No celular (A2 da 39ª) os grupos
          são uma linha que rola de lado, com a aba aberta à vista — empilhados,
          tomavam três quartos da tela; num menu suspenso, escondiam o que existe. */}
      <div style={{ marginBottom: 28 }}>
        <nav aria-label="Assunto das configurações" data-tour="settings-abas" data-grupos-de-abas className="grupos-de-abas">
          <AtivoAVista />
          {abasEmGrupos(tabs).map(g => (
            // "A rede" fala "A clínica" na rede de uma unidade (F8), como o resto da tela.
            <div key={g.key} data-grupo-de-abas={g.label} className="grupo-de-abas">
              <span className="overline">{fala(g.label)}</span>
              <div className="grupo-de-abas-chips">
                {g.abas.map(t => (
                  <Link
                    key={t.key}
                    href={`${basePath}?tab=${t.key}`}
                    data-aba={t.key}
                    aria-current={t.key === activeTab ? 'page' : undefined}
                    className={`seg-chip${t.key === activeTab ? ' is-ativo' : ''}`}
                  >
                    {rotuloDaAba(t)}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
        {/* A1 da 14ª: as abas que só a clínica toda tem, à mão no portal da unidade. */}
        {abasDaRede.length > 0 && (
          <p data-abas-da-rede style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 10, lineHeight: 'var(--leading-snug)' }}>
            {fala('Nas Configurações da rede:')}{' '}
            {abasDaRede.map((a, i) => (
              <span key={a.key}>
                {i > 0 && ' · '}
                <Link href={a.href} style={{ color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>{a.label}</Link>
              </span>
            ))}
          </p>
        )}
      </div>

      {abaFechada && (
        <div className="card" data-aba-fora-do-acesso role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '14px 18px', marginBottom: 20 }}>
          <Lock size={15} aria-hidden style={{ color: 'var(--text-faint)', flexShrink: 0, marginTop: 2 }} />
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 'var(--leading-snug)' }}>
            {/* A recusa da rede passa inteira (A3 da 40ª; CU-03). */}
            {falaQueGuardaARecusa(fala)(abaFechada)}
            {linksDaAbaFechada.map((l, i) => (
              <span key={l.href}>
                {i > 0 ? ' · ' : ' '}
                <Link href={l.href} style={{ color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>
                  {fala(l.rotulo)}
                </Link>
              </span>
            ))}
          </p>
        </div>
      )}


      {/* A configuração da rede toda, para quem não é a Admin da rede. */}
      {daRedeToda && <AvisoDaConfigDaRede quemMuda={quemMuda} style={{ marginBottom: conteudo ? 20 : 0 }} />}

      {conteudo === 'unidade' && unidadeParaEditar?.[0] && (
        <div style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <BranchEditForm branch={unidadeParaEditar[0] as unknown as ComponentProps<typeof BranchEditForm>['branch']} />
          <SalasDaUnidade branchId={unidadeDaTela!.id} salas={(unidadeParaEditar[1] ?? []) as SalaDaUnidade[]} />
        </div>
      )}

      {conteudo === 'unidades' && (
        <SettingsBranches />
      )}

      {conteudo === 'permissions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* A apresentação da aba mora na dica (2026-11-16 — era um parágrafo fixo). */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>
              Cargos e acessos
            </h2>
            <Dica rotulo="Sobre os cargos">
              {/* Revisão da 66ª (CG-17): a quem só lê, a dica não diz o que ela não pode fazer. */}
              {!soLeitura && <>Crie um cargo com qualquer nome e defina, por módulo, o nível de acesso. </>}
              O cargo <strong>{fala('Admin da rede')}</strong> tem acesso total e não pode ser editado.
            </Dica>
          </div>
          {/* O atalho do editor aponta para `/admin/team`: quem decide se ele
              aparece é o portal, não a abrangência de quem está olhando. */}
          <RolesEditor
            roles={editorRoles}
            permsByRole={permsByRole}
            tabsByRole={tabsByRole}
            canSeeTeam={atalhoParaEquipe && can(ctx, 'team', 'MANAGE')}
            // O Copilot é a única função que "sem plano" NÃO libera (lib/copilot/disponivel):
            // a matriz não o oferece à rede que não o tem (2026-10-21). Uma vez só (D12 da 33ª).
            foraDoPlano={modulosForaDoPlanoNosCargos(lerRecursos(ctx.plano ?? null), copilotNoPlano(ctx))}
            abasForaDoPlano={abasForaDoPlano(lerRecursos(ctx.plano ?? null))}
            plano={ctx.plano ?? null}
            // D1 da 66ª (CG-17): quem tem os Cargos em Ver lê a lista e a matriz, sem mudar.
            soLeitura={soLeitura}
          />
        </div>
      )}

      {conteudo === 'fichas' && (
        // Um editor por vez (A2 da 34ª): abrir a ficha de atendimento tira a de saúde da tela, e vice-versa.
        <AbaDeFichas
          preAtendimento={preAtendimento ? (() => {
            const [ficha, rede] = preAtendimento as [{ id: string; name: string; schema: unknown } | null, { pre_atendimento_envio: boolean; pre_atendimento_validade_meses: number }]
            return {
              ficha: ficha ? { id: ficha.id, name: ficha.name, rows: normalizeFormSchema(ficha.schema).rows } : null,
              envio: rede.pre_atendimento_envio,
              validadeMeses: rede.pre_atendimento_validade_meses,
              podePersonalizar: temRecurso(ctx, 'fichas'),
            }
          })() : null}
          fichas={{ forms: fichas, semInjetaveis: !temRecurso(ctx, 'injetaveis') }}
          // D1 da 66ª (CG-17): quem tem as Fichas em Ver lê as fichas, sem mudar.
          soLeitura={soLeitura}
        />
      )}

      {conteudo === 'documentos' && modelosDeDocumento && (
        <SettingsDocumentos modelos={modelosDeDocumento} imagens={imagensDosModelos}
          envio={{ pelaConversa: linkPelaConversa, podeMudar: mexeNaConfigDaRede(ctx) }} />
      )}

      {conteudo === 'integrations' && (
        <SettingsIntegrations
          initialConfigs={integrationConfigs}
          comAnuncios={temRecurso(ctx, 'anuncios')}
          numeros={numerosDeWhatsApp}
          usoDoWhatsapp={usoDoWhatsapp ?? { emUso: 0, limite: null }}
          gastoDoWhatsapp={gastoDoWhatsapp}
          opcoesDeVinculo={opcoesDeVinculo}
          metaStep={metaStep}
          metaError={metaError === '1'}
          metaErrorReason={metaErrorReason}
          // O config_id do cadastro incorporado (Embedded Signup) da Meta. Não é
          // segredo, mas é por instalação: mora no ambiente, lido aqui no servidor.
          configIdDoCadastro={process.env.META_ES_CONFIG_ID || null}
          // O app da Meta do SDK, que só carrega no "Conectar pela Meta".
          appIdDaMeta={process.env.NEXT_PUBLIC_META_APP_ID || null}
        />
      )}

      {conteudo === 'assinatura' && assinatura && (
        <SettingsAssinatura
          dados={assinatura}
          planoNome={(extrasDaAssinatura?.[0] as { nome: string } | null)?.nome ?? assinatura.rede.planName}
          carencia={(extrasDaAssinatura?.[1] as { dias_de_carencia: number } | null)?.dias_de_carencia ?? 7}
          // Quem paga é a clínica, não o atendente do suporte entrando na conta.
          podePagar={!ctx.suporte}
          uso={usoDosLimites ?? { unidades: 0, membros: 0, whatsapp: 0 }}
          copilot={usoDoCopilotNaAba}
          planos={planosDaAba}
          // Pelo app, só se lê (o Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar plano").
          noApp={await pedidoVemDoApp()}
          // A mensalidade é da REDE: contrata quem é dela, com configurações; o suporte não.
          semContratar={ctx.suporte ? 'No modo suporte não dá para contratar: isto é feito pela própria rede.'
            : ctx.branchId === null && can(ctx, 'settings', 'MANAGE') ? null
            : fala('Para contratar ou cancelar, fale com quem administra a rede.')}
        />
      )}

      {conteudo === 'suporte' && (dadosDoSuporte
        ? <SettingsSuporte dados={dadosDoSuporte} podeClinico={podeIncluirClinico(ctx)} souAdmin={ctx.isNetworkAdmin} meuId={ctx.internalUserId} />
        : (
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
            Indisponível no modo suporte: quem autoriza o acesso é a própria rede.
          </p>
        ))}

      {lgpdSemClientes && (
        <p className="card" style={{ padding: 20, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          Os pedidos mostram os nomes das clientes: para vê-los, o cargo precisa de Clientes (Ver).
        </p>
      )}

      {conteudo === 'lgpd' && !lgpdSemClientes && (
        <SettingsLgpd
          requests={lgpdRequests}
          soOProntuario={pedidosDaAba === 'prontuario'}
          canReviewMedical={ctx.permissions.medical_records === 'MANAGE'}
        />
      )}

      {conteudo === 'lotes' && lotes && <SettingsAcoesEmLote iniciais={lotes} />}

      {conteudo === 'tags' && tagsDaRede && <SettingsTags iniciais={tagsDaRede} />}

      {conteudo === 'importacoes' && <ImportarContatos unidadeFixa={unidadeDaTela ?? null} />}

      {conteudo === 'fidelidade' && configFidelidade && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <FidelidadeConfig inicial={configFidelidade} podeEditar={can(ctx, 'settings', 'MANAGE') && mexeNaConfigDaRede(ctx)}
            recompensas={(catalogo?.recompensas ?? []).map(r => ({ id: r.id, name: r.name, is_active: r.is_active }))} />
          {catalogo && (
            <FidelidadeCatalogo inicial={catalogo} podeEditar={can(ctx, 'settings', 'MANAGE') && mexeNaConfigDaRede(ctx)}
              trocaPeloPortal={configFidelidade.client_redeem} valorDoPonto={configFidelidade.redeem_points_value} />
          )}
        </div>
      )}

      {conteudo === 'comissoes' && comissoes && (
        <SettingsComissoes inicial={comissoes[0]} maquininhas={comissoes[1]} taxaDoPix={comissoes[3]} semRegra={comissoes[2]} quantosAtendem={comissoes[2].quantosAtendem} produtos={comissoes[4]} crediarioMax={comissoes[5]} fidelidadeLigada={comissoes[6].enabled}
          podeEditar={can(ctx, 'financial', 'MANAGE') && mexeNaConfigDaRede(ctx)} />
      )}

      {conteudo === 'general' && (
        dadosDaRede
          ? <SettingsGeral rede={dadosDaRede} podeEditar={can(ctx, 'settings', 'MANAGE') && mexeNaConfigDaRede(ctx)} naRede={ctx.branchId === null} daAdmin={ctx.isNetworkAdmin} noApp={await pedidoVemDoApp()}
              appDaCliente={await enderecosDoAppDaRede(ctx.tenantId!)} />
          : (
            <div className="card">
              <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
                Não foi possível carregar os dados da rede agora.
              </p>
            </div>
          )
      )}
    </div>
  )
}
