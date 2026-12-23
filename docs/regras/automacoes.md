# Eventos de domínio e automações

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

### 9.9 Eventos de domínio e automações

Toda ação relevante do sistema vira um fato em `domain_events` — 48 eventos
nomeados pela **intenção** (`agendamento.nao_compareceu`), catálogo tipado em
`packages/types/src/eventos.ts`. As automações assinam essa corrente.

- **O emissor mora em `lib/events/`, fora de `actions/`.** Todo export de um
  arquivo `'use server'` vira endpoint público, e um gravador exposto assim
  deixaria qualquer cliente forjar a corrente que dispara as automações. Vale
  igual para o motor: em `actions/automacoes.ts` só entra LEITURA.
- **Acrescentar nome ao catálogo sem emissor quebra o teste** — de propósito:
  catálogo prometendo evento que ninguém emite faz a automação ser montada e
  nunca disparar.
- **"O que já aconteceu" mora nas Automações** (CF2, docs/revisao.md —
  2026-11-16): a corrente e o catálogo (quantas vezes cada fato ocorreu, os
  que nunca ocorreram) em `/admin/automacoes/eventos`, ao lado da lista das
  automações (`VistasDasAutomacoes`), com o módulo DELAS (`automations` em
  Ver — `listarEventosDeDominio` e `resumoDoCatalogo` conferem isso — e "A
  rede inteira": essas duas e todas as leituras de `actions/automacoes.ts`
  passam por `assertDaRede`, pela D-2 abaixo; AUT-02 da varredura de 18/11,
  prova `e2e/automacoes-so-da-rede.spec.ts`). Quem vê abre, no editor,
  Execuções, Versões e Limites (só leitura — AUT-03 da varredura de 18/11);
  o ensaio, o voltar versão, salvar e ligar são só da Admin da rede (o
  Heitor, 18/11: "Configuração da rede toda só pela conta admin"). As
  Automações e o Marketing têm só "Sem acesso" e "Ver" (Q02, revisão de
  24/11): o Gerenciar gravado vale Ver (`nivelAceito`, `plataforma.md`). Era a
  aba Eventos de Configurações (`settings` em Gerenciar); `?tab=eventos` nos
  dois portais leva para lá (`redirect`), e a busca acha "Automações → O que
  já aconteceu". Prova: `e2e/configuracoes-grupos-e-eventos.spec.ts`.
  **A linha do fato fala português** (A1 da 52ª; princípio 7): a situação
  sai pelo nome da tela (`situacaoDoFato`: o do plano no fato de plano, o
  da agenda nos outros — "Concluído", nunca "COMPLETED"), e os fatos da
  cliente são "Cliente cadastrada", "Cadastro da cliente alterado",
  "Cliente arquivada" (o verbo da ficha) e "Cliente reativada" (decisão do
  Claude, 30/11). Prova: `tests/automacoes-o-que-ja-aconteceu-em-portugues.test.ts`.
  O campo alterado sai pelo nome da ficha da cliente ("alterou: CPF", nunca
  "document"; `ROTULO_DO_CAMPO_DA_FICHA`) e o dinheiro pelo `formatBRL`, com os
  centavos (A4 e A5 da 57ª; XF-03; `lib/automacoes/resumo-do-fato.ts`). Prova:
  `tests/automacoes-o-que-ja-aconteceu-campos-e-dinheiro.test.ts`.
- **A ficha de saúde respondida pela CLIENTE vira `anamnese.respondida`** (D1
  da 57ª; AU-02, GT-04, FI-11): pelo app ou pelo link, dentro de
  `gravarAnamneseGeral`, por `emitirEventoClinico` com o ator `cliente`, o
  agendamento e a unidade do pré-atendimento e o nome da ficha (nada das
  respostas). Uma vez por resposta: a chave é
  `anamnese.respondida:<pré-atendimento>`. A equipe gravando a ficha de saúde
  não emite por esse caminho (o fato da equipe segue sendo o da ficha do
  atendimento). Prova: `tests/ficha-de-saude-da-cliente-vira-fato.test.ts`,
  `e2e/ficha-de-saude-da-cliente-vira-fato.spec.ts`.
- **A corrente e as execuções não se leem sem as Automações** (varredura de
  18/11, do Claude, pelo F63 e pelo "Realtime … assina um SINAL" do
  CLAUDE.md §4): pela sessão, `domain_events`, `automation_runs`,
  `automation_run_steps`, `automations` e `automation_versions` só se leem
  com as Automações em Ver e "A rede inteira" (`private.sessao_ve_o_modulo`,
  migration `20261124400002`) — antes qualquer membro da rede lia a corrente
  inteira, com o texto da mensagem recebida (`conversa.mensagem_recebida`)
  de quem não tem o CRM. As telas (`/admin/automacoes` e
  `/admin/automacoes/eventos`) escutam `automacoes_sinais` (uma linha por
  rede, sem conteúdo, marcada por gatilho no fato novo, na execução e na
  automação — `20261124400001`) e recarregam pelo servidor; `domain_events` e
  `automation_runs` saíram da publicação do Realtime. Prova:
  `e2e/rls-sessao-so-le-prontuario-e-automacoes.spec.ts`,
  `tests/sessao-so-le-prontuario-e-automacoes.test.ts`.
- **Retenção de 30 dias.** A corrente é uma janela, não arquivo: automação que
  precise olhar mais para trás consulta o dado de negócio.
- **Eventos clínicos não carregam conteúdo clínico**, e o contexto da automação
  também não hidrata prontuário. A automação avisa que a ficha chegou; quem
  precisa do conteúdo abre o prontuário, com a permissão que ele exige.
- `pagamento.*`, `estoque.*`, `comissao.liberada`, `comissao.paga` e `lead.cliente_comprou` saem de GATILHO ou função no banco (`origem: 'banco'`, sem
  ator), porque esses fatos nascem em cinco ou seis lugares do código e
  instrumentar um a um é garantir esquecer o próximo.
- **`pacote.sessao_usada` sai dos DOIS lados**: da conclusão (app,
  `emitirSessaoDePacoteUsada`) e da desistência no meio (gatilho
  `pre_pago_libera`, `origem: 'banco'`, migration `20261124250002`), com os
  mesmos campos e a mesma chave (`pacote.sessao_usada:<agendamento>`): um
  atendimento não gera dois consumos. Decisão do Claude pelos princípios — a
  desistência gasta a sessão (o Heitor, 18/11), e a automação de "acabou,
  renove" precisa ver isso. Prova:
  `e2e/atendimento-desistencia-evento-do-pacote.spec.ts`.
- **`lead.cliente_comprou`**: a cliente ligada a uma oportunidade ABERTA (e
  criada antes da compra) comprou — o pacote, o pré-pago e o plano no
  PRIMEIRO recebimento pago (o pacote trazido de fora não é venda)
  (migrations `20261124100001`, `20261124700001`, `20270206100001` e
  `20270206200001`; uma
  linha por oportunidade e por compra). O pacote vendido "a receber" disparava
  na venda (Conferência 2, GT-08); o Heitor, 17/12: "pode igualar o pacote ao
  plano" — o gatilho é `trg_lead_cliente_comprou_pacote_pago`, no primeiro
  lançamento de receita PAGO do pacote, na data do pagamento. Prova:
  `e2e/crm-pacote-comprou-no-pagamento.spec.ts`. O pré-pago também disparava
  na venda; o Heitor, 17/12 (R110): "Iguala o pré-pago ao plano" — o gatilho é
  `trg_lead_cliente_comprou_pre_pago_pago`, pela mesma régua. Prova:
  `e2e/crm-pre-pago-comprou-no-pagamento.spec.ts`. O plano nascia no aceite (`aceito_em`, regra do Claude), e o aceite
  não tem dinheiro; o Heitor, 18/11: "Uma coisa só foi vendida se foi paga."
  — o gatilho é o do lançamento de receita PAGO do plano
  (`trg_lead_cliente_comprou_plano_pago`, o primeiro que vale: sem o estorno
  nem o estornado; a parcela a receber não conta). Traz o nome, a
  etapa, o funil, quem cuida (`responsavelId`), o que comprou e quando. É o
  gatilho do modelo "Marque o ganho", que saiu do cron do CRM (auditoria das
  regras, 2026-11-18; r2-cfg-04: "toda e qualquer automação deve ser feita
  através dos módulos de automações"). O card não anda: o modelo só avisa.
- **O fato do banco dispara automação pelo cron** (C2 do levantamento das
  regras, F69). Nenhum `emitirEvento` despacha o que o gatilho SQL grava: até
  a F69 a automação "Pagamento recebido → avisar" passava no ensaio e nunca
  disparava. O cron de 5 minutos (`despacharFatosDoBanco`,
  `lib/automacoes/cron.ts`) lê os de `origem = 'banco'` com `despachado_em`
  nulo do último dia e REIVINDICA o lote (`despachado_em` de nulo para agora,
  numa escrita só, contando as linhas devolvidas) antes de `despacharEvento` —
  duas passagens juntas criam uma execução só (e o índice único
  `(automation_id, evento_id)` segura a segunda de qualquer jeito). Atraso: até
  5 minutos. A migration `20261112006901` marcou os fatos anteriores como
  despachados (não disparam de uma vez).
  - **A fila se DRENA, não é um lote por passagem** (F71, a completa de
    2026-11-12): eram 50 fatos por passagem, do mais velho para o mais novo, e
    com mais de 50 a cada 5 minutos a fila crescia sem fim e o fato novo nunca
    disparava (115 parados no banco). As filas do cron passam por
    `drenarEmLotes` (`lib/cron/drenar.ts`): lote atrás de lote até esvaziar ou
    até o orçamento da passagem (15 s por fila). Os fatos e as retomadas usam
    a mesma regra; nas retomadas, o run que falhou nesta passagem fica de fora
    pelo `fim_em` (uma tentativa por passagem) e a rede bloqueada sai da busca.
    O fato que nenhuma automação ligada assina não vai ao motor (uma leitura
    das automações por lote). Prova: `tests/cron-drena-a-fila.test.ts`.
  - **O suporte: só o fato que o SUPORTE gravou não dispara** (C2 que sobrou,
    F71; CLAUDE.md §14). O suporte grava pelo cliente de serviço, e o gatilho
    SQL não sabia quem gravou: até a F71 o cron calava todo fato ocorrido com
    uma sessão de suporte ativa na rede, inclusive o pagamento que a equipe
    recebeu no mesmo período. Agora toda ESCRITA do cliente de serviço numa
    requisição da sessão de suporte leva o cabeçalho `x-bellaris-suporte-sessao`
    (`comMarcaDoSuporte`, `packages/nucleo/src/lib/supabase/marca-do-suporte.ts`,
    no `createAdminClient`), e o gatilho `trg_domain_events_marca_do_suporte`
    (migration `20261112007102`) grava `suporte_sessao_id` no fato — só com a
    chave de serviço e só para uma sessão da MESMA rede. O cron deixa de lado
    o fato com a marca; o resto dispara.
  Prova: `e2e/automacoes-fatos-do-banco.spec.ts`,
  `e2e/automacoes-fatos-do-banco-suporte.spec.ts`,
  `tests/suporte-marca-no-cliente-de-servico.test.ts`.
- **`pagamento.estornado` é só do que estava PAGO** (achado da F2b,
  migration `20261101001003`): a parcela nunca paga que cai como
  `Estornada` (o crediário que o cancelamento do pacote derruba, a venda de
  produto toda a receber cancelada) não emite — uma automação nesse evento
  avisaria a cliente de um estorno que não houve. Prova:
  `e2e/financeiro-estorno-evento.spec.ts`.
- **O estorno EM PARTE também é o fato `pagamento.estornado`** (D4 da 59ª;
  decisão do Claude, 02/12, Decisão 13 da 59ª, pela GT-01): ele devolve
  dinheiro de um pagamento pago, e o pagamento não vira `Estornada`. O fato
  sai do contra-lançamento (`estorno_de`), no fim da transação
  (`private.fato_do_estorno_parcial`, gatilho adiado, migration
  `20270108300001`): com o pagamento marcado `Estornada` foi o inteiro (o
  fato dele já saiu); sem a marca, sai um fato por estorno parcial, com o
  valor que voltou (`dados.valor`, `dados.parcial`). Prova:
  `e2e/financeiro-estorno-evento.spec.ts`, `tests/estorno-parcial-vira-fato.test.ts`.
- **A campanha sai por aviso no celular, por WhatsApp ou pelos dois** (o
  Heitor, 2026-12-23: "pensando na flexibilidade e na garantia de entrega,
  podemos manter a selecao dos dois canais mesmo"; substitui a D-3 de 29/10,
  "O WhatsApp fica para o futuro."). Com os dois, a cliente recebe nos dois. O
  WhatsApp tem as regras dele em "A campanha por WhatsApp", abaixo. O aviso
  chega a quem tem um aparelho registrado (`push_tokens`, o app;
  `web_push_subscriptions`, o navegador) e fica no sino do portal. A criação
  escolhe os canais (`<CanaisDaCampanha>`), a lista e o detalhe os dizem
  (`nomeDosCanais`), e com o aviso no celular o público mostra os dois números:
  quantas no público e quantas RECEBEM (`publico_com_aparelho`, o mesmo
  critério do disparo). Prova: `e2e/campanha-aviso-no-celular.spec.ts`.
  **Sem aparelho, não conta como enviada** (D9, decisão do Claude, 25/11;
  princípio 3 e NC-06): o envio da cliente sem aparelho com os avisos ligados
  fica `GUARDADA` (no sino), não `SENT`, e não entra no `total_sent`; o
  detalhe da campanha mostra o sino aceso (`<SinoOuCelular>`, abaixo), com a Dica de "Últimos envios"
  (`lib/notifications/envio-da-campanha.ts`; teste
  `tests/campanha-envio-sem-aparelho.test.ts`). A coluna "Enviadas" da lista
  tem a mesma dica (A18 da 32ª; princípio 7), da mesma fonte
  (`DICA_DOS_ENVIOS`, `lib/notifications/dica-dos-envios.ts`; teste
  `tests/campanha-lista-explica-enviadas.test.ts`).
  **O canal tem um nome só** (A25 da 30ª; princípio 3): o detalhe dizia
  "In-app" na linha "Canal" e "Aviso no celular" no aviso; é "Aviso no
  celular" nos dois. Prova: `tests/campanha-canal-e-data-de-todo-ano.test.ts`.
  **Os exemplos do nome e do título são do Dia das Mães** (o Heitor, 25/11,
  escolheu "Exemplos do Dia das Mães"): "ex: Dia das Mães" e "ex: Feliz Dia
  das Mães, {{first_name}}!" — o aniversário não é campanha (é o modelo das
  Automações). Os E2E acham os dois campos por esses exemplos. Prova: o mesmo
  teste.
