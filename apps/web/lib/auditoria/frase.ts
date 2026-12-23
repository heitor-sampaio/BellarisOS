import { partsInTZ } from '@/lib/datetime'
import { recusadasComMotivo } from '@/lib/importacao/motivo-da-recusa'
import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'
import { rotaAtendimento, rotaCliente, rotaNoPortal } from '@/lib/rotas'
import { nomeDaBandeira, rotuloDaForma, rotuloDaFormaDoFechamento } from '@/lib/financeiro/formas'
import { quantidadeComMedida } from '@/lib/estoque/medidas'
import { MOTIVO_BRINDE, rotuloDoMotivo } from '@/lib/estoque/perda'
import { MODULE_LABELS, REPORT_TAB_LABELS } from '@/lib/permissions'
import type { ReportTab } from '@estetica-os/types'
import { oQueOPedidoLeva } from '@/lib/lgpd/situacao-do-prontuario'
import { nomeDePacote } from '@/lib/pacotes/nome-de-pacote'
import { nomeDadoAoPlano } from '@/lib/plano-de-tratamento/nome'
import { NOME_DA_MAQUININHA_DE_FABRICA } from '@/lib/financeiro/maquininha-de-fabrica'
import type { LinhaDaAuditoria, NomesDaAuditoria, RegistroDaAuditoria } from './tipos'
import { chaveDaImportacao, fraseDaImportacaoAgrupada, principalDaImportacao } from './importacao-agrupada'

/**
 * A frase da auditoria, em português, montada na hora de ler (CF3a). O banco
 * guarda o fato (a tabela, a operação, as colunas, uns poucos valores sem dado
 * pessoal); o nome da cliente, do membro e da unidade vem de `nomes`, lido
 * agora — anonimizada pela LGPD, a cliente sai anonimizada aqui também.
 *
 * Pura: a tela e o CSV usam a mesma, e o teste a chama sem banco.
 */

/** O que é cada registro, com o artigo. Tabela fora daqui: "um registro (tabela)". */
export const COISA_DA_AUDITORIA: Record<string, string> = {
  agenda_bloqueios: 'o bloqueio da agenda',
  appointments: 'o agendamento',
  automations: 'a automação',
  minimos_do_estoque: 'o estoque mínimo da unidade',
  branches: 'a unidade',
  cash_registers: 'o caixa',
  client_documents: 'o documento da cliente',
  client_packages: 'o pacote da cliente',
  clients: 'a ficha da cliente',
  comanda_itens: 'o item da comanda',
  comandas: 'a comanda',
  commission_configs: 'a regra geral das comissões',
  commission_payouts: 'o pagamento de comissão',
  commission_rules: 'a regra de comissão',
  commissions: 'a comissão',
  consent_terms: 'o termo do prontuário',
  contacts: 'o contato',
  creditos_vendidos: 'o crédito vendido',
  crm_funnels: 'o funil',
  crm_motivos_perda: 'o motivo de perda',
  crm_origens: 'a origem',
  crm_stages: 'a etapa do funil',
  document_sign_links: 'o link de assinatura',
  document_signatures: 'a assinatura do documento',
  document_templates: 'o modelo de documento',
  fechamentos_do_dia: 'o fechamento do dia',
  financial_transactions: 'o lançamento',
  forms: 'a ficha',
  fornecedores: 'o fornecedor',
  fundos_de_troco: 'o fundo de troco',
  importacoes: 'a importação',
  indicacao_premios: 'o prêmio de indicação',
  injectable_applications: 'a aplicação de injetável',
  injectable_maps: 'o mapa de injetáveis',
  installments: 'a parcela',
  integration_configs: 'a integração',
  internal_credits: 'o crédito interno',
  issued_documents: 'o documento',
  leads: 'a oportunidade',
  lgpd_requests: 'o pedido de LGPD',
  loyalty_configs: 'a configuração da fidelidade',
  loyalty_rewards: 'a recompensa',
  loyalty_transactions: 'o lançamento de pontos',
  loyalty_vouchers: 'o voucher',
  maquininhas: 'a maquininha',
  marcas: 'a marca',
  estoque_motivos_de_perda: 'o motivo de perda do estoque',
  medical_record_entries: 'a evolução do prontuário',
  medical_records: 'o prontuário',
  message_templates: 'o template de mensagem',
  notification_campaigns: 'a campanha',
  publicos: 'o público',
  campanha_preferencias: 'a preferência de campanhas por WhatsApp',
  package_sessions: 'a sessão do pacote',
  payment_fees: 'a taxa de pagamento',
  pre_atendimento_links: 'o link da ficha de saúde',
  pre_atendimentos: 'a ficha de saúde',
  procedure_branch_availability: 'a disponibilidade do procedimento na unidade',
  procedure_branch_pricing: 'o preço do procedimento na unidade',
  procedure_categories: 'a categoria de procedimento',
  procedure_products: 'o insumo do procedimento',
  procedure_professionals: 'quem faz o procedimento',
  procedure_rooms: 'a sala do procedimento',
  procedure_sale_units: 'a sessão pré-paga',
  procedure_sales: 'a venda de procedimento',
  procedures: 'o procedimento',
  product_batches: 'o lote',
  product_categories: 'a categoria de produto',
  product_sale_items: 'o item da venda de produto',
  product_sale_returns: 'a devolução de produto',
  product_sales: 'a venda de produto',
  products: 'o produto',
  prontuario_anotacoes: 'a anotação do prontuário',
  recebiveis_do_cartao: 'a parcela da operadora',
  role_permissions: 'a permissão do cargo',
  role_report_tabs: 'a aba de relatório do cargo',
  rooms: 'a sala',
  service_package_items: 'o item do pacote',
  service_packages: 'o pacote',
  stock_movements: 'o movimento de estoque',
  support_grants: 'a liberação do suporte',
  support_sessions: 'o atendimento do suporte',
  tags: 'a tag',
  tenant_roles: 'o cargo',
  tenants: 'os dados da rede',
  treatment_plan_items: 'o item do plano de tratamento',
  treatment_plan_sessions: 'a sessão do plano de tratamento',
  treatment_plans: 'o plano de tratamento',
  users: 'o membro da equipe',
  whatsapp_number_users: 'quem usa o número de WhatsApp',
  whatsapp_numbers: 'o número de WhatsApp',
}

/** O nome do campo, quando dizê-lo ajuda. O que não está aqui conta como "outros campos". */
const CAMPO: Record<string, string> = {
  name: 'nome', nome: 'nome', title: 'título', label: 'nome', status: 'situação', is_active: 'ativo', ativo: 'ativo',
  price: 'preço', valor: 'valor', amount: 'valor', scheduled_at: 'horário', professional_id: 'profissional',
  room_id: 'sala', procedure_id: 'procedimento', notes: 'anotações', intercurrences: 'intercorrências',
  queixas: 'queixas', email: 'e-mail', phone: 'telefone', level: 'nível', scope: 'alcance', role_id: 'cargo',
  branch_id: 'unidade', arquivada_em: 'arquivada', due_date: 'vencimento', paid_at: 'pagamento',
  payment_method: 'forma de pagamento', taxa_pct: 'taxa', quantity: 'quantidade', quantidade: 'quantidade',
  birth_date: 'nascimento', cpf: 'CPF', address: 'endereço', tags: 'tags', stage_id: 'etapa', funnel_id: 'funil',
  // A27 da 15ª: as colunas que a auditoria já gravou e a frase não sabia dizer ("um campo", "outros campos").
  crm_stage_id: 'etapa', owner_id: 'responsável', perdido_em: 'perdida', motivo_perda_id: 'motivo da perda',
  completed_at: 'conclusão', confirmed_at: 'confirmação', client_confirmed_at: 'confirmação da cliente',
  arrived_at: 'check-in', started_at: 'início', cancelled_at: 'cancelamento', cancellation_reason: 'motivo do cancelamento',
  aconteceu_em: 'data do atendimento', client_feedback: 'avaliação da cliente', client_rating: 'nota da cliente',
  app_account_created_at: 'acesso ao app', last_app_login_at: 'última entrada no app', portal_ultima_entrada_em: 'última entrada no portal',
  rendered_at: 'geração', pedido_no_portal_em: 'pedido no portal', content: 'conteúdo', content_text: 'conteúdo', content_sha256: 'conteúdo', missing_fields: 'campos que faltam',
  verification_code: 'código de verificação', signed_at: 'assinatura', signed_pdf_path: 'PDF assinado', signed_pdf_sha256: 'PDF assinado',
  payment_snapshot: 'pagamento combinado', revoked_at: 'revogação', used_at: 'uso', expires_at: 'validade',
  grafo: 'fluxo', versao: 'versão', gatilhos: 'gatilhos', last_run_at: 'última execução', total_sent: 'enviadas',
  is_paid: 'pago', recebido_por: 'quem recebeu', data_de_referencia: 'data de referência', estorno_motivo: 'motivo do estorno',
  // D1 da 79ª (fidelidade:PD-03): o campo guarda os pontos E o voucher usados — não é desconto.
  loyalty_discount: 'pago com pontos ou voucher', estornada_em: 'estorno', estornada_por: 'quem estornou', produto_voltou: 'produto de volta ao estoque',
  devolucao_movement_id: 'devolução ao estoque', stock_movement_id: 'baixa do estoque', custo: 'custo', cost_price: 'custo',
  inbox_caixas: 'caixas do WhatsApp', pix_taxa_pct: 'taxa do Pix', taxas: 'taxas',
  // D10 da 40ª (AD-14): o nome da tela da maquininha ("Parcelar no crédito até"), não "máximo de vezes".
  max_vezes: 'parcelar no crédito até', portal_prazo_alteracao_horas: 'prazo para a cliente alterar', plano_validade_dias: 'validade do plano',
  pacote_crediario_libera: 'sessões do pacote com valor em aberto', pacote_vencido_cancela: 'cancelar o pacote vencido',
  document: 'CNPJ', onboarding_completed_at: 'configuração inicial', atende_em: 'atende em', atende_em_todas: 'atende em todas as unidades dela', outras_unidades: 'outras unidades',
  provides_services: 'atende', config: 'configuração', phone_e164: 'telefone', is_default: 'padrão', social_media: 'redes sociais',
  identifiers: 'identificadores', city: 'cidade', state: 'UF', zip_code: 'CEP', neighborhood: 'bairro', address_number: 'número',
  gender: 'gênero', appointment_id: 'agendamento', transaction_id: 'lançamento', evaluation_appointment_id: 'avaliação',
  professional_notes: 'anotação de quem atende', aceito_em: 'aceite', desconto: 'desconto', desconto_por: 'quem deu o desconto',
  vendido_por: 'quem vendeu', montado_por: 'quem montou', schema: 'perguntas', form_id: 'ficha', duration_min: 'duração', system_key: 'modelo de fábrica',
  cancelada_em: 'cancelamento', cancelada_motivo: 'motivo do cancelamento', product_sale_id: 'venda de produto',
  apagado_em: 'apagado', apagado_por: 'quem apagou', apagado_por_nome: 'quem apagou', general_anamnesis: 'ficha de saúde',
  respondido_em: 'resposta', respostas: 'respostas', origem: 'origem', export_json_path: 'arquivo exportado', export_pdf_path: 'arquivo exportado',
  medical_reviewed_at: 'revisão do prontuário', medical_reviewed_by: 'quem revisou', medical_status: 'revisão do prontuário',
  processadas: 'andamento', sem_mudanca: 'andamento', novas: 'andamento', iniciada_em: 'início', concluida_em: 'conclusão',
  execucao: 'andamento', erros_expiram_em: 'prazo da lista de erros', token_cifrado: 'link', category: 'categoria', description: 'descrição',
  // A35 da 16ª: as que ainda saíam em inglês ("used sessions", "failed attempts").
  used_sessions: 'sessões usadas', total_sessions: 'total de sessões', plan_name: 'plano', plan_status: 'situação do plano',
  trial_ends_at: 'fim do teste grátis', failed_attempts: 'tentativas erradas', used_transaction_id: 'lançamento usado',
  color: 'cor', position: 'posição', outcome: 'resultado', archived_at: 'arquivamento', type: 'tipo', discount: 'desconto',
  valid_until: 'validade', session_number: 'número da sessão', package_id: 'pacote', client_id: 'cliente', user_id: 'membro',
  avatar_url: 'foto', photo_url: 'foto', sort_order: 'ordem', locked_until: 'bloqueio',
  // A26 da 17ª: "paid by", "payout id" saíam crus em "Editou a comissão".
  paid_by: 'quem pagou', payout_id: 'pagamento', estornado_at: 'estorno', estornado_por: 'quem estornou',
  estorno_transaction_id: 'estorno', released_at: 'liberação', motivo: 'motivo', kind: 'tipo',
  // A30 da 18ª: "comissao venda pct" saía cru. A trava (tests/auditoria-atritos-da-18.test.ts):
  // toda coluna de users, commissions, commission_payouts e appointments tem nome aqui.
  comissao_venda_pct: 'percentual da comissão de venda', auth_id: 'login', horario: 'horário de trabalho',
  registro_conselho: 'registro no conselho', rule_value: 'regra da comissão', period_ref: 'período',
  line_id: 'item vendido', inicio: 'início', fim: 'fim', total: 'total', source: 'origem',
  client_notes: 'observação da cliente', treatment_plan_id: 'plano de tratamento', procedure_rating: 'nota do procedimento',
  created_by_id: 'quem agendou', sem_preferencia: 'sem preferência de profissional',
  motivo_perda_obs: 'observação da perda', retornar_em: 'retorno', retornar_obs: 'o que fazer no retorno',
  contato_id: 'contato', value: 'valor', cliente_desde: 'cliente desde', ultima_visita_antes: 'última visita antes do sistema',
  points: 'pontos', min_stock: 'estoque mínimo', unit: 'medida', sku: 'código', barcode: 'código de barras',
  parcela_numero: 'parcela', parcela_total: 'total de parcelas', descricao: 'descrição', tipo: 'tipo', dia: 'dia',
  diferenca: 'diferença', preco: 'preço', observacao: 'observação', visible_on_client_app: 'agendável pelo app',
  // A32 da 19ª: "maquininha id" saía cru. A trava (tests/auditoria-atritos-da-19.test.ts):
  // toda coluna de financial_transactions tem nome aqui.
  cash_register_id: 'caixa', created_by: 'quem criou', client_package_id: 'pacote da cliente', sale_discount: 'desconto da venda',
  procedure_sale_id: 'venda de procedimento', parcela_grupo: 'grupo de parcelas', cartao_vezes: 'vezes no cartão',
  desconto_motivo: 'motivo do desconto', cartao_bandeira: 'bandeira do cartão', credito_vendido_id: 'crédito vendido',
  vencimentos_anteriores: 'vencimentos anteriores', fornecedor: 'fornecedor', nota_fiscal: 'nota fiscal',
  valor_antes_do_estorno: 'valor antes do estorno', estorno_de: 'lançamento estornado', maquininha_id: 'maquininha',
  // A34/A35 da 20ª: "closed at", "closed reason" saíam crus (o documento fechado, a entrada desfeita, o pacote cancelado).
  closed_at: 'fechamento', closed_reason: 'motivo do fechamento', closed_by: 'quem fechou',
  desfeita_em: 'desfeita', desfeita_por: 'quem desfez', desfeita_motivo: 'motivo de desfazer', desfeita_pelo: 'movimento que desfez',
  cancelado_em: 'cancelamento', cancelado_por: 'quem cancelou', cancelamento_motivo: 'motivo do cancelamento',
  valor_cancelado: 'valor do cancelamento', cancelamento: 'cancelamento', nome_arquivo: 'arquivo', destino: 'destino',
  com_erro: 'andamento', completadas: 'andamento', com_aviso: 'andamento', oportunidades: 'andamento', erro: 'erro', erros: 'erros',
  sem_mudanca_com_aviso: 'andamento',
  unit_cost: 'custo', reference: 'referência', balance_after: 'saldo', correcao_de_cadastro: 'correção de cadastro',
  // A18 da 25ª: a fidelidade e o acesso da cliente saíam crus ("first access bonus", "portal ligado em").
  first_access_bonus: 'bônus do primeiro acesso', birthday_bonus: 'bônus de aniversário', expiry_months: 'validade dos pontos',
  expiry_notice_days: 'aviso antes de os pontos vencerem', client_redeem: 'troca pela cliente', revoked_by_user_id: 'quem revogou',
  motivo_revogacao: 'motivo da revogação', portal_ligado_em: 'acesso ao portal',
  // "(form data)", "(consent template id)" saíam crus (princípio 3). A trava (tests/auditoria-e-grupos.test.ts):
  // toda coluna de toda tabela auditada tem nome aqui ou em CAMPO_DA_TABELA.
  aberta_em: 'abertura', accepted_text: 'texto aceito', acrescentado_em: 'quando entrou', acrescentado_por: 'quem pôs',
  address_complement: 'complemento', applied_at: 'aplicação', atraso_perdoado_ate: 'atraso perdoado até',
  audience_rules: 'público', publico_id: 'público', publico_enviado: 'público do envio', juncao: 'todas ou qualquer regra', regras: 'regras', arquivado_em: 'arquivado', auth_session_id: 'sessão', autor_id: 'autor', autor_nome: 'autor', avaliacao_o_que: 'o que é a avaliação',
  avisos: 'avisos', base_com_pontos: 'base com pontos', batch_number: 'lote', body: 'texto', body_text: 'texto', bonus: 'bônus',
  bonus_ref: 'bônus', buttons: 'botões', cancel_reason: 'motivo do cancelamento', cancelled_by: 'quem cancelou',
  cartao_max_vezes: 'máximo de vezes no cartão', cartao_por_bandeira: 'taxa por bandeira', cartao_prazo_dias: 'prazo do cartão',
  category_id: 'categoria', channel: 'canal', channels: 'canais', closing_balance: 'saldo no fechamento',
  cobra_por_bandeira: 'taxa por bandeira', comanda_id: 'comanda', comissao_execucao: 'comissão da execução',
  comissao_execucao_valor: 'valor da comissão da execução', comissao_responsavel_tipo: 'tipo da comissão do responsável',
  comissao_responsavel_valor: 'valor da comissão do responsável', comissao_tipo: 'tipo da comissão', comissao_valor: 'valor da comissão',
  comissao_venda_tipo: 'tipo da comissão de venda', comissao_venda_valor: 'valor da comissão de venda', concedido: 'concedido',
  conducted_by: 'quem conduziu', conferido: 'conferido', consent_template_id: 'termo de consentimento',
  consumption_unit: 'medida de consumo', contado_dinheiro: 'dinheiro contado', contract_template_id: 'contrato',
  conversation_id: 'conversa', created_by_name: 'quem criou', crediario_max_parcelas: 'máximo de parcelas no crediário',
  criada_em: 'criação', criada_por: 'quem criou', criado_em: 'criação', criado_por: 'quem criou', criado_por_nome: 'quem criou',
  ctwa_clid: 'anúncio de origem', current_version: 'versão', custo_devolvido: 'custo devolvido', de_fora: 'de antes do sistema',
  desconta_insumos: 'desconta os insumos', desconta_taxa: 'desconta a taxa', desconto_combinado_por: 'quem combinou o desconto',
  desconto_combinado_tipo: 'tipo do desconto combinado', desconto_combinado_valor: 'desconto combinado', desligada_em: 'desligamento',
  desligada_motivo: 'motivo do desligamento', devolvidas: 'devolvidas', discount_value: 'desconto',
  documentos_excluidos: 'documentos dispensados', documentos_link_pela_conversa: 'link dos documentos pela conversa',
  earn_mode: 'como ganha pontos', em_atraso_desde: 'em atraso desde', enabled: 'ligada', end_reason: 'motivo do fim', ended_at: 'fim',
  enforcement: 'exigência', enviado_em: 'envio', enviado_por: 'quem enviou', enviado_por_nome: 'quem enviou',
  error_message: 'erro', esperado_dinheiro: 'dinheiro esperado', estornado_em: 'estorno', estornado_por_nome: 'quem estornou',
  estorno: 'estorno', example_values: 'exemplos', fbclid: 'anúncio de origem', fechado_em: 'fechamento', fechado_por: 'quem fechou',
  fechado_por_nome: 'quem fechou', ficha: 'ficha', file_name: 'arquivo', file_path: 'arquivo', file_size: 'tamanho do arquivo',
  footer_text: 'rodapé', form_data: 'respostas da ficha', fornecedor_id: 'fornecedor', fundo_de_troco: 'fundo de troco', fuso: 'fuso horário',
  ganho_lembrado_em: 'lembrete do ganho', gclid: 'anúncio de origem', grant_id: 'liberação', granted_by_user_id: 'quem liberou',
  header_text: 'cabeçalho', header_formato: 'tipo do cabeçalho', header_imagem_path: 'imagem do cabeçalho', identity_method: 'como confirmou a identidade', include_medical: 'com o prontuário',
  includes_clinical: 'com o prontuário', indicacao_pontos: 'pontos da indicação', indicacao_premio: 'prêmio da indicação',
  indicacao_recompensa_id: 'recompensa da indicação', indicada_id: 'indicada', indicada_por: 'indicada por', indicadora_id: 'quem indicou',
  informado_em: 'quando informou', informado_por: 'quem informou', informado_por_nome: 'quem informou', ip: 'IP', is_system: 'do sistema',
  issued_document_id: 'documento', item_id: 'item', juntar: 'juntar com outro nome', key: 'chave', labor_cost: 'custo da mão de obra', language: 'idioma',
  legacy_consent_term_id: 'termo antigo', limites: 'limites', link_id: 'link', logo_url: 'logo', loyalty_account_id: 'conta de pontos',
  loyalty_points: 'pontos', loyalty_transaction_id: 'lançamento de pontos', managed: 'gerenciado', map_id: 'mapa',
  mapeamento: 'mapeamento das colunas', marca: 'marca', marca_id: 'marca', medical_record_id: 'prontuário',
  meta_template_id: 'template na Meta', metodo: 'forma de pagamento', mime_type: 'tipo do arquivo', modo: 'modo', module: 'módulo',
  moment: 'momento', momento: 'momento', motivo_da_perda: 'motivo da perda', movement_id: 'movimento de estoque',
  nao_completar: 'não completar', nao_suportado: 'não suportado', notification_type: 'tipo de aviso', number: 'número',
  numero: 'número', opened_at: 'abertura', opened_by: 'quem abriu', opening_balance: 'saldo na abertura', oportunidade: 'oportunidade',
  ordem: 'ordem', other_costs: 'outros custos', outros_documentos: 'outros documentos', parcelas: 'parcelas',
  pdf_attempts: 'tentativas do PDF', periodo: 'período', phone_number_id: 'número na Meta', plan_id: 'plano de tratamento',
  plano_pct: 'percentual do plano', points_cost: 'custo em pontos', points_per_real: 'pontos por real', pontos: 'pontos',
  pontua_venda_de_produto: 'pontua a venda de produto', por_bandeira: 'taxas por bandeira', posicao: 'posição', prazo_dias: 'prazo',
  pre_atendimento_envio: 'envio da ficha de saúde', pre_atendimento_id: 'ficha de saúde',
  pre_atendimento_validade_meses: 'validade da ficha de saúde', preco_tabela: 'preço de tabela', preco_unitario: 'preço unitário',
  preco_unitario_tabela: 'preço unitário de tabela', product_id: 'produto', products: 'produtos', products_used: 'produtos usados',
  produto_modo: 'modo da comissão de produto', produto_pct: 'percentual da comissão de produto', provider: 'provedor',
  purchased_at: 'compra', received_at: 'recebimento', redeem_max_pct: 'máximo pago com pontos', redeem_min_points: 'mínimo de pontos para trocar',
  redeem_points_value: 'valor do ponto', referred_by: 'indicada por', registrado_por: 'quem registrou', registrado_por_nome: 'quem registrou',
  rejection_reason: 'motivo da recusa', removido_em: 'remoção', replaced_by: 'substituído por', requested_at: 'pedido',
  requested_by: 'quem pediu', requested_by_name: 'quem pediu', requested_via: 'por onde pediu', respondido_por: 'quem respondeu',
  responsavel_cpf: 'CPF do responsável', responsavel_id: 'responsável', responsavel_nome: 'nome do responsável',
  responsavel_parentesco: 'parentesco do responsável', responsavel_telefone: 'telefone do responsável', resumo: 'resumo',
  retorno_avisado_em: 'aviso do retorno', retrato: 'retrato da venda', revoked_by_staff_id: 'quem revogou', reward_id: 'recompensa',
  sale_id: 'venda', sale_price: 'preço de venda', scan_path: 'documento digitalizado', scan_sha256: 'documento digitalizado',
  sem_insumo: 'sem insumo', service_package_id: 'pacote', sessions: 'sessões', signature_data: 'assinatura', signature_png: 'assinatura',
  signature_sha256: 'assinatura', signed_ip: 'IP da assinatura', signed_via: 'por onde assinou', signer_document: 'documento de quem assinou',
  signer_name: 'quem assinou', slug: 'endereço', sold_at: 'venda', sold_by: 'quem vendeu', staff_id: 'atendente do suporte',
  state_registration: 'inscrição estadual', submitted_at: 'envio', tab: 'aba', target_auth_id: 'login atendido',
  target_user_id: 'membro atendido', taxa_pct_retrato: 'taxa', taxa_pct_sem_teto: 'taxa sem teto', template_id: 'modelo',
  template_version_id: 'versão do modelo', texto: 'texto', ticket_id: 'chamado', token_hash: 'link', total_read: 'lidas',
  totals: 'totais', transfer_id: 'transferência', trigger_config: 'gatilho', trigger_type: 'gatilho',
  ultimo_disparo_agenda: 'último disparo', unidades_devolvidas: 'unidades devolvidas', unit_price: 'preço unitário',
  units_per_package: 'rendimento da embalagem', uploaded_by: 'quem anexou', usadas_antes: 'sessões usadas antes do sistema',
  used_stock_movement_id: 'baixa do estoque', user_agent: 'navegador', uso: 'uso', utm_campaign: 'campanha de origem',
  utm_medium: 'meio de origem', utm_source: 'fonte de origem', validity_days: 'validade', validade_dias: 'validade da proposta', valor_devolvido: 'valor devolvido',
  valor_referencia: 'valor de referência', vencimento_avisado_em: 'aviso do vencimento', via: 'por onde', view: 'vista',
  voltou: 'voltou ao estoque', voucher_id: 'voucher', waba_id: 'conta do WhatsApp', website: 'site',
  whatsapp_number_id: 'número de WhatsApp',
}

/**
 * O nome do campo que muda conforme a tabela (D16 da 25ª): o `document` da
 * rede é o CNPJ; o da cliente, o CPF — "Editou a ficha (CNPJ)" dizia outra coisa.
 */
const CAMPO_DA_TABELA: Record<string, Record<string, string>> = {
  clients: { document: 'CPF', documento_tipo: 'tipo de documento', documento_numero: 'documento' },
  // A22 da 26ª: "Editou a evolução (anotações)" — na evolução, o `notes` é o texto dela.
  medical_record_entries: { notes: 'texto da evolução' },
  prontuario_anotacoes: { texto: 'texto da anotação' },
  crm_stages: { marca: 'marca da etapa' },
  commission_configs: { modo: 'modo da comissão' },
  // A20 da 37ª: o `horario` da unidade é o de funcionamento ("de trabalho" é o da pessoa).
  branches: { horario: 'horário de funcionamento' },
  // A21 da 32ª: a parcela da operadora (a antecipação e o estorno).
  recebiveis_do_cartao: {
    recebida_em: 'recebimento', recebida_por: 'quem marcou como recebida', cancelada_em: 'cancelamento',
    estornada_em: 'estorno', vencimento: 'vencimento', valor: 'valor', liquido: 'líquido', valor_original: 'valor original',
    estornado: 'valor estornado', taxa: 'taxa', taxa_pct: 'taxa', taxa_sobra: 'sobra da taxa',
  },
}
const nomeDoCampo = (c: string, tabela?: string) =>
  (tabela ? CAMPO_DA_TABELA[tabela]?.[c] : undefined) ?? CAMPO[c] ?? c.replace(/_/g, ' ')

