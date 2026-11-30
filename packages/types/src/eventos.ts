/**
 * Catálogo de eventos de domínio.
 *
 * É a lista de tudo que o sistema sabe dizer que aconteceu, e a fonte dos
 * gatilhos das automações. Vive aqui, e não num `check` da tabela, por dois
 * motivos: um check obrigaria migração a cada evento novo, e é o TypeScript
 * que barra nome inventado no momento da emissão — que é onde o erro
 * aconteceria.
 *
 * **Nomeado pela INTENÇÃO, não pela operação.** `agendamento.nao_compareceu`,
 * nunca `appointments.atualizado`: automação não consegue fazer nada com
 * "atualizado" sem inspecionar campos, e uma lista de 290 itens desses não cabe
 * numa tela de escolha. Decisão do Heitor em 2026-09-23.
 *
 * Convenção: `entidade.verbo_no_passado`, em pt-BR como o resto do sistema.
 *
 * ⚠️ Acrescentar um nome aqui NÃO cria o evento. `tests/eventos-catalogo.test.ts`
 * falha enquanto não houver um `emitirEvento` correspondente no código —
 * catálogo que promete evento sem emissor é a forma de drift mais cruel, porque
 * a automação é montada, salva, e simplesmente nunca dispara.
 */

export const EVENTOS = {
  // ── Agenda ────────────────────────────────────────────────────────────
  // A agenda é onde a intenção mais se distingue da operação: cancelar,
  // remarcar e não comparecer são o mesmo UPDATE para o banco e três
  // automações diferentes para a clínica.
  AGENDAMENTO_CRIADO:         'agendamento.criado',
  AGENDAMENTO_CONFIRMADO:     'agendamento.confirmado',
  AGENDAMENTO_CHECK_IN:       'agendamento.check_in',
  AGENDAMENTO_INICIADO:       'agendamento.iniciado',
  AGENDAMENTO_CONCLUIDO:      'agendamento.concluido',
  AGENDAMENTO_CANCELADO:      'agendamento.cancelado',
  AGENDAMENTO_NAO_COMPARECEU: 'agendamento.nao_compareceu',
  AGENDAMENTO_REMARCADO:      'agendamento.remarcado',

  // ── Clientes ──────────────────────────────────────────────────────────
  CLIENTE_CRIADO:          'cliente.criado',
  CLIENTE_DADOS_ALTERADOS: 'cliente.dados_alterados',
  CLIENTE_DESATIVADO:      'cliente.desativado',
  CLIENTE_REATIVADO:       'cliente.reativado',

  // ── CRM ───────────────────────────────────────────────────────────────
  // `ganho` e `perdido` são eventos próprios, e não `etapa_mudou` com um
  // campo: são os dois momentos em que a automação mais tem o que fazer
  // (agradecer, pedir avaliação, recuperar), e obrigar o motor a ler o
  // `outcome` da etapa para descobrir isso seria devolver a ele o trabalho
  // que este catálogo existe para poupar.
  LEAD_CRIADO:      'lead.criado',
  LEAD_ETAPA_MUDOU: 'lead.etapa_mudou',
  LEAD_GANHO:       'lead.ganho',
  LEAD_PERDIDO:     'lead.perdido',
  // A cliente ligada a uma oportunidade ABERTA comprou (pacote, pré-pago ou
  // plano aceito) depois de a oportunidade nascer. Sai de GATILHO no banco
  // (origem 'banco', sem ator), como `pagamento.*`: a compra nasce em vários
  // lugares. É o gatilho do modelo "Marque o ganho" (auditoria das regras,
  // 2026-11-18: o aviso saiu do cron e foi para as Automações — r2-cfg-04).
  LEAD_CLIENTE_COMPROU: 'lead.cliente_comprou',

  // ── Inbox ─────────────────────────────────────────────────────────────
  // Metade destes nasce no WEBHOOK, não numa ação — é o motivo de o emissor
  // aceitar `origem` e ator 'sistema'.
  CONVERSA_INICIADA:          'conversa.iniciada',
  CONVERSA_MENSAGEM_RECEBIDA: 'conversa.mensagem_recebida',
  CONVERSA_MENSAGEM_ENVIADA:  'conversa.mensagem_enviada',
  CONVERSA_VEIO_DE_ANUNCIO:   'conversa.veio_de_anuncio',

  // ── Dinheiro ──────────────────────────────────────────────────────────
  // ⚠️ `pagamento.*` são os ÚNICOS eventos que saem de gatilho no banco, e
  // por isso chegam com `origem: 'banco'` e SEM ator. A razão está na
  // migração `20260923000002`: um pagamento vira real em seis lugares do
  // código, e para dinheiro completude vale mais que saber quem digitou.
  PAGAMENTO_RECEBIDO:  'pagamento.recebido',
  PAGAMENTO_ESTORNADO: 'pagamento.estornado',

  PLANO_CRIADO:   'plano.criado',
  PLANO_PROPOSTO: 'plano.proposto',
  PLANO_ACEITO:   'plano.aceito',

  PACOTE_SESSAO_USADA: 'pacote.sessao_usada',
  COMISSAO_GERADA:     'comissao.gerada',
  // Os dois saem do BANCO, como pagamento.* (origem 'banco', sem ator): a
  // liberação nasce no gatilho do pagamento (plano, avulso no modo "quando
  // paga") e o pagamento ao profissional, em comissao_fechar.
  COMISSAO_LIBERADA:   'comissao.liberada',
  COMISSAO_PAGA:       'comissao.paga',

  // ── Fidelidade ────────────────────────────────────────────────────────
  // Sai do GATILHO do pagamento, como `pagamento.*` (origem 'banco', sem ator):
  // o ponto nasce onde o pagamento nasce, em qualquer um dos lugares.
  FIDELIDADE_PONTOS_GANHOS: 'fidelidade.pontos_ganhos',
  // A troca de pontos por uma recompensa — sai do app (lib/events/fidelidade.ts).
  FIDELIDADE_VOUCHER_EMITIDO: 'fidelidade.voucher_emitido',

  // ── Clínico ───────────────────────────────────────────────────────────
  PRONTUARIO_ENTRADA_CRIADA: 'prontuario.entrada_criada',
  ANAMNESE_RESPONDIDA:       'anamnese.respondida',
  TERMO_ASSINADO:            'termo.assinado',
  // Um termo ou contrato ficou pendente para o cliente assinar. Sai de
  // GATILHO no banco (o agendamento nasce em cinco lugares do código), como
  // pagamento.* — origem 'banco', sem ator.
  TERMO_EMITIDO:             'termo.emitido',
  INJETAVEL_APLICADO:        'injetavel.aplicado',
  // A foto vive DENTRO da resposta da ficha, não numa galeria à parte: o fato
  // é o upload, que acontece antes de salvar e pode acabar descartado. Serve
  // para "a foto do antes chegou", não como inventário do que existe.
  FOTO_ENVIADA:              'foto.enviada',

  // ── Estoque ───────────────────────────────────────────────────────────
  // ⚠️ Como `pagamento.*`, estes saem de GATILHO no banco (`origem: 'banco'`,
  // sem ator): cinco caminhos do código gravam movimentação.
  //
  // `abaixo_do_minimo` dispara na TRAVESSIA do mínimo, não enquanto o saldo
  // está baixo — senão cada consumo de um produto já em falta repetiria o
  // alerta, e a automação mandaria a mesma mensagem cinco vezes no dia.
  ESTOQUE_MOVIMENTADO:      'estoque.movimentado',
  ESTOQUE_ABAIXO_DO_MINIMO: 'estoque.abaixo_do_minimo',

  // ── Cadastro e configuração ───────────────────────────────────────────
  // Os de menor volume do catálogo, e os que mais interessam a quem AUDITA:
  // quem mexeu no preço, quem deu acesso a quê, quem desligou a integração.
  PROCEDIMENTO_CRIADO:         'procedimento.criado',
  PROCEDIMENTO_PRECO_ALTERADO: 'procedimento.preco_alterado',

  MEMBRO_CRIADO:     'membro.criado',
  MEMBRO_DESATIVADO: 'membro.desativado',
  MEMBRO_REATIVADO:  'membro.reativado',

  CARGO_PERMISSOES_ALTERADAS: 'cargo.permissoes_alteradas',

  INTEGRACAO_CONECTADA:    'integracao.conectada',
  INTEGRACAO_DESCONECTADA: 'integracao.desconectada',
} as const