- **Não há gatilho "Retorno vencendo"** (aut-04, 2026-11-02): o
  `agendamento.retorno_vencendo` e o cron `retornos` saíram com o "Retorno em N
  dias" (`atendimento.md` §10). O retorno é um agendamento novo; o gatilho de
  quem quer avisar é o do próprio agendamento.
- **Campanha ≠ automação.** Campanha é disparo em massa por público; automação
  é reação a um fato. São dois produtos, e nada migra de um para o outro.
- **A campanha é Imediata ou Agendada** (MK1 da revisão do Heitor,
  2026-11-14). A Agendada sai numa data e hora (uma vez) ou TODO ANO numa
  data (o Dia das Mães: `trigger_type = 'ANNUAL_DATE'`, sai no dia a partir
  das 09:00 da rede e segue ativa para o ano seguinte). O tipo "Automática"
  saiu: cada gatilho de cliente dela (aniversário, lembrete do agendamento,
  pós-visita, vencimento de pacote, confirmação, cancelamento, pontos de
  fidelidade) é um MODELO nas Automações, que nasce desligado (princípio 6) —
  a tela da campanha diz onde eles estão (`[data-gatilhos-nas-automacoes]`,
  `GATILHOS_QUE_VIRARAM_MODELO`, com o link a quem vê as Automações). A regra
  mora em `recusaDoTipoDaCampanha` (`lib/notifications/tipo-da-campanha.ts`),
  que `createCampaign`, `updateCampaign` e `activateCampaign` chamam, e no
  banco (`notification_campaigns_tipo` e `notification_campaigns_gatilho`,
  migration `20261115700001`, que também converteu as antigas: a data anual
  "Automática" virou Agendada todo ano; as de gatilho de cliente foram
  arquivadas — não havia nenhuma). Prova:
  `e2e/campanha-imediata-ou-agendada.spec.ts`, `e2e/campanha-data-anual.spec.ts`,
  `tests/campanha-imediata-ou-agendada.test.ts`.
- **A fila do motor é `automation_runs`**, no Postgres — não há broker no
  projeto. O disparo é imediato (`after()`); o cron recolhe o que espera, o que
  falhou e o que é de tempo.
  - ⚠️ **Tirar trabalho da fila exige REIVINDICAR a linha**, não só selecionar.
    `retomarPendentes` faz isso com um compare-and-swap em `tentativas`
    (`.eq('tentativas', lido)`) que, na MESMA escrita, põe o run em `rodando`
    (só se ainda estiver `esperando`/`falhou`). Sem tirar da fila, a passagem
    que lesse DEPOIS da reivindicação via o run ainda esperando, com a
    tentativa já somada, e o CAS dela também passava (2026-09-30). E
    `dispararAgendas` com um em
    `ultimo_disparo_agenda`: quem escreve primeiro leva, e quem não muda linha
    nenhuma passa adiante. Sem isso, duas passagens concorrentes do cron —
    normal, porque o serviço roda de 5 em 5 minutos e uma fila grande passa
    disso — executam o MESMO run duas vezes. Num aviso é ruído; numa ação de
    mensagem é o cliente recebendo a mesma coisa duas vezes.