/** O nome de cada campo na Auditoria (a trava de A30 da 18ª lê daqui). */
export const CAMPO_DA_AUDITORIA: Readonly<Record<string, string>> = CAMPO
/** A coluna tem nome na Auditoria (a trava de A22 da 26ª: nenhuma coluna auditada sai crua). */
export const campoTemNomeNaAuditoria = (c: string, tabela?: string): boolean =>
  !!(tabela && CAMPO_DA_TABELA[tabela]?.[c]) || c in CAMPO

/**
 * Colunas que o sistema deriva de outras (A26 da 17ª: "quando aconteceu" é a
 * conta do horário e da conclusão, não um campo que a pessoa mudou): saem da
 * frase quando outra coluna mudou junto. A `data_de_referencia` do lançamento
 * é GERADA (o vencimento ou o pagamento, migration 20260930000023) e muda junto
 * deles: a remarcação do vencimento voltava a "Editou o lançamento" (D1 da 40ª;
 * decisão do Claude, 27/11, pela AD-13). No lançamento editado ela segue com o
 * antes e o depois, quando os tem (as datas da AD-16).
 */
const DERIVADAS: ReadonlySet<string> = new Set(['aconteceu_em', 'data_de_referencia'])

const VERBO: Record<string, string> = { criou: 'Criou', editou: 'Editou', apagou: 'Apagou' }

/** D6 da 40ª (AD-14): o módulo pelo nome da tela de Cargos — todos (o Atendimento saía "de atendimento"). */
const MODULO: Readonly<Record<string, string>> = MODULE_LABELS