export type NomeDeEvento = typeof EVENTOS[keyof typeof EVENTOS]

/** Entidade a que o evento se refere — o prefixo do nome. */
export type EntidadeDeEvento =
  | 'agendamento' | 'cliente' | 'lead' | 'conversa'
  | 'pagamento' | 'plano' | 'pacote' | 'comissao'
  | 'prontuario' | 'anamnese' | 'termo' | 'injetavel' | 'foto' | 'estoque'
  | 'procedimento' | 'membro' | 'cargo' | 'integracao' | 'fidelidade'

/**
 * De onde o fato veio. Webhook, cron, banco e automação não têm ator humano.
 *
 * `'banco'` é gatilho no Postgres — a escrita passa pelo service role e
 * `auth.uid()` é nulo, então ali **nunca** haverá ator. É por este campo que o
 * motor sabe que não adianta procurar por um.
 *
 * `'automacao'` é o próprio motor agindo, e existe para ele distinguir o que
 * ELE fez do que uma pessoa fez. É metade do anti-loop: a outra metade é a
 * profundidade que o fato carrega adiante.
 */
export type OrigemDeEvento = 'app' | 'webhook' | 'cron' | 'banco' | 'automacao'

export type TipoDeAtor = 'usuario' | 'cliente' | 'sistema'

