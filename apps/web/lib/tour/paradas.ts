import type { MenuSection } from '@/lib/menu'

/**
 * As paradas do tour do sistema (o Heitor, 14/12: "o guia leva para pagina e
 * apresenta com highlights e cartoes"). Desenho em
 * docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md.
 *
 * "O tour mostra o que o menu dela mostra": as paradas saem das seções do menu
 * (`menuDaRedeFor` / `menuDaUnidadeFor`), já filtradas pelas permissões e pelo
 * plano. Aqui mora só o que o menu não tem: o texto do cartão e as marcas
 * (`data-tour`) que o destaque procura na tela. Toda entrada do menu tem a sua
 * parada (`tests/tour-paradas.test.ts` trava). As marcas existem com a tela
 * VAZIA (a rede nova não tem dados) e de 1 a 3 por parada
 * (`tests/tour-marcas.test.ts` confere que estão nas telas).
 *
 * O tour explica de propósito: é a exceção do Heitor ao princípio 7 ("mostrando
 * e explicando as funcionalides"), e vale só dentro dele.
 */
export type DefinicaoDaParada = { texto: string; marcas: readonly string[] }

export const PARADAS: Record<string, DefinicaoDaParada> = {
  'boas-vindas': {
    texto: 'Em uns cinco minutos, o tour passa por cada parte do sistema que você usa: o que ela faz e onde fica. Nada é configurado.',
    marcas: [],
  },
  dashboard: {
    texto: 'O resumo do período: atendimentos, o que entrou e o que pede atenção.',
    marcas: ['dashboard-periodo'],
  },
  agenda: {
    texto: 'Os horários de cada profissional, por dia, semana ou mês. Daqui se agenda, confirma, remarca e faz o check-in; o atendimento abre pelo agendamento.',
    marcas: ['agenda-agendar', 'agenda-vista'],
  },
  clients: {
    texto: 'As clientes da rede, com busca e filtros. Na ficha de cada uma ficam o histórico, o prontuário, os pacotes e o financeiro.',
    marcas: ['clients-novo', 'clients-busca'],
  },
  documentos: {
    texto: 'Os documentos emitidos para as clientes, com a situação de cada um: a enviar, enviado ou assinado.',
    marcas: ['documentos-filtros'],
  },
  planejamentos: {
    texto: 'Os planos de tratamento: os que estão sendo montados, os que esperam o aceite da cliente e os aceitos.',
    marcas: ['planejamentos-filtros'],
  },
  injetaveis: {
    texto: 'O mapa de injetáveis de cada cliente: o que foi planejado e o que foi aplicado, ponto a ponto.',
    marcas: ['injetaveis-busca'],
  },
  pdv: {
    texto: 'Vender e receber: procedimentos, pacotes, produtos e crédito, em qualquer forma de pagamento. O fechamento do dia também fica aqui.',
    marcas: ['pdv-venda', 'pdv-fechar'],
  },
  fechamento: {
    texto: 'O fechamento do dia: o que entrou em cada forma de pagamento, conferido com o que está no caixa.',
    marcas: ['fechamento-resumo'],
  },
  inbox: {
    texto: 'As conversas de WhatsApp, Instagram e Messenger num lugar só, com quem está respondendo cada uma.',
    marcas: ['inbox-filtros'],
  },
  oportunidades: {
    texto: 'O funil de vendas: cada oportunidade numa etapa, do primeiro contato à venda.',
    marcas: ['oportunidades-nova', 'oportunidades-funil'],
  },
  procedures: {
    texto: 'O catálogo do que a rede oferece: preço, duração, quem realiza, os insumos e a ficha de cada procedimento.',
    marcas: ['procedures-novo'],
  },
  pacotes: {
    texto: 'Pacotes de sessões com preço fechado, que a cliente compra de uma vez e usa aos poucos.',
    marcas: ['pacotes-novo'],
  },
  notificacoes: {
    texto: 'As campanhas: uma mensagem para muitas clientes de uma vez, por aviso no celular, por WhatsApp ou pelos dois. A rede escolhe o público, a data e o ritmo do WhatsApp, e vê as enviadas e as lidas de cada canal.',
    marcas: ['notificacoes-nova'],
  },
  publicos: {
    texto: 'Os grupos de clientes das campanhas: quem faz aniversário no mês, quem fez um procedimento, quem não volta há um tempo. A rede monta as regras e usa o mesmo público em várias campanhas; a lista se refaz a cada envio.',
    marcas: ['publicos-novo'],
  },
  marketing: {
    texto: 'Os anúncios da Meta e do Google, com os contatos e as vendas que cada um trouxe.',
    marcas: ['marketing-contas'],
  },
  templates: {
    texto: 'Os modelos de mensagem do WhatsApp oficial, com texto, imagem e botões, que a Meta aprova antes do primeiro envio. Servem às campanhas, às automações e ao inbox.',
    marcas: ['templates-novo'],
  },
  financial: {
    texto: 'Contas a pagar e a receber, o caixa, as comissões e as taxas da maquininha.',
    marcas: ['financial-abas'],
  },
  'minhas-comissoes': {
    texto: 'As comissões no seu nome, por atendimento e por venda, com o que já foi pago.',
    marcas: ['minhas-comissoes-periodo'],
  },
  stock: {
    texto: 'Os produtos de cada unidade: saldo, lotes, validade, entradas e saídas.',
    marcas: ['stock-novo'],
  },
  reports: {
    texto: 'Os relatórios: vendas, faturamento, atendimentos, clientes e o funil comercial, por período.',
    marcas: ['reports-abas'],
  },
  auditoria: {
    texto: 'O que mudou no sistema, quem mudou e quando.',
    marcas: ['auditoria-filtros'],
  },
  team: {
    texto: 'As pessoas da rede: o que cada uma pode fazer, em quais unidades e em quais atende.',
    marcas: ['team-novo'],
  },
  automations: {
    texto: 'Ações que o sistema faz sozinho quando algo acontece, como a mensagem depois do atendimento. Toda automação nasce desligada.',
    marcas: ['automations-nova'],
  },
  settings: {
    texto: 'Os dados da rede e das unidades, os cargos com as permissões, as fichas, os documentos, as tags e as integrações.',
    marcas: ['settings-abas'],
  },
  topo: {
    texto: 'No alto de toda tela: a busca (Ctrl K) acha cliente, agendamento ou tela; o sino traz os avisos; a Ajuda fala com o suporte e reabre este tour.',
    marcas: ['topo-busca', 'topo-avisos', 'topo-ajuda'],
  },
}