- **O gatilho de tempo tem duas famílias**: intervalo (`minutos`, `horas`, conta
  a partir do último disparo) e relógio (`diaria`/`semanal`/`mensal`, num
  horário do dia). Cada uma usa o seu campo — `intervalo` ou `hora` — e o outro
  não vai para o grafo. **O piso do intervalo é `INTERVALO_MINIMO_MIN` (5 min),
  que é o ritmo do cron**: prometer menos é prometer o que o relógio não
  entrega. Quem controla a repetição é `automations.ultimo_disparo_agenda`, e a
  marca é gravada ANTES de executar, conferindo quantas linhas mudou.
  **O dia do mês vai de 1 a 31** (decisão do Claude, 25/11, pelos princípios 2
  e 3; o Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser
  feito."). Ia só até 28 — escolha do Claude na fase 4 (23/09), sem fala do
  Heitor —, e só no HTML. O motor (`estaNaHora`) dispara só no dia certo: no
  mês que não tem aquele dia, não dispara. A tela diz isso no 29, no 30 e no 31
  (`dicaDoDiaDoMes`, `lib/automacoes/dia-do-mes.ts`: "Fevereiro, abril, junho,
  setembro e novembro não têm o dia 31: nesses meses a automação não
  dispara."); só o dia que não existe em mês nenhum (0, 32, fracionário) não
  liga (`recusaDoDiaDoMes`, na validação). Prova:
  `tests/automacoes-vale-o-numero-que-a-rede-escolheu.test.ts`.
- **Cada salvamento deixa um retrato em `automation_versions`** (os últimos 30).
  Voltar para uma versão **carrega** o fluxo dela no editor e não grava nada —
  salvar continua sendo explícito, e o retrato de onde se veio permanece. O
  histórico é append-only: restaurar gera a versão seguinte, nunca apaga.
- **Três travas contra o anel**: origem `'automacao'`, `profundidade` com teto
  de 3, e índice único `(automation_id, evento_id)`. Ação de automação que
  emite evento **passa a profundidade adiante** — sem isso, um grafo em anel
  manda mensagem ao cliente em laço.
- **Tudo se propaga.** O contexto da execução carrega o payload do gatilho
  (`evento.dados.*`) e **o que cada passo deixou** (`passos.<nome do passo>.*`);
  qualquer node à frente lê os dois, em condição ou em `{{variável}}`.
  - O **nome do passo** (`NoDoGrafo.nome`) é a chave — por isso ele é único no
    grafo e a validação recusa nome repetido ou referência a passo que não é
    antecessor. Renomear depois de citar quebra a referência, e é o validador
    que avisa. O campo "Nome do passo" recusa o nome de outro passo ali mesmo,
    "Já existe um passo com esse nome.", e não o grava (A3 da 63ª; ED-02,
    princípio 7; decisão do Claude, 02/12; `nomeRepetido`, pela chave). Prova:
    `tests/automacoes-nome-de-passo-repetido.test.ts`.
  - **Os avisos do editor citam o passo pelo nome** (o Heitor, 17/12, fora da
    lista: "Corrigir"): com "Avisar a equipe" e "Avisar a equipe 2" sem
    mensagem, as duas linhas diziam 'Falta a mensagem em "Avisar a equipe".',
    o tipo do passo. Toda frase de `validarGrafo` usa `nomeDoPasso` (o nome
    gravado; sem ele, o tipo numerado quando repete). Prova:
    `tests/automacoes-avisos-pelo-nome-do-passo.test.ts`.
  - **O que cada node produz se declara em `DADOS_DO_NO`**, e o que cada evento
    carrega em `CAMPOS_DO_EVENTO` (`packages/types`). Node ou evento sem
    entrada ali funciona, mas fica invisível para quem monta o fluxo — que é o
    mesmo erro mudo do gatilho que nunca dispara.
  - A tela soma a essas listas os campos **vistos no último fato real**
    (`amostraDoEvento`): `dados` tem índice livre e nenhum catálogo cobre tudo.
  - **Renomear um passo reescreve quem o citava** (`renomearPasso`). A troca é
    por segmento inteiro: renomear "Mandar mensagem" não pode mexer no que cita
    "Mandar mensagem 2".
- **Campo de condição aceita EXPRESSÃO**, não só caminho — decisão do Heitor em
  2026-09-24, que abriu o "condição é construtor, não linguagem" original. A
  lista de campos continua sendo o caminho normal da tela; a expressão é a saída
  para o que ela não cobre.
  - `lib/automacoes/expressao.ts` é o avaliador: analisador próprio, **sem
    `eval` e sem `new Function`**. O texto vem do banco e roda no servidor
    dentro do motor — ali um `new Function` seria execução remota de código a um
    `update` de distância. Funções só as da lista fechada; `__proto__`,
    `constructor` e `prototype` não são navegáveis.
  - **Expressão quebrada devolve vazio, não derruba o run** — parar um fluxo no
    meio dos efeitos por um erro de digitação seria pior. Quem reclama é o
    validador, antes de ativar.
  - Toda leitura de campo passa por `valorDoCampo`, e toda hidratação por
    `caminhosDoCampo`: ler à mão com `lerCaminho` volta a ignorar expressões, e
    o texto sai vazio sem nada explicar.
- **A entidade que não carrega faz o passo FALHAR** (D3 da 16ª simulação):
  com o fato apontando para um agendamento (um cliente, uma oportunidade…)
  que a hidratação não leu — a consulta deu erro ou não achou —, `hidratar`
  lança "Não consegui carregar o agendamento do fato: …", e o motor grava o
  passo e a execução como `falhou`, com o motivo; a mensagem não sai. E a
  regra sobre uma entidade ausente só vale para "vazio": o status nulo não
  passa em "não está em" (o lembrete saía ao agendamento CANCELADO, com o
  procedimento e a hora em branco). O embed do profissional no agendamento
  vai pela chave nomeada (`users!appointments_professional_id_fkey(name)`):
  `users(name)` é ambíguo (PGRST201) e derrubava a leitura inteira.
  Prova: `tests/automacoes-falha-fechada.test.ts`, `e2e/automacoes-defeitos-da-16.spec.ts`.
- **A oportunidade de um fato de CONVERSA vem da conversa** (`contexto.ts`,
  `oportunidadeDaConversa`): os eventos de conversa não carregam `leadId`, então
  o motor usa a ligada à thread (`conversations.lead_id`) e, sem ela, a aberta
  mais recente da PESSOA. Até 2026-09-27 mover etapa, desfecho, responsável e
  anotar num fluxo de "mensagem recebida" terminavam sempre em "sem
  oportunidade" — e o editor oferecia os quatro.
- **A oportunidade de um fato de CLIENTE vem da cliente** (crm-05, 2026-11-03;
  `oportunidadeDaCliente`): sem `leadId` no fato e sem conversa, é a
  oportunidade ABERTA mais recente da cliente (`dados.clienteId`) — ganho e
  perdido não entram. O `agendamento.criado` leva o `leadId` da oportunidade
  a que o agendamento se ligou (o card por onde se agendou). É o que deixa a
  rede montar o movimento que o sistema deixou de fazer sozinho
  ("Agendamento criado → Mover de etapa", "Atendimento concluído → Mover para
  Fechado"): "não existe movimento automático padrão nos funis" (`crm-inbox.md`).
  O modelo "Agendou: o card muda de etapa" (`agendou-move-o-card`) nasce com a
  etapa vazia — a validação não deixa ligar até a rede escolher a do funil
  dela. **Ele nasce DESLIGADO e só se a rede o pedir** (r2-cfg-04, o
  Heitor em 2026-11-03: "pode manter o modelo, desativado, rede usa se
  quiser"): não há semente de automação na rede nova (`semearRede`,
  `crm_funil_padrao` e os gatilhos de `tenants` não criam automação); ele só
  existe quando alguém escolhe "Usar um modelo", e nasce RASCUNHO, como todo
  modelo. Em 03/11 nenhuma rede real o tinha (a única automação de mover
  etapa fora das `[e2e]` é um rascunho da Bellaris Clinic de 24/09). Prova: `e2e/crm-agendar-liga-oportunidade.spec.ts`,
  `tests/automacoes-modelos.test.ts`.
- **"Avisar a equipe" pode avisar "Quem cuida da oportunidade"** (`alvo:
  'responsavel'`, 2026-11-18): o responsável do card do fato (ou o hidratado
  pelo lead do contexto). Sem responsável, não avisa ninguém e o histórico diz
  "A oportunidade não tem responsável." O aviso abre o card (`?lead=`, no
  portal da pessoa). Prova: `tests/marque-o-ganho-vira-automacao.test.ts`.
- **"Definir responsável"** (`acao.atribuir`) usa o núcleo da tela,
  `trocarResponsavelCore` (`lib/crm/responsavel.ts`): a pessoa é da rede e
  ATIVA, e a linha do tempo diz de quem para quem (até 2026-10-09 o "de" era
  sempre vazio). Regra do responsável em `crm-inbox.md`.
- O node guarda o desfecho em português (`ganho`/`perdido`); a etapa, no
  código do banco (`WON`/`LOST`). Comparar os dois direto nunca acha etapa.
  No "Se", o desfecho da etapa do fato se escolhe pelo nome (Aberta, Ganha,
  Perdida — `DESFECHOS_DA_ETAPA`) e grava o código; a etapa (`etapaNome`,
  `deEtapaNome`, `lead.etapa`) sai da lista das etapas da rede, por funil, e
  grava o nome (A27 da 32ª; princípio 7; `CAMPOS_DE_ETAPA`). Prova:
  `tests/automacoes-se-em-portugues.test.ts`.
- **O seletor mostra o que está NA CONFIG** (D16, 2026-10-28): o passo "Mandar mensagem" nasce
  com `canal: 'whatsapp'` gravado (`configPadrao`, `lib/automacoes/ids.ts`); o salvo sem canal mostra
  "Escolha o canal…" — nunca um WhatsApp que a config não tem (a validação continua exigindo o canal).
  Prova: `e2e/automacoes-canal-gravado.spec.ts`.
- **Modelos prontos são OPÇÃO, ao lado do "Nova automação"** (D-4, decisão do
  Heitor, 2026-10-29): "Nova automação" continua começando vazia; "Usar um
  modelo" lista `MODELOS_DE_AUTOMACAO` (`lib/automacoes/modelos.ts` —
  aniversário, retorno depois do atendimento, lembrete antes do agendamento,
  reativação, desde o crm-05 "Agendou: o card muda de etapa" e, desde o AU1
  (2026-11-14), os que vieram da campanha automática: **vencimento de
  pacote** (todo dia às 09:00, "Buscar clientes" com o pacote vencendo daqui
  a 7 dias), **confirmação** (`agendamento.confirmado`), **cancelamento**
  (`agendamento.cancelado`) e **pontos de fidelidade**
  (`fidelidade.pontos_ganhos`, com os pontos e o saldo do fato) e, desde a
  auditoria das regras (2026-11-18), **Marque o ganho** (`lead.cliente_comprou`
  → "Avisar a equipe" a "Quem cuida da oportunidade", o lembrete que o cron
  do CRM mandava a todas as redes)) e
  `criarAutomacaoDeModelo` grava o grafo DO SERVIDOR (o navegador manda só a
  chave), em RASCUNHO, para a rede revisar. O texto do modelo usa as
  variáveis pelo nome que o editor oferece (`{{agendamento.procedimento}}`; o
  de retorno trazia `{{evento.dados.procedimentoNome}}` — A15 da 38ª, ED-08),
  e o texto antigo das redes que já o criaram continua resolvendo. O procedimento fica no passo
  "Se", nunca no gatilho. Modelo novo usa só nodes e eventos do catálogo, e
  nasce com tudo ligado (`tests/automacoes-modelos.test.ts` confere).
- **Regra do "Se" sem valor não liga** (D-4): "Procedimento é ___" nunca é
  verdade; o validador acusa erro em toda regra que compara (tudo menos "está
  vazio"/"está preenchido") sem valor. É o que segura o modelo de retorno até
  a rede escolher o procedimento. Prova: `e2e/automacoes-modelos.spec.ts`.
- **Sem WhatsApp conectado, a mensagem vai como aviso no celular** (A14 da 5ª
  simulação, 2026-11-03). "Conectado" = um `whatsapp_numbers` ATIVO da rede
  (`redeTemWhatsapp`, `lib/automacoes/canal-da-rede.ts`, só no servidor). A
  janela de modelos avisa, e o modelo nasce com `canal: 'push'`
  (`semWhatsapp`, `lib/automacoes/modelos.ts`). O passo "Mandar mensagem"
  ganhou o canal **Aviso no celular (push)** — `notifyClient`: o sino do
  portal, o app e o navegador da cliente, sem conversa (a resposta não chega
  no inbox); o título é o nome da rede. O passo em WhatsApp numa rede sem
  número mostra o aviso com "Mandar como aviso no celular".
  No aviso no celular o texto não pede resposta (A10 da 17ª simulação: a
  resposta não chega a lugar nenhum): o modelo e o "Mandar como aviso no
  celular" tiram o "É só responder esta mensagem" (`semPedirResposta`).
  Prova: `tests/atritos-da-17-cadastros.test.ts`.
- **O painel do "Mandar mensagem" não explica o passo** (A18 da 38ª; o Heitor,
  26/11: "Ser intuitivo é justamente o contrario, ser facil de usar mesmo sem
  muitas explicações."; princípio 7). A ordem é o canal, a mensagem, "Para
  quem não tem conversa aberta" e o modelo aprovado; os parágrafos sobre o
  aviso no celular, a conversa aberta, as 24 horas e as variáveis do modelo
  saíram (o canal "Aviso no celular (push)" e o modelo "(fora das 24 horas)"
  dizem). Fica o estado: a rede sem WhatsApp e, no "Abrir pelo número padrão",
  por onde abre e o risco. Prova:
  `tests/automacoes-painel-da-mensagem-sem-paragrafo.test.ts`.
- **A automação e a cliente SEM conversa aberta** (H1 do levantamento das
  regras, o Heitor, 2026-11-11, opção d, com a a valendo já; princípios 1, 3
  e 6). O "Mandar mensagem" em WhatsApp só fala numa conversa já aberta e
  ligada à ficha (e, na API oficial, com a janela de 24 h aberta); nunca abre
  conversa nova sozinho — só se a rede escolheu no passo "Abrir pelo número
  padrão" (R10, abaixo). **Já:** antes de ligar, a tela diz quantas clientes
  vão receber — "Hoje a busca acharia 40 clientes, e 12 têm conversa aberta
  no WhatsApp." **Depois:** o passo ganha "Para quem não tem conversa
  aberta", desligado por padrão — ( ) Não mandar · ( ) Abrir pelo número
  padrão · ( ) Mandar como aviso no celular. Abrir pelo número padrão é a
  rede escolhendo correr o risco de banimento do WhatsApp Web; na API
  oficial pede um modelo aprovado (as três existem desde 26/11: R10, abaixo). A conta é `contarAntesDeLigar` (`actions/automacoes.ts`):
  a busca do passo "Buscar clientes" (com o teto) e, entre as achadas, as que
  têm a conversa (`publico_com_conversa`, a mesma régua do envio — §9.8.0 de
  `whatsapp-push.md`); sem o passo de busca, as clientes ativas da rede. A
  janela "Ligar a automação?" (`[data-antes-de-ligar]`) abre para **todo fluxo
  que chega à cliente** — o passo "Mandar mensagem" por qualquer canal, o
  aviso no celular incluído (A10 da 14ª, F71: o modelo da rede sem WhatsApp
  nasce em push e ligava calado); no push, a conta é de quem tem o aparelho
  (`publico_com_aparelho`, a régua do disparo da campanha): "Hoje a busca
  acharia 3 clientes, e 1 vai receber o aviso no celular." Avisar a equipe,
  tag, etapa e anotar não chegam à cliente e ligam direto. A regra é UMA,
  `lib/automacoes/antes-de-ligar.ts` (`canaisParaACliente`, o texto e a frase
  de cada canal); "Agora não" não liga. Prova:
  `e2e/automacoes-antes-de-ligar-push.spec.ts`,
  `tests/automacoes-antes-de-ligar.test.ts`. (C65 entregue na F69.)
  **O "Depois", em parte (D6 da 32ª simulação, 26/11):** o passo em
  WhatsApp, Instagram ou Messenger tem "Para quem não tem conversa aberta"
  (`ConfigAcaoMensagem.semConversa`): **Não mandar** (o padrão, princípio 6)
  ou **Mandar como aviso no celular** — a cliente sem a conversa recebe o
  texto pelo `notifyClient`, sem o "É só responder" (`semPedirResposta`), e
  sem acesso ao app ou sem aparelho fica guardado no sino (`mandarMensagem`,
  `lib/automacoes/acoes-mensagem.ts`). O card do passo diz "sem conversa:
  aviso no celular", e a janela de ligar diz "Quem não tem conversa aberta
  recebe como aviso no celular" (`semConversaVaiNoCelular`). Prova:
  `tests/automacoes-sem-conversa-aberta.test.ts`. O "padrão da rede" de
  `whatsapp-push.md` §9.8.0 ("é por ele que sai tudo que o SISTEMA inicia")
  não abre conversa pela automação enquanto essa opção estiver desligada.
- **"Abrir pelo número padrão" e o modelo aprovado na automação** (o Heitor,
  26/11, página de perguntas, R10: "Está no escopo: construir (com os modelos
  aprovados pela Meta na automação)"; AX-06). A terceira opção de "Para quem
  não tem conversa aberta", **só no WhatsApp** (em Instagram e Messenger o
  validador recusa: "…só existe no WhatsApp…"), desligada por padrão
  (princípio 6). A cliente sem conversa recebe pelo número padrão ATIVO da
  rede (`numeroPadraoDaRede`, nunca "o primeiro ativo"); a conversa nasce no
  inbox, na caixa do padrão, ligada à ficha, com a mensagem
  (`conversaNoNumero`, `lib/automacoes/abrir-pelo-padrao.ts`):
  - **No WhatsApp Web (uazapi)** sai o texto do passo. Mandar a primeira
    mensagem a quem não escreveu é a rede escolhendo correr o risco de o
    WhatsApp banir o número, e o painel do passo diz isso.
  - **Na Cloud API** sai o **modelo aprovado** escolhido no passo
    (`templateId` + `variaveisDoTemplate`): só os APROVADOS que o sistema
    monta (`nao_suportado` nulo) da conta (WABA) do número padrão
    (`modelosDoNumeroPadrao`). Cada variável do modelo recebe um texto com as
    variáveis da automação (`{{cliente.nome}}`), conferido como o texto do
    passo — variável desconhecida não salva (`validar.ts`, `textosDoNo`).
    Sem modelo, com um modelo que não é aprovado da conta do padrão, ou com
    variável do modelo vazia, a automação **não liga** (e a ligada não salva:
    `problemasDaAberturaNaRede`, em `salvarAutomacao` e
    `mudarStatusDaAutomacao`); sem número padrão, também não. Na hora, a
    variável sem o dado não sai em branco: o passo não manda e diz "Faltou o
    dado de …" (princípio 4).
  - Valem todos os limites do "Mandar mensagem": o silêncio e o teto (EV-05),
    a rede bloqueada (EV-12), o suporte não manda. A conversa encerrada do
    padrão reabre; a do celular da cliente que no padrão é de OUTRA ficha não
    se mistura: o passo não manda e diz por quê (decisões do Claude, 26/11).
  - **O modelo também vale fora das 24 horas** (o Heitor, 26/11, na página de
    perguntas, R12: "Fica: o modelo sai também na conversa que já existe, fora
    das 24 horas"; era decisão do Claude do mesmo dia): na conversa que
    existe, com a janela fechada na API oficial, sai o modelo do passo; sem
    ele, o passo não manda e diz "…a Meta só aceita um modelo aprovado:
    escolha um no passo.".
  - A execução diz "(abriu a conversa pelo número padrão)" e "o modelo
    aprovado"; o card, "sem conversa: abre pelo número padrão"; a janela de
    ligar, "Quem não tem conversa aberta recebe pelo número padrão, numa
    conversa nova." (`semConversaAbrePeloPadrao`). O envio do modelo é o
    mesmo do inbox (`enviarModeloNaConversa`, `lib/inbox/enviar.ts`, que o
    `sendTemplateMessage` passou a usar). Prova:
    `tests/automacoes-abrir-pelo-numero-padrao.test.ts` (com o provedor
    falso: o envio de verdade à Meta não se prova aqui).
    **A que abriu a conversa e não conseguiu mandar diz as duas coisas** (A16
    da 38ª; princípio 3): "Mandar mensagem: abriu a conversa pelo número
    padrão (Recepção), mas não conseguiu mandar a mensagem (o número não
    respondeu)." — também nas tentativas seguintes (`erroDaAbertura`,
    `lib/automacoes/em-portugues.ts`). O painel do passo diz, curto, por onde
    abre e o risco: "Abre pelo número Recepção (WhatsApp Web). Risco de o
    WhatsApp banir o número." (A18 da 38ª, abaixo). Prova:
    `tests/automacoes-mensagem-que-falhou.test.ts`.
- **O lembrete antes do agendamento lembra o agendado E o confirmado** (D15
  do levantamento das regras, 2026-11-11; princípio 3): lembrar também o não
  confirmado é o comportamento útil. Desde o MK1 (14/11) o lembrete não é
  mais o gatilho "N horas antes" da campanha: é o modelo "Lembrete antes do
  agendamento" das Automações (`lembrete-antes-do-agendamento`,
  `lib/automacoes/modelos.ts`), cujo "Se ainda está de pé" só para no
  cancelado, na falta e no concluído — e a descrição dele diz "se ele não
  tiver sido cancelado". (Texto corrigido pelo Claude na varredura de 18/11:
  citava `quandoDispara` e o card do gatilho no assistente, que saíram com o
  MK1 — `quandoDispara` hoje é só da campanha de todo ano.)
- **A remarcação reprograma a espera do agendamento** (D1 da 20ª simulação,
  2026-11-17; princípios 3 e 6: remarcado de 23/11 para 24/11, o lembrete
  seguia esperando até 22/11). Toda remarcação emite `agendamento.remarcado`
  (`emitirEventoDeAgendamento`), e ele chama `reprogramarEsperasDoAgendamento`
  (`lib/automacoes/remarcacao.ts`): a execução que espera e fala daquele
  agendamento passa a ter no contexto o horário de AGORA
  (`evento.dados.agendadoPara` — o texto e a reconferência do silêncio leem
  dele), e a parada num "Esperar até" tem a espera refeita — "1 dia antes"
  do horário novo; remarcado para menos de um dia, sai na próxima passagem
  do cron (C57b). A espera de duração ("30 dias depois") não muda. O passo a
  passo diz a espera nova. Prova: `tests/automacoes-atritos-da-20.test.ts`.
- **O prazo do "Esperar até" é da rede, e a tela diz o gravado** (A27 e D8 da
  30ª, decisão do Claude, 25/11, pelos princípios 1, 2 e 3). O deslocamento é
  quanto, unidade (minutos, horas, dias) e antes/depois — zero é "no momento
  exato" (`DeslocamentoDaEspera`; `lib/automacoes/deslocamento.ts`); era uma
  lista fixa, sem "6 horas antes". O card da lista das Automações diz a espera
  pela config ("3 horas antes", "Esperar 45 dias" — `caminhoDoFluxo`,
  `lib/automacoes/caminho-do-fluxo.ts`), nunca pelo nome do passo; e o nome
  AUTOMÁTICO do passo (o do deslocamento anterior, ou o "Um dia antes" do
  modelo) acompanha o deslocamento novo, por `renomearPasso`
  (`nomeQueAcompanhaODeslocamento`); o nome que a rede escreveu fica. Prova:
  `tests/automacoes-a-espera-escolhida.test.ts`. **E o gatilho de relógio, pelo
  horário gravado** (D7 da 38ª; ED-08): o "Parabéns no aniversário" às 11:15
  aparecia "Todo dia às 9h", o nome do nó no modelo; o card diz "Todo dia às
  11:15", no relógio da rede, como o editor (`resumoDoNo`) — também nas
  automações já criadas, sem reescrever o nome gravado. Prova:
  `tests/automacoes-o-card-e-o-modelo-dizem-a-config.test.ts`.
- **O ensaio só aparece com gatilho de fato** (D9 da 30ª; RX-03 e CLAUDE.md
  §14): o gatilho de relógio não tem fato para repetir. `ensaioCabe`
  (`lib/automacoes/ensaio.ts`, pelo grafo GRAVADO, o que a action lê) esconde
  o "Ensaiar com o último fato", e `ensaiarAutomacao` recusa com `{ error }`
  pela mesma regra. Prova: `tests/automacoes-ensaio-so-com-fato.test.ts`.
- **A execução que espera diz quando segue** (A14 da 20ª; princípio 3): na
  lista, "Segue em 22/11 às 09:00" — e, se o agendamento dela caiu, "Vai
  reconferir em 18/11 às 09:00: o agendamento foi cancelado."
  (`fraseDaEspera`, `lib/automacoes/frase-da-espera.ts`; a situação vem de
  `listarExecucoes`). O passo "Esperar" diz "Esperando até 22/11 às 09:00".
  A situação que É o gatilho da automação não "caiu" (D7 da 32ª, decisão do
  Claude, 26/11, pelo princípio 3 e a RX-05): o "Retorno depois do
  atendimento" (gatilho: atendimento concluído) segue — "Segue em …" —, e
  igual para o cancelado e a falta quando o gatilho é o deles (o `gatilho`
  da execução, `listarExecucoes`). Prova: `tests/automacoes-execucao-diz-o-que-houve.test.ts`.
  **Com a automação desligada, a que espera está "Parada"** (A14 da 38ª;
  RX-05, princípio 3): a lista não diz "Segue em …" — quando a hora chega, o
  motor a encerra ("Automação não está ativa.") —, e sim "Parada · A automação
  está desligada." (`fraseDaEspera(…, ligada)`). O motor não mudou: religada
  antes da hora, a execução segue, e a frase volta a ser a de sempre. Prova:
  `tests/automacoes-espera-da-desligada.test.ts`.
- **A execução que não fez o que o fluxo pedia não é "Concluída"** (A28, D6 e
  D15 da 32ª; decisão do Claude, 26/11, pelo princípio 3). No banco ela segue
  `ok` (nada falhou); o motor guarda no contexto o fim (`fimDaExecucao`,
  `fimDoPasso` em `lib/automacoes/em-portugues.ts`) e a lista diz **"Parou"**
  — "A condição “Se o procedimento” não valeu." (o "Se" deu "Não" e o caminho
  termina ali) — ou **"Não mandou"** / **"Guardada no sino"**, com o motivo
  do passo da mensagem. A execução filha da busca não herda o fim da mãe.
- **A variável que a automação não conhece não liga, e a vazia não sai** (D15
  da 32ª; princípio 4). A validação recusa o `{{…}}` cujo começo não é do
  contexto (o fato, os passos e as entidades que o motor carrega —
  `RAIZES_DO_CONTEXTO`, `validar.ts`, junto de `ONDE_ACHAR`): `{{first_name}}`
  é das campanhas, "use {{cliente.nome}}". E no "Mandar mensagem" a variável
  que sai vazia não vai em branco: a mensagem não sai, e o passo diz "Faltou
  o dado de {{cliente.nome}}: a mensagem não saiu." (`variaveisSemDado`,
  `lib/automacoes/variaveis.ts`; o aviso à equipe e a anotação seguem
  trocando por vazio). Em 26/11 havia uma automação na produção com variável
  desconhecida (ligada, `{{first_name}}`): a partir daqui ela não manda vazio,
  e a tela acusa o erro. Prova: `tests/automacoes-variavel-desconhecida.test.ts`.