export interface AtorDoEvento {
  id?:   string | null
  nome?: string | null
  tipo:  TipoDeAtor
  /** A sessão do suporte da plataforma em que o fato aconteceu, se foi numa. */
  suporteSessaoId?: string | null
}

/**
 * Campos que todo `dados` carrega, quando fazem sentido.
 *
 * `alterou` é o que separa "o cliente mudou" de "o TELEFONE do cliente mudou",
 * e é o que permite a automação reagir a um campo específico. Mesmo desenho de
 * `lead_events.changes`, que já provou servir na linha do tempo do card.
 */
export interface DadosDeEvento {
  alterou?: string[]
  [campo: string]: unknown
}

/** Uma linha da corrente, do jeito que quem lê recebe. */
export interface EventoDeDominio {
  id:          string
  nome:        NomeDeEvento
  entidade:    EntidadeDeEvento
  entidade_id: string | null
  branch_id:   string | null
  dados:       DadosDeEvento
  ator_id:     string | null
  ator_nome:   string | null
  ator_tipo:   TipoDeAtor
  origem:      OrigemDeEvento
  ocorrido_em: string
}

/**
 * Payload de um agendamento nos eventos da agenda.
 *
 * O snapshot existe para a automação não precisar consultar o banco para
 * decidir se dispara: nome e telefone do cliente são o que a maioria das
 * automações de agenda usa (mandar lembrete, avisar do no-show).
 */
export interface DadosDeAgendamento extends DadosDeEvento {
  clienteId:       string | null
  clienteNome:     string | null
  clienteTelefone: string | null
  procedimentoId:   string | null
  procedimentoNome: string | null
  profissionalId:   string | null
  profissionalNome: string | null
  agendadoPara:    string | null   // ISO
  status:          string
  /** Só em cancelamento — é obrigatório na action, e a automação usa no texto. */
  motivo?:         string | null
  /** Só em remarcação: de quando para quando. */
  deAgendadoPara?: string | null
  /**
   * Só no criado: a oportunidade ABERTA a que o agendamento se ligou (o card
   * por onde se agendou, ou a aberta mais recente da cliente). É por ela que
   * "Agendamento criado → Mover de etapa" acha o card (crm-05: o card não anda
   * sozinho; quem quer, monta a automação).
   */
  leadId?:         string | null
}