function texto(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

/** O nome do registro: o que o banco guardou (o nome da sala, da tag) ou o que se lê agora. */
function nomeDoRegistro(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  const guardado = texto(r.depois.name) ?? texto(r.depois.nome) ?? texto(r.depois.title) ?? texto(r.depois.label)
    ?? texto(r.antes.name) ?? texto(r.antes.nome) ?? texto(r.antes.title) ?? texto(r.antes.label)
  // D3 da 78ª (PL-19): o "Plano de tratamento" com que o plano sem nome nasce não é o nome dele.
  if (r.tabela === 'treatment_plans') return nomeDadoAoPlano(guardado)
  if (guardado) return guardado
  if (r.tabela === 'users' && r.registro_id) return nomes.membros[r.registro_id] ?? null
  if (r.tabela === 'branches' && r.registro_id) return nomes.unidades[r.registro_id] ?? null
  // A27 da 17ª: a oportunidade e o contato (gravados como `{}`) e o produto do item da comanda, lidos agora.
  if (r.tabela === 'leads' && r.registro_id) return nomes.oportunidades?.[r.registro_id] ?? null
  if (r.tabela === 'contacts' && r.registro_id) return nomes.contatos?.[r.registro_id] ?? null
  // AD-18: o gatilho guarda o produto desde 20270204100001; a gravação de antes se lê pela linha, enquanto ela existe.
  if (r.tabela === 'comanda_itens') {
    const produto = texto(r.depois.product_id) ?? texto(r.antes.product_id)
    return (produto && nomes.produtos?.[produto]) || (r.registro_id && nomes.itensDaComanda?.[r.registro_id]) || null
  }
  // A35 da 20ª: a importação pelo arquivo, lido agora.
  if (r.tabela === 'importacoes' && r.registro_id) return nomes.importacoes?.[r.registro_id]?.arquivo || null
  // A1 da 49ª (AD-13): o link de assinatura pelo documento dele, lido agora.
  if (r.tabela === 'document_sign_links' && r.registro_id) {
    const titulo = nomes.documentosDosLinks?.[r.registro_id]?.titulo
    return titulo ? `do documento ${titulo}` : null
  }
  if (r.tabela === 'role_permissions') {
    const m = texto(r.depois.module) ?? texto(r.antes.module)
    return m ? `de ${MODULO[m] ?? m}` : null
  }
  // A7 da 21ª: qual aba ("Criou a aba de relatório do cargo" saía 13 vezes igual).
  if (r.tabela === 'role_report_tabs') {
    const aba = texto(r.depois.tab) ?? texto(r.antes.tab)
    return aba ? REPORT_TAB_LABELS[aba as ReportTab] ?? aba : null
  }
  return null
}

/** "a, b e c" */
function emLista(partes: readonly string[]): string {
  if (partes.length <= 1) return partes[0] ?? ''
  return `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`
}

/**
 * Os campos mudados, pelo nome (A27 da 15ª: "um campo" e "outros campos" não
 * diziam o quê). A coluna fora de `CAMPO` sai pelo próprio nome, sem o "_".
 */
function camposMudados(colunas: readonly string[], tabela?: string): string {
  const daPessoa = colunas.filter(c => !DERIVADAS.has(c))
  const ditos = [...new Set((daPessoa.length ? daPessoa : colunas).map(c => nomeDoCampo(c, tabela)))]
  if (ditos.length > 4) return `${ditos.slice(0, 3).join(', ')} e mais ${ditos.length - 3} campos`
  return emLista(ditos)
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)

const DATAS_DO_LANCAMENTO: ReadonlySet<string> = new Set(['due_date', 'paid_at', 'data_de_referencia'])
const TIPO_DO_LANCAMENTO: Record<string, string> = { INCOME: 'receita', EXPENSE: 'despesa' }
const SITUACAO_DO_LANCAMENTO: Record<string, string> = { PENDING: 'pendente', PAID: 'pago', CANCELLED: 'cancelado', OVERDUE: 'vencido' }

/** Um valor do lançamento como a tela o diz (A33 da 24ª); nulo = não se sabe dizer. */
function valorDoLancamento(col: string, v: unknown, fuso?: string): string | null {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (col === 'amount') { const n = numero(v); return n == null ? null : brl(n) }
  if (col === 'payment_method') return texto(v) ? rotuloDaForma(texto(v)) : null
  if (col === 'type') return texto(v) ? TIPO_DO_LANCAMENTO[texto(v)!] ?? texto(v) : null
  if (col === 'status') return texto(v) ? SITUACAO_DO_LANCAMENTO[texto(v)!] ?? texto(v) : null
  if (DATAS_DO_LANCAMENTO.has(col)) {
    const s = texto(v)
    if (!s) return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return diaLegivel(s)
    const d = new Date(s)
    if (Number.isNaN(d.getTime())) return null
    const p = partsInTZ(d, fuso)
    return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`
  }
  if (typeof v === 'number') return v.toLocaleString('pt-BR')
  return texto(v)
}

/**
 * A33 da 24ª: o lançamento editado diz de quanto para quanto ("valor: R$ 150,00
 * → R$ 100,00; pago: não → sim") — "valor, data de referência, pago e mais 3
 * campos" não dizia. A coluna que a auditoria não guarda (o texto livre) sai
 * só pelo nome.
 */
function camposDoLancamentoEditado(r: RegistroDaAuditoria, fuso?: string): string {
  // A data de referência (gerada) fica quando traz o antes e o depois (A33 da 24ª: as datas).
  const comValor = (c: string) => c === 'data_de_referencia' && (c in r.antes || c in r.depois)
  const daPessoa = r.colunas.filter(c => !DERIVADAS.has(c) || comValor(c))
  const partes = [...new Set(daPessoa.length ? daPessoa : r.colunas)].map(c => {
    const nome = CAMPO[c] ?? c.replace(/_/g, ' ')
    if (!(c in r.antes) && !(c in r.depois)) return nome
    const de = valorDoLancamento(c, r.antes[c], fuso)
    const para = valorDoLancamento(c, r.depois[c], fuso)
    return de != null && para != null && de !== para ? `${nome}: ${de} → ${para}` : nome
  })
  const ditos = [...new Set(partes)]
  // Só nomes: "a, b e c", como os outros registros. Com valores, "; " (o valor tem vírgula).
  if (!ditos.some(d => d.includes('→'))) return camposMudados(r.colunas)
  if (ditos.length > 5) return `${ditos.slice(0, 4).join('; ')} e mais ${ditos.length - 4} campos`
  return ditos.join('; ')
}

/**
 * "2 frascos de Toxina 1 frasco": a quantidade do movimento, com a medida em
 * que ele se grava, e o produto, lidos agora (A33 da 21ª: "2 Toxina 1 frasco"
 * colava a quantidade num nome com número). Sem a medida lida, "2 Protetor".
 */
function doProduto(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string {
  const q = Math.abs(numero(r.depois.quantity ?? r.antes.quantity) ?? 0)
  const id = texto(r.depois.product_id) ?? texto(r.antes.product_id)
  const produto = (id && nomes.produtos?.[id]) || 'produto'
  const medida = id ? texto(nomes.medidasDosProdutos?.[id]) : null
  return medida ? `${quantidadeComMedida(q, medida)} de ${produto}` : `${q.toLocaleString('pt-BR')} ${produto}`
}

/** O movimento de estoque lido como o fato (A28 da 15ª: saía sem produto nem quantidade). */
function fraseDoMovimento(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  // A10 da 24ª: o custo do lote corrigido (o da entrada) — de quanto para quanto,
  // por embalagem (o movimento grava o custo de CONSUMO; × o rendimento = a embalagem).
  if (r.operacao === 'editou' && r.colunas.includes('unit_cost')) {
    const id = texto(r.depois.product_id) ?? texto(r.antes.product_id)
    const produto = (id && nomes.produtos?.[id]) || 'produto'
    const emb = id ? nomes.embalagensDosProdutos?.[id] : undefined
    const fator = emb && emb.fator > 0 ? emb.fator : 1
    const de = numero(r.antes.unit_cost)
    const para = numero(r.depois.unit_cost)
    const valores = de != null && para != null
      ? `: de ${brl(de * fator)} para ${brl(para * fator)} por ${emb?.unidade || 'embalagem'}` : ''
    return `Corrigiu o custo do lote de ${produto}${valores}`
  }
  if (r.operacao !== 'criou') return null
  const tipo = texto(r.depois.type)
  const p = doProduto(r, nomes)
  const unidade = r.branch_id ? nomes.unidades[r.branch_id] ?? null : null
  switch (tipo) {
    case 'PURCHASE': {
      // A35 da 20ª: a entrada ao contrário (quantidade negativa) é o "Desfazer entrada"; a entrada diz o custo, lido agora.
      if ((numero(r.depois.quantity) ?? 0) < 0) return `Desfez a entrada de ${p}`
      const custo = r.registro_id ? numero(nomes.custosDasEntradas?.[r.registro_id]) : null
      return `Deu entrada em ${p}${custo ? ` (${brl(custo)})` : ''}`
    }
    // D9 da 31ª: a perda diz o motivo (o gatilho o guarda desde a migration 20261209600002).
    case 'LOSS': {
      // A7 da 68ª (AD-19): o "Desfazer perda" grava a perda ao contrário (quantidade positiva, `estoque_desfazer_perda`).
      if ((numero(r.depois.quantity) ?? 0) > 0) return `Desfez a perda de ${p}`
      const motivo = texto(r.depois.motivo_da_perda)
      return `Registrou a perda de ${p}${motivo ? ` (${rotuloDoMotivo(motivo)})` : ''}`
    }
    case 'SALE':              return `Baixou ${p} na venda`
    case 'SALE_RETURN':       return `Devolveu ao estoque ${p}`
    case 'PROCEDURE_USAGE':   return `Baixou ${p} no atendimento`
    // A10 da 24ª: o ajuste da correção de cadastro diz o motivo (não é perda).
    case 'MANUAL_ADJUSTMENT': {
      if (r.depois.correcao_de_cadastro === true) return `Ajustou o estoque (correção de cadastro): ${p}`
      // D9 da 31ª: o inventário diz de quanto para quanto (o saldo antes é o depois menos a quantidade).
      const saldo = numero(r.depois.balance_after)
      const q = numero(r.depois.quantity)
      if (saldo != null && q != null && texto(r.depois.motivo_da_perda) !== MOTIVO_BRINDE) {
        const id = texto(r.depois.product_id)
        const produto = (id && nomes.produtos?.[id]) || 'produto'
        const medida = id ? texto(nomes.medidasDosProdutos?.[id]) : null
        const n = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
        return `Ajustou o estoque de ${produto} (inventário): de ${n(saldo - q)} para ${medida ? quantidadeComMedida(saldo, medida) : n(saldo)}`
      }
      return `Ajustou o estoque: ${p}`
    }
    case 'TRANSFER_OUT':      return `Mandou ${p}${unidade ? ` de ${unidade}` : ''}`
    case 'TRANSFER_IN':       return `Recebeu ${p}${unidade ? ` em ${unidade}` : ''}`
    default:                  return null
  }
}

/** "o Voucher R$ 30": o voucher pelo nome que a auditoria guarda. */
function oVoucher(nome: string | null): string {
  if (!nome) return 'o voucher'
  return /^voucher\b/i.test(nome) ? `o ${nome}` : `o voucher ${nome}`
}

/** O voucher que voltou a ativo nesta linha (o estorno do pagamento que o usou), ou nulo. */
function voucherDevolvido(r: RegistroDaAuditoria): string | null {
  if (r.tabela !== 'loyalty_vouchers' || r.operacao !== 'editou') return null
  const antes = texto(r.antes.status)
  if (texto(r.depois.status) !== 'ATIVO' || !antes || antes === 'ATIVO') return null
  return oVoucher(texto(r.depois.name) ?? texto(r.antes.name))
}

/**
 * O conferido do fechamento em texto (A33 da 19ª): "Dinheiro R$ 300,00 e Pix
 * R$ 1.200,00" — o dinheiro contado e as outras formas conferidas, como a tela.
 */
export function conferidoDoFechamento(contadoDinheiro: unknown, conferido: Record<string, unknown> | null | undefined): string {
  const partes: string[] = []
  const contado = numero(contadoDinheiro)
  if (contado !== null) partes.push(`Dinheiro ${brl(contado)}`)
  for (const [forma, valor] of Object.entries(conferido ?? {})) {
    const v = numero(valor)
    if (v === null || (forma === 'CASH' && contado !== null)) continue
    partes.push(`${rotuloDaFormaDoFechamento(forma)} ${brl(v)}`)
  }
  return emLista(partes)
}

/** "15/11/2026" de "2026-11-15". */
const diaLegivel = (dia: string) => /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia.split('-').reverse().join('/') : dia

/**
 * A26/A27 da 17ª simulação: os registros que saíam sem o fato — os pontos sem
 * quantidade nem cliente, o item da comanda sem dizer qual, o fechamento que
 * valia também para o "Fechar de novo", a etapa da oportunidade sem de quem.
 * O que a gravação não guarda se lê agora (`nomes`).
 */
function fraseDoRegistroDa17(r: RegistroDaAuditoria, nomes: NomesDaAuditoria, cliente: string | null): string | null {
  if (r.tabela === 'loyalty_transactions' && r.operacao === 'criou') {
    const pontos = numero(r.depois.points)
    if (pontos === null || pontos === 0) return null
    const dela = (r.registro_id && nomes.clientesDosPontos?.[r.registro_id]) || cliente
    const n = Math.abs(pontos).toLocaleString('pt-BR')
    // P4 da 37ª (AD-08): o ajuste diz o motivo gravado nele, lido agora.
    const motivo = r.registro_id ? texto(nomes.motivosDosPontos?.[r.registro_id]) : null
    const porque = motivo ? ` (motivo: ${motivo})` : ''
    const pts = Math.abs(pontos) === 1 ? 'ponto' : 'pontos'
    return pontos > 0 ? `Creditou ${n} ${pts}${dela ? ` a ${dela}` : ''}${porque}` : `Debitou ${n} ${pts}${dela ? ` de ${dela}` : ''}${porque}`
  }
  if (r.tabela === 'comanda_itens' && r.operacao === 'criou') {
    const q = numero(r.depois.quantidade) ?? 1
    return `Pôs ${q.toLocaleString('pt-BR')} ${nomeDoRegistro(r, nomes) ?? 'produto'} na comanda`
  }
  // A31 da 23ª: o "−/+" do produto na comanda diz o produto e a quantidade ("Editou o item da comanda" não dizia).
  if (r.tabela === 'comanda_itens' && r.operacao === 'editou' && r.colunas.includes('quantidade')) {
    const antes = numero(r.antes.quantidade)
    const depois = numero(r.depois.quantidade)
    if (antes !== null && depois !== null && antes !== depois) {
      const produto = nomeDoRegistro(r, nomes) ?? 'produto'
      const n = Math.abs(depois - antes).toLocaleString('pt-BR')
      const agora = `(agora ${depois.toLocaleString('pt-BR')})`
      const frase = depois > antes ? `Pôs mais ${n} ${produto} na comanda ${agora}` : `Tirou ${n} ${produto} da comanda ${agora}`
      return `${frase}${cliente ? ` — ${cliente}` : ''}`
    }
  }
  if (r.tabela === 'comanda_itens' && r.operacao === 'apagou') {
    return `Tirou ${nomeDoRegistro(r, nomes) ?? 'o produto'} da comanda${cliente ? ` — ${cliente}` : ''}`
  }
  if (r.tabela === 'fechamentos_do_dia' && r.operacao === 'criou') {
    const dia = texto(r.depois.dia)
    const diferenca = numero(r.depois.diferenca)
    const deNovo = !!(r.registro_id && nomes.fechamentosDeNovo?.[r.registro_id])
    // A33 da 19ª: o conferido (lido agora: a auditoria guarda só o dia e a diferença).
    const conferido = r.registro_id ? texto(nomes.conferidosDoFechamento?.[r.registro_id]) : null
    const partes = [conferido ? `conferido: ${conferido}` : null, diferenca ? `diferença de ${brl(diferenca)}` : null].filter(Boolean)
    return `Fechou ${deNovo ? 'de novo ' : ''}${dia ? `o dia ${diaLegivel(dia)}` : 'o dia'}${partes.length ? ` (${partes.join('; ')})` : ''}`
  }
  if (r.tabela === 'leads' && r.operacao === 'editou' && r.colunas.includes('crm_stage_id')) {
    const nome = nomeDoRegistro(r, nomes)
    const etapa = (x: Record<string, unknown>) => {
      const id = texto(x.crm_stage_id) ?? texto(x.stage_id)
      return id ? nomes.etapas?.[id] ?? null : null
    }
    const de = etapa(r.antes)
    const para = etapa(r.depois)
    const resto = camposMudados(r.colunas.filter(c => c !== 'crm_stage_id'))
    return `Mudou a etapa ${nome ? `da oportunidade ${nome}` : 'de uma oportunidade'}${de && para ? ` de ${de} para ${para}` : ''}${resto ? ` (e editou: ${resto})` : ''}`
  }
  // A5 da 36ª (AD-13, como o "Repassou o agendamento de X a Fulano" da AD-15; decisão do
  // Claude, 27/11): o responsável trocado diz para quem. O gatilho guarda o `owner_id` desde
  // a migration 20261215400001; a gravação de antes, sem ele, segue "Editou … (responsável)".
  if (r.tabela === 'leads' && r.operacao === 'editou' && r.colunas.includes('owner_id') && 'owner_id' in r.depois) {
    const nome = nomeDoRegistro(r, nomes)
    const daOportunidade = nome ? `a oportunidade de ${nome}` : 'uma oportunidade'
    const para = texto(r.depois.owner_id)
    const resto = camposMudados(r.colunas.filter(c => c !== 'owner_id'))
    const eEditou = resto ? ` (e editou: ${resto})` : ''
    if (!para) return `Deixou ${daOportunidade} sem responsável${eEditou}`
    return `Repassou ${daOportunidade} a ${nomes.membros[para] ?? 'outra pessoa da equipe'}${eEditou}`
  }
  return null
}

/** O placar que a importação grava a cada pedaço de linhas (`sinal`, lib/importacao/processar.ts). */
const ANDAMENTO_DA_IMPORTACAO = new Set([
  'processadas', 'novas', 'completadas', 'sem_mudanca', 'com_erro', 'oportunidades', 'com_aviso', 'sem_mudanca_com_aviso', 'erros', 'avisos',
])

const FECHOU_O_DOCUMENTO: Record<string, string> = { CANCELADO: 'Cancelou', DISPENSADO: 'Dispensou', SUBSTITUIDO: 'Substituiu' }
const FEZ_NA_SESSAO: Record<string, string> = { CANCELLED: 'Cancelou', USED: 'Usou', AVAILABLE: 'Devolveu' }

/**
 * A34–A36 da 20ª simulação: o documento fechado, a sessão do pacote, a
 * importação, a entrada desfeita e o agendamento criado diziam a coluna, não
 * o fato. O que a gravação não guarda (o motivo, a sessão, o arquivo, o
 * procedimento) se lê agora (`nomes`).
 */
function fraseDoRegistroDa20(r: RegistroDaAuditoria, nomes: NomesDaAuditoria, cliente: string | null): string | null {
  const daCliente = cliente ? ` — ${cliente}` : ''
  if (r.tabela === 'issued_documents' && r.operacao === 'editou') {
    const verbo = FECHOU_O_DOCUMENTO[texto(r.depois.status) ?? '']
    if (verbo && texto(r.antes.status) !== texto(r.depois.status)) {
      const nome = nomeDoRegistro(r, nomes)
      const motivo = verbo !== 'Substituiu' && r.registro_id ? texto(nomes.motivosDoDocumento?.[r.registro_id]) : null
      return `${verbo} o documento${nome ? ` ${nome}` : ''}${motivo ? ` (motivo: ${motivo})` : ''}${daCliente}`
    }
  }
  if (r.tabela === 'package_sessions' && r.operacao === 'editou' && r.colunas.includes('status')) {
    const verbo = FEZ_NA_SESSAO[texto(r.depois.status) ?? '']
    if (verbo && texto(r.antes.status) !== texto(r.depois.status)) {
      const qual = (r.registro_id && texto(nomes.sessoesDoPacote?.[r.registro_id])) || 'a sessão do pacote'
      return `${verbo} ${qual}${daCliente}`
    }
  }
  // A21 da 34ª: a sessão ligada ao agendamento (ou desligada dele). O gatilho guarda o
  // id desde 20261213500002; a gravação de antes, sem ele, se lê pela gravação (fraseDoGrupo).
  if (r.tabela === 'package_sessions' && r.operacao === 'editou' && r.colunas.includes('appointment_id') && 'appointment_id' in r.depois) {
    const qual = (r.registro_id && texto(nomes.sessoesDoPacote?.[r.registro_id])) || 'a sessão do pacote'
    return `${texto(r.depois.appointment_id) ? 'Agendou' : 'Desmarcou'} ${qual}${daCliente}`
  }
  if (r.tabela === 'importacoes') {
    const imp = r.registro_id ? nomes.importacoes?.[r.registro_id] : undefined
    const arquivo = imp?.arquivo ? ` ${imp.arquivo}` : ''
    if (r.operacao === 'criou' && imp) {
      return `Criou a importação${arquivo} (${imp.total.toLocaleString('pt-BR')} ${imp.total === 1 ? 'linha' : 'linhas'}, para ${imp.destino})`
    }
    const status = r.colunas.includes('status') ? texto(r.depois.status) : null
    if (r.operacao === 'editou' && status === 'concluida') {
      // R93 (o Heitor, 04/12): "pode usar o recusada, mas com motivo junto".
      const recusa = imp ? recusadasComMotivo(imp.comErro, imp.recusasPorMotivo) : null
      const placar = imp ? [`${imp.novas} ${imp.novas === 1 ? 'nova' : 'novas'}`, `${imp.completadas} ${imp.completadas === 1 ? 'completada' : 'completadas'}`,
        recusa?.texto ? `${recusa.texto}${recusa.motivos ? `: ${recusa.motivos}` : ''}` : null].filter(Boolean).join(', ') : ''
      return `Concluiu a importação${arquivo}${placar ? ` (${placar})` : ''}`
    }
    if (r.operacao === 'editou' && status === 'falhou') return `A importação${arquivo} falhou`
    if (r.operacao === 'editou' && status === 'importando') return `Começou a importação${arquivo}`
    // D4 da 60ª (AD-04; decisão do Claude, 02/12): o placar de cada pedaço de linhas saía "Editou a
    // importação X (andamento)". O gatilho não o grava mais (20270109400001); a linha de antes diz o fato.
    if (r.operacao === 'editou' && r.colunas.length && r.colunas.every(c => ANDAMENTO_DA_IMPORTACAO.has(c))
      && r.colunas.some(c => c !== 'erros' && c !== 'avisos')) {
      return `Importou mais linhas ${imp?.arquivo ? `de ${imp.arquivo}` : 'da importação'}`
    }
  }
  if (r.tabela === 'stock_movements' && r.operacao === 'editou' && r.colunas.includes('desfeita_em')) return 'Marcou a entrada como desfeita'
  if (r.tabela === 'appointments' && r.operacao === 'criou') {
    const quando = texto(r.depois.scheduled_at)
    const proc = texto(r.depois.procedure_id)
    const prof = texto(r.depois.professional_id)
    const procedimento = proc ? nomes.procedimentos?.[proc] ?? null : null
    const quemAtende = prof ? nomes.membros[prof] ?? null : null
    const oQue = [procedimento, quemAtende ? `com ${quemAtende}` : null].filter(Boolean).join(', ')
    return `Agendou ${cliente ?? 'um atendimento'}${quando ? ` para ${quandoDaAuditoria(quando, fusoDoRegistro(r, nomes))}` : ''}${oQue ? ` — ${oQue}` : ''}`
  }
  return null
}

/** A24 da 26ª: o anexo da cliente pelo que ele é (a auditoria o grava clínico, sem valores; a categoria se lê agora). */
const ANEXO_DA_CATEGORIA: Record<string, string> = {
  foto_clinica: 'uma foto clínica', exame: 'um anexo clínico (exame)', laudo: 'um anexo clínico (laudo)',
  receita: 'um anexo clínico (receita)', termo_consentimento: 'um anexo clínico (termo de consentimento)',
  foto: 'uma foto', contrato: 'um contrato', anamnese: 'uma ficha de saúde',
}

const NIVEL_DA_PERMISSAO: Record<string, string> = { NONE: 'Sem acesso', VIEW: 'Ver', MANAGE: 'Gerenciar' }

/**
 * A25 da 26ª: a permissão editada diz de quanto para quanto ("nível: Ver →
 * Gerenciar"); "(nível)" quatro vezes não dizia nada. Sem o antes gravado, só o nome.
 * O alcance (`scope`) não tem antes e depois: sem o "só os meus" (2026-11-23) a
 * coluna guarda sempre `ALL`, e o registro antigo dela diz só o nome.
 */
function camposDaPermissaoEditada(r: RegistroDaAuditoria): string {
  const partes = r.colunas.map(c => {
    const nomes = c === 'level' ? NIVEL_DA_PERMISSAO : null
    const de = texto(r.antes[c])
    const para = texto(r.depois[c])
    if (!nomes || !de || !para || de === para) return nomeDoCampo(c, r.tabela)
    return `${nomeDoCampo(c, r.tabela)}: ${nomes[de] ?? de} → ${nomes[para] ?? para}`
  })
  return [...new Set(partes)].join('; ')
}

/**
 * A24 da 26ª simulação: o anexo, a liberação do prontuário na LGPD e a
 * devolução de parte da venda diziam a tabela ("Criou o documento da
 * cliente", "Editou o pedido de LGPD (conclusão…)"), não o fato.
 */
function fraseDoRegistroDa26(r: RegistroDaAuditoria, nomes: NomesDaAuditoria, cliente: string | null): string | null {
  const daCliente = cliente ? ` — ${cliente}` : ''
  if (r.tabela === 'client_documents' && r.operacao === 'criou') {
    const categoria = r.registro_id ? texto(nomes.categoriasDosAnexos?.[r.registro_id]) : null
    return `Anexou ${(categoria && ANEXO_DA_CATEGORIA[categoria]) || 'um arquivo'}${daCliente}`
  }
  // A20 da 35ª: o anexo clínico apagado sai das telas e a linha fica (apagado_em) — o fato é apagar, não "Editou".
  if (r.tabela === 'client_documents' && r.operacao === 'editou' && r.colunas.includes('apagado_em')) {
    const categoria = r.registro_id ? texto(nomes.categoriasDosAnexos?.[r.registro_id]) : null
    return `Apagou ${(categoria && ANEXO_DA_CATEGORIA[categoria]) || 'um arquivo'}${daCliente}`
  }
  // D9 (AD-13; decisão do Claude, 28/11): "Enviar ao app" e "Tirar do app" diziam o
  // mesmo ("Editou o documento da cliente (envio e quem enviou)"). O gatilho guarda o
  // `enviado_em` desde 20261220200001 (a data, sem conteúdo): nulo → valor é enviar,
  // valor → nulo é tirar. A gravação de antes, só com o nome da coluna, não chuta.
  if (r.tabela === 'client_documents' && r.operacao === 'editou' && r.colunas.includes('enviado_em')) {
    const categoria = r.registro_id ? texto(nomes.categoriasDosAnexos?.[r.registro_id]) : null
    const anexo = (categoria && ANEXO_DA_CATEGORIA[categoria]) || 'um arquivo'
    if (!('enviado_em' in r.depois)) return `Mudou o envio ao app de ${anexo}${daCliente}`
    return `${texto(r.depois.enviado_em) ? 'Enviou ao app' : 'Tirou do app'} ${anexo}${daCliente}`
  }
  // A5 e A10 da 35ª: o cancelamento gravado sozinho (a sessão do pré-pago sem nada a devolver).
  const cancelada = fraseDoCancelamentoDaVenda([r], nomes)
  if (cancelada) return cancelada
  // A9 da 44ª (AD-13; decisão do Claude, 28/11): o pedido que um membro cria é a exportação pela ficha
  // (`exportarDadosPelaEquipe`, LG-10: a cliente pede pelo app); o gatilho guarda o `medical_status`
  // ('approved' = já sai com o prontuário). Era "Criou o pedido de LGPD".
  if (r.tabela === 'lgpd_requests' && r.operacao === 'criou' && r.ator_tipo === 'membro') {
    const comProntuario = texto(r.depois.medical_status) === 'approved'
    return `Exportou os dados da cliente, ${oQueOPedidoLeva(comProntuario)}${daCliente}`
  }
  if (r.tabela === 'lgpd_requests' && r.operacao === 'editou' && r.colunas.includes('medical_status')) {
    // O gatilho grava a decisão (desde a 26ª); antes dela, liberar reabria o pedido (a situação mudava) e recusar não.
    const decisao = texto(r.depois.medical_status)
    const liberou = decisao ? decisao === 'approved' : r.colunas.includes('status')
    if (decisao && decisao !== 'approved' && decisao !== 'denied') return null
    return `${liberou ? 'Liberou' : 'Recusou'} o prontuário no pedido da LGPD${cliente ? ` de ${cliente}` : ''}`
  }
  return null
}

/**
 * "em 26/11/2026, das 14:00 às 16:00" (o mesmo dia) ou "de 26/11/2026 08:00 a
 * 27/11/2026 18:00", no relógio da unidade; nulo sem as duas pontas.
 */
function periodoDoBloqueio(inicio: string | null, fim: string | null, fuso?: string): string | null {
  if (!inicio || !fim) return null
  const de = quandoDaAuditoria(inicio, fuso)
  const ate = quandoDaAuditoria(fim, fuso)
  const [diaDe, horaDe] = de.split(' ')
  const [diaAte, horaAte] = ate.split(' ')
  return diaDe === diaAte ? `em ${diaDe}, das ${horaDe} às ${horaAte}` : `de ${de} a ${ate}`
}

/**
 * A16 (plataforma:AD-13): o bloqueio da agenda pelo fato — de quem (ou de qual
 * sala), o horário e o motivo ("Criou o bloqueio da agenda" não dizia). O
 * gatilho guarda o início, o fim e o motivo; quem e a sala, desde a migration
 * `20261205400001` (o nome se lê agora). Sem eles, a frase sai sem o "de quem".
 */
function fraseDoBloqueio(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  const fuso = fusoDoRegistro(r, nomes)
  if (r.operacao === 'editou') {
    const partes = r.colunas.map(c => {
      const nome = nomeDoCampo(c, r.tabela)
      if (!(c in r.antes) || !(c in r.depois)) return nome
      const valor = (v: unknown) => {
        const s = texto(v)
        if (!s) return '—'
        return c === 'inicio' || c === 'fim' ? quandoDaAuditoria(s, fuso) : s
      }
      return `${nome}: ${valor(r.antes[c])} → ${valor(r.depois[c])}`
    })
    return partes.length ? `Editou o bloqueio da agenda (${[...new Set(partes)].join('; ')})` : null
  }
  if (r.operacao !== 'criou' && r.operacao !== 'apagou') return null
  const x = r.operacao === 'apagou' ? r.antes : r.depois
  const prof = texto(x.professional_id)
  const sala = texto(x.room_id)
  const nomeDaSala = sala ? nomes.salas?.[sala] || null : null
  const deQuem = prof && nomes.membros[prof] ? ` de ${nomes.membros[prof]}` : ''
  const periodo = periodoDoBloqueio(texto(x.inicio), texto(x.fim), fuso)
  const motivo = texto(x.motivo)
  const resto = `${periodo ? ` ${periodo}` : ''}${motivo ? ` (motivo: ${motivo})` : ''}`
  if (r.operacao === 'criou') return `Bloqueou ${nomeDaSala ? `a sala ${nomeDaSala}` : `a agenda${deQuem}`}${resto}`
  return `Tirou o bloqueio ${nomeDaSala ? `da sala ${nomeDaSala}` : `da agenda${deQuem}`}${resto}`
}

/** As unidades pelo nome ("Batel e Savassi"; vazia, "nenhuma"); nulo quando alguma não se lê. */
function unidadesPeloNome(v: unknown, nomes: NomesDaAuditoria): string | null {
  if (!Array.isArray(v)) return v === null ? 'nenhuma' : null
  const ditas = v.map(id => (typeof id === 'string' ? nomes.unidades[id] || null : null))
  if (ditas.some(d => !d)) return null
  return ditas.length ? emLista(ditas as string[]) : 'nenhuma'
}

/** Um valor do membro como a tela o diz (o cargo, a unidade principal, as outras); nulo = não se sabe dizer. */
function valorDoMembro(c: string, v: unknown, nomes: NomesDaAuditoria): string | null {
  if (c === 'role_id') return typeof v === 'string' ? nomes.cargosDosMembros?.[v]?.nome || null : null
  if (c === 'branch_id') return v === null ? 'a rede inteira' : typeof v === 'string' ? nomes.unidades[v] || null : null
  if (c === 'outras_unidades') return unidadesPeloNome(v, nomes)
  return null
}

const NOME_DO_CAMPO_DO_MEMBRO: Record<string, string> = { role_id: 'cargo', branch_id: 'unidade principal', outras_unidades: 'outras unidades' }
const ORDEM_DO_MEMBRO: readonly string[] = ['role_id', 'branch_id', 'outras_unidades']

/**
 * A17 (plataforma:AD-13 e AD-21): o cargo e as unidades do membro dizem o de →
 * para ("cargo: Recepção → Admin da rede; unidade principal: Moinhos → a rede
 * inteira"); a promoção a Admin da rede é o fato ("Promoveu Fulana a Admin da
 * rede"). As outras unidades vão na auditoria desde a migration
 * `20261205400001`; o registro de antes diz só o nome do campo.
 */
function fraseDoMembroEditado(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  if (r.tabela !== 'users' || r.operacao !== 'editou' || !r.colunas.some(c => ORDEM_DO_MEMBRO.includes(c))) return null
  const colunas = [...ORDEM_DO_MEMBRO.filter(c => r.colunas.includes(c)), ...r.colunas.filter(c => !ORDEM_DO_MEMBRO.includes(c) && !DERIVADAS.has(c))]
  const partes = colunas.map(c => {
    if (!ORDEM_DO_MEMBRO.includes(c) || !(c in r.antes) || !(c in r.depois)) return { nome: nomeDoCampo(c, r.tabela), dePara: false }
    const de = valorDoMembro(c, r.antes[c], nomes)
    const para = valorDoMembro(c, r.depois[c], nomes)
    if (de == null || para == null || de === para) return { nome: nomeDoCampo(c, r.tabela), dePara: false }
    return { nome: `${NOME_DO_CAMPO_DO_MEMBRO[c]}: ${de} → ${para}`, dePara: true }
  })
  const quem = nomeDoRegistro(r, nomes) ?? 'um membro da equipe'
  const campos = partes.some(p => p.dePara) ? [...new Set(partes.map(p => p.nome))].join('; ') : camposMudados(r.colunas, r.tabela)
  const cargoDe = typeof r.antes.role_id === 'string' ? nomes.cargosDosMembros?.[r.antes.role_id] : undefined
  const cargoPara = typeof r.depois.role_id === 'string' ? nomes.cargosDosMembros?.[r.depois.role_id] : undefined
  if (cargoPara?.adminDaRede && cargoDe && !cargoDe.adminDaRede) return `Promoveu ${quem} a Admin da rede (${campos})`
  return `Editou o membro da equipe ${quem}${campos ? ` (${campos})` : ''}`
}

/**
 * A9 da 31ª (princípio 3; AD-13): a regra de comissão diz de quê, de quem e
 * quanto ("Criou a regra de comissão" saía sete vezes igual). O procedimento e
 * a pessoa vão na gravação desde a migration `20261209500001` (o nome se lê
 * agora); o tipo e o valor sempre foram — a gravação de antes diz o valor.
 */
const valorDaRegra = (x: Record<string, unknown>): string | null => {
  const v = numero(x.value)
  if (v === null) return null
  return texto(x.type) === 'FIXED_AMOUNT' ? brl(v) : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}
const ladoDaRegra = (r: RegistroDaAuditoria) => (r.operacao === 'apagou' ? r.antes : r.depois)

function fraseDaRegraDeComissao(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  if (r.tabela !== 'commission_rules' || (r.operacao !== 'criou' && r.operacao !== 'apagou')) return null
  const x = ladoDaRegra(r)
  const proc = texto(x.procedure_id)
  const prof = texto(x.professional_id)
  const procedimento = proc ? nomes.procedimentos?.[proc] || null : null
  const pessoa = prof ? nomes.membros[prof] || null : null
  const valor = valorDaRegra(x)
  const quanto = valor ? ` (${valor})` : ''
  const verbo = VERBO[r.operacao]!
  if (procedimento && !prof) return `${verbo} a comissão de ${procedimento}, a mesma para todos${quanto}`
  if (procedimento && pessoa) return `${verbo} a comissão de ${procedimento} para ${pessoa}${quanto}`
  if (!proc && pessoa) return `${verbo} a comissão padrão de ${pessoa}${quanto}`
  return `${verbo} a regra de comissão${quanto}`
}

/**
 * Salvar a comissão do procedimento (ou as regras da pessoa) apaga e grava de
 * novo, numa gravação só: "Criou 2 regras e apagou 1 regra de comissão de
 * Limpeza de pele (Marcela: R$ 50,00; Tamires: 40%)" — o que ficou, pelo que
 * varia (cada parte com o seu plural: R40, o Heitor, 27/11).
 */
function fraseDasRegrasDeComissao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  if (linhas.length < 2 || !linhas.every(l => l.tabela === 'commission_rules' && (l.operacao === 'criou' || l.operacao === 'apagou'))) return null
  const procs = [...new Set(linhas.map(l => texto(ladoDaRegra(l).procedure_id)))]
  const profs = [...new Set(linhas.map(l => texto(ladoDaRegra(l).professional_id)))]
  const doProcedimento = procs.length === 1 && procs[0] ? nomes.procedimentos?.[procs[0]] || null : null
  const daPessoa = !doProcedimento && profs.length === 1 && profs[0] ? nomes.membros[profs[0]] || null : null
  const deQue = doProcedimento ?? daPessoa
  if (!deQue) return null
  const ficou = linhas.filter(l => l.operacao === 'criou').map(l => {
    const x = l.depois
    const valor = valorDaRegra(x)
    const proc = texto(x.procedure_id)
    const prof = texto(x.professional_id)
    const quem = doProcedimento
      ? (prof ? nomes.membros[prof] || 'outra pessoa' : 'a mesma para todos')
      : (proc ? nomes.procedimentos?.[proc] || 'outro procedimento' : 'padrão')
    return valor ? `${quem}: ${valor}` : quem
  })
  return `${contagemComAsCoisas(linhas, 'regra de comissão', 'regras de comissão')} de ${deQue}${ficou.length ? ` (${ficou.join('; ')})` : ''}`
}

/** "O quê": a frase da linha, sem quem e sem quando. */
/**
 * A9 da 33ª simulação (AD-08, AD-21; o texto é decisão do Claude, 26/11, no
 * vocabulário da aba Suporte): a autorização do suporte diz o fato e de quem
 * é a conta — "Autorizou o suporte na conta de Luana, com os dados clínicos",
 * "Revogou a autorização do suporte na conta de Luana". Era "Criou a
 * liberação do suporte". A conta se lê agora pelo id da autorização
 * (`nomes.contasDasAutorizacoes`): o gatilho não a guarda.
 */
function contaDaAutorizacao(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string {
  const nome = r.registro_id ? nomes.contasDasAutorizacoes?.[r.registro_id] : undefined
  return nome ? `na conta de ${nome}` : 'numa conta da equipe'
}
const comOClinico = (r: RegistroDaAuditoria) =>
  typeof r.depois.includes_clinical === 'boolean' ? (r.depois.includes_clinical ? 'com os dados clínicos' : 'sem os dados clínicos') : null
const revogouAAutorizacao = (r: RegistroDaAuditoria) =>
  r.tabela === 'support_grants' && r.operacao === 'editou' && r.colunas.includes('revoked_at') && !!r.depois.revoked_at

function fraseDaAutorizacaoDoSuporte(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  if (r.tabela !== 'support_grants' || r.incompleto) return null
  if (r.operacao === 'criou') {
    const clinico = comOClinico(r)
    return `Autorizou o suporte ${contaDaAutorizacao(r, nomes)}${clinico ? `, ${clinico}` : ''}`
  }
  if (revogouAAutorizacao(r)) return `Revogou a autorização do suporte ${contaDaAutorizacao(r, nomes)}`
  return null
}

/** A troca: a autorização nova substitui a vigente da mesma conta, na mesma gravação. */
function fraseDaTrocaDaAutorizacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const nova = linhas.filter(l => l.tabela === 'support_grants' && l.operacao === 'criou')
  const revogadas = linhas.filter(revogouAAutorizacao)
  if (nova.length !== 1 || !revogadas.length || nova.length + revogadas.length !== linhas.length) return null
  const contas = new Set([nova[0]!, ...revogadas].map(l => contaDaAutorizacao(l, nomes)))
  if (contas.size !== 1) return null
  const clinico = comOClinico(nova[0]!)
  return `Trocou a autorização do suporte ${[...contas][0]}${clinico ? ` (agora ${clinico})` : ''}`
}

/**
 * A15 da 39ª simulação (AD-13; decisão do Claude, 27/11): marcar ou tirar
 * alguém de "Quem realiza" no cadastro do procedimento. Cada gravação é um
 * lado só (`trocarLigacoes` tira e põe em pedidos separados). O gatilho guarda
 * `user_id` e `procedure_id` desde 20261218500001; a gravação de antes não os
 * tem, e a frase diz "uma pessoa" e "o procedimento".
 */
function fraseDeQuemRealiza(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const op = linhas[0]?.operacao
  if (!linhas.length || (op !== 'criou' && op !== 'apagou')) return null
  if (!linhas.every(l => l.tabela === 'procedure_professionals' && l.operacao === op)) return null
  const lado = (l: RegistroDaAuditoria) => (op === 'apagou' ? l.antes : l.depois)
  const pessoas = linhas.map(l => { const u = texto(lado(l).user_id); return u ? nomes.membros[u] ?? null : null })
  const conhecidas = pessoas.filter((p): p is string => !!p)
  const faltam = linhas.length - conhecidas.length
  const quem = !conhecidas.length ? (linhas.length === 1 ? 'uma pessoa' : `${linhas.length} pessoas`)
    : faltam ? `${emLista(conhecidas)} e mais ${faltam === 1 ? 'uma pessoa' : `${faltam} pessoas`}` : emLista(conhecidas)
  const procs = [...new Set(linhas.map(l => texto(lado(l).procedure_id)))]
  const procedimento = procs.length === 1 && procs[0] ? nomes.procedimentos?.[procs[0]] ?? null : null
  const qual = procedimento ?? 'o procedimento'
  return op === 'apagou' ? `Tirou ${quem} de quem realiza ${qual}` : `Marcou ${quem} em quem realiza ${qual}`
}

/**
 * A6 da 62ª simulação (AD-13; decisão do Claude, 02/12): marcar ou tirar uma
 * sala do procedimento (`gravarSalasDoProcedimento`, um lado por gravação) era
 * "Criou a sala do procedimento", sem a sala nem o procedimento. O gatilho
 * guarda `room_id` e `procedure_id` desde 20270111100001; a sala diz a unidade
 * dela, como "Criou a sala X em Moinhos". A gravação de antes não tem os ids:
 * "uma sala" e "o procedimento".
 */
function fraseDasSalasDoProcedimento(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const op = linhas[0]?.operacao
  if (!linhas.length || (op !== 'criou' && op !== 'apagou')) return null
  if (!linhas.every(l => l.tabela === 'procedure_rooms' && l.operacao === op)) return null
  const lado = (l: RegistroDaAuditoria) => (op === 'apagou' ? l.antes : l.depois)
  const salas = linhas.map(l => {
    const s = texto(lado(l).room_id)
    const nome = s ? nomes.salas?.[s] ?? null : null
    const unidade = s && nomes.unidadesDasSalas?.[s] ? nomes.unidades[nomes.unidadesDasSalas[s]!] ?? null : null
    return nome ? `${nome}${unidade ? ` em ${unidade}` : ''}` : null
  })
  const conhecidas = salas.filter((s): s is string => !!s)
  const faltam = linhas.length - conhecidas.length
  const umaOuMais = (n: number) => (n === 1 ? 'uma sala' : `${n} salas`)
  const quais = !conhecidas.length ? umaOuMais(linhas.length)
    : `${conhecidas.length === 1 ? 'a sala' : 'as salas'} ${emLista(conhecidas)}${faltam ? ` e mais ${umaOuMais(faltam)}` : ''}`
  const procs = [...new Set(linhas.map(l => texto(lado(l).procedure_id)))]
  const nomeDoProcedimento = procs.length === 1 && procs[0] ? nomes.procedimentos?.[procs[0]] ?? null : null
  if (!nomeDoProcedimento) return op === 'apagou' ? `Tirou ${quais} do procedimento` : `Marcou ${quais} para o procedimento`
  return op === 'apagou' ? `Tirou ${quais} de ${nomeDoProcedimento}` : `Marcou ${quais} para ${nomeDoProcedimento}`
}

/**
 * A5 da 63ª simulação (AD-13; decisão do Claude, 02/12): o insumo posto,
 * tirado ou mudado no cadastro do procedimento (`trocarLigacoes`, um lado por
 * gravação) era "Criou/Apagou o insumo do procedimento", sem o produto nem o
 * procedimento. O gatilho guarda `procedure_id` e `product_id` desde
 * 20270112200001 (só os ids; os nomes e a medida se leem agora). A gravação
 * de antes não tem os ids: "um insumo" e "o procedimento". Pôr e tirar na
 * mesma gravação segue cada parte com o seu plural (R40), pelo grupo.
 */
function fraseDosInsumosDoProcedimento(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const op = linhas[0]?.operacao
  if (!linhas.length || (op !== 'criou' && op !== 'apagou' && op !== 'editou')) return null
  if (!linhas.every(l => l.tabela === 'procedure_products' && l.operacao === op)) return null
  const lado = (l: RegistroDaAuditoria) => (op === 'apagou' ? l.antes : l.depois)
  const produtoDe = (l: RegistroDaAuditoria) => { const p = texto(lado(l).product_id); return p ? nomes.produtos?.[p] ?? null : null }
  const medidaDe = (l: RegistroDaAuditoria) => { const p = texto(lado(l).product_id); return p ? texto(nomes.medidasDosProdutos?.[p]) : null }
  const quanto = (q: unknown, medida: string | null) => {
    const n = numero(q)
    return n === null ? null : medida ? quantidadeComMedida(n, medida) : n.toLocaleString('pt-BR')
  }
  const procs = [...new Set(linhas.map(l => texto(lado(l).procedure_id)))]
  const procedimento = procs.length === 1 && procs[0] ? nomes.procedimentos?.[procs[0]] ?? null : null

  if (op === 'editou') {
    if (linhas.length !== 1) return null
    const l = linhas[0]!
    const produto = produtoDe(l)
    const qual = `do insumo${produto ? ` ${produto}` : ''} ${procedimento ? `em ${procedimento}` : 'do procedimento'}`
    const outras = camposMudados(l.colunas.filter(c => c !== 'quantity'), l.tabela)
    if (!l.colunas.includes('quantity')) return outras ? `Mudou o ${outras} ${qual}` : null
    const de = quanto(l.antes.quantity, medidaDe(l))
    const para = quanto(l.depois.quantity, medidaDe(l))
    return `Mudou a quantidade ${qual}${de && para ? `: ${de} → ${para}` : ''}${outras ? ` (e editou: ${outras})` : ''}`
  }

  const insumos = linhas.map(l => {
    const produto = produtoDe(l)
    if (!produto) return null
    const q = op === 'criou' ? quanto(lado(l).quantity, medidaDe(l)) : null
    return `${produto}${q ? ` (${q})` : ''}`
  })
  const conhecidos = insumos.filter((s): s is string => !!s)
  const faltam = linhas.length - conhecidos.length
  const umOuMais = (n: number) => (n === 1 ? 'um insumo' : `${n} insumos`)
  const quais = !conhecidos.length ? umOuMais(linhas.length)
    : `${conhecidos.length === 1 ? 'o insumo' : 'os insumos'} ${emLista(conhecidos)}${faltam ? ` e mais ${umOuMais(faltam)}` : ''}`
  if (op === 'apagou') return `Tirou ${quais} ${procedimento ? `de ${procedimento}` : 'do procedimento'}`
  return `Pôs ${quais} ${procedimento ? `em ${procedimento}` : 'no procedimento'}`
}

/**
 * A16 da 39ª simulação (AD-13; decisão do Claude, 27/11): "Remarcar
 * vencimento" (`lancamento_remarcar_vencimento`) grava o vencimento e o
 * histórico dele; a frase diz de qual conta (a descrição da despesa, lida
 * agora) e de quando para quando — era "Editou o lançamento (vencimento: …;
 * vencimentos anteriores)".
 */
function fraseDoVencimentoRemarcado(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  if (r.tabela !== 'financial_transactions' || r.operacao !== 'editou') return null
  const daPessoa = r.colunas.filter(c => !DERIVADAS.has(c) && c !== 'vencimentos_anteriores')
  if (daPessoa.length !== 1 || daPessoa[0] !== 'due_date') return null
  const lido = r.registro_id ? nomes.lancamentos?.[r.registro_id] : undefined
  const nome = lido?.descricao ?? lido?.nome
  const conta = nome ? `da ${lido?.tipo === 'INCOME' ? 'receita' : 'despesa'} ${nome}` : 'do lançamento'
  const fuso = fusoDoRegistro(r, nomes)
  const de = 'due_date' in r.antes ? valorDoLancamento('due_date', r.antes.due_date, fuso) : null
  const para = 'due_date' in r.depois ? valorDoLancamento('due_date', r.depois.due_date, fuso) : null
  const quando = de && para ? `: ${de} → ${para}` : para ? ` para ${para}` : ''
  const cliente = r.client_id ? nomes.clientes[r.client_id] ?? null : null
  return `Remarcou o vencimento ${conta}${quando}${cliente ? ` — ${cliente}` : ''}`
}

/**
 * D5 da 68ª: a exclusão da própria conta (`conta_excluir`). O membro: a marca
 * `conta_excluida_em` gravada (só a exclusão a grava). A cliente: o login tirado
 * da ficha pela própria cliente (o gatilho a acha pelo login de antes, desde
 * 20270117100002); o login tirado por outra pessoa não é exclusão.
 */
function ehExclusaoDaConta(r: RegistroDaAuditoria): boolean {
  if (r.operacao !== 'editou') return false
  if (r.tabela === 'users') return r.colunas.includes('conta_excluida_em') && r.depois.is_active !== true
  if (r.tabela === 'clients') {
    return r.colunas.includes('auth_id') && r.ator_tipo === 'cliente' && !!r.ator_cliente_id && r.ator_cliente_id === r.registro_id
  }
  return false
}

/** A7 da 68ª: "Mudou o estoque mínimo de Toxina em Centro: de 2 para 5 frascos" (o mínimo é em embalagens; o fato vem de private.minimos_do_estoque, 20270117100002). */
function fraseDoMinimoDaUnidade(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  if (r.tabela !== 'minimos_do_estoque' || r.operacao !== 'criou') return null
  const id = texto(r.depois.product_id)
  const produto = (id && nomes.produtos?.[id]) || 'um produto'
  const unidade = r.branch_id ? nomes.unidades[r.branch_id] ?? null : null
  const embalagem = id ? nomes.embalagensDosProdutos?.[id]?.unidade : undefined
  const de = numero(r.depois.minimo_antes)
  const para = numero(r.depois.minimo)
  const n = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
  const valores = para == null ? ''
    : `: ${de != null ? `de ${n(de)} ` : ''}para ${embalagem ? quantidadeComMedida(para, embalagem) : n(para)}`
  return `Mudou o estoque mínimo de ${produto}${unidade ? ` em ${unidade}` : ''}${valores}`
}

/**
 * D6 da 68ª (AD-08, princípio 3): salvar o plano apaga e regrava as sessões
 * (`20261124950001`); sem o plano na gravação, saía "Criou 3 sessões do plano e
 * apagou 2". O fato é o saldo: as criadas são as que o plano tem agora.
 */
function fraseDasSessoesRegravadas(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  if (!linhas.every(l => l.tabela === 'treatment_plan_sessions' && (l.operacao === 'criou' || l.operacao === 'apagou'))) return null
  const conta = (op: string) => new Set(linhas.filter(l => l.operacao === op).map(l => l.registro_id ?? `linha:${l.id}`)).size
  const agora = conta('criou')
  const antes = conta('apagou')
  if (!agora || !antes) return null
  const sessoes = (n: number) => `${n} ${n === 1 ? 'sessão' : 'sessões'}`
  const clientes = [...new Set(linhas.map(l => l.client_id))]
  const cliente = clientes.length === 1 && clientes[0] ? nomes.clientes[clientes[0]] ?? null : null
  const deQuem = cliente ? ` — ${cliente}` : ''
  if (agora > antes) return `Pôs ${sessoes(agora - antes)} no plano de tratamento (agora ${sessoes(agora)})${deQuem}`
  if (agora < antes) return `Tirou ${sessoes(antes - agora)} do plano de tratamento (agora ${sessoes(agora)})${deQuem}`
  return `Editou as sessões do plano de tratamento (${sessoes(agora)})${deQuem}`
}

/** Quem aceitou e quem saiu das campanhas por WhatsApp (23/12): o fato, com a ficha de onde veio. */
function fraseDaPreferencia(r: RegistroDaAuditoria, cliente: string | null): string {
  const quem = cliente ?? 'um celular'
  const como: Record<string, string> = { importacao: ' (pela planilha)', resposta: ' (respondendo à campanha)', meta: ' (pelo WhatsApp)', portal: ' (pelo app)' }
  if (r.operacao === 'apagou') return `Tirou o registro de campanhas por WhatsApp de ${quem}`
  const origem = como[texto(r.depois.origem) ?? ''] ?? ''
  return texto(r.depois.situacao) === 'SAIU' ? `Tirou ${quem} das campanhas por WhatsApp${origem}` : `Registrou que ${quem} aceita campanhas por WhatsApp${origem}`
}

export function fraseDaAuditoria(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string {
  const cliente = r.client_id ? nomes.clientes[r.client_id] ?? null : null
  if (r.operacao === 'entrou') return 'Entrou no sistema'
  if (r.operacao === 'abriu') return cliente ? `Abriu o prontuário de ${cliente}` : 'Abriu o prontuário'
  if (r.incompleto) return `${VERBO[r.operacao] ?? 'Mudou'} ${COISA_DA_AUDITORIA[r.tabela] ?? 'um registro'} (registro incompleto)`

  // D5 da 68ª (AD-13): a exclusão da própria conta é o fato, não "Desativou" nem "Editou a ficha (login)".
  if (ehExclusaoDaConta(r)) return 'Excluiu a própria conta'
  // A7 da 68ª (AD-04): o estoque mínimo mudado na unidade (o gatilho grava só ele, desde 20270117100002).
  const minimo = fraseDoMinimoDaUnidade(r, nomes)
  if (minimo) return minimo

  // A28 da 15ª: o desativar e o reativar são o fato, não "Editou o membro (ativo)".
  if (r.tabela === 'users' && r.operacao === 'editou' && r.colunas.includes('is_active')
    && typeof r.depois.is_active === 'boolean' && r.antes.is_active !== r.depois.is_active) {
    const quem = nomeDoRegistro(r, nomes) ?? 'um membro da equipe'
    const resto = camposMudados(r.colunas.filter(c => c !== 'is_active'))
    return `${r.depois.is_active ? 'Reativou' : 'Desativou'} ${quem}${resto ? ` (e editou: ${resto})` : ''}`
  }
  if (r.tabela === 'campanha_preferencias') return fraseDaPreferencia(r, cliente)
  const daOperadora = fraseDaParcelaDaOperadora(r, nomes, cliente)
  if (daOperadora) return daOperadora
  const situacao = fraseDaSituacao(r, nomes, cliente)
  if (situacao) return situacao
  const daRegra = fraseDaRegraDeComissao(r, nomes)
  if (daRegra) return daRegra
  // A4 da 30ª (tags:TG-08, "Não existe apagar tag"): a tag só sai do banco ao
  // ser juntada a outra de mesmo nome (`renomear_tag`); era "Apagou a tag".
  // O destino (`depois.juntada_em`) vem de `renomear_tag` desde 20261206600001;
  // a gravação de antes não o tem, e a frase fica a de então.
  if (r.tabela === 'tags' && r.operacao === 'apagou') {
    const nome = nomeDoRegistro(r, nomes)
    const destino = texto(r.depois.juntada_em)
    return `Juntou a tag${nome ? ` ${nome}` : ''} ${destino ? `em ${destino}` : 'à que já existia com o mesmo nome'}`
  }
  const doSuporte = fraseDaAutorizacaoDoSuporte(r, nomes)
  if (doSuporte) return doSuporte
  // A15 da 39ª (AD-13): quem entrou ou saiu de "Quem realiza" — era "Apagou quem faz o procedimento".
  const quemRealiza = fraseDeQuemRealiza([r], nomes)
  if (quemRealiza) return quemRealiza
  // A6 da 62ª (AD-13): a sala marcada ou tirada do procedimento — era "Criou a sala do procedimento".
  const salasDoProcedimento = fraseDasSalasDoProcedimento([r], nomes)
  if (salasDoProcedimento) return salasDoProcedimento
  // A5 da 63ª (AD-13): o insumo posto, tirado ou mudado no procedimento — era "Criou o insumo do procedimento".
  const insumosDoProcedimento = fraseDosInsumosDoProcedimento([r], nomes)
  if (insumosDoProcedimento) return insumosDoProcedimento
  // A16 da 39ª (AD-13): o vencimento remarcado, de qual conta e de quando para quando.
  const remarcou = fraseDoVencimentoRemarcado(r, nomes)
  if (remarcou) return remarcou
  // A6 da 30ª: o fundo de troco é informado ("Criou o fundo de troco" não dizia quanto).
  if (r.tabela === 'fundos_de_troco' && (r.operacao === 'criou' || r.operacao === 'editou')) {
    const valor = numero(r.depois.valor)
    const antes = r.operacao === 'editou' ? numero(r.antes.valor) : null
    if (r.operacao === 'editou' && valor === null) return 'Informou de novo o fundo de troco'
    return `Informou o fundo de troco${valor !== null ? ` de ${brl(valor)}` : ''}${antes !== null && antes !== valor ? ` (era ${brl(antes)})` : ''}`
  }
  const doMembro = fraseDoMembroEditado(r, nomes)
  if (doMembro) return doMembro
  if (r.tabela === 'agenda_bloqueios') {
    const bloqueio = fraseDoBloqueio(r, nomes)
    if (bloqueio) return bloqueio
  }
  if (r.tabela === 'stock_movements') {
    const movimento = fraseDoMovimento(r, nomes)
    if (movimento) return movimento
  }
  // A35 da 16ª: o lançamento criado diz o que é e quanto ("Criou o lançamento" não dizia).
  if (r.tabela === 'financial_transactions' && r.operacao === 'criou') {
    const tipo = texto(r.depois.type)
    const categoria = texto(r.depois.category)
    const valor = numero(r.depois.amount)
    // R80 (o Heitor, 02/12): a receita lançada sem receber diz que ficou a receber. A
    // gravação sem `is_paid` não diz, e segue "Criou a receita".
    if (tipo === 'INCOME' && categoria !== 'Estorno' && r.depois.is_paid === false && valor != null) {
      return `Lançou ${brl(valor)} a receber${categoria ? ` (${categoria})` : ''}${cliente ? ` — ${cliente}` : ''}`
    }
    const oQue = categoria === 'Estorno' ? 'o estorno' : tipo === 'EXPENSE' ? 'a despesa' : tipo === 'INCOME' ? 'a receita' : 'o lançamento'
    // A7 da 28ª (princípio 3): a despesa se lê pelo que a pessoa escreveu, com a categoria ao lado.
    const descricao = tipo === 'EXPENSE' ? texto(r.depois.description) : null
    const nomeDele = descricao
      ? ` ${descricao}${categoria ? `, em ${categoria}` : ''}`
      : categoria && categoria !== 'Estorno' ? ` ${categoria}` : ''
    return `Criou ${oQue}${nomeDele}${valor != null ? ` (${brl(valor)})` : ''}${cliente ? ` — ${cliente}` : ''}`
  }
  const fato = fraseDoRegistroDa17(r, nomes, cliente)
  if (fato) return fato
  // A21 da 25ª: a falta é o fato ("Editou o agendamento (situação)" não dizia).
  if (r.tabela === 'appointments' && r.operacao === 'editou' && texto(r.depois.status) === 'NO_SHOW'
    && texto(r.antes.status) !== 'NO_SHOW') {
    return `Marcou a falta${cliente ? ` de ${cliente}` : ''}`
  }
  // A31 da 18ª: o cancelamento é o fato ("Editou o agendamento (motivo do cancelamento, …)" não dizia).
  if (r.tabela === 'appointments' && r.operacao === 'editou' && texto(r.depois.status) === 'CANCELLED'
    && texto(r.antes.status) !== 'CANCELLED') {
    const motivo = r.registro_id ? texto(nomes.motivosDoCancelamento?.[r.registro_id]) : null
    // Cancelar o Em atendimento é desistir dele (o Heitor, 17/12, fora da lista: dizia "Cancelou o agendamento").
    const fato = texto(r.antes.status) === 'IN_PROGRESS' ? 'Desistiu do atendimento' : 'Cancelou o agendamento'
    return `${fato}${cliente ? ` de ${cliente}` : ''}${motivo ? ` (motivo: ${motivo})` : ''}`
  }
  // Preencher a maquininha de fábrica (a "Maquininha" vazia com que a rede nasce) é
  // criar a primeira (o Heitor, 17/12, fora da lista: dizia "Editou"). O gatilho guarda
  // as taxas e o limite de antes desde a migration 20270207900001.
  if (r.tabela === 'maquininhas' && r.operacao === 'editou' && preencheuADeFabrica(r)) {
    const nome = texto(r.depois.nome)
    return `Criou a maquininha${nome ? ` ${nome}` : ''}`
  }
  // A34 da 19ª: o remarcar e o repasse são o fato ("Editou o agendamento (confirmação, sala, horário…)" não dizia).
  if (r.tabela === 'appointments' && r.operacao === 'editou') {
    const novo = r.colunas.includes('scheduled_at') ? texto(r.depois.scheduled_at) : null
    const prof = r.colunas.includes('professional_id') ? texto(r.depois.professional_id) : null
    const quemAtende = prof ? nomes.membros[prof] ?? null : null
    const de = cliente ? ` de ${cliente}` : ''
    // A30 da 32ª: o "Mudar de unidade" — de onde e para onde (o gatilho guarda a
    // unidade desde 20261210500002; o registro de antes só tem a de destino).
    if (r.colunas.includes('branch_id')) {
      const origem = texto(r.antes.branch_id)
      const destino = texto(r.depois.branch_id) ?? r.branch_id
      const nomeDe = (b: string | null) => (b && nomes.unidades[b]) || null
      const deOnde = origem && nomeDe(origem) ? `de ${nomeDe(origem)} ` : ''
      const paraOnde = nomeDe(destino) ? `para ${nomeDe(destino)}` : 'para outra unidade'
      const quando = novo ? `, em ${quandoDaAuditoria(novo, fusoDoRegistro(r, nomes))}` : ''
      return `Mudou de unidade o agendamento${de}: ${deOnde}${paraOnde}${quando}${quemAtende ? `, com ${quemAtende}` : ''}`
    }
    if (novo) return `Remarcou o agendamento${de} para ${quandoDaAuditoria(novo, fusoDoRegistro(r, nomes))}${quemAtende ? `, com ${quemAtende}` : ''}`
    if (prof) {
      const resto = camposMudados(r.colunas.filter(c => c !== 'professional_id'))
      return `Repassou o agendamento${de} a ${quemAtende ?? 'outra pessoa da equipe'}${resto ? ` (e editou: ${resto})` : ''}`
    }
    // D8 da 40ª (AD-15; decisão do Claude, 27/11): confirmar e o check-in (o
    // nome da tela) são o fato — era "Editou o agendamento (check-in,
    // confirmação e situação)". O início e a conclusão são o fato da GRAVAÇÃO
    // (`fatoDaGravacao`), também quando ela tem só o agendamento.
    const para = texto(r.depois.status)
    if (para && r.colunas.includes('status') && texto(r.antes.status) !== para) {
      if (para === 'ARRIVED') return `Fez o check-in${de}`
      if (para === 'CONFIRMED') return `Confirmou o agendamento${de}`
    }
  }
  // A33 da 19ª: o voucher devolvido (o estorno do pagamento que o usou) diz que voltou a ativo.
  const devolvido = voucherDevolvido(r)
  if (devolvido) return `Devolveu ${devolvido} (voltou a ativo)${cliente ? ` — ${cliente}` : ''}`
  // D10 (AD-13, AD-20; decisão do Claude, 28/11): a assinatura é o fato — era
  // "Editou o documento X (assinatura e situação)"; e o PDF assinado, gravado à
  // parte, era "Editou o documento X (PDF assinado)".
  if (ehAssinatura(r)) return fraseDaAssinatura([r], nomes)
  if (r.tabela === 'issued_documents' && r.operacao === 'editou' && r.colunas.includes('signed_pdf_path')) {
    const nome = nomeDoRegistro(r, nomes)
    return `Gerou o PDF assinado do documento${nome ? ` ${nome}` : ''}${cliente ? ` — ${cliente}` : ''}`
  }
  // D21 da 31ª: o "Pedir no portal" marca o documento (`pedido_no_portal_em`) — o pedido é o fato.
  if (r.tabela === 'issued_documents' && r.operacao === 'editou' && r.colunas.includes('pedido_no_portal_em')) {
    const nome = nomeDoRegistro(r, nomes)
    return `Pediu a assinatura do documento${nome ? ` ${nome}` : ''} no portal${cliente ? ` — ${cliente}` : ''}`
  }
  // A35 da 19ª: a geração do documento é o fato ("Editou o documento (conteúdo, pagamento combinado, geração…)").
  if (r.tabela === 'issued_documents' && r.operacao === 'editou' && r.colunas.includes('rendered_at')) {
    const nome = nomeDoRegistro(r, nomes)
    return `Gerou o documento${nome ? ` ${nome}` : ''}${cliente ? ` — ${cliente}` : ''}`
  }
  // A4 da 60ª (AD-16, princípio 3; decisão do Claude, 02/12): a linha negativa que o estorno do
  // pagamento cria é o estorno da comissão — dizia "Criou a comissão do atendimento…".
  const estornoDaComissao = r.tabela === 'commissions' && r.operacao === 'criou' ? numero(r.depois.amount) : null
  if (estornoDaComissao !== null && estornoDaComissao < 0) {
    const qual = r.registro_id ? nomes.comissoes?.[r.registro_id] : null
    return `Estornou ${brl(-estornoDaComissao)} ${qual ? `da comissão ${qual}` : 'de uma comissão'}`
  }
  // A33 da 18ª: a comissão diz de qual é (o atendimento, a venda) — no CSV, as linhas do pagamento eram iguais.
  if (r.tabela === 'commissions' && r.registro_id && nomes.comissoes?.[r.registro_id]) {
    const qual = nomes.comissoes[r.registro_id]!
    if (r.operacao === 'editou' && texto(r.depois.status) === 'PAID' && texto(r.antes.status) !== 'PAID') {
      return `Marcou como paga a comissão ${qual}`
    }
    const campos = r.operacao === 'editou' ? camposMudados(r.colunas) : ''
    return `${VERBO[r.operacao] ?? 'Mudou'} a comissão ${qual}${campos ? ` (${campos})` : ''}`
  }
  // A36 da 16ª: a resposta da ficha de saúde é o fato. Pela cliente (o link, o app) ela "respondeu"; pela equipe, "preencheu".
  if (r.tabela === 'pre_atendimentos' && r.operacao === 'editou' && r.colunas.includes('respondido_em')) {
    if (r.ator_tipo === 'sistema' || r.ator_tipo === 'cliente') return 'Respondeu a ficha de saúde'
    return `Preencheu a ficha de saúde${cliente ? ` de ${cliente}` : ''}`
  }
  // D7 da 40ª (AD-22; decisão do Claude, 27/11): a ficha de saúde gravada no
  // prontuário sem pendente a fechar (a equipe na sessão, ou o prontuário criado
  // com ela) — era "Criou o prontuário" / "Editou o prontuário (ficha de saúde)".
  // O INSERT diz a coluna desde 20261219100001; o de antes não, e segue o que era.
  if (r.tabela === 'medical_records' && (r.operacao === 'criou' || r.operacao === 'editou') && r.colunas.includes('general_anamnesis')) {
    if (r.ator_tipo === 'sistema' || r.ator_tipo === 'cliente') return 'Respondeu a ficha de saúde'
    return `Preencheu a ficha de saúde${cliente ? ` de ${cliente}` : ''}`
  }

  const da20 = fraseDoRegistroDa20(r, nomes, cliente)
  if (da20) return da20
  const da26 = fraseDoRegistroDa26(r, nomes, cliente)
  if (da26) return da26

  let coisa = COISA_DA_AUDITORIA[r.tabela] ?? `um registro (${r.tabela})`
  let nome = r.tabela === 'clients' ? null : nomeDoRegistro(r, nomes)
  // A permissão diz o módulo e o cargo: "Criou a permissão de Agenda do cargo X".
  const cargo = (r.tabela === 'role_permissions' || r.tabela === 'role_report_tabs') && r.registro_id ? nomes.cargos?.[r.registro_id] : null
  if (cargo && r.tabela === 'role_permissions') { coisa = 'a permissão'; nome = `${nome ? `${nome} ` : ''}do cargo ${cargo}` }
  else if (cargo) nome = `${nome ? `${nome} ` : ''}do cargo ${cargo}`
  if (r.tabela === 'role_report_tabs') coisa = 'a aba de relatório'
  // A35 da 19ª: "Criou a ficha de X" (era "a ficha da cliente de X").
  if (r.tabela === 'clients' && cliente) coisa = 'a ficha'
  let frase = `${VERBO[r.operacao] ?? 'Mudou'} ${coisa}${nome ? ` ${nome}` : ''}`
  if (r.tabela === 'clients' && cliente) frase += ` de ${cliente}`
  else if (cliente) frase += ` — ${cliente}`
  // A35 da 16ª: com duas unidades, a sala de qual.
  if (r.tabela === 'rooms' && r.branch_id && nomes.unidades[r.branch_id]) frase += ` em ${nomes.unidades[r.branch_id]}`
  if (r.operacao === 'editou') {
    const campos = r.tabela === 'financial_transactions'
      ? camposDoLancamentoEditado(r, fusoDoRegistro(r, nomes))
      : r.tabela === 'role_permissions' ? camposDaPermissaoEditada(r) : camposMudados(r.colunas, r.tabela)
    if (campos) frase += ` (${campos})`
  }
  return frase
}

/** As tabelas em que o ativo/inativo é uma coluna booleana (a do membro tem frase própria, a da rede é da plataforma). */
const ATIVO_DA_TABELA: Record<string, string> = {
  branches: 'is_active', procedures: 'is_active', products: 'is_active', rooms: 'is_active', forms: 'is_active',
  document_templates: 'is_active', loyalty_rewards: 'is_active', service_packages: 'is_active', commission_rules: 'is_active',
  crm_origens: 'ativo', crm_motivos_perda: 'ativo',
}
const LIGADA = (s: string | null) => s === 'ATIVA'

/** A situação que a campanha passou a ter, pelo que o banco grava (`actions/notification-campaigns.ts`). */
const VERBO_DA_CAMPANHA: Record<string, string> = {
  ACTIVE: 'Ativou', PAUSED: 'Pausou', ARCHIVED: 'Arquivou', COMPLETED: 'Enviou',
}

/**
 * A5 da 30ª (plataforma:AD-13, princípio 3): desativar, reativar, arquivar,
 * ligar e desligar são o fato — "Desativou a unidade Jacarandá Manaus", "Ligou
 * a automação Lembrete". Era "Editou a unidade (ativo)", "Editou a automação
 * (situação)". O que mais mudou na mesma linha vai em "(e editou: …)". Nulo
 * quando a linha não muda a situação.
 */
function fraseDaSituacao(r: RegistroDaAuditoria, nomes: NomesDaAuditoria, cliente: string | null): string | null {
  if (r.operacao !== 'editou') return null
  const resto = (coluna: string) => {
    const outras = camposMudados(r.colunas.filter(c => c !== coluna), r.tabela)
    return outras ? ` (e editou: ${outras})` : ''
  }
  const nome = nomeDoRegistro(r, nomes)
  const coisa = COISA_DA_AUDITORIA[r.tabela] ?? 'o registro'
  const ativo = ATIVO_DA_TABELA[r.tabela]
  if (ativo && r.colunas.includes(ativo) && typeof r.depois[ativo] === 'boolean' && r.antes[ativo] !== r.depois[ativo]) {
    const naUnidade = r.tabela === 'rooms' && r.branch_id && nomes.unidades[r.branch_id] ? ` em ${nomes.unidades[r.branch_id]}` : ''
    return `${r.depois[ativo] ? 'Reativou' : 'Desativou'} ${coisa}${nome ? ` ${nome}` : ''}${naUnidade}${resto(ativo)}`
  }
  if (r.tabela === 'clients' && r.colunas.includes('is_active') && typeof r.depois.is_active === 'boolean'
    && r.antes.is_active !== r.depois.is_active) {
    return `${r.depois.is_active ? 'Reativou' : 'Arquivou'} a ficha${cliente ? ` de ${cliente}` : ' da cliente'}${resto('is_active')}`
  }
  if (r.tabela === 'tags' && r.colunas.includes('arquivada_em') && 'arquivada_em' in r.depois && !r.antes.arquivada_em !== !r.depois.arquivada_em) {
    return `${r.depois.arquivada_em ? 'Arquivou' : 'Reativou'} a tag${nome ? ` ${nome}` : ''}${resto('arquivada_em')}`
  }
  if (r.tabela === 'publicos' && r.colunas.includes('arquivado_em') && 'arquivado_em' in r.depois && !r.antes.arquivado_em !== !r.depois.arquivado_em) {
    return `${r.depois.arquivado_em ? 'Arquivou' : 'Reativou'} o público${nome ? ` ${nome}` : ''}${resto('arquivado_em')}`
  }
  if (r.tabela === 'automations' && r.colunas.includes('status')) {
    const antes = LIGADA(texto(r.antes.status))
    const depois = LIGADA(texto(r.depois.status))
    if ('status' in r.depois && antes !== depois) return `${depois ? 'Ligou' : 'Desligou'} a automação${nome ? ` ${nome}` : ''}${resto('status')}`
  }
  // A4 da 63ª (AD-13): ativar, pausar e arquivar a campanha são o fato — era "Editou a campanha X
  // (situação)". A que saiu (a imediata no "Ativar", a agendada pela rotina) é "Enviou"; a última
  // execução e as enviadas, gravadas junto, são o próprio envio.
  if (r.tabela === 'notification_campaigns' && r.colunas.includes('status')) {
    const para = texto(r.depois.status)
    const verbo = para && para !== texto(r.antes.status) ? VERBO_DA_CAMPANHA[para] : undefined
    if (verbo) {
      const doEnvio = para === 'COMPLETED' ? ['last_run_at', 'total_sent', 'publico_enviado'] : []
      const outras = camposMudados(r.colunas.filter(c => c !== 'status' && !doEnvio.includes(c)), r.tabela)
      return `${verbo} a campanha${nome ? ` ${nome}` : ''}${outras ? ` (e editou: ${outras})` : ''}`
    }
  }
  // A campanha de todo ano segue ativa: a rotina grava só a última execução e as enviadas, que são
  // o envio do ano — era "Editou a campanha X (última execução e enviadas)" (AD-13).
  if (r.tabela === 'notification_campaigns' && r.colunas.includes('last_run_at')
    && r.colunas.every(c => ['last_run_at', 'total_sent', 'publico_enviado'].includes(c))) {
    return `Enviou a campanha${nome ? ` ${nome}` : ''}`
  }
  // A1 da 49ª (AD-13): revogar é o fato do link ("Editou o link de assinatura (revogação)"). O
  // gatilho não guarda o valor (é credencial), e a revogação nunca se desfaz: mudou, revogou.
  if (r.tabela === 'document_sign_links' && r.colunas.includes('revoked_at')) {
    return `Revogou o link de assinatura${nome ? ` ${nome}` : ''}${cliente ? ` — ${cliente}` : ''}${resto('revoked_at')}`
  }
  if (r.tabela === 'loyalty_configs' && r.colunas.includes('enabled') && typeof r.depois.enabled === 'boolean'
    && r.antes.enabled !== r.depois.enabled) {
    return `${r.depois.enabled ? 'Ligou' : 'Desligou'} a fidelidade${resto('enabled')}`
  }
  return null
}

/** O endereço do que a linha fala, no portal de quem lê (lib/rotas). Um por linha, ou nenhum. */
export function linkDaAuditoria(r: RegistroDaAuditoria, pathname: string, slug: string | null): string | null {
  if (r.operacao === 'apagou' && !r.client_id) return null
  if (r.tabela === 'appointments' && r.registro_id && r.operacao !== 'apagou') return rotaAtendimento(pathname, slug, r.registro_id)
  if (r.client_id) return rotaCliente(pathname, slug, r.client_id)
  const naTela: Record<string, string> = {
    tags: '/settings?tab=tags', tenant_roles: '/settings?tab=permissions', role_permissions: '/settings?tab=permissions',
    products: '/estoque', procedures: '/procedures', service_packages: '/pacotes', forms: '/settings?tab=fichas',
    document_templates: '/settings?tab=documentos', users: '/team', financial_transactions: '/financeiro',
  }
  const sufixo = naTela[r.tabela]
  return sufixo ? rotaNoPortal(pathname, slug, sufixo) : null
}

/**
 * D2 da 23ª: a hora que a frase cita (o agendamento, o remarcar) é a do
 * relógio da unidade do registro; sem ela, o de Brasília.
 */
function fusoDoRegistro(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | undefined {
  return r.branch_id ? nomes.fusos?.[r.branch_id] : undefined
}

/** "dd/mm/aaaa hh:mm", no fuso dado (a coluna "Quando": o do portal, D2 da 23ª). */
export function quandoDaAuditoria(iso: string, fuso?: string): string {
  const p = partsInTZ(new Date(iso), fuso)
  const d = (n: number) => String(n).padStart(2, '0')
  return `${d(p.day)}/${d(p.month)}/${p.year} ${d(p.hour)}:${d(p.minute)}`
}

/**
 * A36 da 16ª: o que a cliente fez pelo LINK público (responder a ficha de
 * saúde, assinar o documento, errar o código) não tem sessão, e o banco o
 * grava como "O sistema". A gravação é dela: o link é da ficha dela, e só a
 * mudança que vem de quem o abre conta — o link CRIADO (pela automação, pela
 * equipe) segue de quem o criou.
 */
function feitoPeloLink(r: RegistroDaAuditoria): boolean {
  if (r.ator_tipo !== 'sistema' || !r.client_id) return false
  switch (r.tabela) {
    case 'document_signatures': return true
    case 'pre_atendimentos': case 'pre_atendimento_links': case 'document_sign_links': case 'issued_documents':
      return r.operacao === 'editou'
    case 'medical_records': return (r.operacao === 'editou' || r.operacao === 'criou') && r.colunas.includes('general_anamnesis')
    default: return false
  }
}

/** O texto fixo que o gatilho grava quando quem agiu é a cliente (o nome se lê agora, pela ficha). */
const A_CLIENTE_PELO_PORTAL = 'A cliente, pelo portal'

/**
 * Quem agiu, como a tela o diz: a cliente, pelo link, onde o banco disse "O
 * sistema"; e a cliente pelo app pelo nome (D7, AD-05/AD-22; decisão do Claude,
 * 28/11): o gatilho grava "A cliente, pelo portal" e a ficha dela NAQUELA rede
 * (`ator_cliente_id`); o nome é o dessa ficha, lido agora (AD-08) — "Alzira,
 * pelo app", o "pelo app" do catálogo. Na assinatura da menor, quem assinou é a
 * responsável legal (DA-11): "Marta Lima, responsável legal de Beatriz Lima".
 */
function quemAgiu(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): { quem: string; tipoDeAtor: RegistroDaAuditoria['ator_tipo'] } {
  const cliente = r.client_id ? nomes.clientes[r.client_id] ?? null : null
  const responsavel = responsavelQueAssinou(r, nomes)
  if (cliente && feitoPeloLink(r)) return { quem: `${responsavel ?? cliente}, pelo link`, tipoDeAtor: 'cliente' }
  if (r.ator_tipo === 'cliente') {
    const ficha = r.ator_cliente_id ?? (r.ator_nome === A_CLIENTE_PELO_PORTAL ? r.client_id : null)
    const nome = ficha ? nomes.clientes[ficha] ?? null : null
    if (nome) return { quem: r.operacao === 'entrou' ? nome : `${responsavel ?? nome}, pelo app`, tipoDeAtor: 'cliente' }
  }
  return { quem: r.ator_nome, tipoDeAtor: r.ator_tipo }
}

/** A assinatura do documento: o `signed_at` que `documentos_assinar` grava (com a situação ASSINADO). */
function ehAssinatura(r: RegistroDaAuditoria): boolean {
  return r.tabela === 'issued_documents' && r.operacao === 'editou' && r.colunas.includes('signed_at')
}

const RESPONSAVEL_LEGAL_DE = ', responsável legal de '

/**
 * DA-11: na menor com responsável, quem assina é ele, e a evidência diz "Marta
 * Lima, responsável legal de Beatriz Lima". O nome do responsável é o da
 * evidência (DA-13: o nome com que assinou); o da cliente, o da ficha lido
 * agora. Nulo quando a cliente assinou por si.
 */
function responsavelQueAssinou(r: RegistroDaAuditoria, nomes: NomesDaAuditoria): string | null {
  if (!ehAssinatura(r) || !r.registro_id) return null
  const evidencia = nomes.assinaturasDosDocumentos?.[r.registro_id]
  const i = evidencia ? evidencia.indexOf(RESPONSAVEL_LEGAL_DE) : -1
  if (!evidencia || i <= 0) return null
  const cliente = r.client_id ? nomes.clientes[r.client_id] ?? null : null
  return `${evidencia.slice(0, i)}${RESPONSAVEL_LEGAL_DE}${cliente ?? evidencia.slice(i + RESPONSAVEL_LEGAL_DE.length)}`
}

/**
 * D10 (AD-13, AD-20, AD-22; decisão do Claude, 28/11): a assinatura é o fato.
 * Pela cliente (o link, o app): "Assinou o documento X — Cliente". Pela equipe
 * na tela, quem agiu é o membro e a frase diz de quem colheu: "Colheu a
 * assinatura de Marta Lima, responsável legal de Beatriz Lima, no documento X".
 * No papel (A11 da 54ª; AD-20, DF-02 — decisão do Claude, 01/12), o fato é
 * outro: a cliente assinou à caneta e a equipe registrou — "Registrou a
 * assinatura no papel de Y no documento X", como o /verificar e o PDF dizem
 * (`frasesDaAssinatura`). O canal é o da evidência, lido agora
 * (`canaisDasAssinaturas`); sem ele, segue o "Colheu".
 */
function fraseDaAssinatura(assinados: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string {
  const p = assinados[0]!
  const titulos = [...new Set(assinados.map(a => nomeDoRegistro(a, nomes)).filter((t): t is string => !!t))]
  const varios = assinados.length > 1
  const todos = titulos.length === assinados.length
  const [qual, noQual] = !varios
    ? [`o documento${titulos[0] ? ` ${titulos[0]}` : ''}`, `no documento${titulos[0] ? ` ${titulos[0]}` : ''}`]
    : todos ? [`os documentos ${emLista(titulos)}`, `nos documentos ${emLista(titulos)}`]
    : [`${assinados.length} documentos`, `em ${assinados.length} documentos`]
  const cliente = p.client_id ? nomes.clientes[p.client_id] ?? null : null
  if (p.ator_tipo === 'membro' || p.ator_tipo === 'suporte' || p.ator_tipo === 'plataforma') {
    const responsavel = responsavelQueAssinou(p, nomes)
    const de = responsavel ? ` de ${responsavel},` : cliente ? ` de ${cliente}` : ''
    const noPapel = assinados.every(a => !!a.registro_id && nomes.canaisDasAssinaturas?.[a.registro_id] === 'PAPEL')
    return noPapel ? `Registrou a assinatura no papel${de} ${noQual}` : `Colheu a assinatura${de} ${noQual}`
  }
  return `Assinou ${qual}${cliente ? ` — ${cliente}` : ''}`
}

export function linhaDaAuditoria(
  r: RegistroDaAuditoria, nomes: NomesDaAuditoria, pathname: string, slug: string | null, fuso?: string,
): LinhaDaAuditoria {
  // D6 da 26ª (a regra F62 em docs/regras/indicadores.md: "Todo dia e toda hora da unidade saem nele"): a
  // linha da unidade no fuso DELA; a sem unidade (a da rede), no fuso da rede.
  // `fuso` (o da leitura) fica para quem não tem o mapa. O relógio vai junto,
  // fora do de Brasília — na tela e no CSV, a mesma hora.
  const doRegistro = fusoDoRegistro(r, nomes) ?? (r.branch_id ? undefined : nomes.fusoDaRede) ?? fuso
  return {
    id:         r.id,
    quando:     quandoDaAuditoria(r.criado_em, doRegistro),
    relogio:    doRegistro && fusoValido(doRegistro) !== FUSO_PADRAO ? nomeDoFuso(doRegistro) : null,
    ...quemAgiu(r, nomes),
    oQue:       fraseDaAuditoria(r, nomes),
    // A36 da 19ª: a linha sem unidade (a oportunidade, a tag, o cargo) é da rede — o "—" não dizia por quê.
    unidade:    r.branch_id ? nomes.unidades[r.branch_id] ?? null : r.operacao === 'entrou' ? null : 'Da rede',
    href:       linkDaAuditoria(r, pathname, slug),
  }
}

// ─── A gravação (A27/A28 da 15ª simulação) ──────────────────────────────────
//
// O banco grava uma linha por registro mudado; a pessoa lê o que FEZ. As
// linhas de uma mesma gravação — o mesmo `criado_em` (o `now()` da transação)
// e a mesma pessoa — viram UMA linha da tela, com as outras guardadas nela.
// Nada deixa de ser gravado, e o CSV segue uma linha por registro.

/** A tabela-filha e a do pai, para ler "Criou o cargo X (19 permissões)". */
const PAI: Record<string, string> = {
  role_permissions: 'tenant_roles', role_report_tabs: 'tenant_roles',
  procedure_products: 'procedures', procedure_professionals: 'procedures', procedure_rooms: 'procedures',
  procedure_branch_availability: 'procedures', procedure_branch_pricing: 'procedures',
  service_package_items: 'service_packages', treatment_plan_sessions: 'treatment_plans', treatment_plan_items: 'treatment_plans',
  comanda_itens: 'comandas', product_sale_items: 'product_sales',
}
/** O nome curto da filha, no plural, dentro do pai. */
const FILHAS: Record<string, string> = {
  role_permissions: 'permissões', role_report_tabs: 'abas de relatório', procedure_products: 'insumos',
  procedure_professionals: 'profissionais', procedure_rooms: 'salas', procedure_branch_availability: 'unidades',
  procedure_branch_pricing: 'preços por unidade', service_package_items: 'itens', treatment_plan_sessions: 'sessões',
  treatment_plan_items: 'itens', comanda_itens: 'itens', product_sale_items: 'itens',
}
/** D8 da 38ª: a filha de uma só, no singular ("1 item", não "1 itens"). */
const FILHA: Record<string, string> = {
  role_permissions: 'permissão', role_report_tabs: 'aba de relatório', procedure_products: 'insumo',
  procedure_professionals: 'profissional', procedure_rooms: 'sala', procedure_branch_availability: 'unidade',
  procedure_branch_pricing: 'preço por unidade', service_package_items: 'item', treatment_plan_sessions: 'sessão',
  treatment_plan_items: 'item', comanda_itens: 'item', product_sale_items: 'item',
}
/** O plural de cada coisa, sem o artigo. Fora daqui: "registros". */
export const PLURAL_DA_AUDITORIA: Record<string, string> = {
  recebiveis_do_cartao: 'parcelas da operadora', minimos_do_estoque: 'estoques mínimos da unidade',
  role_permissions: 'permissões dos cargos', role_report_tabs: 'abas de relatório dos cargos', tenant_roles: 'cargos',
  tags: 'tags', crm_origens: 'origens', crm_motivos_perda: 'motivos de perda', crm_stages: 'etapas do funil', crm_funnels: 'funis',
  procedure_categories: 'categorias de procedimento', product_categories: 'categorias de produto', forms: 'fichas',
  maquininhas: 'maquininhas', procedure_products: 'insumos do procedimento', procedure_professionals: 'profissionais do procedimento',
  procedure_rooms: 'salas do procedimento', rooms: 'salas', stock_movements: 'movimentos de estoque',
  financial_transactions: 'lançamentos', leads: 'oportunidades', appointments: 'agendamentos', clients: 'fichas de cliente',
  contacts: 'contatos', products: 'produtos', procedures: 'procedimentos', document_templates: 'modelos de documento',
  message_templates: 'templates de mensagem', loyalty_transactions: 'lançamentos de pontos', commissions: 'comissões',
  commission_rules: 'regras de comissão', payment_fees: 'taxas de pagamento', users: 'membros da equipe', branches: 'unidades',
  treatment_plan_sessions: 'sessões do plano', treatment_plan_items: 'itens do plano', issued_documents: 'documentos',
  package_sessions: 'sessões do pacote', procedure_sale_units: 'sessões pré-pagas', comanda_itens: 'itens da comanda',
  installments: 'parcelas', service_package_items: 'itens do pacote', loyalty_rewards: 'recompensas',
  // A35 da 16ª: toda coisa da auditoria tem plural ("Criou 2 links de assinatura", não "registros (document_sign_links)").
  agenda_bloqueios: 'bloqueios da agenda', automations: 'automações', cash_registers: 'caixas', client_documents: 'documentos da cliente',
  client_packages: 'pacotes da cliente', comandas: 'comandas', commission_configs: 'regras gerais das comissões',
  commission_payouts: 'pagamentos de comissão', consent_terms: 'termos do prontuário', creditos_vendidos: 'créditos vendidos',
  document_sign_links: 'links de assinatura', document_signatures: 'assinaturas de documento', fechamentos_do_dia: 'fechamentos do dia',
  fornecedores: 'fornecedores', fundos_de_troco: 'fundos de troco', importacoes: 'importações', indicacao_premios: 'prêmios de indicação',
  injectable_applications: 'aplicações de injetável', injectable_maps: 'mapas de injetáveis', integration_configs: 'integrações',
  internal_credits: 'créditos internos', lgpd_requests: 'pedidos de LGPD', loyalty_configs: 'configurações da fidelidade',
  loyalty_vouchers: 'vouchers', marcas: 'marcas', estoque_motivos_de_perda: 'motivos de perda do estoque', medical_record_entries: 'evoluções do prontuário', medical_records: 'prontuários',
  notification_campaigns: 'campanhas', publicos: 'públicos', campanha_preferencias: 'preferências de campanhas por WhatsApp', pre_atendimento_links: 'links da ficha de saúde', pre_atendimentos: 'fichas de saúde',
  procedure_branch_availability: 'disponibilidades do procedimento nas unidades', procedure_branch_pricing: 'preços do procedimento nas unidades',
  procedure_sales: 'vendas de procedimento', product_batches: 'lotes', product_sale_items: 'itens da venda de produto',
  product_sale_returns: 'devoluções de produto', product_sales: 'vendas de produto', prontuario_anotacoes: 'anotações do prontuário',
  service_packages: 'pacotes', support_grants: 'liberações do suporte', support_sessions: 'atendimentos do suporte',
  tenants: 'dados da rede', treatment_plans: 'planos de tratamento', whatsapp_number_users: 'pessoas nos números de WhatsApp',
  whatsapp_numbers: 'números de WhatsApp',
}
const ORDEM_DAS_OPERACOES: readonly string[] = ['criou', 'editou', 'apagou']

export interface GrupoDaAuditoria extends LinhaDaAuditoria {
  /** Cada registro da gravação, um a um (o que o banco guardou); um só quando a gravação mudou um registro. */
  detalhes: LinhaDaAuditoria[]
}

/** A chave da gravação: a transação (o `criado_em`) e quem agiu. */
const chaveDaGravacao = (r: RegistroDaAuditoria) => `${r.criado_em}|${r.ator_user_id ?? ''}|${r.ator_nome}|${r.ator_tipo}`

/** As linhas em gravações, na ordem em que chegaram (a mais nova primeiro). */
export function agruparAuditoria(registros: readonly RegistroDaAuditoria[]): RegistroDaAuditoria[][] {
  const grupos = new Map<string, RegistroDaAuditoria[]>()
  for (const r of registros) {
    // A entrada e a abertura do prontuário são fatos sozinhos.
    // As linhas de uma importação (de instantes diferentes) são um grupo só (o Heitor, 17/12, fora da lista).
    const chave = r.operacao === 'entrou' || r.operacao === 'abriu' ? `#${r.id}` : chaveDaImportacao(r) ?? chaveDaGravacao(r)
    const g = grupos.get(chave)
    if (g) g.push(r)
    else grupos.set(chave, [r])
  }
  return comAsRepeticoesJuntas(comAGeracaoNaVenda([...grupos.values()]))
}

/** Até quanto depois da criação a geração do documento ainda é parte da mesma gravação. */
const JANELA_DA_GERACAO_MS = 5 * 60_000
const atorDe = (r: RegistroDaAuditoria) => `${r.ator_user_id ?? ''}|${r.ator_cliente_id ?? ''}|${r.ator_nome}|${r.ator_tipo}`
const soGeracaoDeDocumento = (g: readonly RegistroDaAuditoria[]) =>
  g.every(l => l.tabela === 'issued_documents' && l.operacao === 'editou' && l.colunas.includes('rendered_at') && !!l.registro_id)
/**
 * D8 da 54ª (AD-20: "o contrato gerado na venda entra na gravação da venda";
 * decisão do Claude, 01/12): a gravação que leva a geração é a que diz o
 * documento — a venda do pacote (que cria ou adota o contrato e os puxados) e a
 * gravação só de documentos (o contrato colhido antes da venda, o do plano no
 * PDV, a troca de versão). A do agendamento ("Agendou X para …") não o cita: a
 * geração dos documentos dele fica na sua linha, "Gerou o documento X".
 */
const levaAGeracao = (g: readonly RegistroDaAuditoria[]) =>
  g.some(l => l.tabela === 'client_packages' && l.operacao === 'criou')
  || g.every(l => l.tabela === 'issued_documents' || l.tabela === 'document_sign_links')

/**
 * A35 da 19ª simulação: a venda do pacote cria o contrato, e a montagem do
 * texto grava logo depois, noutra transação — "Editou o documento Contrato de
 * pacote (conteúdo, pagamento combinado, geração…)" ficava à parte. A geração
 * do documento que a MESMA pessoa criou há pouco entra na gravação que o
 * criou. Sem ela na mesma página, fica sozinha ("Gerou o documento X").
 */
function comAGeracaoNaVenda(grupos: RegistroDaAuditoria[][]): RegistroDaAuditoria[][] {
  const levados = new Set<RegistroDaAuditoria[]>()
  for (const g of grupos) {
    if (!soGeracaoDeDocumento(g)) continue
    const quando = Date.parse(g[0]!.criado_em)
    const dono = grupos.find(h => h !== g && !levados.has(h) && !soGeracaoDeDocumento(h) && levaAGeracao(h) && h.some(l => {
      const depois = quando - Date.parse(l.criado_em)
      return l.tabela === 'issued_documents' && l.operacao === 'criou' && g.some(x => x.registro_id === l.registro_id)
        && atorDe(l) === atorDe(g[0]!) && depois >= 0 && depois <= JANELA_DA_GERACAO_MS
    }))
    if (!dono) continue
    dono.push(...g)
    dono.sort((a, b) => b.id - a.id)
    levados.add(g)
  }
  return levados.size ? grupos.filter(g => !levados.has(g)) : grupos
}

/** Até quanto depois a mesma ficha (ou o mesmo documento) gravada de novo ainda é o mesmo ato. */
const JANELA_DA_REPETICAO_MS = 2 * 60_000

/**
 * A gravação só de documentos que os criou e já os gerou (AD-20: "Gerou o
 * documento X"): o contrato do pacote colhido antes da venda, com o termo do
 * procedimento dele, saía "Criou 2 documentos e editou 1 documento". O que
 * assina, fecha ou pede a assinatura na mesma gravação não é a geração.
 */
function fraseDosDocumentosGerados(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const criados = linhas.filter(l => l.tabela === 'issued_documents' && l.operacao === 'criou')
  const gerados = linhas.filter(l => l.tabela === 'issued_documents' && l.operacao === 'editou' && l.colunas.includes('rendered_at'))
  if (!criados.length || !gerados.length || criados.length + gerados.length !== linhas.length) return null
  const titulos = [...new Map([...criados].sort((a, b) => a.id - b.id).map(l => [l.registro_id ?? `${l.id}`, nomeDoRegistro(l, nomes)])).values()]
  if (titulos.some(t => !t)) return null
  const cliente = linhas.every(l => l.client_id === linhas[0]!.client_id) && linhas[0]!.client_id ? nomes.clientes[linhas[0]!.client_id] ?? null : null
  return `Gerou ${titulos.length === 1 ? 'o documento' : 'os documentos'} ${emLista(titulos as string[])}${cliente ? ` — ${cliente}` : ''}`
}
/** A resposta da ficha de saúde: o pendente fechado, o prontuário com a ficha, o link usado. */
const ehDaRespostaDaFichaDeSaude = (l: RegistroDaAuditoria) =>
  (l.tabela === 'pre_atendimentos' && l.operacao === 'editou' && l.colunas.includes('respondido_em'))
  || (l.tabela === 'medical_records' && (l.operacao === 'criou' || l.operacao === 'editou') && l.colunas.includes('general_anamnesis'))
const ehDoLinkDaFichaUsado = (l: RegistroDaAuditoria) =>
  l.tabela === 'pre_atendimento_links' && l.operacao === 'editou' && l.colunas.includes('used_at')
/**
 * A preparação do pacote da LGPD (`processExportRequest`): "em preparo" e
 * "pronto" com os arquivos (ou "falhou"), noutra ida ao banco, logo depois de
 * criar o pedido ou de decidir o prontuário. Não é a decisão (`medical_status`).
 */
const ehPreparoDoPacoteDaLgpd = (l: RegistroDaAuditoria) =>
  l.tabela === 'lgpd_requests' && l.operacao === 'editou' && !!l.registro_id && !l.colunas.includes('medical_status')
/**
 * A sessão pré-paga ligada a um agendamento: o UPDATE de `ligarCredito`, só o `appointment_id`. Devolve o
 * agendamento ligado, que o gatilho guarda desde 20270111100002; a gravação de antes não o tem (nulo: não se junta).
 */
const agendamentoDaSessaoPrePagaLigada = (l: RegistroDaAuditoria): string | null =>
  l.tabela === 'procedure_sale_units' && l.operacao === 'editou' && l.colunas.length > 0 && l.colunas.every(c => c === 'appointment_id')
    ? texto(l.depois.appointment_id) : null
/** A ligação da sessão pré-paga roda na MESMA requisição que cria o agendamento: segundos, não minutos. */
const JANELA_DA_LIGACAO_MS = 10_000
/** O documento gerado de novo ou o PDF assinado, gravados sozinhos. */
const soGeracaoOuPdf = (g: readonly RegistroDaAuditoria[]) => g.every(l => l.tabela === 'issued_documents' && l.operacao === 'editou'
  && !!l.registro_id && (l.colunas.includes('rendered_at') || l.colunas.includes('signed_pdf_path')))

/**
 * D8 (AD-12, "cada GRAVAÇÃO como uma linha só"; decisão do Claude, 28/11): a
 * resposta da ficha de saúde grava o prontuário, o pendente e o link em idas
 * separadas ao banco (`gravarAnamneseGeral`), e o documento se gera de novo (ou
 * ganha o PDF assinado) logo depois — eram duas ou três linhas com a mesma
 * frase. O que repete o MESMO ato (a mesma ficha, o mesmo documento), da mesma
 * pessoa, até 2 min depois, entra na gravação anterior mais próxima. Nada deixa
 * de ser gravado: fica no detalhe. Sem a anterior na mesma página, fica sozinha.
 */
function comAsRepeticoesJuntas(grupos: RegistroDaAuditoria[][]): RegistroDaAuditoria[][] {
  type Ato = { casa: (l: RegistroDaAuditoria) => boolean; janela: number }
  const doMesmoAto = (g: readonly RegistroDaAuditoria[]): Ato | null => {
    const ato = (casa: Ato['casa'], janela = JANELA_DA_REPETICAO_MS): Ato => ({ casa, janela })
    const cliente = g[0]!.client_id
    if (cliente && g.every(l => l.client_id === cliente && (ehDaRespostaDaFichaDeSaude(l) || ehDoLinkDaFichaUsado(l)))) {
      return ato(l => l.client_id === cliente && ehDaRespostaDaFichaDeSaude(l))
    }
    const doc = g[0]!.registro_id
    // D8 da 54ª: a repetição é da geração ou da assinatura de antes (o `editou`), não da gravação que CRIOU o
    // documento — essa é a de `comAGeracaoNaVenda`, que só a venda e a gravação de documentos levam (AD-20).
    if (soGeracaoOuPdf(g) && g.every(l => l.registro_id === doc)) {
      return ato(l => l.tabela === 'issued_documents' && l.operacao === 'editou' && l.registro_id === doc)
    }
    // A8 da 44ª (AD-12): a preparação do pacote entra na gravação que criou o pedido ou decidiu o prontuário.
    if (g.every(l => ehPreparoDoPacoteDaLgpd(l) && l.registro_id === doc)) return ato(l => l.tabela === 'lgpd_requests' && l.registro_id === doc)
    // A5 da 62ª (AD-13; decisão do Claude, 02/12): a sessão pré-paga ligada ao agendamento (`ligarCredito`, noutra
    // ida ao banco, na mesma requisição) entra na gravação que CRIOU aquele agendamento — o fato é o "Agendou". O
    // "Usar o pré-pago" num agendamento que já existia liga a sessão a outro e fica na linha dele.
    const agendamento = g.length === 1 ? agendamentoDaSessaoPrePagaLigada(g[0]!) : null
    if (cliente && agendamento) {
      return ato(l => l.tabela === 'appointments' && l.operacao === 'criou' && l.registro_id === agendamento && l.client_id === cliente,
        JANELA_DA_LIGACAO_MS)
    }
    return null
  }
  const levados = new Set<RegistroDaAuditoria[]>()
  const ficam: RegistroDaAuditoria[][] = []
  // Da mais antiga à mais nova: a repetição vai para a gravação de antes dela.
  for (const g of [...grupos].reverse()) {
    const ato = doMesmoAto(g)
    const quando = Date.parse(g[0]!.criado_em)
    const dono = ato ? [...ficam].reverse().find(h => h.some(l => {
      const depois = quando - Date.parse(l.criado_em)
      return ato.casa(l) && atorDe(l) === atorDe(g[0]!) && depois >= 0 && depois <= ato.janela
    })) : undefined
    if (!dono) { ficam.push(g); continue }
    dono.push(...g)
    dono.sort((a, b) => b.id - a.id)
    levados.add(g)
  }
  return levados.size ? grupos.filter(g => !levados.has(g)) : grupos
}

/**
 * Cada parte com o seu plural (R40, o Heitor, 27/11: "Cada parte com o seu
 * plural (a proposta)"; AD-14): "Criou 2 regras e apagou 1 regra de comissão".
 * O complemento comum ("de comissão") vai uma vez, no fim; quando o singular e
 * o plural não dividem o complemento, cada parte leva o nome inteiro.
 */
function contagemComAsCoisas(linhas: readonly RegistroDaAuditoria[], um: string, varios: string): string {
  const [cabecaUm = um, ...restoUm] = um.split(' ')
  const [cabecaVarios = varios, ...restoVarios] = varios.split(' ')
  const comum = restoUm.join(' ') === restoVarios.join(' ') ? restoUm.join(' ') : null
  const partes = ORDEM_DAS_OPERACOES
    .map(op => ({ op, n: linhas.filter(l => l.operacao === op).length }))
    .filter(x => x.n > 0)
    .map(x => `${x.op} ${x.n} ${comum === null ? (x.n === 1 ? um : varios) : x.n === 1 ? cabecaUm : cabecaVarios}`)
  const frase = `${emLista(partes)}${comum ? ` ${comum}` : ''}`
  return frase.charAt(0).toUpperCase() + frase.slice(1)
}
const noSingular = (tabela: string) => (COISA_DA_AUDITORIA[tabela] ?? `registro (${tabela})`).replace(/^(o|a|os|as) /, '')

/** "19 permissões dos cargos, 8 tags" — as tabelas do grupo, da que tem mais à que tem menos. */
function resumoDasTabelas(linhas: readonly RegistroDaAuditoria[]): string {
  const porTabela = new Map<string, number>()
  for (const l of linhas) porTabela.set(l.tabela, (porTabela.get(l.tabela) ?? 0) + 1)
  const partes = [...porTabela.entries()].sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${n} ${n === 1 ? (COISA_DA_AUDITORIA[t] ?? 'registro').replace(/^(o|a|os|as) /, '') : PLURAL_DA_AUDITORIA[t] ?? 'registros'}`)
  return partes.length > 5 ? `${partes.slice(0, 5).join(', ')}…` : partes.join(', ')
}

/**
 * A21 da 32ª (AD-04): a parcela da operadora — o "Marcar como recebida" e o
 * "Voltar para a receber" são de quem clicou. O gatilho grava só o UPDATE, com
 * o número da parcela (o rótulo) e o que mudou; o valor, sem mudar, vem do
 * retrato lido agora (`nomes.recebiveis`). A cliente vem do pagamento.
 */
/**
 * O valor da parcela da operadora na Auditoria (D1 da 80ª): o `valor` lido agora com o `estornado` somado de volta.
 * O estorno tira da parcela o que estornou (`valor - corte`, `estornado + corte`); a linha de antes dele ("Marcou como
 * recebida") dizia R$ 0,00 depois do estorno, e o registro não se altera (AD-09).
 */
export function valorDaParcelaNaAuditoria(p: { valor: number | string | null; estornado?: number | string | null }): number | null {
  if (p.valor === null || p.valor === undefined) return null
  return Math.round((Number(p.valor) + Number(p.estornado ?? 0)) * 100) / 100
}

function fraseDaParcelaDaOperadora(r: RegistroDaAuditoria, nomes: NomesDaAuditoria, cliente: string | null): string | null {
  if (r.tabela !== 'recebiveis_do_cartao' || r.operacao !== 'editou') return null
  const n = numero(r.depois.parcela_numero ?? r.antes.parcela_numero)
  const t = numero(r.depois.parcela_total ?? r.antes.parcela_total)
  const parcela = `a parcela${n !== null && t !== null ? ` ${n}/${t}` : ''} da operadora`
  // D1 da 80ª (AD-16, AD-09): o estorno zera o `valor` da parcela. O cancelamento diz o que foi cancelado
  // (o valor de ANTES); as outras linhas, o lido agora com o estornado somado de volta (`valorDaParcelaNaAuditoria`).
  const cancelou = r.colunas.includes('cancelada_em') || r.colunas.includes('estornada_em')
  const valor = (cancelou ? numero(r.antes.valor) ?? numero(r.depois.valor) : numero(r.depois.valor) ?? numero(r.antes.valor))
    ?? (r.registro_id ? nomes.recebiveis?.[r.registro_id]?.valor ?? null : null)
  const quanto = valor !== null ? ` (${brl(valor)})` : ''
  const deQuem = cliente ? ` — ${cliente}` : ''
  if (cancelou) return `Cancelou ${parcela} no estorno${quanto}${deQuem}`
  if (r.colunas.includes('recebida_em')) {
    return `${texto(r.depois.recebida_em) ? 'Marcou como recebida' : 'Voltou para a receber'} ${parcela}${quanto}${deQuem}`
  }
  return `Editou ${parcela} (${camposMudados(r.colunas, r.tabela)})${deQuem}`
}

/**
 * A edição que preencheu a maquininha de fábrica: o nome de antes era o de
 * fábrica e trocou, e as taxas de antes estavam vazias (ou zeradas), sem limite
 * de vezes. Sem as taxas de antes (as gravações de antes da migration
 * 20270207900001), segue "Editou".
 */
function preencheuADeFabrica(r: RegistroDaAuditoria): boolean {
  if (texto(r.antes.nome) !== NOME_DA_MAQUININHA_DE_FABRICA || !r.colunas.includes('nome') || !r.colunas.includes('taxas')) return false
  const taxas = r.antes.taxas
  if (!taxas || typeof taxas !== 'object') return false
  const vazias = Object.values(taxas as Record<string, unknown>).every(v => v == null || v === '' || Number(v) === 0)
  return vazias && (!('max_vezes' in r.antes) || r.antes.max_vezes == null)
}

/**
 * O verbo concorda com o que voltou (o Heitor, 17/12, fora da lista: "2 un de
 * Creme voltou ao estoque"): no plural com mais de um produto ou a partir de 2
 * do mesmo, a régua da medida no plural (`medidaNoPlural`).
 */
function voltouOuVoltaram(linhas: readonly RegistroDaAuditoria[]): 'voltou' | 'voltaram' {
  return linhas.length > 1 || Math.abs(numero(linhas[0]?.depois.quantity) ?? 0) >= 2 ? 'voltaram' : 'voltou'
}

/** O estorno lido como o fato: o que foi estornado, quanto, e o que voltou ao estoque. */
function fraseDoEstorno(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const saidas = linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'criou' && texto(l.depois.category) === 'Estorno')
  if (!saidas.length) return null
  const valor = saidas.reduce((t, l) => t + (numero(l.depois.amount) ?? 0), 0)
  const ALVO: [string, string][] = [
    ['product_sales', 'a venda de produto'], ['procedure_sales', 'a venda de procedimento'], ['client_packages', 'o pacote'],
    ['creditos_vendidos', 'o crédito vendido'], ['treatment_plans', 'o plano de tratamento'],
  ]
  // A26 da 17ª: o lançamento estornado de um atendimento (lido agora) é "o atendimento".
  const doAtendimento = linhas.some(l => l.tabela === 'financial_transactions' && l.operacao === 'editou'
    && l.registro_id && nomes.lancamentos?.[l.registro_id]?.agendamento)
  // A7 da 21ª: o estorno do fechamento de comissão ("Estornou um pagamento (R$ 630,00)" não dizia de quem).
  const fechamento = linhas.find(l => l.tabela === 'commission_payouts' && l.operacao === 'editou' && l.colunas.includes('estornado_at'))
  const deQuem = fechamento?.registro_id ? nomes.pagamentosDeComissao?.[fechamento.registro_id] : null
  // A16 da 39ª (AD-13): a conta estornada diz qual (a descrição da despesa, lida agora) — era "um pagamento".
  const estornadoSo = linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'editou'
    && l.registro_id && nomes.lancamentos?.[l.registro_id])
  const daConta = saidas.length === 1 && estornadoSo.length === 1 ? nomes.lancamentos?.[estornadoSo[0]!.registro_id!] : undefined
  const despesa = daConta?.tipo === 'EXPENSE' && daConta.descricao ? `a despesa ${daConta.descricao}` : null
  const alvo = fechamento ? `o fechamento da comissão${deQuem ? ` de ${deQuem}` : ''}`
    : ALVO.find(([t]) => linhas.some(l => l.tabela === t))?.[1] ?? (doAtendimento ? 'o atendimento' : despesa ?? 'um pagamento')
  const linhasDaVolta = linhas.filter(l => l.tabela === 'stock_movements' && texto(l.depois.type) === 'SALE_RETURN')
  const voltas = linhasDaVolta.map(l => doProduto(l, nomes))
  // A24 da 26ª: a devolução de PARTE da venda (a venda segue, não foi estornada) é "Devolveu 1 de 2 Protetor".
  const devolucoes = linhas.filter(l => l.tabela === 'product_sale_returns' && l.operacao === 'criou')
  const vendaEstornada = linhas.some(l => l.tabela === 'product_sales' && l.colunas.includes('estornada_em'))
  const devolveu = devolucoes.length && !vendaEstornada && !fechamento ? oQueDevolveu(devolucoes, linhas, nomes) : null
  const volta = voltas.length ? `, e ${emLista(voltas)} ${voltouOuVoltaram(linhasDaVolta)} ao estoque` : ''
  // A33 da 19ª: o voucher que o pagamento estornado usou volta a ativo, e a frase diz.
  const vouchers = linhas.map(voucherDevolvido).filter((v): v is string => !!v)
  const ativos = vouchers.length ? `${volta ? ' e' : ', e'} ${emLista(vouchers)} ${vouchers.length === 1 ? 'voltou' : 'voltaram'} a ativo` : ''
  const clienteId = linhas.find(l => l.client_id)?.client_id
  const cliente = clienteId ? nomes.clientes[clienteId] ?? null : null
  // A33 da 24ª: qual pagamento — a forma e a parcela do lançamento estornado (lido
  // agora; senão a forma do estorno). Com dois lançamentos estornados, só o valor.
  const estornados = linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'editou'
    && l.registro_id && nomes.lancamentos?.[l.registro_id])
  const original = saidas.length === 1 && estornados.length <= 1
    ? (estornados[0]?.registro_id ? nomes.lancamentos?.[estornados[0].registro_id] : undefined) : undefined
  const forma = saidas.length === 1 ? (original?.forma ?? texto(saidas[0]!.depois.payment_method)) : null
  const parcela = original?.parcela && original.de && original.de > 1 ? `parcela ${original.parcela}/${original.de}` : null
  const qual = [forma ? rotuloDaForma(forma, original ? original.vezes ?? null : undefined) : null, parcela].filter(Boolean).join(' · ')
  const fato = devolveu ? `Devolveu ${devolveu}` : `Estornou ${alvo}`
  // A21 da 32ª (AD-08): o motivo do estorno, lido na hora de mostrar (o do estorno ou o do lançamento estornado).
  const motivo = linhas.filter(l => l.tabela === 'financial_transactions' && l.registro_id)
    .map(l => nomes.lancamentos?.[l.registro_id!]?.motivoDoEstorno).find((m): m is string => !!m)
  return `${fato} (${brl(valor)}${qual ? ` · ${qual}` : ''})${volta}${ativos}${motivo ? ` (motivo: ${motivo})` : ''}${cliente ? ` — ${cliente}` : ''}`
}

/**
 * D8 da 38ª simulação (AD-13, AD-16; decisão do Claude, 27/11): a venda de
 * produto A RECEBER cancelada (`produto_estornar_venda`: o a receber sai marcado,
 * sem contra-lançamento; a paga é o estorno, acima) saía "Editou a venda de
 * produto (devolução ao estoque, estorno…)". O fato: "Cancelou a venda de produto
 * (R$ 90,00 a receber), e 1 X voltou ao estoque (motivo: …) — Cliente". O valor e
 * o motivo se leem agora (o lançamento a receber; sem ele, a venda): a baixa não
 * os grava, e a auditoria não guarda texto livre.
 */
function fraseDaVendaDeProdutoCancelada(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const venda = linhas.find(l => l.tabela === 'product_sales' && l.operacao === 'editou' && l.colunas.includes('estornada_em'))
  if (!venda) return null
  const aReceber = linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'editou' && l.registro_id
    && l.colunas.includes('estorno_motivo') && !l.colunas.includes('paid_at'))
  const lidos = aReceber.map(l => nomes.lancamentos?.[l.registro_id!]).filter((x): x is NonNullable<typeof x> => !!x)
  const valor = Math.round(lidos.reduce((t, x) => t + (x.valor ?? 0), 0) * 100) / 100
  const quanto = lidos.length && valor > 0 ? ` (${brl(valor)} a receber)` : ''
  const linhasDaVolta = linhas.filter(l => l.tabela === 'stock_movements' && l.operacao === 'criou' && texto(l.depois.type) === 'SALE_RETURN')
  const voltas = linhasDaVolta.map(l => doProduto(l, nomes))
  const volta = voltas.length
    ? `, e ${emLista(voltas)} ${voltouOuVoltaram(linhasDaVolta)} ao estoque`
    : venda.colunas.includes('devolucao_movement_id') ? '' : ', e o produto não voltou ao estoque'
  const motivo = lidos.map(x => texto(x.motivoDoEstorno ?? null)).find((m): m is string => !!m)
    ?? (venda.registro_id ? texto(nomes.motivosDaVendaCancelada?.[venda.registro_id]) : null)
  return `Cancelou a venda de produto${quanto}${volta}${motivo ? ` (motivo: ${motivo})` : ''}${clienteDaGravacao(linhas, nomes, venda)}`
}

/**
 * "1 de 2 Protetor solar": o que a devolução devolveu, do retrato lido agora
 * (`nomes.devolucoes`). Sem ele, a quantidade gravada e o produto do movimento
 * que voltou ao estoque, sem o "de 2".
 */
function oQueDevolveu(devolucoes: readonly RegistroDaAuditoria[], linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string {
  const lidos = devolucoes.flatMap(d => (d.registro_id && nomes.devolucoes?.[d.registro_id]) || [])
  if (lidos.length) {
    return emLista(lidos.map(i => `${i.quantidade.toLocaleString('pt-BR')}${i.de && i.de > i.quantidade ? ` de ${i.de.toLocaleString('pt-BR')}` : ''} ${i.produto}`))
  }
  const voltas = linhas.filter(l => l.tabela === 'stock_movements' && texto(l.depois.type) === 'SALE_RETURN')
  if (voltas.length === devolucoes.length) return emLista(voltas.map(l => doProduto(l, nomes)))
  const q = devolucoes.reduce((t, d) => t + (numero(d.depois.quantidade) ?? 0), 0)
  return q > 0 ? `${q.toLocaleString('pt-BR')} ${q === 1 ? 'produto' : 'produtos'} da venda` : 'parte da venda de produto'
}

/** As pernas da transferência (a saída de uma unidade e a entrada na outra, na mesma gravação), ou nulo. */
function pernasDaTransferencia(linhas: readonly RegistroDaAuditoria[]): { saidas: RegistroDaAuditoria[]; entradas: RegistroDaAuditoria[] } | null {
  // D9 da 31ª: o lote (a saída tira dele, a entrada cria o da outra unidade) e o
  // custo que o gatilho do lote acerta no movimento recém-criado vêm na mesma
  // gravação — não são "Editou o lote" nem "Corrigiu o custo". Pernas, só as criadas.
  const doCusto = (l: RegistroDaAuditoria) => l.tabela === 'stock_movements' && l.operacao === 'editou'
    && l.colunas.length > 0 && l.colunas.every(c => c === 'unit_cost')
  if (!linhas.every(l => l.tabela === 'product_batches' || doCusto(l) || (l.tabela === 'stock_movements' && l.operacao === 'criou'))) return null
  const pernas = linhas.filter(l => l.tabela === 'stock_movements' && l.operacao === 'criou')
  const saidas = pernas.filter(l => texto(l.depois.type) === 'TRANSFER_OUT')
  const entradas = pernas.filter(l => texto(l.depois.type) === 'TRANSFER_IN')
  if (!saidas.length || !entradas.length || saidas.length + entradas.length !== pernas.length) return null
  return { saidas, entradas }
}

/** A transferência: a saída de uma unidade e a entrada na outra, na mesma gravação. */
function fraseDaTransferencia(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const pernas = pernasDaTransferencia(linhas)
  if (!pernas) return null
  const { saidas, entradas } = pernas
  const de = saidas[0]!.branch_id ? nomes.unidades[saidas[0]!.branch_id] ?? null : null
  const para = entradas[0]!.branch_id ? nomes.unidades[entradas[0]!.branch_id] ?? null : null
  return `Transferiu ${emLista(entradas.map(l => doProduto(l, nomes)))}${de ? ` de ${de}` : ''}${para ? ` para ${para}` : ''}`
}

/** O pai de uma gravação com tabelas-filhas (o cargo das permissões, o procedimento dos insumos). */
const paiDaGravacao = (linhas: readonly RegistroDaAuditoria[]) =>
  [...linhas].reverse().find(l => linhas.some(f => PAI[f.tabela] === l.tabela)) ?? null

// ─── O fato da gravação (D6/D7 da 16ª simulação) ────────────────────────────
//
// A gravação do recebimento, da venda e da conclusão grava a comissão, os
// pontos, o contrato e as sessões junto, e "a frase do primeiro registro" lia
// "Criou a comissão" onde a pessoa RECEBEU. O fato é o registro que a pessoa
// mexeu (o agendamento, o lançamento recebido, a venda): ele dá a frase, a
// unidade e o link da linha. Nada muda no que se grava; muda o que se lê.

interface Recebimento {
  linha: RegistroDaAuditoria; tipo: string | null; valor: number; forma: string | null; categoria: string | null; vezes?: number | null
  /** A20a da 25ª: o desconto da venda (`sale_discount`) e o pago com pontos ou voucher (`loyalty_discount`). */
  desconto?: number; pontos?: number
  /** A6 da 30ª: a descrição (ou, sem ela, a categoria) da despesa, gravada ou lida agora. */
  descricao?: string | null
}

/**
 * Os lançamentos que ficaram PAGOS nesta gravação: criados já pagos, ou
 * baixados (o `paid_at` saiu do nulo). O estado é o do fim da gravação — o
 * criado e o editado juntos (o voucher grava R$ 89 e baixa R$ 39) —, e o que
 * a gravação não guardou vem de `nomes.lancamentos`, lido agora.
 */
function recebimentosDaGravacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): Recebimento[] {
  const doLancamento = linhas.filter(l => l.tabela === 'financial_transactions' && (l.operacao === 'criou' || l.operacao === 'editou'))
  const porId = new Map<string, RegistroDaAuditoria[]>()
  doLancamento.forEach((l, i) => {
    const chave = l.registro_id ?? `#${i}`
    porId.set(chave, [...(porId.get(chave) ?? []), l])
  })
  const recebidos: Recebimento[] = []
  for (const [chave, doId] of porId) {
    const emOrdem = [...doId].reverse() // a mais antiga primeiro
    const estado: Record<string, unknown> = {}
    for (const l of emOrdem) Object.assign(estado, l.depois)
    const criou = emOrdem.find(l => l.operacao === 'criou')
    const baixou = emOrdem.some(l => l.operacao === 'editou' && 'paid_at' in l.depois && l.depois.paid_at && !l.antes.paid_at)
    const pago = baixou || (!!criou && !!criou.depois.paid_at && estado.paid_at !== null)
    if (!pago) continue
    const lido = nomes.lancamentos?.[chave]
    const valor = numero(estado.amount) ?? lido?.valor ?? null
    if (valor === null) continue
    const categoria = texto(estado.category)
    if (categoria === 'Estorno') continue
    recebidos.push({
      linha: emOrdem[emOrdem.length - 1]!, tipo: texto(estado.type) ?? lido?.tipo ?? null, valor,
      forma: texto(estado.payment_method) ?? lido?.forma ?? null, categoria,
      // A38 da 22ª: as vezes do crédito ("Crédito 8x") — a auditoria não as guarda; vêm do lançamento lido.
      vezes: numero(estado.cartao_vezes) ?? (lido ? lido.vezes ?? null : undefined),
      desconto: numero(estado.sale_discount) ?? 0, pontos: numero(estado.loyalty_discount) ?? 0,
      descricao: texto(estado.description) ?? lido?.descricao ?? categoria ?? lido?.categoria ?? null,
    })
  }
  return recebidos
}

