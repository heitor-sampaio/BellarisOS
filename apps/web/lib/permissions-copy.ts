import type { AppModule, PermissionLevel } from '@estetica-os/types'

/**
 * Textos da tela de cargos — o que cada escolha significa para quem administra
 * a clínica.
 *
 * Vive separado de `lib/permissions.ts` de propósito: aquele arquivo entra no
 * caminho de autorização de toda requisição, e isto aqui é só copy de uma tela.
 *
 * O hint fixo por módulo que existia antes não dizia a diferença entre "Ver" e
 * "Gerenciar" — em Financeiro os dois liam "Lançamentos, relatórios, estorno e
 * comissões", quando a diferença real é poder estornar. Daí a frase ser por
 * (módulo, nível).
 */

// ─── Agrupamento por área do dia a dia ───────────────────────────────────────
// A ordem técnica de APP_MODULES não serve para a tela: deixava `roles` e
// `settings`, os dois mais perigosos, por último e com a mesma tipografia de
// "Estoque".

export type ModuleGroup = {
  key:     string
  label:   string
  hint:    string
  modules: readonly AppModule[]
}

export const MODULE_GROUPS: readonly ModuleGroup[] = [
  {
    key:     'atendimento',
    label:   'Atendimento',
    hint:    'O dia a dia com o cliente na unidade',
    // O Atendimento logo depois da Agenda (o Heitor, 2026-11-18: "Agenda é
    // agenda e atendimento é atendimento").
    modules: ['agenda', 'atendimento', 'clients', 'loyalty', 'medical_records'],
  },
  {
    key:     'vendas',
    label:   'Comercial',
    hint:    'O PDV, a negociação e o que se vende (procedimentos e pacotes)',
    // Procedimentos e pacotes são o que se vende — ficam ao lado do funil, como
    // no menu (decisão do Heitor, 2026-09-30; antes era Gestão). O PDV aqui, e as
    // Automações na Gestão: os grupos são os do menu (CG-11).
    modules: ['cashier', 'crm', 'procedures'],
  },
  {
    key:     'marketing',
    label:   'Marketing',
    hint:    'Captação: campanhas, notificações e templates',
    modules: ['marketing'],
  },
  {
    key:     'dinheiro',
    label:   'Dinheiro e estoque',
    hint:    'O que entra, o que sai e o que tem em casa',
    modules: ['financial', 'stock'],
  },
  {
    key:     'gestao',
    label:   'Gestão e configuração',
    hint:    'Números da rede, automações, fichas e quem pode o quê',
    // A Auditoria não está aqui: é só da Admin da rede (o Heitor, 2026-11-16:
    // "Auditoria é só admin"), não se dá a cargo nenhum (MODULOS_SO_DA_ADMIN).
    // Os modelos de documento ao lado dos de ficha (o Heitor, 2026-11-16: a
    // permissão de Documentos é a dos MODELOS; colher a assinatura não pede).
    // As Automações ficavam fora de todo grupo, e por isso fora da tela: nenhum
    // cargo conseguia ligá-las (até 2026-10-08).
    modules: ['reports', 'team', 'automations', 'forms', 'documents', 'roles', 'settings'],
  },
  {
    key:     'copilot',
    label:   'Copilot',
    hint:    'Consultar e pedir gravações conversando, num chat sobre todas as telas',
    modules: ['copilot'],
  },
]

// ─── O que cada nível libera, em português de quem monta o cargo ────────────────

const SEM_ACESSO = 'Não aparece para esta pessoa.'