/**
 * Retrato do cliente nos eventos de cliente.
 *
 * Telefone e e-mail viajam junto porque é por eles que quase toda automação
 * fala com a pessoa; ir ao banco buscá-los seria uma consulta por disparo.
 */
export interface DadosDeCliente extends DadosDeEvento {
  nome:     string | null
  telefone: string | null
  email:    string | null
  /** Só em desativação/reativação. */
  ativo?:   boolean
}

/** Retrato do card no funil. */
export interface DadosDeLead extends DadosDeEvento {
  nome:        string | null
  telefone:    string | null
  clienteId:   string | null
  funilNome:   string | null
  etapaNome:   string | null
  /** Só em mudança de etapa: de onde saiu. */
  deEtapaNome?: string | null
  /** 'OPEN' | 'WON' | 'LOST' — o desfecho da etapa de destino. */
  desfecho?:   string | null
  /** De onde o contato veio: 'Meta Ads', 'Orgânico'… */
  origemDoLead?: string | null
}

/**
 * Retrato da conversa e da mensagem.
 *
 * `texto` entra porque a automação de primeiro atendimento decide pelo que a
 * pessoa escreveu ("quanto custa", "quero agendar") — sem ele, o motor teria
 * de buscar a mensagem que acabou de chegar.
 */
export interface DadosDeConversa extends DadosDeEvento {
  contatoNome:     string | null
  contatoTelefone: string | null
  canal:           string
  clienteId:       string | null
  /** Nas mensagens. */
  texto?:          string | null
  mensagemId?:     string | null
  temMidia?:       boolean
  /** Quando veio de anúncio (click-to-WhatsApp). */
  anuncioId?:      string | null
  anuncioTitulo?:  string | null
  campanhaNome?:   string | null
}

/**
 * Retrato de um pagamento.
 *
 * ⚠️ Montado pelo GATILHO no banco, não pela aplicação — o que explica a
 * ausência de ator e a origem `'banco'`. Ver `EVENTOS.PAGAMENTO_RECEBIDO`.
 */
export interface DadosDePagamento extends DadosDeEvento {
  clienteId:      string | null
  clienteNome:    string | null
  /** Em reais. Vem do banco como `numeric`, então chega string no JSON. */
  valor:          string | number | null
  formaPagamento: string | null
  categoria:      string | null
  descricao:      string | null
  planoId:        string | null
  agendamentoId:  string | null
}

/** Retrato do plano de tratamento. */
export interface DadosDePlano extends DadosDeEvento {
  nome:        string | null
  clienteId:   string | null
  clienteNome: string | null
  /** Soma dos procedimentos das sessões. */
  total:       number
  sessoes:     number
  status:      string
}

/** Sessão de pacote consumida num atendimento. */
export interface DadosDePacote extends DadosDeEvento {
  clienteId:     string | null
  clienteNome:   string | null
  pacoteNome:    string | null
  agendamentoId: string | null
  /** Quantas sobraram DEPOIS desta. Zero é o gatilho de "acabou, renove". */
  restantes:     number | null
}

/**
 * Retrato de um fato clínico.
 *
 * O cliente vem junto porque toda automação clínica termina falando com ele —
 * confirmar que a anamnese chegou, avisar que o termo foi assinado.
 */
export interface DadosClinicos extends DadosDeEvento {
  clienteId:      string | null
  clienteNome:    string | null
  agendamentoId:  string | null
  /** Nome da ficha/termo/procedimento, conforme o evento. */
  referencia:     string | null
}

