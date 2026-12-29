import { FUNCIONALIDADES, funcionalidadeNoAr, type ChaveDeFuncionalidade } from '../planos/recursos'

/**
 * O que é uma funcionalidade para o Uso, que tela a abre e o que conta como usar
 * (o Heitor, 29/12/2026: "saber quais funcionalidades do sistema são mais usadas
 * pelos usuarios"; docs/regras/plataforma.md, "O uso das funcionalidades").
 *
 * Conta o GESTO da pessoa, não o efeito: a baixa de estoque do atendimento, a
 * comanda que nasce com o agendamento e o termo que nasce com a venda ficam de
 * fora. As regras vão inteiras à função `plataforma_uso`, que só as executa.
 */
export interface RegraDeUso {
  chave: string
  /** Uma tabela da Auditoria… */
  tabela?: string
  operacoes?: ('criou' | 'editou' | 'apagou')[]
  /** Basta uma destas colunas ter mudado (na criação, só a ficha de saúde as traz). */
  colunas?: string[]
  /** O `type` do registro. */
  tipos?: string[]
  /** A situação em que ele ficou. */
  situacoes?: string[]
  /** Quando a mesma gravação também nasce sozinha, o que o registro precisa ter para ser gesto (na função). */
  quando?: 'evolucao_escrita' | 'voucher_dado' | 'ajuste_a_mao'
  /** De quem é o gesto; sem isto, da equipe. */
  ator?: 'cliente'
  /** Só quando mexe em outra pessoa (a própria conta não é uso da Equipe). */
  outro?: true
  /** …ou o que não passa por ela. */
  fonte?: 'mensagens' | 'copilot' | 'lancamentos' | 'recebimentos' | 'abertura'
}
type Regra = Omit<RegraDeUso, 'chave'>

export interface FuncionalidadeDeUso {
  chave: string; rotulo: string; grupo: string
  /** O caminho depois do portal (`/admin` ou a unidade), com `?tab=`/`?aba=` quando é uma aba. Vazio = sem tela própria. */
  telas: string[]
  uso: Regra[]
}

const criou = (...tabelas: string[]): Regra[] => tabelas.map(tabela => ({ tabela, operacoes: ['criou'] }))
const mexeu = (...tabelas: string[]): Regra[] => tabelas.map(tabela => ({ tabela, operacoes: ['criou', 'editou', 'apagou'] }))
const editou = (tabela: string, ...colunas: string[]): Regra => ({ tabela, operacoes: ['editou'], colunas })
const SO_DE_LER: Regra[] = [{ fonte: 'abertura' }]

const DO_PLANO: Partial<Record<ChaveDeFuncionalidade, Pick<FuncionalidadeDeUso, 'telas' | 'uso'>>> = {
  agenda: { telas: ['agenda'], uso: [...criou('appointments'), editou('appointments', 'scheduled_at', 'professional_id'),
    // Iniciar e concluir são do atendimento, não da agenda.
    { ...editou('appointments', 'status'), situacoes: ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'CANCELLED', 'NO_SHOW'] }, ...mexeu('agenda_bloqueios')] },
  prontuario: { telas: ['clients/*?aba=fichas', 'clients/*?aba=prontuario'], uso: [
    // Concluir o atendimento sempre cria a linha da evolução, mesmo vazia.
    { tabela: 'medical_record_entries', operacoes: ['criou'], quando: 'evolucao_escrita' }, editou('medical_record_entries', 'notes', 'queixas', 'intercurrences', 'form_data'),
    ...mexeu('prontuario_anotacoes'), ...criou('client_documents', 'pre_atendimento_links'),
    { tabela: 'medical_records', operacoes: ['criou', 'editou'], colunas: ['general_anamnesis'] }] },
  injetaveis: { telas: ['injetaveis'], uso: mexeu('injectable_maps', 'injectable_applications') },
  fichas: { telas: ['settings?tab=fichas'], uso: mexeu('forms') },
  documentos: { telas: ['documentos', 'settings?tab=documentos', 'clients/*?aba=documentos'], uso: [
    ...criou('document_signatures', 'document_sign_links'), ...mexeu('document_templates')] },
  estoque: { telas: ['estoque'], uso: [
    { tabela: 'stock_movements', operacoes: ['criou'], tipos: ['PURCHASE', 'LOSS', 'MANUAL_ADJUSTMENT', 'TRANSFER_OUT'], quando: 'ajuste_a_mao' },
    ...criou('products'), ...mexeu('minimos_do_estoque', 'fornecedores', 'marcas', 'product_categories')] },
  portal: { telas: [], uso: [
    { tabela: 'appointments', operacoes: ['criou', 'editou'], ator: 'cliente' },
    { tabela: 'document_signatures', operacoes: ['criou'], ator: 'cliente' },
    { tabela: 'pre_atendimentos', operacoes: ['criou', 'editou'], ator: 'cliente' },
    { tabela: 'loyalty_vouchers', operacoes: ['criou'], ator: 'cliente' }] },
  fidelidade: { telas: ['settings?tab=fidelidade'], uso: [
    ...mexeu('loyalty_configs', 'loyalty_rewards'), editou('loyalty_vouchers', 'status'), { tabela: 'loyalty_vouchers', operacoes: ['criou'], quando: 'voucher_dado' }] },
  pacotes: { telas: ['pacotes'], uso: [...mexeu('service_packages'), ...criou('client_packages'), { ...editou('package_sessions', 'status'), situacoes: ['USED'] }] },
  pre_pago: { telas: [], uso: [...criou('procedure_sales'), { ...editou('procedure_sale_units', 'status'), situacoes: ['USADA'] }] },
  planos_de_tratamento: { telas: ['planejamentos', 'checkout', 'clients/*?aba=planejamento'], uso: [
    ...criou('treatment_plans'), editou('treatment_plans', 'status', 'name', 'aceito_em', 'desconto'), ...mexeu('treatment_plan_items')] },
  inbox: { telas: ['inbox'], uso: [{ fonte: 'mensagens' }] },
  oportunidades: { telas: ['oportunidades', 'clients/*?aba=oportunidades'], uso: [
    ...criou('leads'), editou('leads', 'crm_stage_id', 'owner_id', 'motivo_perda_id', 'retornar_em', 'notes'), ...mexeu('crm_stages', 'crm_funnels')] },
  campanhas: { telas: ['notificacoes'], uso: [...criou('notification_campaigns'), editou('notification_campaigns', 'status', 'name', 'body'), ...mexeu('publicos')] },
  templates: { telas: ['templates'], uso: criou('message_templates') },
  automacoes: { telas: ['automacoes'], uso: mexeu('automations') },
  financeiro: { telas: ['financeiro'], uso: [{ fonte: 'lancamentos' }] },
  comissoes: { telas: ['financeiro/comissoes', 'settings?tab=comissoes'], uso: [
    ...mexeu('commission_payouts', 'commission_rules', 'commission_configs'), editou('users', 'comissao_venda_pct')] },
  relatorios: { telas: ['reports'], uso: SO_DE_LER },
  cargos: { telas: ['settings?tab=permissions'], uso: [...mexeu('tenant_roles'), { tabela: 'role_permissions', operacoes: ['editou'] }] },
  copilot: { telas: [], uso: [{ fonte: 'copilot' }] },
}