/** "(Pix)", "(Pix e Débito)": as formas dos recebimentos, sem repetir. */
const formasDe = (rs: readonly Recebimento[]) => emLista([...new Set(rs.filter(x => !!x.forma).map(x => rotuloDaForma(x.forma, x.vezes)))])

/**
 * A31 da 23ª (princípio 3): com duas formas ou mais, quanto foi em cada uma —
 * "Dinheiro R$ 50,00 e Pix R$ 100,00"; "(Dinheiro e Pix)" não dizia. Com uma
 * só, o nome dela (o total já está na frase).
 */
function formasComValor(rs: readonly Recebimento[]): string {
  const porForma = new Map<string, number>()
  for (const x of rs) {
    if (!x.forma) continue
    const rotulo = rotuloDaForma(x.forma, x.vezes)
    porForma.set(rotulo, Math.round(((porForma.get(rotulo) ?? 0) + x.valor) * 100) / 100)
  }
  if (porForma.size < 2) return formasDe(rs)
  return emLista([...porForma].map(([forma, valor]) => `${forma} ${brl(valor)}`))
}

/**
 * Como a venda foi paga, na gravação dela (A38 da 22ª simulação; princípio
 * 3): "Vendeu o pacote X (R$ 650,00)" não dizia o crediário, a entrada nem as
 * parcelas. Os lançamentos CRIADOS na gravação: os pagos (a entrada, o à
 * vista) e os em aberto (as parcelas do crediário, o a receber). A parcela vem
 * do lançamento lido (`nomes.lancamentos`): a auditoria não a guarda.
 */