- **A nova tentativa reaproveita a mensagem que não saiu** (D2 da 38ª;
  `crm-inbox.md` IN-18, princípio 3). O cron tenta de novo a execução que
  falhou (até 3 vezes), e cada tentativa gravava uma bolha "Não enviada" NOVA
  na conversa. A mensagem que o provedor não aceitou fica no contexto da
  execução, por passo (`lib/automacoes/mensagem-nao-enviada.ts`), e a
  tentativa seguinte reenvia a MESMA linha pelo núcleo do "Tentar de novo" da
  bolha (`reenviarNaConversa`): uma "Não enviada" só. A que já saiu pelo
  "Tentar de novo" da conversa não sai outra vez; fora das 24 h, com o modelo
  aprovado do passo, sai o modelo (R12). A execução continua registrando cada
  tentativa, e o fato "mensagem enviada" sai uma vez, quando ela sai. Prova:
  `tests/automacoes-mensagem-que-falhou.test.ts`.
- **O detalhe da execução fala português** (A17 da 32ª; princípio 7): o erro
  técnico do provedor vira "Mandar mensagem: não conseguiu mandar a mensagem
  (o número não respondeu)."; o passo diz
  "WhatsApp: enviada · “…”", o gatilho pelo nome do catálogo de eventos
  ("Atendimento concluído"), "Avisou 2 pessoas" — nunca "chave: valor" do
  código (`descreverResumo`, `erroDaExecucao`, `lib/automacoes/em-portugues.ts`);
  o aviso no celular, os ícones do sino e do celular (R66, abaixo).
  E a versão atual só diz "no ar" com a automação ligada (A16 da 32ª; RX-04):
  em rascunho ou desligada, "atual · rascunho, não está no ar"
  (`rotuloDaVersaoAtual`).