/** O que todo plano tem. */
const DE_TODOS: FuncionalidadeDeUso[] = [
  { chave: 'dashboard', rotulo: 'Dashboard', grupo: 'Gestão', telas: ['dashboard'], uso: SO_DE_LER },
  { chave: 'clientes', rotulo: 'Clientes', grupo: 'Clientes', telas: ['clients'], uso: [
    ...criou('clients'), editou('clients', 'name', 'phone', 'email', 'document', 'birth_date', 'address', 'notes', 'tags', 'is_active', 'gender')] },
  { chave: 'pdv', rotulo: 'PDV', grupo: 'Vendas', telas: ['pdv'], uso: [
    ...criou('comanda_itens', 'product_sales', 'fechamentos_do_dia'), { fonte: 'recebimentos' }] },
  { chave: 'procedimentos', rotulo: 'Procedimentos', grupo: 'Vendas', telas: ['procedures'], uso: mexeu('procedures', 'procedure_categories') },
  { chave: 'equipe', rotulo: 'Equipe', grupo: 'Gestão', telas: ['team'], uso: [
    { tabela: 'users', operacoes: ['criou'], outro: true }, { ...editou('users', 'role_id', 'is_active', 'branch_id', 'outras_unidades', 'atende_em', 'horario'), outro: true }] },
  { chave: 'importacoes', rotulo: 'Importações', grupo: 'Clientes', telas: ['settings?tab=importacoes', 'importar-contatos'], uso: criou('importacoes') },
  { chave: 'lgpd', rotulo: 'LGPD', grupo: 'Clientes', telas: ['settings?tab=lgpd'], uso: mexeu('lgpd_requests') },
  { chave: 'auditoria', rotulo: 'Auditoria', grupo: 'Gestão', telas: ['auditoria'], uso: SO_DE_LER },
]

export const FUNCIONALIDADES_DE_USO: FuncionalidadeDeUso[] = [
  ...FUNCIONALIDADES.filter(f => funcionalidadeNoAr(f.chave) && DO_PLANO[f.chave])
    .map(f => ({ chave: f.chave, rotulo: f.rotulo, grupo: f.grupo === 'Novidades' ? 'Gestão' : f.grupo, ...DO_PLANO[f.chave]! })),
  ...DE_TODOS,
]

/** Tem tela própria, então dá para saber quem abriu. O portal se conta no layout dele. */
export const temAbertura = (f: FuncionalidadeDeUso) => f.telas.length > 0 || f.chave === 'portal'

const TELAS = FUNCIONALIDADES_DE_USO.flatMap(f => f.telas.map(t => {
  const [caminho, busca] = t.split('?')
  const [nome, valor] = busca?.split('=') ?? []
  return { chave: f.chave, partes: caminho!.split('/'), nome, valor }
})).sort((a, b) => Number(!!b.nome) - Number(!!a.nome) || b.partes.length - a.partes.length)

/** A funcionalidade da tela da equipe; nulo quando ela não é de nenhuma. */
export function chaveDaTela(caminho: string, busca: Pick<URLSearchParams, 'get'>): string | null {
  const partes = caminho.split('/').filter(Boolean).slice(1)
  if (!partes.length || partes[0] === 'cliente') return null
  return TELAS.find(t => (!t.nome || busca.get(t.nome) === t.valor)
    && t.partes.every((p, i) => (p === '*' ? !!partes[i] : partes[i] === p)))?.chave ?? null
}

/** As regras, uma por linha, como a função `plataforma_uso` as recebe. */
export const regrasDeUso = (): RegraDeUso[] => FUNCIONALIDADES_DE_USO.flatMap(f => f.uso.map(r => ({ chave: f.chave, ...r })))
