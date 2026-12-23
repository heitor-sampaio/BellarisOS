import type { ResolvedPermissions } from '@estetica-os/types'
import { ADMIN_MENU, BRANCH_MENU, SO_NO_MENU_DA_REDE, menuEntriesFor, soLeriaAsConfiguracoes, type DaPessoa } from '@/lib/menu'
import { ABAS_DE_CONFIGURACAO, ABAS_DA_REDE, ABAS_DA_UNIDADE, abaNoPlano, abaLiberada, nivelQueAbreAAba } from '@/lib/configuracoes/abas'
import { hasLevel } from '@/lib/permissions'
import { casaComTermo } from '@/lib/busca/texto'
import { comecaUmNome } from '@/lib/busca/nome-do-sistema'
import type { ResultadoDaBusca } from '@/lib/busca/tipos'

/**
 * As páginas que a busca oferece: o menu do portal, as abas de Configurações e
 * as subpáginas que o menu não mostra.
 *
 * Nada de lista escrita à mão: o menu (`lib/menu.ts`) e as abas
 * (`lib/configuracoes/abas.ts`) são a fonte, com a MESMA regra de visibilidade.
 * Uma cópia aqui ofereceria, na primeira mudança, uma página que a pessoa não
 * pode abrir — ou esconderia uma que ela pode.
 */
export interface PaginaDaBusca {
  key:     string
  titulo:  string
  href:    string
  /** Outras palavras pelas quais a página é procurada. */
  apelidos: readonly string[]
  /**
   * A página de OUTRO portal, achada só pelo que mora nela (CG-17: a busca segue o menu do portal, e no
   * da rede a aba Unidade não conta): "salas" a acha; "Configurações", "Unidade" e o nome dela, não.
   */
  soPeloApelido?: boolean
}

/** As palavras pelas quais a página se acha. */
const palavrasDa = (p: PaginaDaBusca): string[] => p.soPeloApelido ? [...p.apelidos] : [p.titulo, ...p.apelidos]

/**
 * Como as pessoas chamam as telas. "Negócio" é a oportunidade, "usuário" é a
 * equipe — a busca entende os dois nomes.
 */
const APELIDOS: Record<string, readonly string[]> = {
  dashboard:     ['início', 'painel', 'resumo'],
  agenda:        ['agendamentos', 'horários', 'calendário'],
  clients:       ['pacientes', 'fichas de clientes'],
  planejamentos: ['planos', 'planejamento', 'checkout'],
  injetaveis:    ['toxina', 'botox', 'preenchimento'],
  documentos:    ['termos', 'contratos', 'assinaturas'],
  inbox:         ['conversas', 'mensagens', 'whatsapp', 'instagram', 'caixa de entrada'],
  oportunidades: ['negócios', 'funil', 'crm', 'leads', 'quadro', 'vendas'],
  procedures:    ['serviços', 'catálogo'],
  pacotes:       ['sessões', 'combos'],
  notificacoes:  ['push', 'avisos', 'campanhas'],
  publicos:      ['públicos das campanhas', 'segmentos', 'aniversariantes', 'audiência'],
  marketing:     ['anúncios', 'campanhas', 'meta ads'],
  templates:     ['modelos de mensagem'],
  financial:     ['contas', 'pagamentos', 'receitas', 'despesas', 'lançamentos'],
  fechamento:    ['caixa', 'fechar o caixa', 'conferência do dia'],
  stock:         ['produtos', 'insumos', 'lotes'],
  reports:       ['indicadores', 'métricas'],
  auditoria:     ['histórico de alterações', 'quem fez', 'quem mexeu', 'quem alterou', 'registro'],
  team:          ['usuários', 'membros', 'funcionários', 'profissionais'],
  automations:   ['fluxos', 'gatilhos'],
  settings:      ['ajustes', 'preferências'],
}

/**
 * As abas também carregam o que mora DENTRO delas (J-13, 2026-10-30): "sala" só
 * oferecia "Cadastrar sala como cliente", e as salas ficam na página de cada
 * unidade (Configurações → Unidades).
 */