- **Cada linha da lista diz de quem é a execução** (A18 da 29ª; princípio 7):
  o nome que o fluxo leu (a cliente ou a oportunidade) e, sem ele — o lembrete
  que ainda espera —, a cliente do fato: o `clienteId` do evento, ou a do
  agendamento dele, lida pelo servidor na rede da sessão (`deQuemEAExecucao`,
  `lib/automacoes/sobre-da-execucao.ts`). Prova: `tests/execucoes-dizem-a-cliente.test.ts`.
- **O aviso no celular de quem não tem acesso ao app não é "enviada"** (A13
  da 20ª; princípio 3): fica no sino (`enviada: false`, `guardada: true`).
  **Nem o de quem tem acesso e não tem aparelho com os avisos ligados** (o
  Heitor, 30/11, R66; AX-04 × NC-06): a régua é a da campanha
  (`aparelhos_da_cliente`: o token do app, ou o navegador com a assinatura).
- **Onde ficou o aviso no celular são ícones que acendem, não frase** (o
  Heitor, 30/11, R66: "Inves de uma frase de aviso, usa ícones que acendem.
  Sino para quando ficar guardado no sino, celular quando recebeu no app.").
  `<SinoOuCelular>` (`components/shared/sino-ou-celular.tsx`): o `Bell` e o
  `Smartphone` do Lucide, o aceso em `--brand` e o apagado em `--text-faint`,
  com "Guardado no sino" / "Recebido no celular" só no `title` e no
  `sr-only`. O passo a passo da execução usa-o no aviso no celular
  (`ondeFicouOAviso`, `lib/automacoes/em-portugues.ts`), e a execução que
  terminou com o aviso guardado mostra o sino aceso no lugar de "Guardada no
  sino" e do motivo; os "Últimos envios" da campanha (NC-06), no `GUARDADA` e
  no `SENT`. Prova: `tests/automacoes-aviso-no-celular-sem-aparelho.test.ts`.
- **Os limites da automação: o silêncio noturno e o teto** (D16 do
  levantamento das regras, o Heitor, 2026-11-11, opção a; princípio 1). Valem
  só no "Mandar mensagem" (mensagem e aviso no celular à cliente; avisar a
  equipe e anotar não têm limite):
  - o **silêncio noturno** (21:00–08:00 na automação nova, no relógio da
    unidade da mensagem) faz a mensagem ESPERAR o fim do silêncio, não a
    descarta;
  - o **teto** (3 por cliente por dia, por automação, na automação nova) faz
    a execução PARAR quando passa dele; o ensaio não conta. **O teto conta
    só as vezes em que a automação de fato falou com a cliente** (o Heitor,
    17/12, fora da lista, R121: "Conta só as vezes em que a automação de
    fato falou com a cliente"): o passo "Mandar mensagem" que mandou hoje
    (`resumo.enviada`), uma vez por execução, sem a execução de agora
    (`falouHojeCom`, `lib/automacoes/limites.ts`). Não contam o "Não mandou",
    a parada pelo próprio teto, o envio que falhou, o aviso guardado no sino
    (AX-04), a execução que espera sem ter mandado e o ensaio; a frase "já
    falou N×" diz esse número. Era toda execução `ok`/`esperando` da cliente:
    na Conferência 2, três paradas diziam "já falou 3×" com uma mensagem só
    no dia. Prova: `tests/automacoes-teto-conta-so-quem-falou.test.ts`.
  - a opção **"Se cair de madrugada, mandar na véspera às 20:00"**
    (desligada; aparece com o silêncio preenchido) muda só a espera "antes
    de" que cairia no silêncio — ver o D17, abaixo.
  - **O campo vazio desliga** o silêncio ou o teto, de propósito, e a tela
    diz: "Sem silêncio: a mensagem sai a qualquer hora", "Sem teto". O
    padrão vale só na automação nova. O vazio grava `null`
    (`LimitesDaAutomacao`), e o `null` vence o padrão na leitura
    (`limitesDe`, `getAutomacao`) — até a F69 o vazio virava `undefined`,
    sumia no JSON e o 21:00/08:00/3 voltava no motor e na tela reaberta. O
    teto não tem máximo (princípio 2). Prova:
    `e2e/automacoes-defeitos-do-levantamento.spec.ts` ("C54").
  - **A mensagem retida espera no PRÓPRIO passo, e confere de novo ao sair**
    (D2 da 19ª simulação, 2026-11-16; princípios 3 e 6). A espera do
    silêncio guarda o passo da mensagem (`repetir`), não o seguinte: até a
    19ª o lembrete do último passo terminava `ok` sem nunca sair. Ao sair do
    silêncio (`reconferirDepoisDoSilencio`, `lib/automacoes/silencio.ts`), o
    agendamento e a oportunidade são lidos de novo e cada "Se"/"Escolher" do
    caminho é refeito: se a saída mudou (concluído, cancelado, falta), a
    mensagem não sai e o passo diz qual condição. E a espera "até antes de
    uma data" (o "1 dia antes") diz que a mensagem é sobre um momento por vir:
    se ele passou durante o silêncio, não sai. Prova:
    `tests/automacoes-silencio-reconfere.test.ts`.
  - **A janela "Ligar a automação?" diz os limites** (A16 da 19ª; princípios
    1 e 7): "Entre 21:00 e 08:00 a mensagem espera e sai às 08:00 (silêncio
    noturno). No máximo 3 por cliente por dia.", com "Ajustar os limites"
    (abre a gaveta). A rede aberta 24 horas que não quer o silêncio o esvazia;
    o padrão continua (`limitesAntesDeLigar`, `[data-limites-antes-de-ligar]`;
    `tests/automacoes-limites-antes-de-ligar.test.ts`). E diz a unidade que
    ATENDE dentro do silêncio (A15 da 20ª; princípios 1 e 3): "Ateliê Dália
    atende das 07:00 às 22:00: parte desse horário está no silêncio."
    (`silencioNoHorarioDasUnidades`, pelo horário das unidades ativas;
    `[data-silencio-no-horario]`). O silêncio continua o da rede.
  - **O silêncio diz de que relógio é** (D4 da 52ª; EV-04 e EV-06; decisão
    do Claude, 30/11): o painel Limites, embaixo de "Não mandar mensagem
    entre", e a janela "Ligar a automação?" ("Silêncio no horário de
    Manaus.") dizem o fuso das unidades ativas; com fusos diferentes, "horário
    de cada unidade" (`relogioDoSilencio`, `lib/automacoes/relogio-do-silencio.ts`;
    `[data-relogio-do-silencio]`). Prova: `tests/automacoes-relogio-do-silencio.test.ts`.
- **Na sessão de suporte, a automação só PAUSA** (D18 do levantamento das
  regras, o Heitor, 2026-11-11, opção a: "o suporte não liga automação nem muda
  os limites"; e o "só pausa" da auditoria das regras, 2026-11-18: o suporte
  editava o texto de uma automação ligada, e saía à paciente um texto do
  suporte; CLAUDE.md §14, a ação que manda algo à paciente passa por
  `bloqueioDoSuporte`). Na sessão de suporte, `criarAutomacao`,
  `criarAutomacaoDeModelo`, `salvarAutomacao` (ligada ou não) e
  `excluirAutomacao` são recusados com "modo suporte", e
  `mudarStatusDaAutomacao` só aceita `PAUSADA` (LIGAR é recusado antes até de
  ler o id). O ensaio continua (não grava nem manda nada). Na tela, o editor
  abre só para ler e, com a automação ligada, mostra "Desligar"
  (`[data-suporte-so-pausa]`) — é como o suporte para uma automação que está
  mandando errado (F63). Prova: `tests/automacoes-suporte-so-pausa.test.ts` e
  (contra o build) `e2e/suporte-credenciais.spec.ts`.
- **O lembrete do agendamento e a madrugada** (D17 do levantamento das
  regras, o Heitor, 2026-11-11: "a + c opcional"). Era da campanha
  "Automática"; com o MK1 (2026-11-14) o lembrete é o modelo "Lembrete antes
  do agendamento" das Automações. O "a" é o silêncio noturno da automação (a
  mensagem que cai nele espera, D2 da 19ª). O "c" voltou na auditoria das
  regras (2026-11-18), porque com o D2 o lembrete de um horário antes das 08:00
  nunca saía: nos limites da automação, **"Se cair de madrugada, mandar na
  véspera às 20:00"** (`limites.madrugadaNaVespera`, DESLIGADO por padrão,
  princípio 6). Ligado, a espera "antes de" (`minutos < 0`, o "1 dia antes", o
  "2 horas antes") que cairia no silêncio sai às 20:00 da véspera do momento
  (`vesperaSeCairNoSilencio`, `lib/automacoes/limites.ts`, no fuso da
  unidade), em vez de esperar o fim do silêncio. Não vale (fica a espera de
  sempre) se essas 20:00 já passaram ou se as 20:00 estão, elas mesmas, no
  silêncio que a rede escolheu (decisão do Claude pelos princípios 2 e 3: o
  silêncio é da rede, e a opção não o atravessa). A remarcação do agendamento
  refaz a conta. A janela "Ligar a automação?" diz a opção quando ligada
  (`limitesAntesDeLigar`). Prova: `tests/automacoes-madrugada-na-vespera.test.ts`.