/**
 * Retrato de estoque. Montado pelo GATILHO no banco — daí não haver ator.
 */
export interface DadosDeEstoque extends DadosDeEvento {
  produtoId:   string | null
  produtoNome: string | null
  unidade:     string | null
  /** Só em movimentação. */
  tipo?:       string | null
  quantidade?: string | number | null
  saldoApos?:  string | number | null
  observacao?: string | null
  /** Só no alerta de mínimo. */
  saldo?:      string | number | null
  minimo?:     string | number | null
}

/**
 * Procedimento do catálogo da rede.
 *
 * `precoAnterior` só aparece em `preco_alterado`, e é o que torna o evento
 * acionável: "subiu mais de 20%" e "baixou" são perguntas diferentes, e nenhuma
 * dá para responder só com o preço novo.
 */
export interface DadosDeProcedimento extends DadosDeEvento {
  nome:           string | null
  categoria:      string | null
  preco:          number | null
  precoAnterior?: number | null
  duracaoMin?:    number | null
}

/**
 * Membro da equipe. O cargo vai por NOME além do id: a automação que avisa
 * "entrou uma recepcionista" não deveria precisar resolver um uuid.
 */
export interface DadosDeMembro extends DadosDeEvento {
  nome:       string | null
  email:      string | null
  cargoId:    string | null
  cargoNome:  string | null
  /** `null` = abrangência de rede. */
  unidadeId:  string | null
  atendeNaAgenda?: boolean
}

/**
 * Cargo cujas permissões mudaram.
 *
 * `alterou` lista os MÓDULOS que mudaram de nível ou escopo — sem ele o evento
 * diria apenas "mexeram nas permissões", e a pergunta que se faz de verdade é
 * "alguém ganhou acesso ao financeiro?".
 */
export interface DadosDeCargo extends DadosDeEvento {
  nome:      string | null
  /** Módulos alterados, e como ficaram. */
  mudancas:  { modulo: string; de: string; para: string }[]
  /** Abas de relatório depois da mudança. */
  relatorios: string[]
}

/**
 * Integração de canal ou de anúncios.
 *
 * `rotulo` é o que identifica a conexão para um humano — o número do WhatsApp,
 * o nome da conta de anúncio, o nome da página. É o que vai na mensagem de
 * "a integração X caiu".
 */
export interface DadosDeIntegracao extends DadosDeEvento {
  provedor: string
  rotulo:   string | null
  /**
   * Qual CAIXA de WhatsApp, quando é uma (`whatsapp_numbers.id`).
   *
   * Nulo nos provedores que continuam sendo um por rede (`meta_ads`,
   * `google_ads`, `meta_messaging`). Sem este campo, "a integração caiu" numa
   * rede com três números não diz qual caiu — e é justamente isso que a
   * automação de aviso precisa saber.
   */
  numeroId?: string | null
  /** Por que desconectou, quando se sabe: 'pedido' | 'removida'. */
  motivo?:  string | null
}

/** Comissão gerada na conclusão de um atendimento. */
export interface DadosDeComissao extends DadosDeEvento {
  profissionalId:   string | null
  profissionalNome: string | null
  agendamentoId:    string | null
  /** A linha (um procedimento do atendimento): a sessão de plano tem várias. */
  linhaId?:         string | null
  procedimentoNome?: string | null
  valor:            number | null
  periodo:          string | null   // 'YYYY-MM'
}

/**
 * Como cada evento se chama para quem monta a automação.
 *
 * A tela mostrava o nome técnico — `conversa.mensagem_recebida` no seletor do
 * editor e no card da lista. Quem opera a clínica não tem por que ler ponto e
 * underline, e o nome cru também esconde a diferença que mais importa aqui:
 * `agendamento.cancelado` e `agendamento.nao_compareceu` são o mesmo UPDATE
 * para o banco e duas conversas diferentes com o cliente.
 *
 * O rótulo carrega o SUJEITO, porque a lista mistura entidades: "Criado"
 * sozinho não diz se é cliente, plano ou procedimento.
 *
 * ⚠️ Evento novo sem rótulo aqui quebra o teste do catálogo, de propósito —
 * pela mesma razão que um nome sem emissor quebra: a automação é montada e a
 * tela fica dizendo `entidade.acao_qualquer` para sempre.
 */