function pagamentoDaVenda(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria, pagos: readonly Recebimento[], abatimentos = ''): string {
  // D2 da 78ª (AD-13): a venda com fidelidade cria o lançamento em aberto e o baixa na MESMA gravação
  // (o voucher); o baixado ali é recebido, não "ficou a receber".
  const baixados = new Set(linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'editou'
    && l.registro_id && l.depois.paid_at).map(l => l.registro_id!))
  const abertos = linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'criou'
    && (texto(l.depois.type) ?? (l.registro_id ? nomes.lancamentos?.[l.registro_id]?.tipo : null)) === 'INCOME'
    && !l.depois.paid_at && texto(l.depois.category) !== 'Estorno' && !(l.registro_id && baixados.has(l.registro_id)))
    .map(l => ({ valor: numero(l.depois.amount) ?? (l.registro_id ? nomes.lancamentos?.[l.registro_id]?.valor : null) ?? 0,
                 parcela: l.registro_id ? nomes.lancamentos?.[l.registro_id]?.parcela ?? null : null }))
    .filter(x => x.valor > 0)
  const pago = pagos.reduce((t, x) => t + x.valor, 0)
  const formas = formasDe(pagos)
  const pagoEmTexto = `${brl(pago)}${formas ? ` (${formas})` : ''}`
  // Paga à vista: diz a forma (R95, o Heitor, 10/12: "A venda diz a forma"); com duas, quanto em cada uma.
  // Com o voucher, os pontos ou o desconto abatendo, diz o recebido e o abatimento (AD-16, D2 da 78ª).
  if (!abertos.length) {
    if (abatimentos) return `, recebeu ${pagoEmTexto}${abatimentos}`
    const comValor = formasComValor(pagos)
    if (!comValor) return ''
    return new Set(pagos.filter(x => !!x.forma).map(x => rotuloDaForma(x.forma, x.vezes))).size > 1 ? `, pago em ${comValor}` : `, pago no ${comValor}`
  }
  const emAberto = brl(abertos.reduce((t, x) => t + x.valor, 0))
  const parcelas = abertos.filter(x => x.parcela != null).length
  if (parcelas > 0) {
    const asParcelas = `${parcelas} ${parcelas === 1 ? 'parcela' : 'parcelas'} (${emAberto})`
    return pagos.length ? `, no crediário: entrada de ${pagoEmTexto} e ${asParcelas}` : `, no crediário: ${asParcelas}`
  }
  return pagos.length ? `, recebeu ${pagoEmTexto} e ficou ${emAberto} a receber` : `, a receber (${emAberto})`
}