- **"Sem visita há N dias" não é quem acabou de chegar** (C53, F69): a busca
  do passo "Buscar clientes" corta também pela data de cliente
  (`cliente_desde_antes` = o mesmo corte; cliente desde = a informada, senão
  o cadastro), como a campanha já fazia. O "Sentimos sua falta" ia a quem se
  cadastrou anteontem. Os filtros moram em `filtrosDaBusca`
  (`lib/automacoes/tempo.ts`): o motor, a contagem do passo e a conta antes de
  ligar leem por ela.
- **"Buscar clientes" acha quem tem pacote vencendo** (AU1, 2026-11-14): o
  campo "Pacote vence daqui a (dias)" (`ConfigBuscarClientes.pacoteVenceEmDias`)
  busca quem tem um pacote NÃO cancelado vencendo naquele dia do relógio da
  rede (`pacote_vence_de`/`pacote_vence_ate` em `filtrosDaBusca`, o filtro em
  `clientes_do_publico`, migration `20261115700002`). É o modelo de
  vencimento de pacote — o "antes do pacote vencer" da campanha automática.
  Prova: `e2e/automacoes-modelos-da-campanha.spec.ts`.
- **O "No máximo" do "Buscar clientes" vale o número gravado, e as tags vão
  todas** (decisão do Claude, 25/11, pelos princípios 2 e 3; o Heitor, 25/11:
  "Se não for impossível, ainda que improvável, pode ser feito."). A tela tinha
  o teto de 500 só no HTML; a prévia (`contarBuscaDeClientes`,
  `contarAntesDeLigar`) e o motor (`buscarClientes`) cortavam em 500, calados, e
  o passo dizia "O teto de 2000 cortou a lista"; as tags do filtro cortavam em
  50 (sem motivo técnico: vão no corpo de `clientes_do_publico`, POST). A regra
  é uma, `lib/automacoes/busca-do-passo.ts`: sem valor, os 200 que a tela
  mostra; acima de 500 (o comum, o antigo teto) a tela avisa ao lado do campo
  (`avisoAcimaDoComum`, `[data-acima-do-comum="limite-da-busca"]`); só o
  impossível se recusa — zero, negativo, fracionário e acima do registro (o
  grafo é jsonb: o `LIMITE_DO_INTEIRO`) —, na tela, na validação (não liga), na
  prévia (`{ error }`) e no motor (o passo falha com o motivo, sem chutar outro
  número). Acima de 1.000 a busca lê em páginas (`lerPublico`, o `lerTodas`) e
  as execuções filhas se gravam em lotes de 500; o "O teto de N cortou a lista"
  diz o teto que valeu. Prova:
  `tests/automacoes-vale-o-numero-que-a-rede-escolheu.test.ts`.
  **O campo vazio vale 200** (o Heitor, 17/12, fora da lista: "Corrigir";
  AX-12): apagar o "No máximo" gravava 0 e a tela dizia "precisa ser maior que
  zero". O vazio não grava número (`limiteDoCampo`), e o campo mostra os 200
  no lugar. Prova: `tests/automacoes-no-maximo-vazio-vale-200.test.ts`.