const APELIDOS_DA_ABA: Record<string, readonly string[]> = {
  unidades:     ['salas', 'filiais', 'horário de funcionamento'],
  unidade:      ['salas', 'horário de funcionamento', 'endereço da unidade'],
  permissions:  ['permissões', 'acessos', 'perfis'],
  // D9 da 15ª: a tela e os textos dizem "ficha de saúde" (PR3/FC1), e a busca
  // por ela só achava "Cadastrar como cliente".
  fichas:       ['ficha de saúde', 'fichas de saúde', 'anamnese', 'formulários'],
  documentos:   ['termos', 'contratos', 'assinatura'],
  integrations: ['whatsapp', 'meta', 'instagram', 'conexões'],
  fidelidade:   ['pontos', 'recompensas', 'vouchers'],
  comissoes:    ['taxas', 'maquininha', 'comissão'],
  lgpd:         ['privacidade', 'exportação'],
  suporte:      ['ajuda', 'acesso do suporte', 'autorizar suporte', 'bellarisos'],
  assinatura:   ['plano do sistema', 'fatura', 'mensalidade'],
  lotes:        ['histórico do whatsapp', 'tarefas em segundo plano'],
  tags:         ['etiquetas', 'marcadores'],
  importacoes:  ['importar', 'planilha', 'csv'],
  general:      ['dados da rede', 'clínica', 'cnpj', 'endereço'],
}

/**
 * O apelido que é uma PARTE da tela leva à parte (A3 da 5ª simulação): "sala"
 * abria o topo de Configurações → Unidades, e as salas ficavam no fim da página
 * de cada unidade. A tela tem a seção com este id.
 */
const ANCORA_DO_APELIDO: Record<string, string> = {
  salas: '#salas',
}

/**
 * Duas telas achadas pelo MESMO apelido dizem qual é qual (A18 da 8ª
 * simulação: "Termos" abria Documentos — os emitidos — e a dona procurava os
 * modelos, em Configurações).
 */
const SUBTITULO_PELO_APELIDO: Record<string, string> = {
  documentos:            'Os documentos emitidos e assinados',
  'settings:documentos': 'Os modelos de termo e contrato (a configuração)',
  oportunidades:         'O quadro das oportunidades',
}

/**
 * O apelido que só serve para ACHAR: a palavra velha que alguém ainda digita
 * ("clínica", "filiais") leva à tela, mas não vai ao subtítulo (vocabulário da
 * 15ª simulação: "Configurações → Geral" aparecia com o subtítulo "Clínica").
 * O subtítulo diz o nome de hoje.
 */
const SUBTITULO_NO_LUGAR_DO_APELIDO: Record<string, string> = {
  'clínica': 'Os dados da rede',
  'filiais': 'As unidades da rede',
}

/**
 * As abas de Configurações que só existem no portal da REDE. No portal da
 * unidade, quem é da rede (A18 da 8ª: a dona procurou "Taxas" e não achou
 * nada) as acha com o endereço da rede; quem tem unidade fixa, não — não abre.
 */
const SO_NA_REDE: readonly string[] = ABAS_DA_REDE.filter(k => !ABAS_DA_UNIDADE.includes(k))

/**
 * Todas as páginas que esta pessoa abre, com o endereço do portal em que ela
 * está. `slug` nulo = portal da rede.
 */