/**
 * ", com desconto de R$ 20,00 e R$ 30,00 em pontos" (A20a da 25ª; princípio 3):
 * "Recebeu R$ 180,00 (Pix)" calava o que abateu o preço. O voucher entra na
 * mesma lista ("com desconto de R$ 45,00, o Voucher R$ 30 e R$ 5,00 em pontos").
 */
function abatimentosDasEntradas(rs: readonly Recebimento[], voucher: VoucherDaGravacao | null, pontosDebitados: number): string {
  const soma = (f: (x: Recebimento) => number) => Math.round(rs.reduce((t, x) => t + f(x), 0) * 100) / 100
  const desconto = soma(x => x.desconto ?? 0)
  // `loyalty_discount` é o voucher MAIS os pontos pagos à parte (A7 da 28ª: a Eloá
  // pagou com o Voucher R$ 30 e 100 pontos, e os pontos sumiam). Com o valor do
  // voucher em reais, os pontos em reais são a diferença. Sem ele (o voucher de
  // percentual, de procedimento ou de produto, e as gravações de antes do gatilho
  // guardá-lo), os pontos debitados na gravação. D7 da 30ª (AD-16, princípio 3):
  // com voucher, os pontos só entram quando a gravação DEBITOU pontos — o de 15%
  // (`discount_value` = 15, o percentual) virava "R$ 9,00 em pontos" que ninguém usou.
  const pagoEmPontos = soma(x => x.pontos ?? 0)
  const houvePontos = voucher ? pontosDebitados > 0 : pagoEmPontos > 0 || pontosDebitados > 0
  const pontosEmReais = !houvePontos ? 0
    : voucher ? (voucher.valor === null ? 0 : Math.round((pagoEmPontos - voucher.valor) * 100) / 100)
    : pagoEmPontos
  const pontos = !houvePontos ? null
    : pontosEmReais > 0 ? `${brl(pontosEmReais)} em pontos`
    : pontosDebitados > 0 ? `${pontosDebitados.toLocaleString('pt-BR')} ${pontosDebitados === 1 ? 'ponto' : 'pontos'}`
    : null
  const partes = [
    ...(desconto > 0 ? [`desconto de ${brl(desconto)}`] : []),
    ...(voucher ? [voucher.texto] : []),
    ...(pontos ? [pontos] : []),
  ]
  return partes.length ? `, com ${emLista(partes)}` : ''
}

/** Os pontos debitados na gravação (os pagos na comanda), em número de pontos. */
function pontosDebitadosDaGravacao(linhas: readonly RegistroDaAuditoria[]): number {
  return linhas.filter(l => l.tabela === 'loyalty_transactions' && l.operacao === 'criou')
    .reduce((t, l) => { const p = numero(l.depois.points); return p !== null && p < 0 ? t - p : t }, 0)
}

/**
 * As parcelas do crediário lançadas na gravação do recebimento (A7 da 28ª;
 * princípio 3): "Recebeu R$ 100,00 (Pix)" não dizia que ficaram 3 parcelas em
 * aberto. A parcela vem do lançamento (o gatilho a guarda) ou do lido agora.
 */
function parcelasDoCrediario(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): { n: number; total: number; primeira: RegistroDaAuditoria } | null {
  const abertas = linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'criou' && !l.depois.paid_at
    && (texto(l.depois.type) ?? (l.registro_id ? nomes.lancamentos?.[l.registro_id]?.tipo : null)) === 'INCOME'
    && texto(l.depois.category) !== 'Estorno'
    && (numero(l.depois.parcela_numero) ?? (l.registro_id ? nomes.lancamentos?.[l.registro_id]?.parcela ?? null : null)) !== null)
  if (!abertas.length) return null
  const total = abertas.reduce((t, l) => t + (numero(l.depois.amount) ?? (l.registro_id ? nomes.lancamentos?.[l.registro_id]?.valor ?? 0 : 0)), 0)
  return { n: abertas.length, total: Math.round(total * 100) / 100, primeira: abertas[0]! }
}

const asParcelasDoCrediario = (p: { n: number; total: number }) =>
  `${p.n} ${p.n === 1 ? 'parcela' : 'parcelas'} no crediário (${brl(p.total)})`
const lancouAsParcelas = (p: { n: number; total: number }) => ` e lançou ${asParcelasDoCrediario(p)}`

/** " — Rita Moura": a cliente da gravação, se for uma só. */
function clienteDaGravacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria, preferida?: RegistroDaAuditoria): string {
  const id = preferida?.client_id ?? linhas.find(l => l.client_id)?.client_id
  const nome = id ? nomes.clientes[id] ?? null : null
  return nome ? ` — ${nome}` : ''
}

const ACONTECEU_NO_ATENDIMENTO: Record<string, string> = {
  IN_PROGRESS: 'Iniciou o atendimento', COMPLETED: 'Concluiu o atendimento',
}

/**
 * O voucher usado na gravação (A26 da 17ª: "Recebeu R$ 1.160,00" não dizia o
 * voucher de R$ 40), pelo nome que a auditoria guarda: "o Voucher R$ 40".
 */
interface VoucherDaGravacao {
  texto: string
  /** O desconto do voucher em reais (A7 da 28ª: o gatilho passa a guardá-lo); nulo nas gravações de antes. */
  valor: number | null
}

function voucherDaGravacao(linhas: readonly RegistroDaAuditoria[]): VoucherDaGravacao | null {
  const usado = linhas.find(l => l.tabela === 'loyalty_vouchers' && l.operacao === 'editou'
    && (l.colunas.includes('used_at') || texto(l.depois.status) === 'USADO'))
  const nome = usado ? texto(usado.depois.name) ?? texto(usado.antes.name) : null
  if (!usado || !nome) return null
  // D7 da 30ª: o `discount_value` só é REAIS no voucher de valor fixo (no de
  // percentual é o percentual). O tipo vai no rótulo desde a migration
  // `20261206500001`; sem ele (as gravações de antes), o valor fica como estava,
  // e os pontos só entram com o débito de pontos na gravação.
  const tipo = texto(usado.depois.type) ?? texto(usado.antes.type)
  return {
    texto: /^voucher\b/i.test(nome) ? `o ${nome}` : `o voucher ${nome}`,
    valor: tipo && tipo !== 'DESCONTO_VALOR' ? null : numero(usado.depois.discount_value) ?? numero(usado.antes.discount_value),
  }
}