export const LEVEL_COPY: Record<AppModule, Partial<Record<PermissionLevel, string>>> = {
  // A Agenda é agenda (o Heitor, 2026-11-18: "Agenda é agenda e atendimento é
  // atendimento"): iniciar e concluir saíram daqui e são do Atendimento. Sai o
  // D20 ("a Agenda em Ver inicia e conclui").
  agenda: {
    // Sem escopo no cargo (o Heitor, 2026-11-23): quem atende vê a Minha agenda (a vista pessoal).
    NONE:   'Não aparece para esta pessoa — a menos que ela atenda: aí vê a Minha agenda, só com os horários dela, sem mexer.',
    VIEW:   'Abre a agenda e vê os horários marcados. Não marca nem remarca horário: isso é Gerenciar.',
    MANAGE: 'Tudo do Ver, mais marcar, confirmar, fazer o check-in, remarcar, cancelar, marcar falta e trocar quem atende no horário.',
  },
  // O Heitor, 2026-11-18: "Só inicia e conclui atendimento quem tem gerenciar no
  // atendimento." Cada passo, um módulo (2026-11-23, UM1–UM3). E os injetáveis
  // (2026-11-23: "o mapa de injetaveis é pra quem realiza atendimento").
  atendimento: {
    NONE:   SEM_ACESSO,
    VIEW:   'Abre a tela do atendimento e os planos de tratamento, sem iniciar nem concluir.',
    MANAGE: 'Tudo do Ver, e inicia, conclui e desiste do atendimento no meio, lança os insumos usados, monta o plano de tratamento, na avaliação ou depois, e, com o Prontuário em Ver, planeja os injetáveis e registra a aplicação deles. A evolução, as fotos e a ficha de saúde são do Prontuário em Gerenciar.',
  },
  clients: {
    NONE:   SEM_ACESSO,
    VIEW:   'Abre a lista de clientes e a ficha completa: histórico, compras, pagamentos e os documentos que a cliente assina, e colhe a assinatura deles.',
    MANAGE: 'Tudo do Ver, mais cadastrar cliente novo, editar dados, anexar documentos e inativar cliente.',
  },
  loyalty: {
    NONE:   SEM_ACESSO,
    // A13 da 30ª (PG-05; princípio 3): onde ela aparece, e ligar e definir as regras é só da Admin da rede (18/11).
    VIEW:   'Vê, na ficha da cliente, o saldo, o extrato de pontos e os vouchers. A ficha pede Clientes em Ver.',
    MANAGE: 'Tudo do Ver, mais trocar pontos por recompensa (na ficha e no PDV), cancelar e entregar o voucher e creditar e debitar pontos à mão, com motivo. Ligar o programa e definir as regras é só da Admin da rede.',
  },
  medical_records: {
    NONE:   SEM_ACESSO,
    // Sem o Clientes, a ficha abre só na aba Prontuário (lib/clientes/ficha-so-do-prontuario.ts).
    VIEW:   'Lê, no Prontuário, a ficha de saúde, a evolução, as fotos do atendimento, os anexos clínicos (exames, laudos, receitas) e os planejamentos e as aplicações de injetáveis. Sem Clientes, acha a cliente pela busca e abre a ficha só no Prontuário, com o nome e sem o cadastro.',
    MANAGE: 'Tudo do Ver, mais preencher a ficha de saúde e a evolução, tirar as fotos do atendimento, anexar exames e laudos, acrescentar anotação ao atendimento concluído e liberar a parte clínica em pedidos de LGPD. O início e o fim do atendimento e o plano de tratamento não pedem o Prontuário: são do Atendimento.',
  },
  // O Heitor, 2026-11-16: "A permissão de gerenciar documentos serve para
  // alguém poder criar/editar/excluir os modelos de documentos." Ver os
  // documentos da cliente é de quem vê a cliente; colher é de quem está na tela.
  documents: {
    NONE:   'Não dispensa documentos. Vê os documentos da cliente e colhe a assinatura do mesmo jeito (isso vem de Clientes, do Atendimento, da Agenda e do PDV).',
    // Os modelos são configuração da rede toda: só da Admin da rede (o Heitor,
    // 18/11: "Configuração da rede toda só pela conta admin"). O Gerenciar dispensa.
    MANAGE: 'Dispensa um documento obrigatório da cliente, com motivo. Criar, editar e desativar os modelos de documento é só da Admin da rede (Configurações → Documentos). Colher a assinatura não pede esta permissão: é de quem está com a cliente — na ficha, no atendimento, na agenda ou no PDV.',
  },
  procedures: {
    NONE:   SEM_ACESSO,
    VIEW:   'Vê a tabela de procedimentos e preços e os pacotes.',
    // D1 da 12ª: não promete a venda — vender no PDV é de quem recebe (podeReceber).
    MANAGE: 'Tudo do Ver, mais criar, precificar e organizar os procedimentos, as categorias e os pacotes. Vender é no PDV, de quem tem o PDV.',
  },
  stock: {
    NONE:   SEM_ACESSO,
    VIEW:   'Vê produtos, saldo por unidade, alertas de estoque baixo e histórico de movimentação.',
    MANAGE: 'Tudo do Ver, mais cadastrar produto (as categorias, as marcas e os fornecedores), dar entrada e baixa, ajustar inventário e transferir entre unidades — nas unidades da pessoa.',
  },
  financial: {
    // A vista pessoal (2026-11-23): quem atende ou tem comissão no nome dela vê as Minhas comissões.
    NONE:   'Não aparece para esta pessoa — a menos que ela atenda ou tenha comissão no nome dela: aí vê as Minhas comissões, só as dela.',
    // A4 da 28ª (FC-01; princípio 3): o Ver também abre o Fechamento do dia, e a linha diz.
    VIEW:   'Vê faturamento, despesas, extrato de lançamentos e comissões, e o Fechamento do dia (só para ver: fechar o dia é de quem tem o PDV).',
    MANAGE: 'Tudo do Ver, mais lançar receita e despesa, estornar e conceder crédito ao cliente.',
  },
  cashier: {
    // Receber é só do PDV (PV-04; cada passo, um módulo — o Heitor, 23/11): o Financeiro não abre o PDV.
    NONE:   SEM_ACESSO,
    // A15 da 11ª: o PDV abre o "Fechamento do dia" no menu — a linha diz.
    MANAGE: 'Abre o PDV: faz a venda nova (procedimento, pacote, produto e crédito), recebe a comanda do atendimento e do plano de tratamento e as parcelas que a cliente veio pagar, e faz o Fechamento do dia (o que entrou, por forma de pagamento). Não lança despesa, não estorna e não vê o financeiro da unidade — isso é Financeiro.',
  },
  crm: {
    NONE:   SEM_ACESSO,
    VIEW:   'Vê o funil de oportunidades, abre os cards e lê as conversas com os contatos (WhatsApp, Instagram, Messenger).',
    MANAGE: 'Tudo do Ver, mais criar e mover oportunidades e responder as conversas. Agendar pelo CRM pede também a Agenda em Gerenciar. Montar funis, etapas e motivos de perda é Configurações.',
  },
  marketing: {
    NONE:   SEM_ACESSO,
    // Só Sem acesso e Ver (Q02 do catálogo de Automações, revisão de 24/11): as campanhas e os
    // templates são só da Admin da rede desde 18/11.
    VIEW:   'Vê o painel de anúncios (quanto foi investido, retorno e as oportunidades que vieram de cada campanha), as campanhas de notificação e os templates. Criar e mudar campanha e template é só da Admin da rede.',
  },
  reports: {
    NONE:   SEM_ACESSO,
    VIEW:   'Abre os relatórios que o cargo libera (as abas marcadas abaixo: financeiro, vendas, oportunidades, agenda, clientes, procedimentos, quem atende, estoque…). Valem as unidades da pessoa: quem tem “A rede inteira” vê a rede toda.',
  },
  team: {
    NONE:   SEM_ACESSO,
    VIEW:   'Vê quem trabalha nas unidades, com o cargo, as unidades de cada um e a situação.',
    // A26 da 26ª: o aviso de dar um cargo acima do próprio contradizia a H7/F70 (lib/equipe/cargo-acima.ts).
    MANAGE: 'Tudo do Ver, mais cadastrar e editar pessoas, definir o cargo, as unidades e onde cada uma atende, e desativar quem sai. Só dá um cargo que não passe do próprio (o de cima aparece desligado); quem é Admin da rede só outra Admin da rede altera.',
  },
  forms: {
    NONE:   SEM_ACESSO,
    // O Heitor, 25/11 ("8 - a"): o nível é Ver — abre a aba e lê; montar é só da Admin da rede (18/11).
    VIEW:   'Abre a aba Fichas e lê as fichas de atendimento (as que quem atende preenche) e a ficha de saúde; montar e mudar as fichas é só da Admin da rede (configuração da rede toda). Preencher a ficha é Prontuário.',
  },
  roles: {
    NONE:   SEM_ACESSO,
    // O Heitor, 25/11 ("8 - a"): o nível é Ver — abre a aba e lê; criar e mudar é só da Admin da rede (18/11).
    VIEW:   'Abre a aba Cargos e lê os cargos e o que cada um acessa; criar um cargo e mudar o que ele acessa é só da Admin da rede (configuração da rede toda).',
  },
  settings: {
    NONE:   SEM_ACESSO,
    // A10 da 10ª disse as Integrações; desde 18/11 elas, os funis e o resto da rede toda são só da
    // Admin da rede (o Heitor: "só pela conta admin") — IG-02 do catálogo de 24/11.
    MANAGE: 'Edita os dados, o horário e as salas das unidades da pessoa (a aba Unidade) e trata os pedidos de LGPD. Criar unidade, as integrações (o WhatsApp e as contas de anúncio), os funis do CRM e o resto da configuração da rede toda são só da Admin da rede.',
  },
  automations: {
    NONE:   SEM_ACESSO,
    // Só Sem acesso e Ver (Q02 do catálogo de Automações, revisão de 24/11): montar,
    // ligar e desligar é só da Admin da rede desde 18/11, e o Gerenciar não dava nada além disto.
    VIEW:   'Abre as automações e vê o que cada uma fez — sem poder mudar nem ligar: montar o fluxo e ligar ou desligar é só da Admin da rede.',
  },
  // Só da Admin da rede (MODULOS_SO_DA_ADMIN): fora da matriz de Cargos.
  audit: {
    NONE:   SEM_ACESSO,
  },
  copilot: {
    NONE:   'O Copilot não aparece para esta pessoa.',
    // Revisão de 24/11 (Q02; "nenhuma ação pede dois", 23/11): o Ver liga a
    // ferramenta; cada gravação pede só a permissão dela, e o Gerenciar saiu.
    VIEW:   'Conversa com o Copilot para consultar e pedir gravações (agendar, cadastrar, lançar…) — só o que a permissão já faz na tela, sempre com o cartão de confirmação.',
  },
}