export const ROTULOS_DE_EVENTO: Record<NomeDeEvento, string> = {
  // Agenda
  'agendamento.criado':          'Agendamento criado',
  'agendamento.confirmado':      'Agendamento confirmado',
  'agendamento.check_in':        'Check-in feito',
  'agendamento.iniciado':        'Atendimento iniciado',
  'agendamento.concluido':       'Atendimento concluído',
  'agendamento.cancelado':       'Agendamento cancelado',
  'agendamento.nao_compareceu':  'Cliente não compareceu',
  'agendamento.remarcado':       'Agendamento remarcado',

  // Clientes
  // A1 da 52ª: a cliente no feminino, com o verbo da ficha ("Arquivar cliente").
  'cliente.criado':          'Cliente cadastrada',
  'cliente.dados_alterados': 'Cadastro da cliente alterado',
  'cliente.desativado':      'Cliente arquivada',
  'cliente.reativado':       'Cliente reativada',

  // CRM
  'lead.criado':      'Oportunidade criada',
  'lead.etapa_mudou': 'Oportunidade mudou de etapa',
  'lead.ganho':       'Oportunidade ganha',
  'lead.perdido':     'Oportunidade perdida',
  'lead.cliente_comprou': 'Cliente da oportunidade comprou',

  // Inbox
  'conversa.iniciada':           'Conversa iniciada',
  'conversa.mensagem_recebida':  'Mensagem recebida',
  'conversa.mensagem_enviada':   'Mensagem enviada',
  'conversa.veio_de_anuncio':    'Conversa veio de anúncio',

  // Dinheiro
  'pagamento.recebido':  'Pagamento recebido',
  'pagamento.estornado': 'Pagamento estornado',
  'plano.criado':        'Plano criado',
  'plano.proposto':      'Plano proposto',
  'plano.aceito':        'Plano aceito',
  'fidelidade.pontos_ganhos': 'Cliente ganhou pontos',
  'fidelidade.voucher_emitido': 'Cliente trocou pontos por recompensa',
  'pacote.sessao_usada': 'Sessão de pacote usada',
  'comissao.gerada':     'Comissão gerada',
  'comissao.liberada':   'Comissão liberada pelo pagamento',
  'comissao.paga':       'Comissão paga ao profissional',

  // Clínico
  'prontuario.entrada_criada': 'Ficha do atendimento criada',
  'anamnese.respondida':       'Ficha de saúde respondida',
  'termo.assinado':            'Termo ou contrato assinado',
  'termo.emitido':             'Termo ou contrato para assinar',
  'injetavel.aplicado':        'Injetável aplicado',
  'foto.enviada':              'Foto enviada',

  // Estoque
  'estoque.movimentado':      'Estoque movimentado',
  'estoque.abaixo_do_minimo': 'Estoque abaixo do mínimo',

  // Cadastro e configuração
  'procedimento.criado':         'Procedimento criado',
  'procedimento.preco_alterado': 'Preço de procedimento alterado',
  'membro.criado':               'Membro da equipe criado',
  'membro.desativado':           'Membro da equipe desativado',
  'membro.reativado':            'Membro da equipe reativado',
  'cargo.permissoes_alteradas':  'Permissões de cargo alteradas',
  'integracao.conectada':        'Integração conectada',
  'integracao.desconectada':     'Integração desconectada',
}

/** O rótulo do evento, com o nome técnico como último recurso. */
export function rotuloDoEvento(nome: string): string {
  return ROTULOS_DE_EVENTO[nome as NomeDeEvento] ?? nome
}