/** O fato da gravação e o registro dele (a frase, a unidade e o link da linha); nulo quando não há um. */
function fatoDaGravacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): { frase: string; principal: RegistroDaAuditoria } | null {
  const criada = (tabela: string) => [...linhas].reverse().find(l => l.tabela === tabela && l.operacao === 'criou') ?? null
  // D12 da 32ª (AD-15, AD-23): abrir a unidade grava, junto, o "Atende" de quem
  // atende em todas (o membro, sem unidade) — a frase caía no membro ("Editou o
  // membro… (atende em)") e a linha ficava "Da rede". O fato é a unidade criada.
  const unidadeCriada = criada('branches')
  if (unidadeCriada) {
    const nome = nomeDoRegistro(unidadeCriada, nomes)
    const atende = linhas.filter(l => l.tabela === 'users' && l.operacao === 'editou' && l.colunas.includes('atende_em'))
    const quem = [...new Set(atende.map(l => nomeDoRegistro(l, nomes)).filter((x): x is string => !!x))]
    const resto = linhas.filter(l => l !== unidadeCriada && !atende.includes(l))
    const partes = [
      ...(resto.length ? [resumoDasTabelas(resto)] : []),
      ...(quem.length ? [`${emLista(quem)} ${quem.length === 1 ? 'passou' : 'passaram'} a atender nela`] : []),
    ]
    return { frase: `Criou a unidade${nome ? ` ${nome}` : ''}${partes.length ? ` (${partes.join('; ')})` : ''}`, principal: unidadeCriada }
  }
  const recebidos = recebimentosDaGravacao(linhas, nomes)
  const entradas = recebidos.filter(x => x.tipo === 'INCOME')
  const totalRecebido = entradas.reduce((t, x) => t + x.valor, 0)
  const voucher = voucherDaGravacao(linhas)
  const formasDaEntrada = formasComValor(entradas)
  const abatimentos = abatimentosDasEntradas(entradas, voucher, pontosDebitadosDaGravacao(linhas))
  // A7 da 28ª: o crediário da comanda (a entrada recebida e as parcelas lançadas na mesma gravação).
  // D7 da 36ª (AD-16): sem entrada, as parcelas também são o fato ("Criou 3 lançamentos" não dizia).
  const crediario = parcelasDoCrediario(linhas, nomes)
  const eRecebeu = entradas.length
    ? ` e recebeu ${crediario ? 'a entrada de ' : ''}${brl(totalRecebido)}${formasDaEntrada ? ` (${formasDaEntrada})` : ''}${abatimentos}${crediario ? lancouAsParcelas(crediario) : ''}`
    : crediario ? lancouAsParcelas(crediario) : ''

  // A venda: o pacote, o pré-pago, o crédito.
  const pacote = criada('client_packages')
  if (pacote) {
    const pk = texto(pacote.depois.package_id)
    const nome = pk ? nomes.pacotes?.[pk] : null
    const preco = numero(pacote.depois.price)
    // A20b da 25ª: o pacote de antes do sistema é registrado, não vendido (não entrou dinheiro).
    // D10 da 37ª (AD-13, PA-24): o gatilho não guarda o `de_fora` — ele se lê agora
    // (`nomes.pacotesDeFora`), e o nome não repete o "(pacote de antes)" do modelo criado junto.
    const deFora = pacote.depois.de_fora === true || (!!pacote.registro_id && nomes.pacotesDeFora?.[pacote.registro_id] === true)
    if (deFora) {
      const semSufixo = nome ? nome.replace(/\s*\(pacote de antes\)\s*$/i, '') : null
      return { principal: pacote, frase: `Registrou ${semSufixo ? `o pacote de antes ${semSufixo}` : 'um pacote de antes do sistema'}${clienteDaGravacao(linhas, nomes, pacote)}` }
    }
    return {
      principal: pacote,
      frase: `Vendeu ${nome ? `o ${nomeDePacote(nome, 'pacote')}` : 'um pacote'}${preco !== null ? ` (${brl(preco)})` : ''}${pagamentoDaVenda(linhas, nomes, entradas, abatimentos)}${clienteDaGravacao(linhas, nomes, pacote)}`,
    }
  }
  const prePago = criada('procedure_sales')
  if (prePago) {
    const q = numero(prePago.depois.quantity)
    const preco = numero(prePago.depois.price)
    const sessoes = q !== null ? ` de ${q.toLocaleString('pt-BR')} ${q === 1 ? 'sessão' : 'sessões'}` : ''
    return {
      principal: prePago,
      frase: `Vendeu o pré-pago${sessoes}${preco !== null ? ` (${brl(preco)})` : ''}${pagamentoDaVenda(linhas, nomes, entradas, abatimentos)}${clienteDaGravacao(linhas, nomes, prePago)}`,
    }
  }
  const credito = criada('creditos_vendidos')
  if (credito) {
    const valor = numero(credito.depois.valor)
    return {
      principal: credito,
      frase: `Vendeu crédito interno${valor !== null ? ` (${brl(valor)})` : ''}${pagamentoDaVenda(linhas, nomes, entradas, abatimentos)}${clienteDaGravacao(linhas, nomes, credito)}`,
    }
  }

  // O atendimento: iniciou, concluiu (e, na mesma gravação, recebeu).
  const atendimento = [...linhas].reverse().find(l => l.tabela === 'appointments' && l.operacao === 'editou'
    && ACONTECEU_NO_ATENDIMENTO[texto(l.depois.status) ?? ''] && l.antes.status !== l.depois.status)
  if (atendimento) {
    return {
      principal: atendimento,
      frase: `${ACONTECEU_NO_ATENDIMENTO[texto(atendimento.depois.status)!]}${eRecebeu}${clienteDaGravacao(linhas, nomes, atendimento)}`,
    }
  }

  // A venda de produto avulsa (fora da comanda do atendimento): o produto e o que entrou.
  const vendaDeProduto = criada('product_sales')
  const saidas = linhas.filter(l => l.tabela === 'stock_movements' && l.operacao === 'criou' && texto(l.depois.type) === 'SALE')
  const produtos = saidas.length ? emLista(saidas.map(l => doProduto(l, nomes))) : null
  const soProduto = entradas.every(x => x.categoria === 'Venda de produto')
  if (vendaDeProduto && !linhas.some(l => l.tabela === 'comanda_itens') && soProduto) {
    return {
      principal: vendaDeProduto,
      // A venda a receber diz o valor (o Heitor, 17/12, fora da lista: saía "Vendeu 1 X — Cliente").
      frase: `Vendeu ${produtos ?? 'produto'}${eRecebeu || pagamentoDaVenda(linhas, nomes, [])}${clienteDaGravacao(linhas, nomes, vendaDeProduto)}`,
    }
  }

  // O recebimento: a comanda, a parcela, a baixa do lançamento.
  if (entradas.length) {
    const principal = entradas[0]!.linha
    const lido = principal.registro_id ? nomes.lancamentos?.[principal.registro_id] : null
    // A31 da 23ª: a parcela recebida em duas formas vira um lançamento por forma, com a mesma parcela.
    const mesmaParcela = !!lido?.parcela && entradas.every(x => {
      const dele = x.linha.registro_id ? nomes.lancamentos?.[x.linha.registro_id] : null
      return dele?.parcela === lido.parcela && (dele?.de ?? null) === (lido.de ?? null)
    })
    if (lido?.parcela && mesmaParcela) {
      const forma = formasComValor(entradas)
      const separador = entradas.length > 1 && forma.includes(' e ') ? ': ' : ', '
      return {
        principal,
        frase: `Recebeu a parcela ${lido.parcela}${lido.de ? `/${lido.de}` : ''} (${brl(totalRecebido)}${forma ? `${separador}${forma}` : ''})${clienteDaGravacao(linhas, nomes, principal)}`,
      }
    }
    const forma = formasComValor(entradas)
    return {
      principal,
      frase: `Recebeu ${crediario ? 'a entrada de ' : ''}${brl(totalRecebido)}${forma ? ` (${forma})` : ''}${abatimentos}${produtos ? `, com ${produtos}` : ''}${crediario ? lancouAsParcelas(crediario) : ''}${clienteDaGravacao(linhas, nomes, principal)}`,
    }
  }
  // D7 da 36ª (AD-16): o crediário sem entrada — só as parcelas em aberto, nenhum recebimento.
  if (crediario) {
    return { principal: crediario.primeira, frase: `Lançou ${asParcelasDoCrediario(crediario)}${clienteDaGravacao(linhas, nomes, crediario.primeira)}` }
  }
  const saidasPagas = recebidos.filter(x => x.tipo === 'EXPENSE')
  if (saidasPagas.length) {
    const forma = formasDe(saidasPagas)
    // A26 da 17ª: "Pagou R$ 497,00 (Pix)" não dizia que era a comissão, nem de quem.
    const pagamento = criada('commission_payouts')
    if (pagamento) {
      const quem = pagamento.registro_id ? nomes.pagamentosDeComissao?.[pagamento.registro_id] : null
      const total = brl(saidasPagas.reduce((t, x) => t + x.valor, 0))
      return { principal: saidasPagas[0]!.linha, frase: `Pagou a comissão${quem ? ` de ${quem}` : ''} (${total}${forma ? `, ${forma}` : ''})` }
    }
    // A6 da 30ª (princípio 3): a despesa paga diz qual — pela descrição que a
    // pessoa escreveu (lida agora: a baixa não a grava), ou a categoria.
    const total = brl(saidasPagas.reduce((t, x) => t + x.valor, 0))
    const qual = saidasPagas.length === 1 ? saidasPagas[0]!.descricao : null
    if (qual) return { principal: saidasPagas[0]!.linha, frase: `Pagou a despesa ${qual} (${total}${forma ? `, ${forma}` : ''})` }
    return {
      principal: saidasPagas[0]!.linha,
      frase: `Pagou ${total}${forma ? ` (${forma})` : ''}`,
    }
  }
  return null
}

/** "Criou a despesa X, em Categoria, em 3 parcelas (R$ 900,00)": as parcelas de uma despesa criadas juntas; nulo se não for isso. */
function fraseDaDespesaEmParcelas(linhas: readonly RegistroDaAuditoria[]): string | null {
  if (linhas.length < 2 || !linhas.every(l => l.tabela === 'financial_transactions' && l.operacao === 'criou'
    && texto(l.depois.type) === 'EXPENSE' && numero(l.depois.parcela_numero) !== null)) return null
  const semParcela = (d: string | null) => d?.replace(/\s*—\s*parcela \d+\/\d+\s*$/i, '').trim() || null
  const descricoes = [...new Set(linhas.map(l => semParcela(texto(l.depois.description))))]
  const categorias = [...new Set(linhas.map(l => texto(l.depois.category)))]
  if (descricoes.length !== 1 || categorias.length !== 1) return null
  const [descricao] = descricoes
  const [categoria] = categorias
  const total = Math.round(linhas.reduce((t, l) => t + (numero(l.depois.amount) ?? 0), 0) * 100) / 100
  const nome = descricao ? ` ${descricao}${categoria ? `, em ${categoria}` : ''}` : categoria ? ` ${categoria}` : ''
  return `Criou a despesa${nome}, em ${linhas.length} parcelas (${brl(total)})`
}

/**
 * A8 da 55ª (AD-20, R25; princípio 3; decisão do Claude, 01/12): a despesa
 * recorrente é UMA despesa, pela descrição, como a parcelada ("Criou 12
 * lançamentos" não dizia o nome). Cada vencimento leva "descrição (n/N)" e o
 * valor inteiro (`createTransactionAdvanced`).
 */
function fraseDaDespesaRecorrente(linhas: readonly RegistroDaAuditoria[]): string | null {
  if (linhas.length < 2) return null
  const vezes = linhas.map(l => {
    if (l.tabela !== 'financial_transactions' || l.operacao !== 'criou' || texto(l.depois.type) !== 'EXPENSE'
      || numero(l.depois.parcela_numero) !== null) return null
    const m = /^(.*\S)\s*\((\d+)\/(\d+)\)$/.exec(texto(l.depois.description) ?? '')
    return m ? { descricao: m[1]!, n: Number(m[2]), total: Number(m[3]), categoria: texto(l.depois.category), valor: numero(l.depois.amount) } : null
  })
  if (vezes.some(v => v === null)) return null
  const vs = vezes as { descricao: string; n: number; total: number; categoria: string | null; valor: number | null }[]
  const um = <T,>(f: (v: typeof vs[number]) => T) => new Set(vs.map(f)).size === 1
  if (!um(v => v.descricao) || !um(v => v.categoria) || !um(v => v.valor) || !um(v => v.total)) return null
  if (vs[0]!.total !== vs.length || new Set(vs.map(v => v.n)).size !== vs.length) return null
  const { descricao, categoria, valor } = vs[0]!
  return `Criou a despesa recorrente ${descricao}${categoria ? `, em ${categoria}` : ''}, em ${vs.length} vencimentos${valor !== null ? ` (${brl(valor)} cada)` : ''}`
}

/** O registro cancelado de uma venda: o plano, o pacote da cliente ou a sessão do pré-pago. */
function vendaCancelada(linhas: readonly RegistroDaAuditoria[]): RegistroDaAuditoria | undefined {
  return linhas.find(l => l.tabela === 'treatment_plans' && l.operacao === 'editou' && l.colunas.includes('cancelado_em'))
    ?? linhas.find(l => l.tabela === 'client_packages' && l.operacao === 'editou' && l.colunas.includes('cancelado_em') && l.colunas.includes('cancelamento'))
    ?? linhas.find(l => l.tabela === 'procedure_sale_units' && l.operacao === 'editou' && l.colunas.includes('cancelled_at')
      && SESSAO_PRE_PAGA_CANCELADA.has(texto(l.depois.status) ?? ''))
}

/**
 * A4 da 61ª (AD-13, AD-04): a sessão do pré-pago grava `CANCELADA` (`procedimento_cancelar_unidade_devolvendo`); a
 * frase esperava `CANCELLED`, e o cancelamento saía "Estornou um pagamento" e "Editou a sessão pré-paga (…)".
 * O `CANCELLED` fica pelo teste da A10 da 35ª, que o usa.
 */
const SESSAO_PRE_PAGA_CANCELADA = new Set(['CANCELADA', 'CANCELLED'])

/**
 * A5 e A10 da 35ª simulação (AD-08; princípio 3; decisão do Claude, 27/11): o
 * cancelamento do plano, do pacote e da sessão do pré-pago é o fato — "Cancelou
 * o plano X (motivo: …) e devolveu R$ 860,00 em crédito interno — Cliente" (era
 * "Cancelou o agendamento … (Plano cancelado)"; a sessão do pré-pago era
 * "Estornou um pagamento"). O motivo é lido agora (a auditoria não guarda texto
 * livre); o que voltou: o estorno, ou o crédito interno; e, no estorno do
 * pagamento inteiro, o usado lançado de novo.
 */
function fraseDoCancelamentoDaVenda(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const alvo = vendaCancelada(linhas)
  if (!alvo) return null
  const id = alvo.registro_id
  let oQue: string
  if (alvo.tabela === 'treatment_plans') {
    const nome = texto(alvo.depois.name) ?? texto(alvo.antes.name)
    oQue = nome ? `o plano ${nome}` : 'um plano de tratamento'
  } else if (alvo.tabela === 'client_packages') {
    const nome = id ? nomes.pacotesDaCliente?.[id] : null
    oQue = nome ? `o ${nomeDePacote(nome, 'pacote')}` : 'um pacote'
  } else {
    oQue = (id && texto(nomes.sessoesDoPrePago?.[id])) || 'uma sessão do pré-pago'
  }
  const motivo = id ? texto(nomes.motivosDaVendaCancelada?.[id]) : null
  const soma = (ls: readonly RegistroDaAuditoria[]) => Math.round(ls.reduce((t, l) => t + (numero(l.depois.amount) ?? 0), 0) * 100) / 100
  const estornado = soma(linhas.filter(l => l.tabela === 'financial_transactions' && l.operacao === 'criou' && texto(l.depois.category) === 'Estorno'))
  const credito = soma(linhas.filter(l => l.tabela === 'internal_credits' && l.operacao === 'criou'))
  const devolveu = estornado ? ` e estornou ${brl(estornado)}` : credito ? ` e devolveu ${brl(credito)} em crédito interno` : ''
  // r2-ven-05 (b): o pagamento estornado inteiro, e o usado lançado de novo, pago agora.
  const relancados = estornado
    ? recebimentosDaGravacao(linhas, nomes).filter(x => x.tipo === 'INCOME' && x.linha.operacao === 'criou')
    : []
  const forma = formasDe(relancados)
  const usado = relancados.length
    ? `, e lançou o usado de novo (${brl(relancados.reduce((t, x) => t + x.valor, 0))}${forma ? `, ${forma}` : ''})`
    : ''
  return `Cancelou ${oQue}${motivo ? ` (motivo: ${motivo})` : ''}${devolveu}${usado}${clienteDaGravacao(linhas, nomes, alvo)}`
}

/**
 * D11 da 37ª simulação (AD-20; decisão do Claude, 27/11): o "Abater do pacote" da
 * comanda (`atendimento_abater_do_pacote`) usa a sessão e zera a receita e a
 * comanda junto — saía "Editou a comanda (cancelamento…)". O fato é a sessão usada,
 * na unidade do atendimento. A desistência (o agendamento muda de situação) não é isto.
 */
function sessaoAbatida(linhas: readonly RegistroDaAuditoria[]): RegistroDaAuditoria | null {
  if (linhas.some(l => l.tabela === 'appointments' && l.colunas.includes('status'))) return null
  return linhas.find(l => l.tabela === 'package_sessions' && l.operacao === 'editou' && l.colunas.includes('status')
    && texto(l.depois.status) === 'USED' && !!texto(l.depois.appointment_id)) ?? null
}

function fraseDoAbatimento(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const sessao = sessaoAbatida(linhas)
  if (!sessao) return null
  const qual = (sessao.registro_id && texto(nomes.sessoesDoPacote?.[sessao.registro_id])) || 'a sessão do pacote'
  return `Usou ${qual}${clienteDaGravacao(linhas, nomes, sessao)}`
}

/**
 * D12 da 37ª simulação (AD-19, AD-20; decisão do Claude, 27/11): a entrega do
 * brinde (`entregar_voucher_produto`) baixa o estoque e marca o voucher usado — saía
 * "Editou o lote (quantidade)". O fato é o brinde entregue, à cliente do voucher;
 * a unidade é a do movimento (onde saiu do estoque). O voucher usado num pagamento
 * (com o lançamento na gravação) não é isto.
 */
function entregaDoBrinde(linhas: readonly RegistroDaAuditoria[]): { voucher: RegistroDaAuditoria; movimento: RegistroDaAuditoria | null } | null {
  const voucher = linhas.find(l => l.tabela === 'loyalty_vouchers' && l.operacao === 'editou' && l.colunas.includes('status')
    && texto(l.depois.status) === 'USADO')
  if (!voucher) return null
  const tipo = texto(voucher.depois.type) ?? texto(voucher.antes.type)
  const movimento = linhas.find(l => l.tabela === 'stock_movements' && l.operacao === 'criou' && texto(l.depois.type) === 'MANUAL_ADJUSTMENT') ?? null
  const soOEstoque = linhas.every(l => l === voucher || ['stock_movements', 'product_batches', 'branch_product_stock'].includes(l.tabela))
  if (!soOEstoque) return null
  if (tipo !== 'PRODUTO' && !(movimento && voucher.colunas.includes('used_stock_movement_id'))) return null
  return { voucher, movimento }
}

function fraseDaEntregaDoBrinde(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const entrega = entregaDoBrinde(linhas)
  if (!entrega) return null
  const nome = texto(entrega.voucher.depois.name) ?? texto(entrega.voucher.antes.name)
  const baixa = entrega.movimento ? ` (baixou ${doProduto(entrega.movimento, nomes)} do estoque)` : ''
  return `Entregou o brinde${nome ? ` ${nome}` : ''}${baixa}${clienteDaGravacao(linhas, nomes, entrega.voucher)}`
}

/** A frase de uma gravação inteira. */
/**
 * R49 (o Heitor, 28/11: "Informa depois, nas Movimentações (a proposta)"): a
 * bandeira do cartão informada ou trocada depois do pagamento
 * (`informarBandeiraDoCartao`). O banco refaz, na mesma gravação, as parcelas da
 * operadora e a comissão; o fato é a bandeira: "Trocou a bandeira de Visa para
 * Elo no pagamento de R$ 200,00 (Crédito 3x) — Eloá". O valor e a forma se
 * leem agora (o lançamento); a bandeira, do que a gravação guardou (desde
 * 20261223200001).
 */
function fraseDaBandeiraInformada(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  const tx = linhas.find(l => l.tabela === 'financial_transactions' && l.operacao === 'editou' && l.colunas.includes('cartao_bandeira'))
  if (!tx) return null
  if (tx.colunas.some(c => ['is_paid', 'paid_at', 'amount', 'notes', 'payment_method', 'type'].includes(c))) return null
  if (!linhas.every(l => l === tx || ['recebiveis_do_cartao', 'commission_lines', 'commissions'].includes(l.tabela))) return null
  const lido = tx.registro_id ? nomes.lancamentos?.[tx.registro_id] : undefined
  const forma = lido?.forma ? rotuloDaForma(lido.forma, lido.vezes ?? null) : null
  const pagamento = lido?.valor != null ? `o pagamento de ${brl(lido.valor)}${forma ? ` (${forma})` : ''}` : 'o pagamento'
  const de = texto(tx.antes.cartao_bandeira)
  const para = texto(tx.depois.cartao_bandeira)
  const nome = (b: string) => nomeDaBandeira(b)
  const cliente = clienteDaGravacao(linhas, nomes, tx)
  if (!('cartao_bandeira' in tx.depois) && !de) return `Mudou a bandeira do cartão n${pagamento}${cliente}`
  if (para && de) return `Trocou a bandeira de ${nome(de)} para ${nome(para)} n${pagamento}${cliente}`
  if (para) return `Informou a bandeira ${nome(para)} n${pagamento}${cliente}`
  if (de) return `Tirou a bandeira ${nome(de)} d${pagamento}${cliente}`
  return `Mudou a bandeira do cartão n${pagamento}${cliente}`
}

/**
 * R50 (o Heitor, 28/11: "“Cancelar” na conta pendente, e lançar as partes"): a
 * conta a pagar pendente cancelada (`cancelarContaAPagar` marca o lançamento
 * não pago, sem contra-lançamento). Era "Editou o lançamento (motivo do estorno
 * e observações)". A descrição, o valor e o motivo se leem agora: a auditoria
 * não guarda texto livre.
 */
function fraseDaContaAPagarCancelada(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  if (linhas.length !== 1) return null
  const l = linhas[0]!
  if (l.tabela !== 'financial_transactions' || l.operacao !== 'editou') return null
  if (!l.colunas.includes('notes') || !l.colunas.includes('estorno_motivo')
    || l.colunas.some(c => ['is_paid', 'paid_at', 'amount'].includes(c))) return null
  const lido = l.registro_id ? nomes.lancamentos?.[l.registro_id] : undefined
  if (lido?.tipo !== 'EXPENSE') return null
  const qual = lido.descricao ?? lido.categoria ?? null
  const motivo = texto(lido.motivoDoEstorno ?? null)
  return `Cancelou a conta a pagar${qual ? ` ${qual}` : ''}${lido.valor != null ? ` (${brl(lido.valor)})` : ''}${motivo ? ` (motivo: ${motivo})` : ''}${clienteDaGravacao(linhas, nomes, l)}`
}

/**
 * D8 da 49ª simulação (plataforma:AD-13, AD-08; documentos:DQ-01): trocar o
 * contrato ativo (`documento_contrato_de_plano_ativar`) desliga o atual e liga o
 * escolhido na mesma gravação — "Editou 2 modelos de documento" não dizia
 * quais nem o quê. O nome é o que o gatilho guardou (`name`).
 */