// ─── Módulos que só existem no portal da rede ────────────────────────────────
// Quem tem unidade fixa é redirecionado de /admin (app/admin/layout.tsx), então
// esses acessos não valem nada para essa pessoa. Já aconteceu com `forms` e
// `reports`, que ganharam tela na unidade; estes três são de rede por natureza.

// Desde 18/11 a configuração da rede toda é só da Admin da rede (o Heitor:
// "só pela conta admin"; `mexeNaConfigDaRede`).
export const NETWORK_ONLY_NOTE = 'Só funciona para quem tem “A rede inteira”, e criar e mudar é só da Admin da rede.'

export const NETWORK_ONLY: readonly AppModule[] = ['marketing', 'automations', 'roles', 'settings']

/**
 * A nota de abrangência de um módulo de rede. Configurações é a exceção (H7, o
 * Heitor, 2026-11-01: "gerente de uma unidade só mexe no que é da unidade"):
 * quem tem unidade fixa usa a aba Unidade — a nota "só funciona para quem tem
 * abrangência de rede" era falsa ali (A10 da 10ª simulação). O resto, desde
 * 18/11, é só da Admin da rede ("só pela conta admin").
 */
export function notaDeAbrangencia(modulo: AppModule): string {
  if (modulo === 'settings') {
    return 'Quem não é a Admin da rede mexe só na aba Unidade (os dados, o horário e as salas das unidades dela): as integrações, os funis, as fichas, os modelos de documento e o resto são da rede toda, e só a Admin da rede muda.'
  }
  return NETWORK_ONLY_NOTE
}