export function paginasDaBusca(
  slug: string | null, permissions: ResolvedPermissions,
  /** O plano da rede (`ctx.plano`): página de funcionalidade fora dele não é oferecida. */
  plano?: { funcionalidades: readonly string[] } | null,
  /**
   * Quem busca é da REDE (`ctx.branchId === null`): no portal da unidade, acha também o que é só da rede.
   * `adminDaRede` (`mexeNaConfigDaRede(ctx)`): a configuração da rede toda que a página só abre à Admin da rede.
   * `pessoa` (lib/menu): liga as vistas pessoais (a Minha agenda, as Minhas comissões) — lido do contexto,
   * `{ atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }`.
   * `unidades` (portal da rede): as unidades ativas ao alcance — a aba Unidade de cada uma (A3 da 55ª).
   */
  opcoes: { daRede?: boolean; adminDaRede?: boolean; pessoa?: DaPessoa; unidades?: readonly { slug: string; name: string }[] } = {},
): PaginaDaBusca[] {
  const naRede = slug === null
  const prefixo = naRede ? '' : `/${slug}`
  const base = naRede ? '/admin' : `/${slug}`

  // A26 da 15ª e A-CONF1 da 25ª: quem não é a Admin da rede e só chegaria às abas da rede toda não acha
  // Configurações, em nenhum dos portais (o menu também não a mostra). Cada portal conta as abas DELE —
  // a busca segue o menu (R63, o Heitor, 30/11: "A busca segue o menu (a proposta)"): na rede, a aba
  // Unidade não conta (D3 da 51ª, `menuDaRedeFor`).
  // A2 da 67ª (R90, o Heitor, 03/12): os Cargos e as Fichas em Ver contam, como no menu, dentro do plano.
  const semConfiguracoes = soLeriaAsConfiguracoes(permissions, !!opcoes.adminDaRede, naRede ? ABAS_DA_REDE : ABAS_DA_UNIDADE, plano)
  const menu = menuEntriesFor(naRede ? ADMIN_MENU : BRANCH_MENU, permissions, plano, opcoes.pessoa)
    .filter(e => !semConfiguracoes || e.key !== 'settings')
  const paginas: PaginaDaBusca[] = menu.map(e => ({
    key:      e.key,
    titulo:   e.label,
    href:     `${prefixo}${e.href}`,
    apelidos: APELIDOS[e.key] ?? [],
  }))

  // A1 da 14ª: no portal da unidade, quem é da rede acha também as entradas
  // que só o menu da rede tem (Automações, Notificações…), com o endereço da
  // rede — a mesma lista do menu da unidade (`SO_NO_MENU_DA_REDE`).
  if (!naRede && opcoes.daRede) {
    for (const e of menuEntriesFor(SO_NO_MENU_DA_REDE, permissions, plano, opcoes.pessoa)) {
      paginas.push({ key: e.key, titulo: e.label, href: e.href, apelidos: APELIDOS[e.key] ?? [] })
    }
  }

  // O que já aconteceu (CF2, 2026-11-14): era a aba Eventos de Configurações;
  // mora nas Automações, com o módulo delas — onde as Automações se acham.
  const automacoes = paginas.find(p => p.key === 'automations')
  if (automacoes) {
    paginas.push({
      key:      'automations:eventos',
      titulo:   'Automações → O que já aconteceu',
      href:     `${automacoes.href}/eventos`,
      apelidos: ['eventos', 'log', 'gatilhos disparados', 'fatos'],
    })
  }

  // A3 da 55ª (PB-01 e CU-04: a busca leva aonde a pessoa MEXE): no portal da
  // rede, quem não é a Admin da rede lê Unidades sem o editor, e cria as salas e
  // muda o horário na aba Unidade do portal de cada unidade. O que mora na aba
  // Unidade ("salas", "horário de funcionamento") leva a ela, em cada unidade ao
  // alcance; "Unidades" continua achada pelo nome.
  const abaDaUnidade = ABAS_DE_CONFIGURACAO.find(a => a.key === 'unidade')!
  const unidadesQueMexe = naRede && !opcoes.adminDaRede
    && abaLiberada(abaDaUnidade, (m, n = nivelQueAbreAAba(m)) => hasLevel(permissions[m], n))
    ? opcoes.unidades ?? [] : []
  const naAbaDaUnidade = unidadesQueMexe.length > 0 ? APELIDOS_DA_ABA.unidade ?? [] : []

  // As abas de Configurações, com a regra da tela: o portal oferece a aba, e
  // o módulo dela em MANAGE a libera.
  const abasDoPortal = naRede ? ABAS_DA_REDE : ABAS_DA_UNIDADE
  for (const aba of ABAS_DE_CONFIGURACAO) {
    if (semConfiguracoes || !abasDoPortal.includes(aba.key)) continue
    if (!abaLiberada(aba, (m, n = nivelQueAbreAAba(m)) => hasLevel(permissions[m], n))) continue
    if (!abaNoPlano(aba, plano)) continue
    paginas.push({
      key:      `settings:${aba.key}`,
      titulo:   `Configurações → ${aba.label}`,
      href:     `${base}/settings?tab=${aba.key}`,
      apelidos: (APELIDOS_DA_ABA[aba.key] ?? []).filter(a => aba.key !== 'unidades' || !naAbaDaUnidade.includes(a)),
    })
  }

  for (const u of unidadesQueMexe) {
    paginas.push({
      key:      `settings:unidade:${u.slug}`,
      titulo:   unidadesQueMexe.length === 1 ? `Configurações → ${abaDaUnidade.label}` : `Configurações → ${abaDaUnidade.label} ${u.name}`,
      href:     `/${u.slug}/settings?tab=${abaDaUnidade.key}`,
      apelidos: naAbaDaUnidade,
      soPeloApelido: true,
    })
  }

  // No portal da unidade, quem é da rede acha também as abas que só a rede
  // tem (as taxas, a fidelidade…), com o endereço da rede (A18 da 8ª).
  if (!naRede && opcoes.daRede) {
    for (const aba of ABAS_DE_CONFIGURACAO) {
      if (semConfiguracoes || !SO_NA_REDE.includes(aba.key)) continue
      if (!abaLiberada(aba, (m, n = nivelQueAbreAAba(m)) => hasLevel(permissions[m], n))) continue
      if (!abaNoPlano(aba, plano)) continue
      paginas.push({
        key:      `settings:${aba.key}`,
        titulo:   `Configurações → ${aba.label}`,
        href:     `/admin/settings?tab=${aba.key}`,
        apelidos: APELIDOS_DA_ABA[aba.key] ?? [],
      })
    }
  }

  // A configuração dos FUNIS (A18 da 8ª: "Funil" abria o quadro, e a
  // configuração é a janela "Configurar funis" dele), com as oportunidades no
  // plano. A mesma régua da página (app/*/oportunidades): a Admin da rede com
  // Configurações em Gerenciar (CLAUDE.md §11, o Heitor, 18/11: "Configuração
  // da rede toda só pela conta admin"). Era o CRM em Gerenciar (CRM-05, 18/11).
  const quadro = paginas.find(p => p.key === 'oportunidades')
  if (quadro && permissions.settings === 'MANAGE' && opcoes.adminDaRede) {
    paginas.push({
      key:      'oportunidades:funis',
      titulo:   'Oportunidades → Configurar funis',
      href:     `${quadro.href}?configurar=funis`,
      apelidos: ['funil', 'funis', 'etapas', 'motivos de perda', 'origens das oportunidades'],
    })
  }

  // O fechamento das comissões é página própria, dentro do financeiro.
  if (permissions.financial !== 'NONE') {
    paginas.push({
      key:      'financial:comissoes',
      titulo:   'Financeiro → Comissões',
      href:     `${base}/financeiro/comissoes`,
      apelidos: ['fechamento', 'comissão', 'pagar comissão', 'minhas comissões'],
    })
  }

  return paginas
}