function fraseDaTrocaDoContratoAtivo(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string | null {
  if (linhas.length !== 2 || !linhas.every(l => l.tabela === 'document_templates' && l.operacao === 'editou'
    && l.colunas.includes('is_active') && typeof l.depois.is_active === 'boolean' && l.antes.is_active !== l.depois.is_active)) return null
  const entrou = linhas.find(l => l.depois.is_active === true)
  const saiu = linhas.find(l => l.depois.is_active === false)
  if (!entrou || !saiu) return null
  const nome = (l: RegistroDaAuditoria) => nomeDoRegistro(l, nomes) ?? 'o modelo'
  return `Trocou o contrato ativo de ${nome(saiu)} para ${nome(entrou)}`
}

export function fraseDoGrupo(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): string {
  // As fichas de uma importação, numa linha só (o Heitor, 17/12, fora da lista).
  const daImportacao = fraseDaImportacaoAgrupada(linhas, nomes)
  if (daImportacao) return daImportacao
  // D5 da 68ª: a exclusão da conta revoga junto a autorização do suporte; o fato é a exclusão.
  if (linhas.some(ehExclusaoDaConta) && linhas.every(l => ['users', 'clients', 'support_grants'].includes(l.tabela))) {
    return 'Excluiu a própria conta'
  }
  // D6 da 68ª: as sessões do plano regravadas sem o plano dizem o saldo.
  const sessoesRegravadas = fraseDasSessoesRegravadas(linhas, nomes)
  if (sessoesRegravadas) return sessoesRegravadas
  // R49 e R50 (o Heitor, 28/11): a bandeira informada depois e a conta a pagar cancelada.
  const daBandeira = fraseDaBandeiraInformada(linhas, nomes)
  if (daBandeira) return daBandeira
  const contaCancelada = fraseDaContaAPagarCancelada(linhas, nomes)
  if (contaCancelada) return contaCancelada
  // A baixa sozinha de um lançamento (D7 da 16ª): "Recebeu a parcela 1/4 (R$ 200,00, Pix)".
  // D10 (AD-13/AD-16; decisão do Claude, 25/11): também a receita CRIADA já paga, sozinha
  // na gravação (o recebimento de quem atende sem comissão) — era "Criou a receita".
  if (linhas.length === 1) {
    const so = linhas[0]!
    const recebidaAoCriar = so.operacao === 'criou' && texto(so.depois.type) === 'INCOME' && !!so.depois.paid_at
      && texto(so.depois.category) !== 'Estorno'
    // D7 da 36ª: a parcela única do crediário sem entrada, sozinha na gravação.
    const crediarioAoCriar = so.tabela === 'financial_transactions' && !!parcelasDoCrediario(linhas, nomes)
    // D8 da 40ª (AD-13): o início sozinho (a avaliação de R$ 0, sem comanda) e a conclusão sozinha.
    const doAtendimento = so.tabela === 'appointments' && so.operacao === 'editou'
    const baixa = (so.tabela === 'financial_transactions' && (so.operacao === 'editou' || recebidaAoCriar || crediarioAoCriar)) || doAtendimento
      ? fatoDaGravacao(linhas, nomes) : null
    // D12 da 37ª: o brinde sem produto grava só o voucher.
    return baixa?.frase ?? fraseDaEntregaDoBrinde(linhas, nomes) ?? fraseDaAuditoria(so, nomes)
  }

  // A4 da 30ª (tags:TG-08): juntar a tag a outra troca a tag nas fichas, nos
  // contatos e nas conversas que a tinham, na mesma gravação; o fato é a junção.
  const juntada = linhas.find(l => l.tabela === 'tags' && l.operacao === 'apagou')
  if (juntada && linhas.every(l => l === juntada || (l.operacao === 'editou' && ['clients', 'contacts', 'conversations'].includes(l.tabela)))) {
    const conta = (t: string, um: string, varios: string) => {
      const n = linhas.filter(l => l.tabela === t).length
      return n ? [`${n} ${n === 1 ? um : varios}`] : []
    }
    const onde = emLista([...conta('clients', 'ficha', 'fichas'), ...conta('contacts', 'contato', 'contatos'), ...conta('conversations', 'conversa', 'conversas')])
    return `${fraseDaAuditoria(juntada, nomes)}${onde ? ` (${onde})` : ''}`
  }

  // A semente da rede nova: uma gravação de dezenas de registros.
  const rede = linhas.find(l => l.tabela === 'tenants' && l.operacao === 'criou')
  if (rede) {
    const nome = texto(rede.depois.name)
    return `Montou a rede nova${nome ? ` ${nome}` : ''} (${linhas.length} registros: ${resumoDasTabelas(linhas.filter(l => l !== rede))})`
  }

  // D10 (AD-13, AD-20): a assinatura grava o documento, a prova e o link juntos (e o
  // PDF logo depois, `comAsRepeticoesJuntas`); o fato é a assinatura.
  const assinados = linhas.filter(ehAssinatura)
  if (assinados.length) return fraseDaAssinatura(assinados, nomes)
  // D8 (AD-12): o mesmo documento gerado de novo logo depois é uma geração só.
  if (soGeracaoDeDocumento(linhas) && new Set(linhas.map(l => l.registro_id)).size === 1) {
    return fraseDaAuditoria(linhas[linhas.length - 1]!, nomes)
  }

  // A8 da 44ª (AD-12, AD-13): o pedido de LGPD (criado ou decidido) com a preparação do pacote é o pedido.
  const pedidoDaLgpd = linhas[0]!.registro_id
  if (linhas.every(l => l.tabela === 'lgpd_requests' && l.registro_id === pedidoDaLgpd)) {
    const fato = [...linhas].reverse().find(l => !ehPreparoDoPacoteDaLgpd(l))
    if (fato) return fraseDaAuditoria(fato, nomes)
  }
  // A34 da 20ª: o cancelamento do pacote fecha as sessões e o contrato junto; o fato é o pacote.
  // A5 e A10 da 35ª: o do plano (cancela os agendamentos, devolve em crédito) e o da sessão do pré-pago também.
  const cancelamento = fraseDoCancelamentoDaVenda(linhas, nomes)
  if (cancelamento) return cancelamento
  // A21 da 34ª: ligar o agendamento à sessão do pacote fecha o termo do agendamento
  // (`documentos_da_sessao_de_pacote`: os documentos são os do pacote). O fato é a sessão
  // agendada; o documento fechado fica no detalhe. Sem o id guardado (a gravação de antes),
  // o documento fechado junto diz que ligou: o banco só o fecha quando liga.
  const sessaoLigada = linhas.find(l => l.tabela === 'package_sessions' && l.operacao === 'editou'
    && l.colunas.includes('appointment_id') && !l.colunas.includes('status'))
  if (sessaoLigada && linhas.every(l => l.tabela === 'package_sessions' || (l.tabela === 'issued_documents' && l.operacao === 'editou'))) {
    const ligou = 'appointment_id' in sessaoLigada.depois
      ? !!texto(sessaoLigada.depois.appointment_id)
      : linhas.some(l => l.tabela === 'issued_documents' && texto(l.depois.status) === 'CANCELADO')
    if (ligou) {
      const qual = (sessaoLigada.registro_id && texto(nomes.sessoesDoPacote?.[sessaoLigada.registro_id])) || 'a sessão do pacote'
      return `Agendou ${qual}${clienteDaGravacao(linhas, nomes, sessaoLigada)}`
    }
  }
  const estorno = fraseDoEstorno(linhas, nomes)
  if (estorno) return estorno
  const vendaDeProdutoCancelada = fraseDaVendaDeProdutoCancelada(linhas, nomes)
  if (vendaDeProdutoCancelada) return vendaDeProdutoCancelada
  const brinde = fraseDaEntregaDoBrinde(linhas, nomes)
  if (brinde) return brinde
  // A35 da 20ª: a entrada e o desfazer gravam o lote e o custo do produto junto (o lote podia sair primeiro: "Editou o lote").
  const entrada = linhas.find(l => l.tabela === 'stock_movements' && l.operacao === 'criou' && texto(l.depois.type) === 'PURCHASE')
  const doEstoque = (tabelas: string[]) => linhas.every(l => tabelas.includes(l.tabela))
  // D9 da 31ª: o produto novo com estoque inicial é o cadastro, com o estoque e a unidade (era só "Deu entrada").
  const cadastrado = linhas.find(l => l.tabela === 'products' && l.operacao === 'criou')
  if (entrada && cadastrado && (numero(entrada.depois.quantity) ?? 0) > 0 && doEstoque(['stock_movements', 'product_batches', 'products'])) {
    const id = texto(entrada.depois.product_id) ?? cadastrado.registro_id
    const nome = texto(cadastrado.depois.name) ?? ((id && nomes.produtos?.[id]) || 'produto')
    const q = numero(entrada.depois.quantity) ?? 0
    const medida = id ? texto(nomes.medidasDosProdutos?.[id]) : null
    const unidade = entrada.branch_id ? nomes.unidades[entrada.branch_id] ?? null : null
    return `Cadastrou o produto ${nome} com o estoque inicial de ${medida ? quantidadeComMedida(q, medida) : q.toLocaleString('pt-BR')}${unidade ? ` em ${unidade}` : ''}`
  }
  if (entrada && doEstoque(['stock_movements', 'product_batches', 'products'])) return fraseDaAuditoria(entrada, nomes)
  // D9 da 31ª: a perda e o inventário gravam o lote junto (que vinha primeiro: "Editou o lote (quantidade)").
  const perdaOuAjuste = linhas.find(l => l.tabela === 'stock_movements' && l.operacao === 'criou'
    && ['LOSS', 'MANUAL_ADJUSTMENT'].includes(texto(l.depois.type) ?? ''))
  if (perdaOuAjuste && doEstoque(['stock_movements', 'product_batches'])) return fraseDaAuditoria(perdaOuAjuste, nomes)
  // A36 da 16ª: a resposta da ficha grava o link e o prontuário junto; o fato é a resposta.
  // Achado da 40ª (AD-13; decisão do Claude, 27/11): o início ou a conclusão que fecha a ficha pendente é o fato
  // da gravação ("Concluiu o atendimento — X"); a resposta fica no detalhe. Sem eles, a resposta é o fato (AD-22).
  const resposta = linhas.find(l => l.tabela === 'pre_atendimentos' && l.operacao === 'editou' && l.colunas.includes('respondido_em'))
  const noAtendimento = linhas.some(l => l.tabela === 'appointments' && l.operacao === 'editou'
    && ACONTECEU_NO_ATENDIMENTO[texto(l.depois.status) ?? ''] && l.antes.status !== l.depois.status)
  if (resposta && !noAtendimento) return fraseDaAuditoria(resposta, nomes)
  const transferencia = fraseDaTransferencia(linhas, nomes)
  if (transferencia) return transferencia
  const fato = fatoDaGravacao(linhas, nomes)
  if (fato) return fato.frase
  const abatimento = fraseDoAbatimento(linhas, nomes)
  if (abatimento) return abatimento
  // A34 da 19ª: o remarcar, o repasse e o cancelamento gravados com outros registros.
  const doAgendamento = linhas.map(l => (l.tabela === 'appointments' && l.operacao === 'editou' ? fraseDaAuditoria(l, nomes) : null))
    .find(f => f && /^(Remarcou|Repassou|Mudou de unidade|Cancelou|Desistiu do atendimento|Marcou a falta|Confirmou|Fez o check-in)( |$)/.test(f))
  if (doAgendamento) return doAgendamento
  // A36 da 20ª: o agendamento criado com outros registros (o link da ficha, a oportunidade) é o fato.
  const agendou = [...linhas].reverse().find(l => l.tabela === 'appointments' && l.operacao === 'criou')
  if (agendou) return fraseDaAuditoria(agendou, nomes)

  // A27 da 17ª: o contato e a oportunidade criados juntos (o "+ Oportunidade", a importação), pelo nome lido agora.
  const oportunidade = linhas.find(l => l.tabela === 'leads' && l.operacao === 'criou')
  if (oportunidade) {
    const contato = linhas.find(l => l.tabela === 'contacts' && l.operacao === 'criou')
    const nome = nomeDoRegistro(oportunidade, nomes) ?? (contato ? nomeDoRegistro(contato, nomes) : null)
    return `Criou ${contato ? 'o contato e ' : ''}a oportunidade${nome ? ` ${nome}` : ''}`
  }

  // A15 da 39ª: tirar (ou marcar) várias pessoas de "Quem realiza" de uma vez.
  const quemRealiza = fraseDeQuemRealiza(linhas, nomes)
  if (quemRealiza) return quemRealiza
  // A6 da 62ª: várias salas marcadas (ou tiradas) do procedimento de uma vez.
  const salasDoProcedimento = fraseDasSalasDoProcedimento(linhas, nomes)
  if (salasDoProcedimento) return salasDoProcedimento
  // A5 da 63ª: vários insumos postos (ou tirados) do procedimento de uma vez.
  const insumosDoProcedimento = fraseDosInsumosDoProcedimento(linhas, nomes)
  if (insumosDoProcedimento) return insumosDoProcedimento

  // O pai e as filhas: "Criou o cargo X (19 permissões)".
  const pai = paiDaGravacao(linhas)
  if (pai) {
    // A4 da 67ª: o que o pai tem depois da gravação, cada registro uma vez. Salvar o plano
    // apaga e regrava as sessões; contar as linhas dava "6 sessões" para o plano de 3.
    const ficam = new Map<string, Set<string>>()
    const saem = new Map<string, Set<string>>()
    for (const f of linhas) {
      if (PAI[f.tabela] !== pai.tabela) continue
      const conta = f.operacao === 'apagou' ? saem : ficam
      if (!conta.has(f.tabela)) conta.set(f.tabela, new Set())
      conta.get(f.tabela)!.add(f.registro_id ?? `linha:${f.id}`)
    }
    const nomeDaFilha = (t: string, n: number) => (n === 1 ? FILHA[t] ?? FILHAS[t] ?? 'registro' : FILHAS[t] ?? PLURAL_DA_AUDITORIA[t] ?? 'registros')
    const tabelasFilhas = [...new Set(linhas.filter(f => PAI[f.tabela] === pai.tabela).map(f => f.tabela))]
    const doPai = tabelasFilhas.map(t => {
      const n = ficam.get(t)?.size ?? 0
      if (n > 0) return `${n} ${nomeDaFilha(t, n)}`
      const m = saem.get(t)?.size ?? 0
      return `apagou ${m} ${nomeDaFilha(t, m)}`
    }).join(', ')
    const base = fraseDaAuditoria(pai, nomes)
    return base.endsWith(')') ? `${base.slice(0, -1)}; ${doPai})` : `${base} (${doPai})`
  }

  // A7 da 21ª: o "Salvar acessos" grava as permissões e as abas de relatório, sem o cargo na gravação.
  // R39 (o Heitor, 27/11: "'Mudou os acessos do cargo X (N permissões)' (a proposta)"): só as
  // permissões, sem as abas, também é "Mudou os acessos" — a matriz salva, não "Criou 19 permissões".
  const doCargo = (l: RegistroDaAuditoria) => l.tabela === 'role_permissions' || l.tabela === 'role_report_tabs'
  // A5 da 73ª: a aba de relatório APAGADA não guarda o cargo (nem se acha depois); o cargo da
  // gravação é o das linhas que se leem (o "Salvar acessos" grava um cargo só).
  const cargosDaGravacao = [...new Set(linhas.map(l => (l.registro_id && nomes.cargos?.[l.registro_id]) || null).filter(Boolean))]
  const umCargo = cargosDaGravacao.length === 1 ? cargosDaGravacao[0] ?? null : null
  if (linhas.every(doCargo)) {
    const conta = (t: string, um: string, varios: string) => { const n = linhas.filter(l => l.tabela === t).length; return n ? `${n} ${n === 1 ? um : varios}` : null }
    const partes = [conta('role_report_tabs', 'aba de relatório', 'abas de relatório'), conta('role_permissions', 'permissão', 'permissões')].filter(Boolean)
    return `Mudou os acessos ${umCargo ? `do cargo ${umCargo}` : 'dos cargos'} (${partes.join(' e ')})`
  }

  // Muitas linhas da mesma tabela: "Criou 3 insumos e apagou 3 insumos do procedimento" (R40).
  const tabela = linhas[0]!.tabela
  // A7 da 28ª (princípio 3): a despesa lançada em parcelas é UMA despesa, pela descrição ("Criou 3 lançamentos" não dizia).
  const despesaEmParcelas = fraseDaDespesaEmParcelas(linhas) ?? fraseDaDespesaRecorrente(linhas)
  if (despesaEmParcelas) return despesaEmParcelas
  // A9 da 31ª: salvar a comissão do procedimento ou as regras da pessoa.
  const regrasDeComissao = fraseDasRegrasDeComissao(linhas, nomes)
  if (regrasDeComissao) return regrasDeComissao
  // A9 da 33ª: a autorização do suporte trocada ("Criou 1 e editou 1 liberações do suporte" não dizia de quem).
  const trocaDoSuporte = fraseDaTrocaDaAutorizacao(linhas, nomes)
  if (trocaDoSuporte) return trocaDoSuporte
  const contratoAtivo = fraseDaTrocaDoContratoAtivo(linhas, nomes)
  if (contratoAtivo) return contratoAtivo
  const documentosGerados = fraseDosDocumentosGerados(linhas, nomes)
  if (documentosGerados) return documentosGerados
  if (linhas.every(l => l.tabela === tabela && ORDEM_DAS_OPERACOES.includes(l.operacao))) {
    const clientes = [...new Set(linhas.map(l => l.client_id))]
    const cliente = clientes.length === 1 && clientes[0] ? nomes.clientes[clientes[0]] ?? null : null
    const coisas = contagemComAsCoisas(linhas, noSingular(tabela), PLURAL_DA_AUDITORIA[tabela] ?? `registros (${tabela})`)
    return `${coisas}${cliente ? ` — ${cliente}` : ''}`
  }

  // Tabelas diferentes, sem pai conhecido: a frase do primeiro registro gravado.
  return fraseDaAuditoria(linhas[linhas.length - 1]!, nomes)
}

/** As gravações prontas para a tela: a frase do todo e cada registro guardado nela. */
export function gruposDaAuditoria(
  registros: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria, pathname: string, slug: string | null, fuso?: string,
): GrupoDaAuditoria[] {
  return comAHora(agruparAuditoria(registros).map(gravadas => {
    const linhas = naUnidadeDoAgendamento(gravadas, nomes)
    // A34 da 21ª: no detalhe, o registro clínico sem unidade leva a da gravação (como o CSV, A37 da 20ª).
    const detalhes = comAUnidadeDaGravacao(linhas, nomes).map(l => linhaDaAuditoria(l, nomes, pathname, slug, fuso))
    if (linhas.length === 1) return { grupo: { ...detalhes[0]!, oQue: fraseDoGrupo(linhas, nomes), detalhes }, criadoEm: linhas[0]!.criado_em }
    // D6 da 16ª: a unidade e o link são os do FATO (o agendamento, a venda, o
    // recebimento), não os do primeiro registro com cliente (a sessão do pacote
    // vendido em outra unidade puxava a conclusão para lá).
    const principal = principalDaImportacao(linhas) ?? principalDaGravacao(linhas, nomes)
    return { grupo: { ...linhaDaAuditoria(principal, nomes, pathname, slug, fuso), id: linhas[0]!.id, oQue: fraseDoGrupo(linhas, nomes), detalhes }, criadoEm: principal.criado_em }
  }))
}

/**
 * A20 da 35ª (princípio 3): a página vai pela HORA que cada linha mostra, da
 * mais nova à mais antiga — a ordem do id não basta quando uma gravação junta
 * a de outra hora. A mesma hora fica na ordem em que veio (estável).
 */
function comAHora(grupos: readonly { grupo: GrupoDaAuditoria; criadoEm: string }[]): GrupoDaAuditoria[] {
  return grupos
    .map((x, i) => ({ ...x, i, t: Date.parse(x.criadoEm) }))
    .sort((a, b) => (b.t - a.t) || (a.i - b.i))
    .map(x => x.grupo)
}

/** O registro que dá a unidade e o link de uma gravação: o do fato, o pai, o da cliente, ou o primeiro gravado. */
function principalDaGravacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): RegistroDaAuditoria {
  if (linhas.length === 1) return linhas[0]!
  // D2 da 74ª (AD-23): a transferência é da unidade de onde o produto SAIU — quem transfere grava
  // a saída; a entrada na outra unidade vem junto (o filtro da origem não a trazia, e o do destino sim).
  const transferida = pernasDaTransferencia(linhas)
  if (transferida) return transferida.saidas[0]!
  // D10: a assinatura é o fato da gravação — o documento assinado dá a unidade, o link e quem assinou.
  const assinado = linhas.find(ehAssinatura)
  if (assinado) return assinado
  const estorno = linhas.some(l => l.tabela === 'financial_transactions' && l.operacao === 'criou' && texto(l.depois.category) === 'Estorno')
  const fato = linhas.some(l => l.tabela === 'tenants' && l.operacao === 'criou') || estorno ? null : fatoDaGravacao(linhas, nomes)
  // D9 da 31ª: a gravação do estoque é da unidade do movimento (o produto novo é da rede, e a linha dizia "Da rede").
  // D15 da 33ª (AD-13, AD-25): o registro clínico sem unidade (a evolução da desistência no meio) não dá a
  // unidade da gravação — a cliente fica com o registro dela que a tem (o agendamento cancelado).
  const clinicoSemUnidade = (l: RegistroDaAuditoria) => !l.branch_id && CLINICO_SEM_UNIDADE.has(l.tabela)
  // A5 e A10 da 35ª: o cancelamento da venda é o fato (a unidade e o link são os do plano, do pacote, do pré-pago).
  const cancelada = vendaCancelada(linhas)
  if (cancelada) return cancelada
  // D12 da 37ª: a entrega do brinde é da unidade do movimento, com a cliente do voucher (o link é a ficha).
  const brinde = estorno ? null : entregaDoBrinde(linhas)
  if (brinde) return brinde.movimento ? { ...brinde.movimento, client_id: brinde.movimento.client_id ?? brinde.voucher.client_id } : brinde.voucher
  // D11 da 37ª: o "Abater do pacote" é da sessão usada (na unidade do atendimento, `naUnidadeDoAgendamento`).
  const abatida = fato ? null : sessaoAbatida(linhas)
  if (abatida) return abatida
  // D12 da 35ª: a sessão do pacote agendada (com o documento fechado junto) é o fato da gravação.
  const sessaoAgendada = linhas.every(l => l.tabela === 'package_sessions' || (l.tabela === 'issued_documents' && l.operacao === 'editou'))
    ? linhas.find(l => l.tabela === 'package_sessions' && l.operacao === 'editou' && l.colunas.includes('appointment_id') && !l.colunas.includes('status'))
    : undefined
  // A20 da 35ª: a geração do documento juntada à gravação que o criou (`comAGeracaoNaVenda`) não dá a
  // hora nem o resto à linha — o registro vem da gravação que o criou (a mais antiga).
  const daGravacao = linhas.filter(l => l.criado_em === linhas[linhas.length - 1]!.criado_em)
  return sessaoAgendada ?? fato?.principal ?? paiDaGravacao(linhas) ?? daGravacao.find(l => l.client_id && !clinicoSemUnidade(l))
    ?? daGravacao.find(l => l.client_id) ?? daGravacao.find(l => l.tabela === 'stock_movements' && l.branch_id) ?? linhas[linhas.length - 1]!
}

/**
 * O filtro por unidade pela unidade da GRAVAÇÃO (A28 da 17ª simulação): a
 * linha do grupo leva a unidade do fato, e o filtro por registro trazia, na
 * Savassi, a sessão do pacote vendido lá e usado na conclusão da Pampulha.
 * Fica a gravação inteira cuja unidade é a pedida. Recebe as gravações inteiras.
 */
export function gravacoesDaUnidade(
  registros: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria, unidade: string,
): RegistroDaAuditoria[] {
  return agruparAuditoria(registros).filter(linhas => {
    // D13 da 30ª: o registro clínico sozinho leva a unidade do atendimento dele.
    const principal = principalDaGravacao(comAUnidadeDaGravacao(naUnidadeDoAgendamento(linhas, nomes), nomes), nomes)
    // A ficha é da REDE (auditoria das regras, 18/11; H16): a gravação dela não
    // tem unidade, e o filtro de unidade não a esconde.
    return principal.branch_id === unidade || ehDaFicha(principal)
  }).flat()
}

/** A linha da ficha da cliente: da rede, sem unidade (o gatilho não lê `clients.branch_id`). */
function ehDaFicha(l: RegistroDaAuditoria): boolean {
  // A da 74ª (AD-25): a entrada no sistema não tem unidade, e não aparece no filtro de nenhuma — a da cliente
  // aparecia em todas (como a ficha), e a da equipe em nenhuma.
  return l.tabela === 'clients' && !l.branch_id && l.operacao !== 'entrou'
}

/**
 * D12 da 35ª simulação (AD-08, AD-13; decisão do Claude, 27/11): a sessão do
 * pacote ligada (ou desligada) a um agendamento leva a unidade DELE — o gatilho
 * lhe dá a do pacote, que é a da venda, e o fato é o agendamento (a sessão
 * vendida em Rio Preto e agendada em Prudente é de Prudente). Sem o agendamento
 * lido, fica a do gatilho.
 */
function naUnidadeDoAgendamento(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): RegistroDaAuditoria[] {
  // D6 da 74ª (AD-22): a assinatura (`document_signatures`) não tem cliente nem unidade; leva os do
  // documento assinado na mesma gravação — a feita pelo link dizia "O sistema" no CSV, e a linha-irmã, a cliente.
  const assinado = linhas.find(ehAssinatura)
  return linhas.map(l => {
    if (assinado && l.tabela === 'document_signatures' && (!l.client_id || !l.branch_id)) {
      return { ...l, client_id: l.client_id ?? assinado.client_id, branch_id: l.branch_id ?? assinado.branch_id }
    }
    // A1 da 49ª (AD-13, AD-25): o link de assinatura gravado sem unidade nem cliente (antes da
    // migration 20261228100002) leva os do documento dele, lidos agora.
    if (l.tabela === 'document_sign_links' && l.registro_id && (!l.branch_id || !l.client_id)) {
      const doc = nomes.documentosDosLinks?.[l.registro_id]
      return doc ? { ...l, branch_id: l.branch_id ?? doc.unidade, client_id: l.client_id ?? doc.cliente } : l
    }
    // D3 da 71ª: a sessão do plano ligada a um agendamento também leva a unidade dele.
    if (!SESSOES_LIGADAS_A_AGENDAMENTO.has(l.tabela) || l.operacao !== 'editou' || !l.colunas.includes('appointment_id')) return l
    const agendamento = texto(l.depois.appointment_id) ?? texto(l.antes.appointment_id)
    const unidade = agendamento ? nomes.unidadesDosAgendamentos?.[agendamento] : undefined
    return unidade ? { ...l, branch_id: unidade } : l
  })
}

/**
 * O registro clínico que não guarda unidade (o prontuário é da cliente, não da unidade), e a
 * assinatura do documento (A4 da 72ª, AD-25 e AD-26: colhida na tela de Cassilândia, saía "Da rede",
 * no relógio de Brasília, dentro da gravação de Cassilândia): levam a unidade da gravação.
 */
const CLINICO_SEM_UNIDADE: ReadonlySet<string> = new Set([
  'medical_records', 'medical_record_entries', 'consent_terms', 'prontuario_anotacoes', 'injectable_maps', 'injectable_applications',
  'document_signatures',
])

/**
 * A37 da 20ª simulação: a evolução gravada na conclusão saía "Da rede" no CSV,
 * com a gravação na unidade do atendimento. O registro clínico sem unidade
 * leva a da gravação; o resto sem unidade (a oportunidade) segue da rede.
 */
function comAUnidadeDaGravacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): RegistroDaAuditoria[] {
  // D3 da 71ª: o pacote e o plano usados numa gravação de outra unidade levam a dela.
  linhas = noConjuntoNaUnidadeDaGravacao(linhas, nomes)
  if (!linhas.some(l => !l.branch_id && CLINICO_SEM_UNIDADE.has(l.tabela))) return [...linhas]
  // D13 da 30ª (AD-25): gravado SOZINHO (a anotação, a aplicação), o registro
  // clínico não tem outra linha que dê a unidade — vale a do atendimento dele (ou
  // a do mapa), lida agora (`nomes.unidadesDosClinicos`). Era "Da rede".
  const daGravacao = linhas.length === 1 ? null : principalDaGravacao(linhas, nomes).branch_id
  return linhas.map(l => {
    if (l.branch_id || !CLINICO_SEM_UNIDADE.has(l.tabela)) return l
    const unidade = daGravacao ?? (l.registro_id ? nomes.unidadesDosClinicos?.[l.registro_id] : undefined) ?? null
    return unidade ? { ...l, branch_id: unidade } : l
  })
}

/**
 * As linhas do CSV (A38 da 16ª): uma por registro, como a regra pede, e cada
 * uma com a frase da GRAVAÇÃO a que pertence — quem procura "Estornou" no
 * arquivo acha as linhas do estorno.
 */
export function linhasDoCsvDaAuditoria(
  registros: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria, fuso?: string,
): (LinhaDaAuditoria & { gravacao: string })[] {
  return agruparAuditoria(registros).flatMap(gravadas => {
    const linhas = naUnidadeDoAgendamento(gravadas, nomes)
    const gravacao = fraseDoGrupo(linhas, nomes)
    // A7 da 21ª: a gravação de um registro só diz no "O quê" a frase da tela, e a
    // "Gravação" fica vazia; na de vários, a linha que já é a frase dela não a repete.
    if (linhas.length === 1) return [{ ...linhaDaAuditoria(comAUnidadeDaGravacao(linhas, nomes)[0]!, nomes, '/admin/auditoria', null, fuso), oQue: gravacao, gravacao: '' }]
    return comAUnidadeDaGravacao(linhas, nomes).map(l => {
      const linha = linhaDaAuditoria(l, nomes, '/admin/auditoria', null, fuso)
      return { ...linha, gravacao: linha.oQue === gravacao ? '' : gravacao }
    })
  })
}

/** As sessões que se ligam a um agendamento: a unidade da linha é a dele (D12 da 35ª; D3 da 71ª). */
const SESSOES_LIGADAS_A_AGENDAMENTO: ReadonlySet<string> = new Set(['package_sessions', 'treatment_plan_sessions'])

/**
 * D3 da 71ª (AD-23, AD-26): o pacote e o plano levam a unidade da VENDA, e o
 * uso deles numa gravação de OUTRA unidade (a conclusão em Santana da sessão
 * do pacote vendido em Vila Rica) dizia, linha a linha, a da venda, no relógio
 * dela. A unidade é a da gravação: numa gravação de vários registros, as linhas
 * do pacote e do plano levam a do fato (`principalDaGravacao`). A gravação que
 * é do próprio pacote (a venda) fica como está. D4 da 73ª: o voucher também — o
 * trocado em Santa Rita e usado no PDV de Alto Araguaia saía em Santa Rita, no
 * relógio de Brasília, dentro da gravação de Alto Araguaia.
 */
const DO_CONJUNTO: ReadonlySet<string> = new Set(['package_sessions', 'client_packages', 'treatment_plan_sessions', 'treatment_plans', 'loyalty_vouchers'])

function noConjuntoNaUnidadeDaGravacao(linhas: readonly RegistroDaAuditoria[], nomes: NomesDaAuditoria): readonly RegistroDaAuditoria[] {
  if (linhas.length < 2 || !linhas.some(l => DO_CONJUNTO.has(l.tabela))) return linhas
  const unidade = principalDaGravacao(linhas, nomes).branch_id
  if (!unidade || !linhas.some(l => DO_CONJUNTO.has(l.tabela) && l.branch_id && l.branch_id !== unidade)) return linhas
  return linhas.map(l => DO_CONJUNTO.has(l.tabela) && l.branch_id && l.branch_id !== unidade ? { ...l, branch_id: unidade } : l)
}
