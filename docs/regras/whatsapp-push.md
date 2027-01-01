# Push e WhatsApp

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

### 9.8 Push Notifications
- Dois canais: **Web Push** (VAPID) no navegador e **FCM** no app Android
  (`lib/notifications/push.ts`)
- Pode estar vinculado a `userId` (usuário operacional) ou `clientId` (cliente final) — nunca aos dois ao mesmo tempo
- **Quem recebe uma notificação operacional são as PARTES INTERESSADAS no
  fato**, e a lista não é escrita à mão por evento: sai de
  `lib/notifications/interessados.ts`, por dois eixos que o sistema já
  conhece.
  - **Envolvido direto** — a pessoa de quem o fato é. O profissional do
    agendamento recebe porque a agenda é dele, com permissão ou sem.
  - **Responsável** — quem tem `MANAGE` no módulo que governa o fato e
    alcança a unidade onde ele aconteceu (a própria, ou a rede com
    `branch_id` nulo). É a abrangência do §11, não uma regra nova. A Admin
    da rede é Responsável por TODO módulo do plano: o cargo de sistema tem
    tudo em Gerenciar pela chave e não grava linha em `role_permissions`
    (prova: `e2e/notificacoes-interessados.spec.ts`).
  - `VIEW` **não entra**: ver o módulo é poder consultar, não responder
    pelo que acontece nele. Quem só olha não precisa ser interrompido.
  - **Sem o "só os meus"** (SM1, 2026-11-23): o Gerenciar do módulo, na
    abrangência, basta para ser Responsável, em todo módulo. Quem atende sem
    o módulo recebe só o do registro dela, como envolvida direta.
  - **Quem causou o fato sai da lista.** Sino avisando a pessoa do que ela
    acabou de fazer é ruído, e ruído treina a ignorar o sino. Vale também para
    o envolvido direto: a chegada que a própria pessoa marcou, a troca de
    profissional e o repasse para si (NE-04, Conferência 2, 16/12; prova:
    `e2e/notificacoes-quem-causou-nao-recebe.spec.ts`).
  - A exceção é o **check-in**: ali a parte interessada é uma só, quem vai
    atender. Avisar a gerência de cada chegada seria um sino tocando o dia
    inteiro.
- Notificações operacionais: novo agendamento, cancelamento, remarcação,
  check-in e estoque no mínimo ou abaixo (pela régua da tela, uma vez por
  cruzamento — A48 da 11ª, `atendimento.md` §9.5). **O do mínimo também tira
  quem causou** (D3 da 41ª, NE-04): o cruzamento guarda quem gravou o
  movimento que cruzou (`estoque_cruzamentos_do_minimo.autor_id`, o
  `created_by` do movimento da mesma transação — a transferência, nos dois
  lados, a entrada, o ajuste, a perda, a venda, quem concluiu o atendimento),
  e o aviso não vai a ela; sem autor (o mínimo salvo à mão), vai a todos.
  Prova: `tests/estoque-aviso-do-minimo-sem-quem-causou.test.ts`,
  `e2e/estoque-minimo-no-sino.spec.ts` ("D3 da 41ª").
- Notificações para cliente, no celular (push): o horário marcado, remarcado,
  cancelado e concluído e o pagamento — o aviso do próprio fato
  (`lib/appointments/avisos.ts`, `texto-do-aviso.ts`). O lembrete antes do
  agendamento e a confirmação NÃO saem sozinhos: são modelos das Automações,
  que nascem desligados (MK1, 2026-11-14; princípio 6: "automação nasce como
  modelo desligado; a rede liga se quiser"); as promoções são campanhas (push,
  D-3). Era o texto da especificação original ("confirmação, lembrete 24h
  antes, promoções"), corrigido na auditoria das regras (2026-11-18).
- **A confirmação do atendimento pelo app avisa quem atendeu, com o nome
  da cliente** (A14 da 52ª; R1): "Rita Souza confirmou o atendimento de
  Limpeza de pele (5★)." — sem artigo no procedimento, que o nome não diz o
  gênero (`textoDaConfirmacaoDoAtendimento`,
  `lib/notifications/confirmacao-do-atendimento.ts`). Prova:
  `tests/sino-da-equipe-confirmacao-do-atendimento.test.ts`.
- **O plano proposto avisa a cliente** (A12 da 20ª simulação, 2026-11-17;
  princípio 3, como a "Foto nova"): "Plano novo" — "<unidade> preparou um
  plano de tratamento para você.", sem nada do procedimento (o aviso aparece
  na tela de bloqueio), com o link para o plano no app. UMA vez por plano (o
  da avaliação é refeito a cada salvar): `avisarDoPlanoProposto`
  (`lib/plano-de-tratamento/aviso-do-proposto.ts`), no "mandar à cliente"
  (`proposeTreatmentPlan`) e no gerar da avaliação. Prova:
  `tests/plano-proposto-avisa-a-cliente.test.ts`.
- **O aviso da cliente vai aos aparelhos de TODAS as fichas do login dela**
  (2026-10-19: a mesma pessoa pode ser cliente de várias redes com uma
  conta só). O aparelho fica registrado pela ficha da rede em que ela
  estava; `notifyClient` busca por `aparelhos_da_cliente(ficha)` — os de
  todas as fichas do mesmo login, e só dele. O registro (`client_notifications`)
  continua sendo da ficha que o aviso diz respeito, e o link do aviso leva ao
  portal daquela rede. **A campanha também** (C51, F69): `enviarCampanha`
  lê por `aparelhos_das_clientes(fichas)` (a mesma régua, em lote), e o "vai
  receber no celular" (`publico_com_aparelho`) conta igual. Prova:
  `e2e/campanha-defeitos-do-levantamento.spec.ts` ("C51").
- **O aviso aberto FICA no sino do app** (22ª A40, 2026-11-17): abrir um aviso
  o tirava da lista, e a "Foto nova" não se achava de novo. O sino traz os
  lidos também (`getClientNotifications` sem o filtro de `is_read`), esmaecidos
  (`[data-lida]`); o clique só marca como lido, e "Em dia" vale quando todos
  estão lidos. Prova: `tests/pendencias-area-1.test.ts`.
- **O aparelho é de UMA pessoa OU de UMA cliente** (C56, F69): `push_tokens`
  tem `check (num_nonnulls(user_id, client_id) = 1)` — o aparelho com os dois
  levaria o aviso da rede à equipe e o da equipe à cliente.