/**
 * As páginas que casam com o termo, como resultado da busca. Achada só pelo
 * apelido, a linha diz qual ("Configurações → Unidades" · "Salas"): sem isso,
 * a pessoa que procurou a sala não entende por que a tela de unidades apareceu.
 */
export function paginasQueCasam(
  paginas: readonly PaginaDaBusca[], termo: string, limite = 6,
): ResultadoDaBusca[] {
  return paginas
    .filter(p => casaComTermo(termo, palavrasDa(p)))
    .slice(0, limite)
    .map(p => {
      const apelido = apelidoQueCasou(p, termo)
      const ancora = apelido ? ANCORA_DO_APELIDO[apelido.toLowerCase()] ?? '' : ''
      const subtitulo = apelido ? (SUBTITULO_PELO_APELIDO[p.key] ?? SUBTITULO_NO_LUGAR_DO_APELIDO[apelido.toLowerCase()] ?? apelido) : null
      return { tipo: 'pagina' as const, id: p.key, titulo: p.titulo, subtitulo, href: p.href + ancora }
    })
}

function apelidoQueCasou(p: PaginaDaBusca, termo: string): string | null {
  if (!p.soPeloApelido && casaComTermo(termo, [p.titulo])) return null
  const a = p.apelidos.find(x => casaComTermo(termo, [x]))
  return a ? a.charAt(0).toUpperCase() + a.slice(1) : null
}

/**
 * O termo é o NOME de uma página (o título ou um apelido, sem acento e sem
 * caixa), ou o começo dele: "PDV", "Agenda", "agend". A busca não oferece
 * "Cadastrar 'PDV' como cliente" (A6 da 15ª simulação, princípio 7) — quem
 * digitou o nome de uma tela queria a tela. O começo do nome desde 17/12 (o
 * Heitor, fora da lista da Conferência 2: "Corrigir").
 */
export function termoEhDeUmaPagina(paginas: readonly PaginaDaBusca[], termo: string): boolean {
  return paginas.some(p => comecaUmNome(termo, palavrasDa(p)))
}