/**
 * Campanhas e Automações ficam SÓ no portal da rede (D-2, decisão do Heitor,
 * 2026-10-29: "a automação é da clínica, mesmo que o alvo seja a unidade").
 * A linha do módulo diz isso sempre — ligado ou não —, para quem monta o cargo
 * de alguém da unidade não esperar uma tela que ela não vai ter.
 */
export const SO_NA_REDE_NOTE: Partial<Record<AppModule, string>> = {
  marketing:   'É da rede toda: as telas ficam no portal da rede e valem só para quem tem “A rede inteira”; criar e mudar é só da Admin da rede.',
  automations: 'É da rede toda: as automações ficam no portal da rede e valem só para quem tem “A rede inteira”; criar e mudar é só da Admin da rede.',
}

// ─── O resumo "Na rede" (A27 da 26ª) ─────────────────────────────────────────
// Os avisos de auto-elevação da Equipe e de Cargos (SENSITIVE_NOTE) saíram na
// A26 da 26ª: ninguém dá um cargo acima do próprio (H7, F70) e os cargos são só
// da Admin da rede — a linha de cada módulo diz a regra de agora.

/** As telas da rede em que quem não é a Admin da rede só vê (criar e mudar é dela: `mexeNaConfigDaRede`). */
const SO_VE_NA_REDE = ['Notificações', 'Templates', 'Automações']