- **Não há WhatsApp no lugar do push que falha** (D-3, o Heitor, 2026-10-29:
  "O WhatsApp fica para o futuro."; princípio 6). A cliente sem aparelho
  registrado fica com o aviso no sino do app ("Guardado no sino do app", A13
  da 20ª). Mandar pelo WhatsApp é uma automação que a rede monta e liga. Era o
  texto da especificação original ("fallback de WhatsApp quando o push
  falhar"), que o código nunca fez; corrigido na auditoria das regras
  (2026-11-18).

### 9.8.0 Os números de WhatsApp da rede

**A rede tem VÁRIOS números, e cada um é uma linha de `whatsapp_numbers`.** Não
existe mais "o WhatsApp desta rede": toda pergunta é "qual DESTES", e quem
pergunta tem de dizer por quê. `getWhatsAppConfig(tenantId)` foi deletada em vez
de virar atalho — um atalho que escolhe uma linha em silêncio é o defeito que a
tabela veio remover.

- **Tabela própria, não `integration_configs`.** Lá `meta_ads`, `google_ads` e
  `meta_messaging` são legitimamente um por rede, e é a `unique (tenant_id,
  provider)` que os protege. Relaxá-la desprotegeria os três que estão certos.
- **Duas garantias moram em índice único**, não em disciplina do app: no
  máximo um `is_default` por rede, e no máximo um número por PESSOA. Um
  `update` direto ou um script de migração furam a garantia de app; as duas
  existem para matar a mesma coisa, que é a escolha silenciosa.
- **Um número, várias pessoas** (2026-09-27): quem fala por cada número mora em
  `whatsapp_number_users` — o caso típico é UM número de atendimento e três
  SDRs respondendo por ele. O contrário continua proibido (`unique (user_id)`).
  As chaves são compostas com `tenant_id`, então número de uma rede não liga
  pessoa de outra. A única escrita é `definir_vinculos_do_numero` (nome,
  unidade e pessoas numa transação). A antiga `whatsapp_numbers.user_id` saiu
  em 2026-09-28 (migration `20260928000010`).
- **O nome da conexão (`label`) é escolhido ao conectar** (2026-10-09): o
  campo "Nome do número" no topo de "Novo número" vale nos quatro caminhos
  (conexão gerenciada, WhatsApp Web com conta própria, cadastro pela Meta e
  credencial colada). Sem escolha: o nome que a conexão já tem (reconectar e
  salvar credencial não renomeiam) e, sem nome de verdade, o da conta na Meta
  ("nome verificado · telefone"; na colada à mão, `nomeDoNumeroNaMeta`) —
  NUNCA o id técnico do número, que o formulário manual gravava. A regra é
  `rotuloDaConexao` (`lib/whatsapp/rotulo.ts`). Renomear depois é o "Nome da
  conexão" da lista. Prova: `e2e/whatsapp-nome-do-numero.spec.ts`.
  **O nome tem no máximo 60 caracteres em todo caminho** (o Heitor, 25/11: "60
  pra tudo"): ao conectar, o campo para em 60 e o nome da Meta é cortado; ao
  renomear, o campo para em 60 e `atualizarVinculosDoNumero` recusa acima disso
  ("O nome da conexão tem no máximo 60 caracteres."; `validarNomeDaConexao`).
  Prova: `tests/whatsapp-nome-ao-renomear.test.ts`.
- **`branch_id` no número é RÓTULO**, não escopo (2026-09-25;
  aprovado no levantamento de 13/11). Não entra em RLS nem no alcance do inbox, e a conversa
  continua nascendo com `branch_id` nulo. A unidade NÃO vira tag (o sistema não
  põe tag nenhuma, CLAUDE.md §1, "Tags"; T1 do Bloco Tags, 2026-11-14: não
  existe tag de unidade) — o "vira tag depois" de 2026-09-25 saiu.
- **Cada número tem seu provedor.** uazapi e oficial convivem na mesma rede.
  Nada derruba a conexão vizinha para ativar a sua.
- **Remover um número NÃO junta as conversas: elas ficam como estão**
  (r2-cfg-06, o Heitor em 2026-11-03: "não tem como juntar duas conversas em
  uma só e manter alguma coerência, ela estava falando com pessoas diferentes
  … mantém as duas conversas no inbox, porque o inbox é uma visualização
  unificada de todos os inbox; se a pessoa quiser, existem os filtros para
  isso"). Apagar a linha punha as conversas do número em "sem número" (SET
  NULL), e a da pessoa que já tinha uma conversa sem número batia no índice
  desse ramo ("duplicate key" na tela) — de 02/11 a 03/11 (F7c) o remover
  juntava as duas (`juntar_conversas_do_numero`, que ficou sem uso). Agora a
  linha FICA, marcada `whatsapp_numbers.removido_em` (migration
  `20261103001401`; `marcarNumeroComoRemovido`, `lib/whatsapp/remover.ts`,
  pelo `removerNumeroWhatsApp` e pelo `removerConexaoUazapi` — este depois de
  apagar a instância): fora do ar, fora do padrão, sem `managed`, sem a
  credencial (`config` vazio), sem o `phone_number_id` (o número pode ser
  conectado de novo, numa linha nova) e sem as pessoas ligadas. As conversas
  continuam apontando para ela, cada uma com as mensagens e o card dela:
  - fora das Configurações e da escolha de saída: `getNumerosDaRede` filtra
    `removido_em is null`; quem acha um número por id (`numeroDaRede`, o
    salvar, o padrão) recusa o removido;
  - no inbox, a conversa abre e aparece na lista com "Nome · número removido"
    (sempre, mesmo sem outras caixas), e o painel de filtros tem **"Número"**
    (`p_filtros.numeros` em `inbox_pagina`, as opções em `inbox_opcoes` —
    os números da rede e os removidos que têm conversa; `passaNosFiltros`
    a mesma conta);
  - responder diz por que não dá: texto, template e mídia recusam com "O
    número desta conversa (X) foi removido da rede: por ele não sai mais
    nada…" (`lib/inbox/numero-removido.ts`), e o composer mostra o mesmo
    texto no lugar do campo (`[data-numero-removido]`);
  - **e oferece "Responder pelo X"** (r3-f14-04, o Heitor em 2026-11-03: "Um
    botão 'Responder pelo número X' com uma seleção dos números possíveis, na
    própria conversa, que abre a conversa nova no número atual"): a escolha
    dos números ATIVOS que a pessoa alcança (`numerosParaResponder`: as
    caixas do cargo, `caixasDoAlcance`; o dela primeiro, "(o seu)"; com um
    número só, só o botão) e o botão "Responder pelo X". Ele abre a conversa
    do MESMO contato naquele número — a que já existe (pela pessoa ou pelo
    telefone, nas duas formas do celular), sem criar outra; senão, uma nova,
    com o card, a ficha e a unidade da conversa de origem — e leva até ela
    com o campo focado (`responderPorOutroNumero` → `abrirConversaNoNumero`,
    `lib/inbox/responder-por-outro-numero.ts`). O envio é o de sempre: a
    janela de 24 h da caixa (na Cloud API sem janela, template), o
    `bloqueioDoSuporte` (o modo suporte nem recebe a lista) e o alcance
    (`conversaAoAlcance`). Recusa, sem criar nada, o número removido, fora
    do ar, de outra rede ou fora das caixas do cargo, a conversa que não é de
    número removido e quem não tem o CRM em Gerenciar (`{ error }`).
  O que já foi juntado à mão na Bellaris Clinic fica como está. Prova:
  `e2e/whatsapp-remover-numero.spec.ts`,
  `e2e/whatsapp-responder-por-outro-numero.spec.ts`.

**Por onde a mensagem sai** — a regra é `escolherNumeroDeSaida`
(`lib/whatsapp/escolha.ts`), pura de propósito, nesta ordem:

1. o número **do usuário**, sempre que ele tiver um — inclusive respondendo uma
   conversa que chegou por outra caixa;
2. a caixa **da conversa**;
3. o **padrão da rede** — é por ele que sai tudo que o SISTEMA inicia. A
   automação NÃO abre conversa por ele, a não ser que a rede ligue no passo
   "Para quem não tem conversa aberta: abrir pelo número padrão" (H1 do
   levantamento das regras, 2026-11-11; construído em 26/11, o Heitor, página
   de perguntas, R10; `automacoes.md` §9.9): no WhatsApp Web sai o texto do
   passo; na Cloud API, o modelo aprovado do passo, da conta do padrão.

**A conversa de WhatsApp da cliente é UMA régua** (C55, F69):
`conversa_de_whatsapp_da_cliente(rede, ficha)` no banco
(`conversaDeWhatsappDaCliente`, `lib/contatos/conversa-de-whatsapp.ts`) — a
ligada à ficha; sem ela, a do telefone do cadastro (com e sem o 9 do
celular); nunca a encerrada nem a de um número REMOVIDO (por ela nada sai — a
automação escolhia a mais recente, e era essa); a em que a cliente falou por
último primeiro. A usam a automação ("Mandar mensagem"), o link de assinatura
e o da Ficha de saúde pela conversa, e a conta antes de ligar uma
automação (`publico_com_conversa`). Prova:
`e2e/automacoes-defeitos-do-levantamento.spec.ts` ("C55").

**Sem fallback para "a primeira ativa".** Rede com caixas ativas e nenhum padrão
devolve `null` e a tela avisa: o índice garante NO MÁXIMO um padrão, não PELO
MENOS um, e resolver a falta com um chute ressuscita o `data[0]`.

**O item 1 tem um custo, e ele não pode ser silencioso.** O cliente recebe de um
número que não conhece, abre-se uma thread nova no celular dele, a resposta volta
como conversa nova, e a janela de 24h daquela conversa não vale ali. Por isso:

- **a janela de 24h é da CAIXA QUE VAI ENVIAR**, nunca da conversa
  (`ultimoInboundNaCaixa`). Medir na conversa faz o sistema gravar a mensagem e
  só então a Meta recusar com 400 genérico. **E só a caixa da API oficial tem
  janela** (WT-12): respondendo pelo próprio número no WhatsApp Web, o envio
  sai, e o aviso dos dois números fica sem a frase das 24 h
  (`janelaFechadaNaCaixaDeSaida`, `lib/inbox/janela-da-caixa-de-saida.ts`, a
  régua de `estadoDaJanela`; D5 da 38ª, decisão do Claude, 27/11 — a tela
  bloqueava o WhatsApp Web; o servidor já media pelo provedor). Prova:
  `tests/inbox-janela-so-na-api-oficial.test.ts`;
- a mensagem de erro nomeia a caixa e o motivo;
- **`messages.whatsapp_number_id` existe** separado do da conversa, senão o
  histórico afirma que tudo saiu pela caixa dela;
- **`conversations.whatsapp_number_id` nunca é sobrescrito** — a conversa só
  adquire caixa no primeiro envio bem-sucedido, se ainda não tiver uma.
- **Exceção: editar mensagem** sai pela caixa que ENVIOU (o id da mensagem só
  existe lá; por outra linha é 404). Com ela fora do ar, a edição é recusada
  com o nome do número, e nada muda na conversa (WL-07, Conferência 2, 16/12;
  prova: `e2e/whatsapp-editar-numero-fora-do-ar.spec.ts`).

**Na entrada, o webhook nunca descarta a caixa.** `CaixaReceptora` é parâmetro
posicional e obrigatório de `resolveConversation`, antes do `provider` opcional —
um default deixaria um webhook novo voltar a jogar o número fora em silêncio. O
`appSecret` do HMAC vem da caixa que recebeu, não de "a config oficial da rede".
- **O app do BellarisOS é Tech Provider** (2026-09-30): um webhook só para
  todas as redes, em `https://app.bellarisos.com/api/webhooks/whatsapp`
  (Instagram e Messenger: `/api/webhooks/meta`), com o `META_VERIFY_TOKEN`
  do Railway no handshake. Número conectado pelo app não tem segredo próprio:
  a assinatura confere com o `META_APP_SECRET`. Sem nenhum dos dois, recusa —
  HMAC com chave vazia qualquer um calcula. Prova: `e2e/api-sem-credencial.spec.ts`.

**A entrega sem caixa responde 200, mas deixa rastro** (F7c, 2026-11-02): o
`/api/webhooks/whatsapp` que recebe um `phone_number_id` de nenhuma caixa da
API oficial responde 200 (a Meta reenviaria sem parar) e registra
`console.warn` com o id — era a primeira pista do "conectei e nenhuma
mensagem chega", e não havia log nenhum. Prova:
`tests/webhook-whatsapp-descarte.test.ts`.

**O histórico do WhatsApp Web vem ao conectar** (2026-10-13,
`lib/whatsapp/historico-uazapi.ts`). Ao parear, o WhatsApp manda à instância
um recorte recente das conversas (ele decide quanto) e a uazapi o guarda.
- O BellarisOS o BUSCA (`/chat/find` + `/message/find`, formato documentado),
  não lê os lotes `history` do webhook (formato não documentado; o webhook
  segue sem esse evento). Espera o pareamento fechar
  (`/instance/history-sync/status`: `processingComplete`, até 10 min) e volta
  até 180 dias, 500 conversas, 300 mensagens por conversa. Grupo, status e
  canal ficam de fora.
- Grava como o histórico da coexistência: `importada`, lida, sem evento de
  conversa (`semEventos`), sem anúncio de origem, sem baixar mídia; a enviada
  pela rede (`fromMe`) entra como saída, com a identidade do CLIENTE (a da
  conversa — no `fromMe` o `sender_pn` é a rede). `lerDoHistorico` e o
  `parseInbound` dividem `montarMensagem`.
- Dispara sozinho na travessia para conectada (`marcarConectada`; a conta
  própria, em `salvarNumeroWhatsApp`), depois da resposta (`after`), e a tela
  da caixa conectada acompanha e traz de novo (`trazerHistoricoUazapi`). Cada
  pedido é uma linha de `whatsapp_historicos` — uma em aberto por caixa
  (índice), reivindicada antes de rodar. Trazer de novo não duplica (dedup pelo
  id da mensagem). Prova: `e2e/whatsapp-historico-uazapi.spec.ts`, o caso
  "sozinho" do `whatsapp-conexao-nova` e `tests/uazapi-historico.test.ts`.
- **O andamento aparece em Configurações → Ações em lote** (`lib/lotes/acoes.ts`,
  o formato comum das ações demoradas): a etapa (`aguardando_whatsapp` ×
  `importando`), "12 de 80 conversas" (`total_conversas`, quando a uazapi diz
  o total) e o sinal de vida (`atualizada_em`, a cada conversa e a cada volta
  da espera). ⚠️ A passagem roda em `after()` e morre num deploy: sem sinal há
  15 min, `liberarInterrompidas` a marca como falha "Interrompida" — senão o
  índice de uma em aberto por caixa travaria a próxima para sempre. Tipo novo
  de ação demorada entra em `lib/lotes/acoes.ts` com o seu tradutor e o seu
  "tentar de novo" (`actions/acoes-em-lote.ts`). Prova: `e2e/acoes-em-lote.spec.ts`.

**O dedup usa DOIS índices parciais**, não um total: num índice único direto,
`NULL` nunca colide, e Instagram, Messenger e manual ficariam sem dedup nenhum
sem erro nenhum. O ramo `IS NULL` preserva a garantia antiga; o ramo
`IS NOT NULL` acrescenta a garantia por caixa. **E a releitura depois do 23505
leva o mesmo filtro de caixa** — é o único ponto onde esquecê-lo não aparece em
teste feliz: sob concorrência, a mensagem entra na thread errada.

**A mensagem com id do provedor entra UMA vez por conversa** (2026-11-06):
o índice único `messages_external_id_unico` (`conversation_id`, `external_id`,
parcial em `external_id is not null`). A procura antes do insert não bastava:
duas entregas simultâneas (o histórico da coexistência vem em pedaços e a Meta
reentrega) passavam as duas por ela, e a Bellaris Clinic ficou com 34 mensagens
de maio em dobro — dali em diante a procura achava duas linhas, estourava
PGRST116 e o webhook respondia 500 a cada reentrega. O insert trata o 23505
como "já estava" (`MENSAGEM_JA_GRAVADA` em `lib/inbox/resolve-conversation.ts`),
sem evento. Prova: `e2e/whatsapp-historico-sem-duplicar.spec.ts`.

**Nunca use um escalar de rede para decidir algo de uma conversa.**
`canaisConectados.provedorWhatsApp` fazia exatamente isso com a janela de 24h e
o botão de editar; com dois provedores convivendo, mentia em metade das
conversas. A conversa carrega `numero_provider`.

**O aviso e a escapatória são parte da regra, não enfeite.** Quando a caixa do
usuário difere da conversa, o composer avisa ANTES de digitar, nomeando os dois
números, e oferece um clique para responder pela caixa da conversa
(`pelaCaixaDaConversa`). O padrão continua sendo o número do usuário; a
escapatória existe para a decisão não virar parede — sem ela, quem tem número
próprio não responderia nenhuma conversa que não tenha nascido nele. Ela **zera
ao trocar de conversa**: deixar ligada mandaria a próxima pela caixa errada, sem
pedido e sem aviso (ele some quando ela está ativa).

**Quem é a caixa do usuário sai do SERVIDOR** (`canaisConectados(tenantId,
userId)` → `numeroDoUsuario`). A tela precisa saber por onde ELE fala, não de
quem é cada caixa da rede: mandar os vínculos todos ao navegador exporia a
estrutura da equipe para responder uma pergunta sobre uma pessoa só.

**Template pertence a uma WABA**, e o filtro é estrito. Dois números podem
compartilhar a mesma conta de negócio — por isso o escopo é a WABA, não o
número: escopar por número duplicaria o catálogo e faria submeter o mesmo nome
duas vezes à Meta, que recusa por colisão. Oferecer um template de outra conta
dá 404 no clique; lista vazia é melhor resposta.

**O catálogo SEGUE os números oficiais ligados** (2026-10-09;
`lib/templates/catalogo.ts`). Sem número oficial ligado, a tela de templates
não mostra, não edita e não cria nada — e a lista só traz os das contas com
número ligado.
- **Ligar um número puxa da Meta tudo o que a conta dele tem**
  (`importarCatalogoDaWaba`, com o conteúdo): no cadastro pela Meta
  (`conectarWhatsAppPelaMeta`), ao ligar a caixa ou trocar a conta
  (`salvarNumeroWhatsApp`). Falha da Meta NÃO desfaz a conexão: vira aviso, e
  o "Sincronizar" da tela faz o mesmo caminho (status + os criados no painel).
- **Desligar ou remover tira DAQUI os templates da conta que ficou sem número
  ligado** (`limparCatalogosSemNumero`). Na Meta nada se
  apaga (ligar de novo os traz); apagar na Meta é só o botão "Apagar" de um
  template. Dois números da mesma conta: desligar um não apaga nada.
  **Os rascunhos ficam** (decisão do Claude pelo menos destrutivo, 2026-11-18,
  na auditoria das regras): o rascunho nunca foi à Meta, e ligar de novo não o
  traria. Sem número da conta, a tela não o mostra; religado, ele volta.
  Prova: `tests/templates-rascunho-fica-ao-desligar.test.ts`.
- **"De qual número é"** é a conta: a lista mostra os números ligados da conta
  do template e filtra por número (pela conta dele); o template novo nasce na
  conta do número escolhido (com um só, ele). Toda conversa com a Meta sobre um
  template usa a credencial de um número ligado DA CONTA dele (`configDaWaba`),
  nunca "a config oficial da rede".
- **O template pode ter imagem no cabeçalho** (o Heitor, 2026-12-23: "nao fica
  nada de fora agora"): JPG ou PNG até 5 MB (`header_formato`,
  `header_imagem_path`). A imagem vai à Meta como exemplo na análise, e quem
  envia (inbox, automação, campanha) pode trocá-la; o importado da Meta pede a
  imagem antes de enviar (`lib/templates/imagem-no-envio.ts`). Prova:
  `e2e/templates-com-imagem.spec.ts`.
- **O importado que o sistema não envia entra marcado** (`nao_suportado`, o
  motivo; `lib/templates/importar.ts`): cabeçalho de vídeo ou documento, variáveis
  numeradas, botão de telefone/código/link com variável, autenticação,
  carrossel. A tela o mostra só leitura (apaga-se, não se edita), e o inbox não
  o oferece nem o envia. Prova: `e2e/templates-por-numero.spec.ts` e
  `tests/templates-importar.test.ts`.

⚠️ **Credencial de integração não vai ao navegador** (2026-10-03). O que a
tela de integrações recebe passa por `mascararSegredos`
(`lib/integracoes/sem-segredo.ts`, lista FECHADA de chaves secretas, também
dentro de listas — o token de cada página do Messenger): o segredo guardado
vira o marcador `SEGREDO_GUARDADO`, e salvar com ele mantém o do banco
(`mesclarSegredos` em `salvarNumeroWhatsApp` e `saveAdsConfig`). Chave nova de
credencial entra na lista, senão volta para a tela.

⚠️ O cliente da uazapi, a administração da instância, a identidade do contato e o cofre moram em
`packages/nucleo` desde 01/01/2027, porque o Sistema tem o próprio chat (`plataforma.md`, "As
Conversas do Sistema"); `apps/web/lib` só mantém os caminhos.

⚠️ **A credencial mora CIFRADA no banco** (2026-10-23, decisão do Heitor;
`lib/integracoes/cofre.ts`). Cada segredo da mesma lista fechada
(`ehChaveSecreta`) vai ao banco por `cifrarSegredos` — AES-256-GCM com a
`CHAVE_DOS_TOKENS_DE_INTEGRACAO` (até 28/12/2026, `CREDENCIAIS_CHAVE`; o
código lê os dois nomes), que mora FORA do banco (Railway, `.env.local`, secret
`e2e` do GitHub) — e o servidor lê por `decifrarSegredos`. Quem tiver só o
banco (dump, backup, a senha do Postgres) vê `cifrado:v1:…`.
- As leituras passam pelas fábricas (`numeroDaLinha` em `lib/whatsapp/factory`,
  `getAdsConfig`, `getMetaMessagingConfig`, `getTenantPorPagina`), que já
  decifram. Consulta direta às duas tabelas que USE o segredo decifra por si.
- Toda gravação de `config` passa por `cifrarSegredos` — também a que regrava o
  `config` lido (ele é idempotente: o que já está cifrado, fica).
- O texto puro antigo é lido como está (as linhas de antes, e o que os specs
  semeiam direto no banco). `scripts/cifrar-credenciais.ts` passa pelas antigas.
- Sem a chave, gravar segredo PARA (nunca em texto puro); chave errada ou texto
  adulterado PARAM a leitura (o GCM confere).
- ⚠️ Perder a chave é reconectar todas as integrações: ela tem cópia com o
  Heitor. Trocar de chave é um `cifrado:v2:` lido ao lado do v1.
- Prova: `tests/cofre-de-credenciais.test.ts`; no banco,
  `e2e/anuncios-integracao.spec.ts` (Google Ads), `whatsapp-conexao-nova`
  (o token da instância, e a uazapi recebendo o decifrado) e
  `whatsapp-cadastro-incorporado` (o token da Meta).

⚠️ **O `config` de uma integração só grava as chaves do provedor**
(`CHAVES_DA_CONFIG` nas caixas, `CHAVES_DO_ADS` nos anúncios), e a
`baseUrl` tem de ser `https` e pública (`enderecoPublico`). O servidor
chama esse endereço: aceitar `127.0.0.1` ou `169.254.169.254` é dar a quem
configura a integração um jeito de o app falar com a rede de dentro (SSRF).
`graphBase` (caixa oficial e `meta_ads`: envio, CAPI, campanhas, busca de
contas) troca o endereço da Graph API e é **costura de teste** — fica fora das listas de propósito, e quem remonta a
config campo a campo (`getAdsConfig`) precisa carregá-lo, senão o teste fala
com a Meta de verdade.

**Template só sai com variável que o sistema preenche** — com nome
(`{{nome}}`). O formato posicional da Meta (`{{1}}`) é recusado antes de
gravar: sairia com as chaves no texto do cliente.

⚠️ Os exports de `actions/uazapi-connection.ts` são **endpoints públicos**, e
recebem `numeroId`. Toda uma delas passa por `numeroDaRede()`, que confirma a
posse — sem isso, um id de outra rede entrega o QR code, desconecta e apaga a
instância paga de outra rede.

### 9.8.1 WhatsApp oficial: coexistência × Cloud API

São dois jeitos de ligar o MESMO número à API da Meta, e a escolha é da
rede porque a consequência é dela. Guardada em
`whatsapp_numbers.config.modo`; os textos moram em
`lib/whatsapp/modo-oficial.ts`, fora do componente, porque a explicação é
o que importa e precisa sobreviver a refação de tela.

- **Coexistência** — o aplicativo WhatsApp Business continua atendendo no
  celular e o sistema usa o mesmo número ao lado dele. As conversas e os
  contatos já existentes são trazidos na conexão. É o caminho de quem já atende
  pelo celular: nada para de funcionar no dia da conexão.
- **Cloud API** — o número migra para a API. O aplicativo **para** de funcionar
  com ele, e o histórico dele não vem junto. Voltar atrás exige desfazer a
  migração na Meta.

**O aviso da Cloud API fica na tela, em vermelho, antes de a pessoa escolher** —
não atrás de um link. É decisão que não se desfaz clicando.

**A conexão é pelo cadastro incorporado da Meta** (Embedded Signup, 2026-09-30;
o app do BellarisOS é Tech Provider). Botão "Conectar pela Meta" em
Configurações → Integrações → Oficial (`ConectarWhatsAppPelaMeta`): abre a janela
da Meta pelo SDK (`FB.login` com o `config_id` de `META_ES_CONFIG_ID`, lido no
servidor), e a escolha da tela vira o `featureType` —
`whatsapp_business_app_onboarding` na coexistência, nada na Cloud API.
- **O SDK da Meta carrega SÓ nesse botão** (2026-10-22): o componente põe o
  `sdk.js` na página ao montar, com o `appId` lido no servidor, e SEM
  `logPageView`. Até então ele vinha no layout raiz e toda página do app da rede
  avisava a Meta da visita — inclusive o portal da cliente e o link público
  da Ficha de saúde, com o token no endereço. O CSP libera
  `connect.facebook.net` e `www.facebook.com` nas conexões. Prova:
  `e2e/sdk-da-meta-so-onde-usa.spec.ts`.
- **A janela devolve duas coisas por dois canais**: o código (no `FB.login`,
  vale 30 s) e a conta + o número (postMessage `WA_EMBEDDED_SIGNUP`, só de
  `facebook.com`). A tela junta os dois e chama `conectarWhatsAppPelaMeta`.
- **O servidor não confia nos ids do navegador** (`lib/whatsapp/cadastro-incorporado.ts`):
  troca o código pelo token de negócio e confere COM ELE que o número é daquela
  conta (`/{waba}/phone_numbers`). Ids só com dígitos (vão para o caminho da URL).
- **A caixa é gravada (inativa) ANTES de inscrever o webhook e pedir
  sincronização**: o histórico da coexistência chega uma vez só, e sem caixa
  ele seria descartado. Depois: `subscribed_apps`; Cloud API → `register`
  com PIN de 6 dígitos (guardado em `config.pin`); coexistência → NÃO
  registra e pede `smb_app_data` (contatos, depois histórico — a Meta dá 24 h).
- **Reconectar o número que JÁ ESTÁ NO AR é outro caminho** (2026-10-17): a
  caixa ativa NÃO é desligada, o número NÃO é registrado de novo (o PIN fica o
  de antes — um PIN novo a Meta recusa, e o número caía), e a credencial nova
  só é gravada depois do `subscribed_apps` aceito. Falhou, fica como estava.
  Antes, escolher de novo na janela da Meta o número oficial que atende
  desligava a caixa e, com a recusa do `register`, a deixava fora do ar.
- **A conexão que falha no meio DIZ o que aconteceu** (F7c, achado do Heitor
  em 2026-11-02, 22:10). A página de um deploy anterior faz a action LANÇAR
  ("Failed to find Server Action"); o erro escapava do `concluir`, o script
  do layout recarregava a página em silêncio e ela voltava com o número
  antigo conectado na lista — ele achou que tinha conectado. Agora o
  `ConectarWhatsAppPelaMeta` pega o erro e mostra "Esta página ficou
  desatualizada… O número não foi conectado — nada foi gravado nem ligado na
  Meta" com o botão "Recarregar a página" (`ehActionDeOutroDeploy`,
  `lib/erro-na-tela.ts`), sem recarregar sozinho: o código da Meta já foi
  usado, e a recarga apagaria o aviso. Outro erro lançado diz que não dá para
  saber se gravou e manda conferir a lista. Prova:
  `e2e/whatsapp-conectar-pela-meta-falha.spec.ts` (SDK falso, a action
  respondida como a de um build velho).
- A caixa do cadastro tem `config.conexao = 'cadastro_incorporado'`, sem
  `verifyToken`/`appSecret` (vale o do app, §9.8.0). A tela NÃO recebe o
  token nem o PIN (`listarNumerosWhatsApp`), e o formulário manual só liga e
  desliga essa caixa — gravar por cima apagaria a credencial. Trocar de conta
  é conectar de novo. O formulário manual continua, recolhido em "avançado",
  para a rede com app PRÓPRIO na Meta.
- **O formulário manual INSCREVE a conta nos webhooks** (F7c, achado do
  Heitor em 2026-11-02; decisão: fazer a inscrição em vez de só avisar). Sem o
  `subscribed_apps` o número ficava "conectado" e nenhuma mensagem chegava.
  `salvarNumeroWhatsApp` oficial com o número LIGADO faz
  `POST /{waba}/subscribed_apps` com o token informado
  (`inscreverContaNosWebhooks`, `lib/whatsapp/cadastro-incorporado.ts`) — é o
  app DONO do token que passa a receber. Falhou, ou não há WABA ID: salva
  mesmo assim (a credencial é da rede) e a tela mostra o AVISO ("Sem isso,
  nenhuma mensagem chega…"); o webhook (URL e Verify Token) continua no
  painel do app dela. Os formulários manuais passaram a mostrar o erro e os
  avisos do salvar (`RetornoDoSalvar`), que descartavam.
- **"Testar conexão" testa o número DA TELA e diz qual é** (F7c):
  `testWhatsAppConnection(provider, numeroId)`; sem o id testava o padrão da
  rede, e o Heitor via o número ANTIGO "Conectado". O oficial responde
  "Conectado · +55 48 3333-0202 · Nome verificado". Testar salva sem ligar
  (vale a caixa "Ativar") e no MESMO número: cada "Testar" criava uma caixa.
  O salvar remonta a config campo a campo e carrega a `graphBase` que já
  estava no banco (a costura de teste nunca vem da tela). Prova:
  `e2e/whatsapp-credencial-manual.spec.ts`.
- **Os webhooks da coexistência** (`lib/whatsapp/coexistencia.ts`; no painel da
  Meta, assinar `history`, `smb_app_state_sync` e `smb_message_echoes`):
  - `smb_message_echoes` — o que a rede mandou PELO CELULAR: entra como
    saída, ao vivo (zera o "aguardando");
  - `history` — até 180 dias, em pedaços e fora de ordem: entra IMPORTADO
    (`messages.importada`) e LIDO. O gatilho `on_new_message` não deixa
    importada mais velha virar a última, nem contar não lida, nem mexer no
    "aguardando" (migration `20260930000025`);
  - `smb_app_state_sync` — a agenda do aparelho dá nome à PESSOA que está sem
    (ou com o número como nome); nome escrito pela equipe não é trocado.
  - **Nenhum dos três emite evento** (`resolveConversation(…, { semEventos })`,
    `insertMensagemDoAplicativo`): `conversa.iniciada` e
    `conversa.mensagem_recebida` disparariam a automação de boas-vindas para
    conversas de meses atrás.
- A Graph do cadastro em teste é `META_GRAPH_BASE_TESTE` (só no
  playwright.build.config e no workflow; porta fixa 3199). Prova:
  `e2e/whatsapp-cadastro-incorporado.spec.ts` — contra o build.

### 9.8.2 O que a Meta cobra (2026-10-15)

**Quem paga a Meta é a REDE**, na conta do WhatsApp dela (a WABA é dela; o
BellarisOS é Tech Provider, não Solution Partner — não revende nem repassa).
Sem forma de pagamento na conta, a Meta recusa todo template (código
`131042`); a conversa livre continua. O sistema não cobra: INFORMA.
- **A tabela é uma só**: `lib/whatsapp/cobranca.ts` (`TABELA_DA_META`, Brasil,
  em reais, vigente desde 01/10/2026 — marketing R$ 0,3217; utilidade,
  autenticação e resposta R$ 0,035; 1.000 respostas digitadas grátis por número
  no mês). Mudou a tabela da Meta, muda ali — seletor de template, tela de
  templates, aviso de conexão e estimativa do mês leem dela.
- **O limite de pessoas por dia da Meta** (o Heitor, 2026-12-23: "tem como ver
  essa informacao e mostrar ao usuario e ai sim limitar o envio?"):
  `lib/whatsapp/limite.ts` lê o nível no número
  (`whatsapp_business_manager_messaging_limit`), no máximo de hora em hora, e o
  guarda com a data. O quanto já se usou a Meta não informa: o sistema conta as
  pessoas a quem mandou template fora da janela nas últimas 24 horas, pelos
  números da rede na mesma conta, e a tela diz "por este sistema". Sem resposta
  da Meta vale o último nível lido; sem nenhum, 250, e a tela avisa. No limite,
  a campanha espera a primeira das 24 horas vencer; quem tem a janela aberta não
  gasta. Prova: `e2e/campanha-whatsapp-limite.spec.ts`.
- **Antes de enviar**: o seletor de template do inbox mostra a categoria e o
  preço (`avisoDoTemplate`); marketing com a janela ABERTA vira alerta (a
  resposta digitada diria o mesmo, mais barata). A tela de templates mostra o
  preço da categoria e avisa que utilidade com cara de promoção a Meta
  reclassifica. Conectar um número oficial mostra `AVISO_DE_COBRANCA`.
- **Depois**: o status da Cloud API traz `pricing` (cobrada? categoria) e
  `errors`; `parseStatus` os lê e `updateMessageStatus` grava em `messages`
  (`cobrada`, `cobranca_categoria`, `cobranca_tipo`, `erro_codigo`,
  `erro_texto`). O `read` chega sem `pricing` e NÃO apaga o que o `delivered`
  gravou. O que foi cobrado é o que a Meta marcou (`billable`), nunca uma
  regra nossa — a regra muda (em 01/10/2026 passou a cobrar resposta acima de
  1.000), o `billable` não erra. Só os REAIS são estimados, pela tabela.
- **Configurações → Integrações**, na linha de cada número oficial (§9.8.3): o mês na Meta
  (`metrics_whatsapp_cobranca`, contando só o ENTREGUE, via
  `lib/metrics/whatsapp`) e o aviso de pagamento recusado
  (`whatsapp_pagamento_recusado`: um 131042 nos últimos 7 dias sem template
  entregue depois), com o link para o Gerenciador do WhatsApp da Meta.
- **O motivo de uma falha decide pelo CÓDIGO** (`lib/inbox/falhas.ts`,
  `falhaDoEnvio`), e fica na mensagem (`erro_texto`, que a bolha mostra). Até
  2026-10-15 a regra procurava "OAuth", "24" e "10" no texto: todo erro da
  Cloud API traz `"type":"OAuthException"`, então QUALQUER recusa virava "a
  conexão expirou" — e o 131042 mandava a rede reconectar o número quando
  faltava um cartão.
- Prova: `e2e/whatsapp-cobranca.spec.ts` (rede própria, Graph falsa com
  `falharMensagens`) e `tests/whatsapp-cobranca.test.ts`.

### 9.8.3 A saúde e o gasto do número oficial (2026-12-28)

O Heitor, 28/12: "quero desenvolver um sistema de monitoramento da saúde da
conta do whatsapp conectada na api oficial"; e, sem saldo para ler (a Meta não
tem API de saldo, e o pré-pago só existe na Índia), "uma conferencia se tem forma
de pagamento cadastradada" e "um controle de custo baseado no que foi enviado".
Desenho: `docs/superpowers/specs/2026-12-28-saude-do-whatsapp-design.md`.

- **A situação** (`lib/whatsapp/saude-regras.ts`, puro; a pior vale): "Não está
  enviando" (a Meta bloqueou, sem forma de pagamento, pagamento recusado sem
  template entregue depois, conexão recusada), "Atenção" (envio limitado,
  qualidade média ou baixa), "Tudo certo", "Não conferido".
- **Quem lê** é `conferirSaude` (`lib/whatsapp/saude.ts`), um campo por consulta:
  `health_status`, `quality_rating`, `primary_funding_id` (da conta) e o nível do
  limite. Chamam o job `whatsapp-saude` (de hora em hora), a conexão, o "Conferir
  agora" (um por minuto) e o aviso de conta da Meta. A última leitura fica em
  `whatsapp_saude`.
- **O que não se leu não vira problema.** Campo recusado fica "Não conferido"; a
  Meta fora do ar mantém o valor anterior, e a hora da tela não anda.
  A Meta omite `primary_funding_id` na conta sem pagamento e também para o token que
  não enxerga o campo: se ela já cobrou deste número e o campo nunca apareceu,
  fica "Não conferido" (`pagamentoDe`; decisão do Claude). Resposta sem `id`, ou
  que não diz se envia, vale como sem resposta.
- **O aviso** vai às Admins da rede, no sino e no celular, só na troca de
  situação: quem troca é quem avisa (`whatsapp_saude_gravar`, com a linha
  travada; compara com `avisada`). "Não conferido" não avisa.
- **O aviso de conta da Meta** (`account_update`, `account_review_update`,
  `phone_number_quality_update`, `business_capability_update`) vem sem o número:
  o webhook acha os números pela conta, confere a assinatura com o segredo deles e
  manda ler de novo. O conteúdo não decide nada.
- **A campanha por template** confere a situação gravada a cada envio e pausa com o
  motivo, sem gastar a primeira pessoa; a leitura com mais de 1 h é refeita antes.
  Continuada à mão, o problema de pagamento não a prende
  (`campanha_rodadas.continuada_em`; decisão do Claude): se não foi resolvido, a
  recusa 131042 pausa. Continuar pergunta à Meta na hora.
- **O gasto** é o da §9.8.2 (`getGastoDoWhatsapp`): o mês, o anterior inteiro e por
  categoria. O limite mensal (`whatsapp_gasto_limites`, só a Admin da rede) avisa em
  80% e em 100%, uma vez cada por mês; outro valor recomeça. Nunca segura envio.
- Prova: `tests/whatsapp-saude-regras.test.ts`, `e2e/whatsapp-saude.spec.ts`,
  `e2e/whatsapp-saude-banco.spec.ts`, `e2e/campanha-whatsapp-saude.spec.ts`.

---

## O que nunca fazer aqui

```
❌ Perguntar "qual o WhatsApp desta rede?" — a pergunta é qual DESTES, e por quê
❌ Achar "a conversa de WhatsApp da cliente" por uma consulta própria — é conversa_de_whatsapp_da_cliente (pula o número removido, acha pelo telefone)
❌ Montar o endereço do webhook ou de link público com NEXT_PUBLIC_APP_URL no servidor (é o do BUILD) — é urlDoAppDaRede() (CLINICA_URL, lido agora — D11)
❌ Decidir janela de 24h ou botão de editar por escalar de rede em vez da caixa da conversa
❌ Medir a janela de 24h na conversa quando quem envia é outra caixa
❌ Gravar config de integração com chave fora da lista do provedor, ou baseUrl não pública (SSRF)
❌ Gravar config de integração sem cifrarSegredos, ou usar um segredo lido direto do banco sem decifrarSegredos
❌ Criar chave de credencial fora de CHAVES_SECRETAS (sem-segredo.ts): ela iria à tela E ao banco em texto puro
❌ Gravar mensagem de saída sem whatsapp_number_id (texto, template e mídia levam a caixa que enviou)
❌ Criar a caixa do cadastro incorporado com os ids que o navegador mandou sem conferir com o token (/{waba}/phone_numbers)
❌ Carregar o SDK da Meta fora da tela que o usa (layout, portal, página pública) ou com logPageView — a visita vai para a Meta
❌ Pedir à Meta a sincronização da coexistência antes de gravar a caixa (o histórico chega uma vez só)
❌ Importar histórico ou mensagem do aplicativo emitindo evento de conversa (dispara automação para o passado) ou sem importada = true
❌ Gravar o formulário manual por cima da caixa do cadastro incorporado (apaga o token da Meta)
❌ Reconectar número no ar desligando a caixa antes, ou registrando de novo com PIN novo (cai se a Meta recusar)
❌ Falar com a Meta sobre um template pela "config oficial da rede" — é configDaWaba(template.waba_id)
❌ Ligar, desligar ou remover um número oficial sem acompanharCatalogos (o catálogo fica de outra conta)
❌ Apagar template NA META ao desligar um número (só daqui; na Meta é o "Apagar" do template)
❌ Apagar o RASCUNHO de template ao desligar um número (nunca foi à Meta, e religar não o traz)
❌ Oferecer ou enviar template com nao_suportado (a Meta recusa ou o cliente recebe {{1}})
❌ Deduplicar mensagem só com "procura e, se não achou, grava" (duas entregas simultâneas gravam as duas) — é o índice único e o 23505 tratado como "já estava"
❌ Ler a mensagem pelo external_id com maybeSingle sem limit(1) quando o erro dela derruba o webhook
❌ Gravar o id técnico do número (phoneNumberId) como nome da conexão — é rotuloDaConexao
❌ Importar o histórico da uazapi pelo parseInbound (ele descarta o fromMe e tira a identidade do remetente) — é lerDoHistorico
❌ Trabalho em after() com linha "em aberto" sem sinal de vida (um deploy no meio a deixa aberta e trava a próxima)
❌ Pedir o estado da conexão gerenciada sem dizer QUAL caixa (era o "Adicionar número" que reabria a conectada) — null é conexão nova
❌ Mostrar "uazapi" à rede (tela, aviso, erro que chega à tela) — é "WhatsApp Web", por nomeDoProvedor; o nome fica no código e nos dados
❌ E2E que cria instância gerenciada contra a uazapi real (cada uma é cobrada) — é a falsa, UAZAPI_BASE_URL na porta 3197
❌ Decidir o motivo de uma falha por pedaço do texto do erro ("OAuth", "24", "10") — é o código, em falhaDoEnvio
❌ Escrever preço da Meta fora de TABELA_DA_META, ou contar "cobrado" por regra nossa em vez do pricing.billable do status
❌ Tratar como problema o campo da Meta que não veio, ou decidir a situação do número pelo conteúdo do webhook de conta (ele só manda ler de novo)
❌ Teste que chama /api/cron/whatsapp-saude sem ?rede= (leria os números de todas as redes na Meta de verdade)
❌ Gravar o pricing/erro do status por cima com nulo (o "read" chega sem pricing)
❌ Chamar a action de conectar (Meta, ou qualquer passo que a pessoa não pode repetir sozinha) sem try: o erro lançado escapa, o layout recarrega em silêncio e a tela parece ter dado certo
❌ Testar "a conexão da rede" (o padrão) quando a tela fala de UM número — é testWhatsAppConnection(provider, numeroId), e o resultado diz qual número respondeu
❌ Ligar um número oficial pela credencial manual sem inscrever a WABA (subscribed_apps) nem avisar — conecta e não chega mensagem
❌ Apagar a linha de whatsapp_numbers, ou juntar as conversas do número que sai — é marcarNumeroComoRemovido (r2-cfg-06: as conversas ficam como estão)
❌ Ler os números da rede (lista, escolha de saída) sem tirar os removidos (removido_em) — getNumerosDaRede já tira
❌ Abrir conversa por outro número sem procurar a que o contato já tem nele (é abrirConversaNoNumero: a da pessoa ou do telefone, depois a nova)
```