- **O filtro de Tags do público é E** (o Heitor, 19/11; `crm-inbox.md`, "O filtro de
  Tags é E em todo lugar"): no "Buscar clientes" e no público das campanhas
  (`clientes_do_publico`), com duas tags entra só quem tem as duas — era OU
  (`&&`) —, sem distinguir a caixa. A prévia da campanha diz "Tags (todas):
  …". Prova: `e2e/campanha-cada-filtro-chega.spec.ts` ("duas tags (E)").
  O passo tem o campo "Tags" (D4 da 40ª, TG-12 e AX-12: o tipo e o motor já
  liam `tags`, e a tela não as oferecia): o `TagPicker`,
  com a lista do filtro (`useTagsDaRede(true, 'filtro')`: as ativas
  e as arquivadas que alguém tem, TG-14); com mais de uma, o rótulo diz
  "Tags (todas)". Prova: `tests/automacoes-vale-o-numero-que-a-rede-escolheu.test.ts`.
- **"Buscar clientes" é da rede, sem unidade** (T1 do Bloco Tags, 2026-11-14:
  a cliente é da REDE — não existe tag de unidade, e `clients.branch_id` não
  decide nada). O campo "Unidade" do passo saiu, e o dia do aniversário é o
  do fuso da rede. Um `unidadeId` gravado antes é ignorado. **E o fuso de
  "sem retorno desde" e de "cliente desde antes de" também é o da rede**
  (auditoria das regras, 2026-11-18: `clientes_do_publico` lia
  `fuso_da_unidade(c.branch_id)`, a unidade em que a ficha nasceu; migration
  `20261124200006`, `tests/publico-sem-unidade-de-cadastro.test.ts`). O
  contexto da cliente nas automações não tem mais unidade (`unidadeId` saiu
  de `contexto.cliente`), e o fuso da mensagem sem agendamento é o da rede.
- **"Adicionar tag" e "Remover tag"** (a regra das Tags do CLAUDE.md §1: "o
  sistema não coloca tag nenhuma automaticamente em ninguém" — o fluxo é da
  rede, que o montou). "Adicionar tag" põe na cliente uma das tags CADASTRADAS
  da rede (o seletor lista Configurações → Tags); "Remover tag"
  (`acao.remover_tag`, `removerTagDoCliente` em `lib/automacoes/acoes-crm.ts`)
  tira uma delas — sem a tag, o passo não faz nada e diz "O cliente não tinha
  esta tag.". O T4 do Bloco Tags (2026-11-14) tinha tirado o remover, numa
  leitura do Claude (a fala do Heitor era sobre o nome); voltou na auditoria das
  regras (2026-11-18: "simplificar não é reduzir funcionalidade", princípio 7),
  e o Heitor confirmou (18/11, noite): "automacao pode tirar tag".
  O passo antigo gravado como "Marcar com tag" no modo de remover volta a
  remover. **A tag é da PESSOA** (o Heitor, 18/11, noite: "a tag é da pessoa
  e pode ter mais de uma tag"; `crm-inbox.md`): o "Adicionar tag" grava na
  ficha do fluxo (a cliente, ou a da oportunidade) e, sem ficha, no CONTATO da
  oportunidade — o banco a leva à ficha quando ela vier (`somarTagNaPessoa`,
  `lib/tags/da-pessoa.ts`). A condição "Oportunidade → Tags da pessoa"
  (`lead.tags`) lê as da pessoa; a oportunidade não tem tag própria. O
  "Remover tag" segue só na ficha (decisão do Claude: a revisão das tags de
  18/11 não o estendeu). Prova: `tests/automacoes-remover-tag.test.ts`,
  `tests/tags-so-quem-marca.test.ts`. O anel de automações
  (`e2e/automacoes-anel.spec.ts`) se fecha por "Mover de etapa" (etapa 2 ↔
  etapa 3).
- **O "N dias depois do ÚLTIMO atendimento"** (C52, F69) era da campanha
  "Automática"; com o MK1 é o modelo "Retorno depois do atendimento" das
  Automações.
- **O envio da campanha é um só** (C51/C56, F69): `enviarCampanha`
  (`lib/notifications/envio-da-campanha.ts`) — o disparo imediato, o agendado
  e a data de todo ano do cron. Os aparelhos são os de TODAS as fichas do login
  (`aparelhos_das_clientes`; a conta "vai receber no celular",
  `publico_com_aparelho`, também), e o disparo é REIVINDICADO antes de mandar:
  um por campanha, cliente e dia do relógio da rede (índice único
  `campaign_dispatches_um_por_dia`, `upsert … ignoreDuplicates`) — a passagem
  que não pegou a linha não manda. Ler "já mandei hoje?" e depois gravar
  mandava duas vezes com duas passagens juntas. E a própria CAMPANHA agendada
  se reivindica no cron antes do envio (CP-05, conferência de 17/12): a
  passagem grava `last_run_at` só se a campanha não rodou (a de data e hora)
  ou não rodou hoje (a de todo ano); a outra pula. Sem isso, a que chegava
  por último sobrescrevia "Enviadas" com a conta dela (a de 3 ficava com 0).
  Prova: `tests/campanha-cron-reivindica-a-campanha.test.ts`.
- **O seletor de campo não repete rótulo**, e o card diz o campo em
  português (A14): o rótulo repetido leva de onde vem — "Situação do
  agendamento", "Procedimento (do gatilho)" (`rotulosUnicos`); o card usa
  `rotuloDoCaminho` ("Procedimento é Botox", nunca
  "evento.dados.procedimentoNome é"), e a expressão escrita à mão passa como
  está. Nos campos de procedimento (`CAMPOS_DE_PROCEDIMENTO`) com "é" / "não
  é", o valor sai da lista dos procedimentos ativos da rede — o salvo que
  saiu da lista aparece "(fora da lista)". Prova:
  `e2e/automacoes-modelo-retorno-atritos.spec.ts`.
  **A situação sai pelo nome, no exemplo e na mensagem** (A2 da 63ª; ED-08,
  princípios 3 e 7; decisão do Claude, 02/12): `{{evento.dados.status}}` e
  `{{agendamento.status}}` saem "Concluído" (no fato de plano, "Fechado"),
  nunca "COMPLETED", e o exemplo do campo no editor é esse mesmo texto
  (`situacaoComoSeLe`, `lib/automacoes/disponiveis.ts`, usada por
  `interpolarTexto`); a condição e a expressão comparam o código. O id não
  mostra o uuid de exemplo e sai do "Inserir variável…" (`variaveisDoTexto`);
  no "Se" ele fica. Prova: `tests/automacoes-variaveis-como-a-cliente-le.test.ts`.
- **O passo novo nasce LIGADO ao anterior** (J-14, 2026-10-30): o anterior é o
  passo aberto no painel ou, sem nenhum, o último que entrou; a ligação sai da
  primeira saída livre dele (no "Se", a Sim, depois a Não), e o passo nasce na
  altura dela (`encaixarPasso`, `lib/automacoes/encaixe.ts`). Gatilho e saída
  já usada não se ligam: o passo nasce solto, sem desfazer nada. O quadro
  enquadra o passo novo com o anterior (nunca atrás do painel) e só se
  reenquadra quando a LARGURA muda — a faixa de problemas encolhendo depois
  da primeira ligação deslocava tudo. Prova: `e2e/automacoes-quadro-encaixe.spec.ts`.
- **O fluxo salvo abre enquadrado, com todos os passos à vista** (16/12). A
  abertura espera os passos serem medidos (`quandoMedidos`), não o
  `useNodesInitialized`, que só recalcula quando a lista muda. As opções do
  quadro (`OPCOES_DO_QUADRO`) são uma constante fora do componente: criadas a
  cada desenho, o React Flow as punha por cima do enquadramento pedido.
- **Sair do editor com alteração solta pergunta antes** (A12 da 7ª simulação,
  2026-11-05: a Camila montou o fluxo, clicou em "Automações" e o perdeu sem
  aviso). Salvar continua EXPLÍCITO (acima); o "Salvar" fica sempre na barra
  (desligado sem nada a salvar, com "Salvo"/"Não salvo" ao lado — só aparecia
  depois de mexer), e um link do app com a tela suja abre "Sair sem salvar?"
  com "Sair sem salvar", "Continuar editando" e "Salvar e sair"
  (`useAvisoAoSair`, `lib/use-aviso-ao-sair.ts`; fechar a aba ou recarregar
  usa o aviso do navegador). **A lista diz a situação em palavra** (A13):
  "Rascunho", "Desligada" ou "Ligada" ao lado do nome
  (`data-situacao-da-automacao`; o círculo apagado não dizia nada). Prova:
  `e2e/crm-atritos-da-7.spec.ts` ("A12/A13").
- **Os públicos das campanhas** (o Heitor, 2026-12-18: "quero desenvolver um
  sistema de criação de publicos, para as campanhas de notificações"). A rede
  monta grupos de clientes em Marketing → Públicos
  (`/admin/notificacoes/publicos`), com nome, e a campanha aponta para um
  (`notification_campaigns.publico_id`; nulo = todas as clientes ativas). Os
  filtros de dentro da campanha saíram.
  - **A regra é viva** ("pode seguir com a regra viva, a ideia é poder
    reaproveitar mesmo"): o público guarda as regras, e quem entra se calcula a
    cada prévia e a cada envio. O que saiu fica guardado em `publico_enviado`
    (nome, regras e data): editar o público não muda o que já foi.
  - **Nada de filtro pronto** ("não criamos nada engessado, damos os meios"): o
    construtor oferece os DADOS do catálogo do banco (`publico_catalogo()`) com
    as comparações do tipo de cada um. O dado novo é uma linha no catálogo, por
    migration, sem tela nova. A data se compara com o dia do disparo (dia e
    mês, só o mês, há N dias, daqui a N dias) ou com um valor fixo.
  - **E ou OU por público** ("pode ser E/OU por público, como nas
    automações"); não há grupos dentro do público.
  - A conta é UMA, no banco: `publico_clientes` (e `publico_com_aparelho_de`),
    lida por `lib/publicos/ler.ts` pela prévia, pelo disparo e pelo cron. O
    banco confere a regra contra o catálogo (`publico_conferir`); campo ou
    comparação de fora é recusado.
  - Público com campanha não se apaga, só se arquiva (decisão do Claude): o
    arquivado some das opções da campanha nova, e a campanha que já o usa
    segue. Criar, editar, arquivar e apagar é só da Admin da rede; quem tem o
    Marketing em Ver lê as regras e a contagem do público salvo. Contar regras
    soltas é só de quem monta: a contagem diria o que é do Financeiro ou da
    Agenda a quem não tem o módulo (revisão de 22/12).
  - A campanha que ainda tem as regras de antes (`audience_rules` com
    `publico_id` nulo) é traduzida na leitura (`publicoDaCampanha`), nunca vira
    "todas". Editá-la sem trocar o público mantém as regras. A aba aberta antes
    da mudança, que manda regras soltas, recebe "Recarregue a página".
  - Decisões do Claude no motor: "há menos de N dias" inclui o próprio dia, "há
    mais de N" não; quem nasceu em 29/02 só casa com o "dia e mês do disparo"
    em ano bissexto; a venda estornada inteira não conta como compra.
  - Prova: `e2e/publicos-motor.spec.ts` (as comparações), `publicos-migracao`,
    `publicos-permissoes`, `publicos-tela`, `campanha-com-publico`;
    `tests/publicos-frase.test.ts`, `tests/publicos-regra-incompleta.test.ts`.
- **A campanha por WhatsApp** (o Heitor, 2026-12-23: "vamos desenvolver
  campanha de disparos no whatsapp, api oficial e nossa"). O desenho aprovado:
  `docs/superpowers/specs/2026-12-23-campanha-whatsapp-design.md`. O código:
  `lib/campanhas/`; a tela: `components/admin/campanhas/`.
  - **A rede escolhe o número**, ativo e dela. A mensagem é texto livre ou
    template salvo ("permitir escolher texto livre se estiver dentro da janela,
    ou, template salvo"). Na oficial, o texto livre só vai a quem está na janela
    de 24 horas; a quem está fora, um template ou nada, à escolha.
  - **O ritmo** é fixo ou variável sorteado ("um disparado a cada 30 a 60
    segundos, isso quebra o comportamento robotico"), nas duas conexões, com
    horário e máximo por dia. Os padrões são proposta do Claude aprovada em
    23/12: WhatsApp Web de 30 a 60 s, das 09:00 às 20:00, 200 por dia; oficial
    5 s fixo. Intervalo curto avisa, não recusa.
  - **O disparo grava uma rodada** (`campanha_rodadas`) com a lista congelada
    (`campanha_destinatarios`): uma linha por cliente, com o motivo de quem não
    recebe, e uma mensagem só por celular. Uma rodada por campanha e dia.
  - **A fila é nossa** e um número manda uma campanha por vez: a reserva com
    prazo (`campanha_dono`) garante um remetente. A segunda campanha espera "Na
    fila". O `after()` do disparo envia, e o cron das automações (5 min) retoma o
    que um deploy interrompeu. A linha que ficou no meio vira "Não deu para
    confirmar" e não se repete.
  - **Pausar, continuar e cancelar.** Pausado, dá para trocar o número, a
    mensagem e o ritmo e continuar com quem falta; quem recebe não muda. Cancelar
    é definitivo. Com o envio aberto, a campanha não se edita nem se arquiva; a
    de todo ano ainda se pausa. O suporte só pausa.
  - **Pausa sozinha, com o motivo e o sino da Admin da rede** (decisão do
    Claude, aprovada): número desconectado ou desligado, credencial vencida, conta
    da Meta sem pagamento, número segurado por reclamação, template que deixou de
    valer e cinco falhas seguidas. A cliente da vez volta à fila. O horário, o
    máximo do dia, o limite da Meta e a rede bloqueada só esperam.
  - **As cinco seguidas** se contam na ordem em que as mensagens saíram, pela
    situação de agora (`do_numero`, `private.campanha_falhas_juntas`): na oficial a
    falha chega pelo webhook, depois do aceite. As que falharam voltam à fila; a
    sem confirmação não, porque pode ter recebido.
  - **Sem confirmação** é a que o provedor pode ter mandado: a conexão caiu no
    meio, um proxy respondeu 502 ou 504, ou o erro 5xx veio sem motivo
    (`envioIncerto`). Aceita pelo provedor, a mensagem nunca vira falha, mesmo que
    o registro do id dela não se grave (`registrarAceita`).
  - **A falha tardia vale só para a última mensagem** daquela cliente: a Meta
    repete avisos, e o da antiga devolveria à fila quem já recebeu o reenvio. O
    efeito é o mesmo da falha na hora: o excesso de velocidade espera 5 minutos, e
    a que chega antes de o envio concluir também pausa e devolve
    (`aplicarFalhaTardia`, `p_na_conclusao`).
  - **O banco que falha por um instante não pausa a campanha**: `lerNumero` lança
    o erro (o `getNumero` devolve nulo, igual a "não existe"), e o cron retoma. A
    recusada antes de sair tenta mais uma vez; só a segunda recusa pausa.
  - **Cancelada com o servidor caído no meio**: o cron fecha quem estava saindo
    (`campanha_fechar_canceladas`), e ninguém fica em "Faltam".
  - **O máximo por dia conta o que saiu**, mesmo com a campanha excluída:
    `messages.campanha_destinatario_id` não tem chave estrangeira, de propósito.
  - **A agendada que não montou a lista** segue ativa e o cron tenta de novo.
  - **Enviar de novo para as que falharam** ("reenviar as que falharam" no
    desenho): por 7 dias, com a rodada concluída. Ficam de fora a sem WhatsApp com
    o mesmo telefone, a que a Meta segurou há menos de 24 horas, quem pediu para
    sair e a sem confirmação.
  - **A revisão conta como o disparo** (`campanha_classificar`, nos dois):
    quem recebe, quem não e por quê, o término previsto, o custo e o limite da Meta.
  - **O resultado** (`metrics_campanha_rodada`, `lib/metrics/campanhas.ts`):
    regra em `indicadores.md`. Quem vê a lista é o Marketing em Ver; o link da
    conversa só a quem tem o CRM e alcança o número.
  - O consentimento e o descadastro moram em `crm-inbox.md`; o limite e o custo
    da Meta, em `whatsapp-push.md`.
  - Prova: `e2e/campanha-whatsapp-{lista,fila,inbox,envio,descadastro,limite,formulario,resultado,excecoes}.spec.ts`.
- **O "Revisar" da campanha diz o público** (A15 da 7ª simulação: só "0
  clientes", sem dizer que era a tag VIP): o nome e as regras por extenso
  (`fraseDoPublico`, `lib/publicos/frase.ts`, `data-filtros-do-publico`); sem
  público, "Todas as clientes ativas". Prova: o mesmo spec ("A15").
- **O público não tem o filtro de unidade de antes** (MK2 do Bloco Tags,
  2026-11-14: "as tags e o filtro de tag já cobrem o caso"): a regra de unidade
  gravada numa campanha antiga não recorta nada. Prova:
  `e2e/campanha-cada-filtro-chega.spec.ts` ("unidade gravada antes"),
  `e2e/tags-sem-unidade.spec.ts` ("MK2").
- **Cada regra do público chega à prévia E ao disparo** (D1 da 9ª simulação,
  2026-11-07, ALTA: a "Reativação 60 dias" gravava `max_days_since_visit: 60` e
  ninguém o lia: ativada, iria a TODA cliente). Prova (uma regra por teste, a
  prévia e o disparo): `e2e/campanha-cada-filtro-chega.spec.ts`; a de todo ano
  pelo cron: `e2e/campanha-data-anual.spec.ts`;
  `tests/campanha-filtros-chegam-ao-disparo.test.ts`.
- **As clientes escolhidas uma a uma** (A37 da 15ª, 2026-11-17; princípio 1) são
  o dado "Cliente" do público, pela busca (`buscarClientesParaCampanha`), sem
  teto (PU-05). A frase diz os nomes ("Cliente: é Ana ou Bia"). Prova:
  `tests/pendencias-area-3.test.ts`.
- **A campanha de todo ano diz quando sai** (D8 da 11ª simulação,
  2026-11-10; refeito no MK1): a revisão e os detalhes dizem "Dispara: todo
  ano em 08/03, a partir das 09:00" (`[data-quando-dispara]`, `quandoDispara`,
  `lib/notifications/quando-dispara.ts`), e a hora é verdade: o cron
  `notification-campaigns` a manda no dia a partir das 09:00 da rede
  (`jaEhHoraDeDisparar`; `?hora=` é a costura do teste) — sem isso o aviso
  tocava o celular da cliente de madrugada. "Agendada" sem data não avança.
  (O gatilho sem escolha e os "30 dias são sugestão" do Pós-visita — A6 da
  12ª — eram da campanha "Automática", que saiu.) Prova:
  `e2e/campanha-defeitos-da-11.spec.ts`, `tests/campanha-quando-dispara.test.ts`.
  **E diz de onde vem a data** (A26 da 30ª; CP-02/CP-03; decisão do Claude,
  25/11): a dica do "Todo ano em" diz que a data é a mesma para todo o público
  e que o aniversário de cada cliente — a data de nascimento da ficha — é o
  modelo "Parabéns no aniversário" das Automações (o título deixou de sugerir
  "Feliz aniversário"). No passo "Buscar clientes" com "Só quem faz
  aniversário hoje", a dica diz que vale o dia e o mês da data de nascimento
  da ficha, e o "Hoje, a busca acharia…" diz quantas fichas ativas não têm a
  data e não entram (`contarBuscaDeClientes`, `semNascimento`). Prova:
  `tests/campanha-canal-e-data-de-todo-ano.test.ts`.
- **O construtor fala português, e o modelo dito pronto não avisa à toa** (A18
  da 11ª simulação, 2026-11-10; princípio 3: o "Lembrete antes do agendamento"
  dizia "Esperar até 1d antes de evento.dados.agendadoPara" e "não é nenhum de
  CANCELLED, NO_SHOW, COMPLETED", e avisava "Só um lado da condição está
  ligado"). O card da espera diz "1 dia antes de “Data e hora do agendamento”"
  (o campo por `rotuloDoCaminho`, o tempo por extenso); a condição diz as
  situações pelo nome ("Cancelado, Não compareceu, Concluído" — `VALOR_TEXTO`,
  `lib/automacoes/resumo.ts`), e o painel as escolhe por nome
  (`[data-situacoes-da-regra]`, `SITUACOES_DO_AGENDAMENTO`); o relógio diz o dia
  ("Todo mês, dia 1, às 09:00"). O "Se" com uma saída só que termina DE
  PROPÓSITO (`ConfigCondicaoSe.outroLadoTerminaDeProposito`: os modelos de
  lembrete e de retorno; no painel, "o outro caminho termina aqui de
  propósito") não leva o aviso; o montado à mão continua avisando.
- **O modelo de reativação** (A19 da 11ª: não havia, e a "Reativação 60 dias"
  da Marta virou campanha de aniversário): "Reativação de quem sumiu" —
  todo mês, dia 1, às 9h, busca quem está sem atendimento há mais de 60 dias e
  manda o convite. Quem continua sumida recebe de novo no mês seguinte, e a
  descrição diz isso. Nasce RASCUNHO, como todo modelo (princípio 6).
- **Quem receberia hoje, fora do assistente** (A21 da 11ª): o detalhe da
  campanha (rascunho, ativa ou pausada) mostra o público e quantos recebem
  (`AudiencePreview`, a conta do disparo — `[data-quem-receberia-hoje]`, a quem
  tem o Marketing em Ver — só lê; PU-07, revisão de 24/11); o passo "Buscar clientes" da automação diz
  "Hoje, a busca acharia N clientes" (`contarBuscaDeClientes`, só LÊ, a
  `buscarClientes` do motor — `[data-quem-acharia-hoje]`). E a prévia do título
  da campanha diz que "Ana" é um nome de EXEMPLO (`[data-previa-do-titulo]`).
- **Na campanha de todo ano, "Quem receberia hoje" diz se hoje é a data**
  (D10 da 12ª simulação, 2026-11-11; refeito no MK1): "Hoje é a data: N
  clientes no público · M vão receber o aviso no celular", ou "Hoje não é
  08/03: a campanha não sai hoje." (`[data-receberiam-hoje]`,
  `quemReceberiaHoje`, `lib/notifications/gatilho-de-hoje.ts` — a mesma
  `ehADataDeTodoAno` do cron), e o público inteiro fica na linha "Público da
  campanha" (`AudiencePreview`). A imediata e a agendada numa data seguem com
  o público. Prova: `e2e/campanha-defeitos-da-12.spec.ts`.
- **As ações da lista de campanhas têm nome** (A22 da 11ª: "Ativar" e
  "Arquivar" eram ícones lado a lado): "Ver", "Ativar", "Pausar", "Arquivar"
  escritos no botão. Prova: `e2e/automacoes-atritos-da-11.spec.ts`,
  `tests/automacoes-atritos-da-11.test.ts`. **A Concluída também se arquiva**
  (A12 da 52ª; CP-09): só a já arquivada não tem "Arquivar", na lista e no
  detalhe (`campanhaSeArquiva`, `lib/notifications/acoes-da-campanha.ts`).
  Prova: `tests/campanha-concluida-se-arquiva.test.ts`.
- **A campanha e a automação dizem quando usar uma ou outra** (A9 da 14ª,
  F71; princípio 7): a tela de campanhas diz "Campanha é uma mensagem a um
  público de uma vez…; para reagir a um fato de cada cliente…, use as Automações", e
  a de Automações a frase do outro lado, com o link quando a pessoa alcança a
  outra tela (`[data-campanha-ou-automacao]`). O item dos anúncios (Meta e
  Google) se chama **"Anúncios"** no menu e no título — "Marketing" é o nome
  do grupo. O título da campanha diz o que o `{{first_name}}` faz. O painel
  do passo fala português: o nome do passo "aparece na lista de campos dos
  passos seguintes" (era `{{passos.…}}`), e a espera "até a data" diz o que o
  motor faz com o momento que já passou ("Marcado com menos de 1 dia de
  antecedência: sai na hora", A11). Prova:
  `e2e/automacoes-campanhas-atritos-da-14.spec.ts`.
- **Automações e Campanhas são da rede, e ficam só no portal da rede**
  (D-2, decisão do Heitor, 2026-10-29: "a automação é da clínica, mesmo que o
  alvo seja a unidade"). Não há tela delas em `/[slug]`; quem não tem “A rede inteira”
  não as alcança, tenha o módulo que tiver. A tela de Cargos diz isso na linha
  de Marketing e de Automações, ligadas ou não (`SO_NA_REDE_NOTE`,
  `lib/permissions-copy.ts`; os dois em `NETWORK_ONLY`). Prova:
  `e2e/permissoes-config-atritos.spec.ts`.
- Prova de ponta a ponta: `e2e/mensagens-saida.spec.ts` — webhook real →
  automação → resposta pela caixa falsa + os quatro efeitos no card.

---

**Quem decide se o fato casa com o gatilho é `gatilhoCasa`**
(`lib/automacoes/gatilho-casa.ts`, 2026-11-18): o nó de gatilho de evento e
o filtro dele sobre o fato, hidratando só as entidades que o filtro cita (a
que não carrega não casa: falha fechada, D3 da 16ª). O despacho
(`despacharEvento`) e a pergunta "Mover dispara a automação…? Disparar?" da
tela do CRM (A35 da 22ª, `docs/regras/crm-inbox.md`) usam a mesma função —
a pergunta só cita a automação que o despacho rodaria. No "Não" da pergunta,
o fato se grava e não vai ao motor (`emitirEvento` com `semDespachar`).

## O que nunca fazer aqui

```
❌ Avaliar expressão de automação com eval/new Function (o texto vem do banco)
❌ Hidratar a entidade do fato e seguir com ela nula quando a leitura falhou — o passo falha, e a condição sobre entidade ausente só vale para "vazio" (D3 da 16ª)
❌ Montar o público da campanha à mão, ou ler as clientes dele fora de lib/publicos/ler.ts — a prévia e o disparo passariam a contar coisas diferentes (D1 da 9ª)
❌ Pôr um filtro pronto ("aniversariantes") no construtor de públicos — o dado novo é uma linha no catálogo do banco, e o caso a rede monta (o Heitor, 18/12)
❌ Decidir "hoje é a data" da campanha de todo ano fora de lib/notifications/gatilho-de-hoje (o cron e o detalhe dividem a escolha — D10 da 12ª)
❌ Dizer quando a campanha de todo ano sai fora de quandoDispara (a hora é a do cron, jaEhHoraDeDisparar — D8 da 11ª)
❌ Trazer de volta o gatilho de cliente na campanha (aniversário, lembrete, pós-visita…) — é modelo nas Automações; recusaDoTipoDaCampanha e o check do banco travam (MK1)
❌ Criar fato no banco (origem 'banco') e esperar que alguém o despache na hora — quem despacha é o cron (despacharFatosDoBanco), reivindicando despachado_em (C2)
❌ Fila do cron com UM lote por passagem — passa por drenarEmLotes (lib/cron/drenar.ts), até esvaziar ou até o orçamento (F71: 115 fatos parados e a automação calada)
❌ Calar o fato da equipe porque havia uma sessão de suporte na rede — só o fato com suporte_sessao_id não dispara (a marca vem do cabeçalho do cliente de serviço, F71)
❌ Decidir a janela "Ligar a automação?" pelo canal à mão — é canaisParaACliente (lib/automacoes/antes-de-ligar.ts): todo fluxo que chega à cliente, push incluído (A10 da 14ª)
❌ Mandar campanha fora de enviarCampanha, ou ler os aparelhos pela ficha (push_tokens.client_id) — são os de todas as fichas do login, e o disparo é reivindicado por dia (C51/C56)
❌ Mandar campanha por WhatsApp fora do motor (lib/campanhas/motor.ts), ou sem a reserva do número — dois remetentes quebram o ritmo e repetem mensagem
❌ Decidir quem recebe a campanha por WhatsApp fora de campanha_classificar — a revisão e o disparo contariam diferente
❌ Devolver à fila a linha que pode ter saído (INCERTA) — a cliente receberia duas vezes
❌ Gravar o limite vazio da automação como undefined (some no JSON e o padrão volta) — é null (C54)
❌ Caminho que põe ou tira tag sem ser o "Adicionar tag"/"Remover tag" que a rede montou (o sistema não põe tag sozinho — tests/tags-so-quem-marca.test.ts trava)
❌ Aviso ou lembrete da rede num cron, ligado para todas as redes — é modelo nas Automações, nascendo rascunho (r2-cfg-04; o "Marque o ganho" saiu do crm-lembretes em 2026-11-18)
❌ Na sessão de suporte, deixar criar, editar, excluir ou ligar automação — o suporte só pausa (tests/automacoes-suporte-so-pausa.test.ts)
❌ Ligar o "mandar na véspera às 20:00" por padrão, ou deixá-lo atravessar o silêncio que a rede escolheu (D17)
❌ Filtro de unidade no público da campanha ou no "Buscar clientes" (a cliente é da rede — MK2/T1 do Bloco Tags)
❌ Assinar domain_events ou automation_runs no Realtime, ou abrir a leitura delas pela sessão sem o módulo (é automacoes_sinais e sessao_ve_o_modulo — AUT-01, 18/11)
❌ Remarcar um agendamento sem emitir agendamento.remarcado (é ele que reprograma o lembrete que espera o horário antigo — D1 da 20ª)
❌ Mandar à cliente a mensagem com a variável vazia, ou aceitar variável fora do contexto da automação ({{first_name}} é das campanhas — D15 da 32ª)
❌ Abrir conversa nova pela automação para quem não tem uma fora do "Abrir pelo número padrão" que a rede escolheu no passo (AX-06; R10, 26/11) — e, na API oficial, sem o modelo aprovado do passo
❌ Nova tentativa da execução que grava OUTRA mensagem na conversa — reenvia a "Não enviada" da tentativa anterior (mensagem-nao-enviada.ts, reenviarNaConversa — D2 da 38ª)
❌ Dizer o gatilho de relógio no card pelo nome do nó (é a config, resumoDoNo — D7 da 38ª)
```