export type ParadaDoTour = {
  chave:   string
  titulo:  string
  texto:   string
  /** "Grupo → Item"; null para o que fica solto no topo do menu (o Dashboard) e para as boas-vindas. */
  caminho: string | null
  /** Para onde o tour leva; null = só o cartão, sem navegar (o que fica em outro portal). */
  href:    string | null
  marcas:  readonly string[]
  imagem:  string
}

const NO_PORTAL_DA_REDE = 'Fica no portal da rede.'
const COPILOT = 'O Copilot faz tarefas pelo chat, como agendar ou lançar uma despesa.'

export function paradasDoTour(
  secoes: readonly MenuSection[],
  o: { dashboard: string; portal: 'rede' | 'unidade'; copilot: boolean },
): ParadaDoTour[] {
  const entradas = secoes.flatMap(s => s.entries.map(e => ({ ...e, grupo: s.label })))
  const temPdv = entradas.some(e => e.key === 'pdv')
  const vistas = new Set<string>()

  const doMenu: ParadaDoTour[] = []
  for (const e of entradas) {
    // O Fechamento do dia é uma vista do PDV: com o PDV, entra no cartão dele.
    if (e.key === 'fechamento' && temPdv) continue
    // A Equipe tem duas entradas (com o módulo, e pela comissão): uma parada.
    if (vistas.has(e.key)) continue
    vistas.add(e.key)
    const def = PARADAS[e.key]
    if (!def) continue
    // O tour não troca de portal: na unidade, o que leva ao /admin é só cartão.
    const emOutroPortal = o.portal === 'unidade' && e.href.startsWith('/admin')
    doMenu.push({
      chave:   e.key,
      titulo:  e.label,
      texto:   emOutroPortal ? `${def.texto} ${NO_PORTAL_DA_REDE}` : def.texto,
      caminho: e.grupo ? `${e.grupo} → ${e.label}` : null,
      href:    emOutroPortal ? null : e.href,
      marcas:  emOutroPortal ? [] : def.marcas,
      imagem:  `/tour/${e.key}.png`,
    })
  }

  const topo = PARADAS.topo!
  return [
    {
      chave: 'boas-vindas', titulo: 'Conheça o BellarisOS', texto: PARADAS['boas-vindas']!.texto,
      caminho: null, href: o.dashboard, marcas: [], imagem: '',
    },
    ...doMenu,
    {
      chave: 'topo', titulo: 'Busca, avisos e Ajuda',
      texto: o.copilot ? `${topo.texto} ${COPILOT}` : topo.texto,
      caminho: null, href: o.dashboard,
      marcas: o.copilot ? ['topo-busca', 'topo-copilot', 'topo-ajuda'] : topo.marcas,
      imagem: '/tour/topo.png',
    },
  ]
}