/**
 * A27 da 26ª (princípio 3): o resumo do cargo prometia "Na rede: Notificações,
 * Anúncios, Templates, Automações" a um cargo de quem tem só unidades. O que
 * só está no portal da rede é de quem tem “A rede inteira” (a abrangência é do
 * membro, na Equipe); e nas telas da configuração da rede ela só vê.
 * Nulo quando a rede não mostra nada a mais que a unidade.
 */
export function notaDoResumoDaRede(naRede: readonly string[], naUnidade: readonly string[]): string | null {
  const soNaRede = naRede.filter(x => !naUnidade.includes(x))
  if (!soNaRede.length) return null
  const lista = (xs: readonly string[]) => (xs.length <= 1 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`)
  const soVe = soNaRede.filter(x => SO_VE_NA_REDE.includes(x))
  return `“Na rede” é para quem tem “A rede inteira” na Equipe: quem tem só unidades vê só “Na unidade”.${
    soVe.length ? ` Em ${lista(soVe)}, ela só vê — criar e mudar é só da Admin da rede.` : ''}`
}

/** Quem confere e fecha o dia — a mesma frase no resumo do cargo e na tela do Fechamento (A26 da 32ª). */
const QUEM_FECHA_O_DIA = 'conferir e fechar o dia é de quem tem o PDV.'
/** A tela do Fechamento de quem não pode fechar (o Financeiro em Ver, sem o PDV). */
export const FECHAMENTO_SO_PARA_VER = `Só para ver: ${QUEM_FECHA_O_DIA}`

/**
 * A26 da 32ª (FC-14/PV-05, princípio 3): o Fechamento do dia que vem do
 * Financeiro (sem o PDV) é só para ver — a tela não confere nem fecha. A linha
 * do PDV (`quemVendeNoResumo`) já diz o de quem tem o PDV. Nulo nos outros.
 */
export function fechamentoNoResumo(niveis: Partial<Record<'cashier' | 'financial', string>>): string | null {
  if (niveis.cashier === 'MANAGE') return null
  if (niveis.financial !== 'VIEW' && niveis.financial !== 'MANAGE') return null
  return `O Fechamento do dia, só para ver: ${QUEM_FECHA_O_DIA}`
}

/**
 * A baixa no Financeiro (o "Receber" e o "Pagar" da lista) que vem do PDV
 * (FN-06: é de quem tem o PDV ou o Financeiro em Gerenciar, `podeDarBaixa`;
 * CG-16, princípio 3 — A6 da 43ª). Com o Financeiro em Ver, a pessoa abre a
 * lista e paga a conta pelo PDV; o resumo diz. Nulo nos outros: o Financeiro
 * em Gerenciar já dá a baixa, e sem o Financeiro a lista não abre.
 */
export function baixaNoResumo(niveis: Partial<Record<'cashier' | 'financial', string>>): string | null {
  if (niveis.cashier !== 'MANAGE' || niveis.financial !== 'VIEW') return null
  return 'No Financeiro, dá baixa (o “Receber” e o “Pagar” da lista): vem do PDV.'
}

/**
 * O “Vender” da ficha (pacote, procedimento pré-pago, produto, crédito) é de
 * quem RECEBE — o PDV em Gerenciar, e só ele (`podeReceber`, lib/auth.ts;
 * PV-04: cada passo, um módulo — o Heitor, 23/11). D1 da 12ª simulação: a Rita, com Procedimentos e CRM em
 * Gerenciar, lia “fechar a venda do pacote” e não via o botão. O resumo do cargo
 * diz a regra (princípio 3); quem vende segue decidido pelo cargo (princípio 1).
 * Nulo para quem nem vende nem mexe no comercial.
 */
export function quemVendeNoResumo(niveis: Partial<Record<'procedures' | 'crm' | 'clients' | 'cashier' | 'financial', string>>): string | null {
  // A5 da 24ª (princípio 3): o Fechamento do dia vem junto, e a linha diz de onde.
  if (niveis.cashier === 'MANAGE') {
    return 'Vende no PDV (procedimento, pacote, produto e crédito) e faz o Fechamento do dia: os dois vêm do PDV.'
  }
  if ((['procedures', 'crm', 'clients', 'financial'] as const).some(m => niveis[m] === 'MANAGE')) {
    return 'Não vende no PDV: vender é de quem tem o PDV.'
  }
  return null
}

/** O texto da tela de Pacotes (D1 da 12ª): onde se vende, e quem vende. */
export const TEXTO_DA_VENDA_DO_PACOTE =
  'A venda é no PDV, em “Nova venda” (escolha Pacote). O PDV aparece a quem tem o PDV no cargo.'

/**
 * O Copilot no resumo do cargo (A17 da 17ª simulação; princípio 3): o resumo
 * lê o menu, e o Copilot não é entrada de menu — é o botão no canto da tela.
 * Nulo quando o cargo não o tem.
 */
export function copilotNoResumo(nivel: PermissionLevel | undefined): string | null {
  if (!nivel || nivel === 'NONE') return null
  // O Ver já pede gravações (revisão de 24/11, Q02); o Gerenciar gravado vale o mesmo.
  return 'E o Copilot (o botão no canto da tela), para consultar e pedir gravações.'
}

/**
 * A2 (CG-16; princípio 7): o cargo com o Prontuário e sem Clientes não tem a
 * lista de clientes no menu — ela acha a cliente pela busca, só pelo nome, e a
 * ficha abre só na aba Prontuário (`TAMBEM_ABRE`, lib/busca/tipos.ts;
 * lib/clientes/ficha-so-do-prontuario.ts). O resumo diz por onde. Nulo nos outros casos.
 */
export function prontuarioSemClientesNoResumo(niveis: Partial<Record<'medical_records' | 'clients', string>>): string | null {
  if ((niveis.medical_records ?? 'NONE') === 'NONE' || (niveis.clients ?? 'NONE') !== 'NONE') return null
  return 'Sem Clientes, ela acha a cliente pela busca (só pelo nome), e na ficha abre só a aba Prontuário.'
}

/**
 * O que falta escolher para salvar o cargo, dito junto do "Salvar acessos"
 * (A27 da 18ª simulação; princípio 3): a tela rolava até o módulo, e o retorno
 * era só o laranja pequeno no módulo. Sem escopo no cargo (2026-11-23), o que
 * pode faltar é só o relatório.
 */
export function textoDoQueFaltaNoCargo(): string {
  return 'Falta escolher ao menos um relatório em Relatórios (ou deixe Relatórios em "Sem acesso").'
}

/**
 * De onde vem a entrada Documentos do resumo do cargo (A24 da 21ª simulação;
 * princípio 3): ver e colher os documentos da cliente é de quem tem Clientes em
 * Ver (a regra de 16/11, `lib/documentos/acesso.ts`) — o resumo listava
 * "Documentos" num cargo sem os Modelos de documento, sem dizer por quê.
 */
export function documentosNoResumo(niveis: Partial<Record<'clients' | 'documents', string>>): string | null {
  if (!niveis.clients || niveis.clients === 'NONE') return null
  return 'Documentos vem de Clientes em “Ver”: ver e colher os documentos da cliente. Criar e editar os modelos é só da Admin da rede.'
}

/**
 * O "Dispensar documentos" no resumo do cargo (A21 da 37ª; princípio 3;
 * `docs/regras/documentos.md`: o módulo em Gerenciar só DISPENSA um documento
 * obrigatório da cliente, com motivo — `dispensaDocumentos`). Nulo sem o módulo
 * ou com ele fora do plano.
 */
export function dispensaNoResumo(
  niveis: Partial<Record<'documents', string>>, foraDoPlano: readonly AppModule[] = [],
): string | null {
  if (niveis.documents !== 'MANAGE' || foraDoPlano.includes('documents')) return null
  return 'Dispensa um documento obrigatório da cliente, com o motivo.'
}

/**
 * Os injetáveis no resumo do cargo (A21 da 37ª; princípio 3;
 * `docs/regras/atendimento.md`, "Os injetáveis são de quem realiza o
 * atendimento; ver é do Prontuário"): planejar e registrar a aplicação pedem o
 * Atendimento em Gerenciar E o Prontuário em Ver; ver, o Prontuário em Ver.
 * Nulo sem nada a dizer, ou com o Prontuário fora do plano.
 */
export function injetaveisNoResumo(
  niveis: Partial<Record<'atendimento' | 'medical_records', string>>, foraDoPlano: readonly AppModule[] = [],
): string | null {
  if (foraDoPlano.includes('medical_records')) return null
  const ve = (niveis.medical_records ?? 'NONE') !== 'NONE'
  const atende = niveis.atendimento === 'MANAGE'
  if (atende && ve) return 'Planeja os injetáveis e registra a aplicação.'
  if (atende) return 'Os injetáveis pedem também o Prontuário em “Ver”.'
  if (ve) return 'Vê os injetáveis, sem planejar nem registrar.'
  return null
}

// O "Aberto pelo Financeiro em Gerenciar" da linha do PDV (A1 da 22ª) e o
// seletor travado nele (A1 da 23ª) saíram com a PV-04 (catálogo de 24/11):
// receber é só do PDV, e o Financeiro não abre o PDV.

/**
 * De onde vem a entrada Tratamentos do resumo do cargo (A2 da 22ª; princípio
 * 3, como Documentos na A24 da 21ª). Os planos são do Atendimento (UM3,
 * 2026-11-23): o menu a mostra a quem tem o Atendimento (a régua da página,
 * `lib/menu.ts`).
 */
export function tratamentosNoResumo(niveis: Partial<Record<'atendimento' | 'agenda' | 'medical_records' | 'cashier' | 'financial', string>>): string | null {
  if ((niveis.atendimento ?? 'NONE') === 'NONE') return null
  return 'Tratamentos vem do Atendimento em “Ver”: os planos de tratamento das clientes, para acompanhar.'
}

/**
 * Quem inicia e conclui, no resumo do cargo (A2 da 23ª, A1 da 24ª; princípio
 * 3). Desde 2026-11-18 é o Atendimento (o Heitor: "Só inicia e conclui
 * atendimento quem tem gerenciar no atendimento"): em Ver, só vê; sem o
 * Prontuário em Gerenciar, conclui sem o clínico; com os dois em Gerenciar, diz
 * que inicia e conclui (o Heitor, 25/11: "Diz \"Inicia e conclui os atendimentos.\""). Nulo sem o Atendimento.
 */
export function conclusaoNoResumo(
  niveis: Partial<Record<'atendimento' | 'agenda' | 'medical_records', string>>,
): string | null {
  const nivel = niveis.atendimento ?? 'NONE'
  if (nivel === 'NONE') return null
  if (nivel !== 'MANAGE') return 'Vê os atendimentos, sem iniciar nem concluir: iniciar e concluir pedem o Atendimento em Gerenciar.'
  if (niveis.medical_records !== 'MANAGE') return 'Inicia e conclui os atendimentos. A evolução, as fotos e a ficha de saúde pedem o Prontuário em Gerenciar.'
  return 'Inicia e conclui os atendimentos.'
}

/**
 * A13 da 30ª (PG-05, CG-16; princípio 3): a Fidelidade não é entrada do menu —
 * aparece na ficha da cliente, que pede Clientes em Ver, e (em Gerenciar) no
 * PDV, na troca de pontos. O resumo diz onde. Nulo sem a Fidelidade.
 * O PDV só entra com o PDV (A5 da 60ª: o cargo sem ele lia "e no PDV"; o PDV
 * abre com `podeReceber`, o PDV em Gerenciar). Sem o nível do PDV informado,
 * fica como antes; o resumo do cargo passa os níveis inteiros.
 */
export function fidelidadeNoResumo(niveis: Partial<Record<'loyalty' | 'clients' | 'cashier', string>>): string | null {
  const nivel = niveis.loyalty ?? 'NONE'
  if (nivel === 'NONE') return null
  const base = 'A Fidelidade não é entrada do menu: aparece na ficha da cliente'
  if ((niveis.clients ?? 'NONE') === 'NONE') return `${base}, que pede Clientes em “Ver” — sem ele, a Fidelidade não aparece.`
  const temOPdv = niveis.cashier === undefined || niveis.cashier === 'MANAGE'
  return `${base} (o saldo, o extrato e os vouchers)${nivel === 'MANAGE' && temOPdv ? ' e no PDV, para trocar pontos por recompensa' : ''}.`
}

/**
 * As Fichas e os Cargos no resumo do cargo (o Heitor, 25/11, "8 - a": "a
 * pessoa abre a aba e lê, como já acontece"; mudar é só da Admin da rede desde
 * 18/11, `recusaDaConfigDaRede`). O Gerenciar gravado vale Ver. Nulo sem nenhum dos dois.
 */
export function configDaRedeNoResumo(niveis: Partial<Record<'forms' | 'roles', string>>): string | null {
  const le = (n: string | undefined) => n === 'VIEW' || n === 'MANAGE'
  const quais = [le(niveis.forms) ? 'Fichas' : null, le(niveis.roles) ? 'Cargos' : null].filter((x): x is string => !!x)
  if (!quais.length) return null
  if (quais.length === 2) return 'Fichas e Cargos em Ver: abre as duas abas e lê. Mudar as fichas e os cargos é só da Admin da rede (configuração da rede toda).'
  return `${quais[0]} em Ver: abre a aba e lê. Mudar ${quais[0] === 'Fichas' ? 'as fichas' : 'os cargos'} é só da Admin da rede (configuração da rede toda).`
}

/**
 * As vistas pessoais no resumo do cargo (A19 da 27ª; CLAUDE.md §11, "as vistas
 * pessoais"; princípio 3). Sem a Agenda, quem ATENDE vê a Minha agenda; sem o
 * Financeiro, quem atende ou tem comissão no nome dela vê as Minhas comissões
 * (`vistaPessoal`, lib/auth.ts). O resumo é do cargo, e a vista depende da
 * pessoa: vai como condição. Fora do plano, nem a vista. Nulo = nada a dizer.
 */
export function vistasPessoaisNoResumo(
  niveis: Partial<Record<'agenda' | 'financial', string>>, foraDoPlano: readonly AppModule[] = [],
): string | null {
  const agenda = (niveis.agenda ?? 'NONE') === 'NONE' && !foraDoPlano.includes('agenda')
  const comissoes = (niveis.financial ?? 'NONE') === 'NONE' && !foraDoPlano.includes('financial')
  if (agenda && comissoes) return 'Se a pessoa atende, vê também a Minha agenda (só os horários dela) e as Minhas comissões (só as dela). Sem atender, com comissão no nome dela, vê as Minhas comissões.'
  if (agenda) return 'Se a pessoa atende, vê também a Minha agenda, só com os horários dela.'
  if (comissoes) return 'Se a pessoa atende ou tem comissão no nome dela, vê também as Minhas comissões, só as dela.'
  return null
}
