# Documentos

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

### 9.4.1 Documentos — termos e contratos (2026-09-30)

A rede monta (no editor, com variáveis) ou envia (PDF pronto, assinado como
está) os modelos de termo e contrato, e o cliente assina eletronicamente —
na tela (presencialmente), no portal, por link ou no papel. Plano aprovado em 2026-09-29, em
seis fases, **todas no ar**: modelos; emissão pelo atendimento com
assinatura na tela e no papel; checkout do plano; PDF assinado e
verificação pública; portal do cliente; link público. O desenho inteiro está no
DEVLOG ("Termos e contratos", o nome da seção de lá).

- **Cinco tipos** (DC1, Bloco Documentos, 2026-11-14): **Termo**
  (`TERMO`), **Contrato do procedimento** (`CONTRATO`), **Contrato de plano**
  (`CONTRATO_PLANO`), **Contrato de pacote** (`CONTRATO_PACOTE`) e
  **Documento** (`DOCUMENTO`: qualquer outro para a cliente assinar —
  autorização de imagem, orientações). Configurações → Documentos tem um grupo
  por tipo. O contrato de plano e o de pacote são DA REDE (um só ativo de
  cada, `CONTRATOS_DA_REDE`); os outros três se ligam ao procedimento.
- **O documento é do PROCEDIMENTO** (decisão do Heitor; revisto no PC7 e no
  DC1b, 2026-11-14): cada procedimento liga até UM termo
  (`procedures.consent_template_id`, "Termo de consentimento"), até UM
  contrato (`contract_template_id`, "Contrato" — só do atendimento AVULSO) e
  os **"Outros documentos"**, quantos quiser (`procedures.outros_documentos`,
  uuid[]). Termo e contrato continuam papéis específicos (PR5). Nos "Outros
  documentos" entra qualquer modelo da rede do tipo Documento, Termo ou
  Contrato do procedimento — "qualquer documento criado ou anexado no
  sistema" (PC7); o PDF enviado é um modelo desses. O contrato de plano e o de
  pacote NÃO entram: são da venda. O banco confere (gatilho
  `trg_procedimento_modelos_do_tipo`: mesma rede, o tipo, sem repetido —
  "Outros documentos: …"), e a action também (`idsDoFormularioDaRede`).
  Na tela, os Documentos vêm primeiro; o termo e o contrato no fim, com o
  tipo entre parênteses — "Nome (termo)", "(contrato, inativo)" (A22 da 18ª
  simulação, `lib/documentos/outros-do-procedimento.ts`). **"Outros
  documentos" oferece TODO modelo ativo da rede desses tipos** (PC7, o Heitor,
  2026-11-13: "qualquer documento que tenha sido criado ou anexado no
  sistema"), menos o que já está escolhido no campo próprio ("Termo de
  consentimento", "Contrato") — que não se repete; o já marcado continua,
  mesmo inativo (`outrosDocumentosOferecidos`). A A20 da 20ª, que só oferecia
  um termo depois de escolhido o do campo, estreitava o PC7 e saiu na
  auditoria das regras de 2026-11-18 (o "menos o do campo" é decisão do Claude
  pelos princípios 3 e 7, 2026-11-18). Escolher o termo ou o contrato tira o
  mesmo documento dos marcados em "Outros documentos", ao abrir o cadastro e
  ao escolher (`semOTermoEOContrato`): marcado antes, ele ficava nos dois
  lugares (A12 da 34ª simulação; decisão do Claude, 26/11, princípio 7).
  **O cadastro aberto relê as listas na volta** (D3 da 69ª; decisão do
  Claude, 04/12, princípio 3): o termo criado noutra aba, noutra janela ou por
  outro caminho entra no "Termo de consentimento" quando a pessoa volta ao
  cadastro (a aba visível de novo, a janela com o foco, ou o primeiro clique
  nela; `voltaQueReleia`, `lib/releitura-na-volta.ts`). Antes só a aba
  visível de novo depois do link "Abrir Configurações → Documentos" relia, e o
  campo dizia "Nenhum termo cadastrado." com o termo na rede. Prova:
  `tests/procedimento-termo-novo-entra-na-lista.test.ts`.
  ⚠️ É uma COLUNA de array, não uma tabela de ligação: uma tabela com chave
  estrangeira para `procedures` e `document_templates` viraria junção para
  o PostgREST (o PGRST201 de 04/11 — `atendimento.md`). No plano, o cliente
  assina um termo por procedimento distinto e UM **contrato de plano** da rede
  (`kind = 'CONTRATO_PLANO'`, no máximo um ativo — índice único). Sempre de
  novo: cada atendimento avulso e cada plano pede documentos novos.
- **O contrato de pacote** (PC9a, DC1): "como o de plano", um modelo da rede à
  parte, um só ativo (índice `uniq_contrato_de_pacote_ativo`), trocado por
  "Tornar ativo" do mesmo jeito. Variáveis: as do contrato de plano trocando
  `plano.*` e `procedimentos.lista` por `pacote.nome`, `pacote.procedimentos`,
  `pacote.sessoes`, `pacote.validade` e `pacote.total`, mais `pagamento.*`; sem
  `profissional.*` (o pacote vendido não tem quem atende — princípio 4).
  `pacote.validade` é obrigatória e nunca sai vazia: o pacote sem validade
  (PC3) diz "sem prazo de validade"; com prazo, "180 dias, até 13/05/2027"
  (`validadeDoPacote`, no fuso da unidade). Na venda (leva 2) o documento do
  pacote sem responsável deixa `profissional.*` vazio em vez de travar
  (princípios 2 e 4) — e o contrato colhido ANTES da venda (abaixo) também:
  ninguém atende ainda. Antes da venda, os dados do pacote saem do catálogo
  (`dadosDoPacoteAVender`: o nome, o preço de tabela, os itens, e a validade
  contada a partir de hoje).
- **O contrato de pacote se assina ANTES do dinheiro, como no plano** (PC2,
  o Heitor, 2026-11-13: "ele assina pelo pacote. o ideal era funcionar como no
  plano de tratamento"; do plano: "primeiro colhe assinatura, depois paga" —
  `docs/revisao.md`. A auditoria das regras de 2026-11-18 corrigiu o "a venda
  não espera", que partia de "do pacote nada foi dito"). Com o contrato de
  pacote ativo na rede, `venderPacote` — depois de conferir o resto e das
  perguntas, ANTES de qualquer lançamento — pede o contrato desta cliente e
  deste pacote (`contratoDaVendaDoPacote`, `lib/documentos/pacote.ts` →
  `documento_contrato_da_venda_do_pacote`, migration `20261124000101`): ele
  nasce com `service_package_id` (o pacote do catálogo; o vendido ainda não
  existe), o momento `VENDA_PACOTE`, e se monta com o combinado da venda.
  - Aberto (a assinar, faltam dados): a venda devolve `contratoParaAssinar` e
    NÃO grava nada. A tela da venda (`[data-contrato-antes-de-vender]`) leva a
    colher ali mesmo (a tela de assinatura dentro do "Vender"), manda o link,
    ou leva a completar o cadastro; "Já assinou: vender" vende de novo.
  - Assinado com ESTE combinado (ou um que não cita o pagamento), ou
    DISPENSADO com o motivo (quem dispensa documentos, na ficha): a venda
    fecha e o ADOTA (`documentos_emitir_do_pacote` liga o pré-venda ao pacote
    vendido NESTA transação, `purchased_at = now()`; o contrato não nasce de
    novo).
  - Assinado com OUTRO pagamento (ou noutra unidade): a venda pergunta antes
    (A45 da 5ª, como no plano: `confirmarSubstituirContrato`); confirmado, o
    assinado vira SUBSTITUIDO e nasce um a assinar. A regra pura é
    `situacaoDoContratoDaVenda` (`lib/documentos/contrato-da-venda.ts`).
    Quando a troca é só pelo pagamento ou pelo desconto (assinado nesta
    unidade, `trocaSoPeloPagamento`), o secundário da pergunta é "Manter o
    pagamento combinado" e volta aos campos a forma, as vezes, o crediário e o
    desconto assinados (DG-03, A5 da 54ª; `combinadoDoContrato`). Assinado
    noutra unidade, manter o pagamento não evita a troca: segue "Voltar e
    escolher". Prova: `tests/pacote-manter-o-pagamento-combinado.test.ts`,
    `e2e/documentos-pacote-assina-antes-de-pagar.spec.ts` ("A5 da 54ª").
  - O banco guarda um contrato vivo por cliente e pacote antes da venda
    (`uniq_contrato_da_venda_do_pacote`). A validade citada é contada de hoje
    (decisão do Claude pelo princípio 4, 2026-11-18: o vendido conta da venda;
    a diferença é a dos dias entre colher e vender).
  - **Os puxados vão junto: uma assinatura só** (P3 da 37ª simulação; PA-10):
    com o contrato a colher nascem com ele o termo e os "Outros documentos" do
    pacote do CATÁLOGO (`private.documentos_puxados_antes_da_venda`, os modelos
    de `private.modelos_do_pacote_a_vender`), com `service_package_id`, o
    momento `VENDA_PACOTE` e um vivo por cliente, pacote e modelo
    (`uniq_puxado_da_venda_do_pacote`; o `uniq_contrato_da_venda_do_pacote`
    passa a olhar só o contrato). O momento antes da venda é a cliente e o
    pacote do catálogo (`documentosDoMomento`): o link e o "Colher assinatura"
    da venda (`documentoParaAssinar(id, { juntos: true })`) levam todos. A venda
    os ADOTA, como adota o contrato; o puxado que o pacote não puxa mais (ou de
    outra unidade) se cancela, "O pacote mudou" (decisão do Claude, 27/11).
    Migration `20261216300002`. Prova:
    `tests/documentos-venda-do-pacote-uma-assinatura.test.ts`,
    `e2e/documentos-link-unico-e-pacote.spec.ts` ("P3 da 37ª").
  - A tela da venda tem também o "Pedir no portal" (A10 da 37ª; DQ-06), o da
    ficha, com as mesmas condições (o app e o portal no plano da rede:
    `ContratoParaAssinar.noPortal`); e o aviso das vazias diz "Neste pacote…"
    (A7 da 37ª). Prova: `tests/documentos-venda-do-pacote-telas.test.ts`.
  - Prova: `e2e/documentos-pacote-assina-antes-de-pagar.spec.ts`,
    `tests/auditoria-c-documentos.test.ts`.
- **A venda do pacote emite os outros documentos** (PC2, DC1c/PC9b — Bloco
  Documentos, leva 2, 2026-11-14): o gatilho `trg_documentos_do_pacote_vendido`
  (AFTER INSERT em `client_packages`, menos o trazido de fora) emite, com
  `issued_documents.client_package_id` e o momento `VENDA_PACOTE`, os
  documentos PUXADOS dos procedimentos distintos do pacote — o termo e os
  "Outros documentos" (TERMO e DOCUMENTO), uma vez cada; o contrato do
  procedimento não (`private.modelos_do_pacote`) — e adota o contrato de pacote
  colhido antes. A action da venda os monta com o pagamento da venda
  (`prepararDocumentosDoPacote`).
  - **O pop-up do pacote mostra o que vai nascer** (Comercial → Pacotes,
    `[role=group][aria-label="Documentos do pacote"]`): o contrato de pacote da
    rede (`[data-contrato-do-pacote]`) e os puxados (`[data-puxado]`), cada um
    com "Excluir" / "Incluir de novo". O pacote guarda o que a rede EXCLUIU
    (`service_packages.documentos_excluidos`, por `pacote_salvar`): documento
    novo ligado ao procedimento entra sozinho, e o que a tela mostra é o que
    nasce (princípio 3). A lista é a mesma regra no app e no banco
    (`documentosPuxadosDoPacote`, `lib/pacotes/documentos.ts`).
  - **Os termos e os outros documentos não seguram o dinheiro** (só o
    contrato, como no plano: PT1c). A tela da venda diz o que ficou para
    assinar (`[data-documentos-da-venda]`, ou a descrição do aviso) e leva a
    colher.
  - **O "Bloqueia" do documento do pacote trava a SESSÃO** (o início de cada
    sessão do pacote, como todo "Bloqueia"): `documentos_pendentes_do_atendimento`
    conta, na sessão de pacote, os abertos do pacote vendido, e a janela e a
    sessão de atendimento os mostram (`documentosDoAgendamento`). A sessão não
    emite documento seu.
  - **Cancelar o pacote cancela os abertos dele** ("Pacote cancelado") e
    revoga os links.
  - Prova: `e2e/documentos-link-unico-e-pacote.spec.ts`.
- **Os documentos do PLANO** (DC1c/PC9b e DC4 do plano — Bloco Plano de
  tratamento, leva 2, 2026-11-14): o plano puxa dos procedimentos distintos
  das sessões o termo e os "Outros documentos" (TERMO e DOCUMENTO), uma vez
  cada; o contrato do procedimento NÃO — vale o contrato de plano da rede
  (`private.modelos_do_plano`). A página do plano (e a ficha) mostra o bloco
  "Documentos" (`DocumentosDoPlano`, `[data-documentos-do-plano]`): o
  contrato de plano (`[data-contrato-do-plano]`, "nasce no PDV, com a forma de
  pagamento") e os puxados (`[data-puxado]`), cada um com "Excluir" /
  "Incluir de novo" para quem monta o plano, antes do aceite. O plano guarda o
  que a rede EXCLUIU (`treatment_plans.documentos_excluidos`,
  `salvarDocumentosExcluidosDoPlano`); a conta é a mesma do pacote
  (`documentosPuxadosDoPlano`, `lib/plano-de-tratamento/documentos.ts`), ao
  vivo sobre as sessões do editor.
  - **Quando nascem: na CRIAÇÃO do plano** (DC4, aprovado pelo Heitor com
    "concordo", 2026-11-13: "o do pacote e o do plano, na venda/na criação";
    `docs/revisao.md`: "nascem na criação e se assinam de uma vez"). Os termos
    e os outros documentos nascem com o plano, antes do aceite
    (`emitirDocumentosDoPlano`, `lib/documentos/plano.ts`). Como o plano grava
    sozinho a cada mudança (R78), a emissão não acompanha cada gravação
    automática: ela sai no ponto final da edição (decisão do Claude, 02/12, na
    revisão da R78: cada emissão mandava o `termo.emitido`, que dispara
    automação, e a seguinte cancelava o termo e revogava o link). Os pontos
    são: sair do editor (voltar à lista, fechar a janela, outra aba ou página:
    `encerrarEdicaoDoPlano`; trocar de endereço, recarregar ou fechar a aba do
    navegador: `useEncerrarAoDeixarAPagina`, um `sendBeacon` para
    `/api/planos/encerrar-edicao`, que faz o mesmo, 16/12), o "Cliente vai pensar" (`proposeTreatmentPlan`),
    o gerar da avaliação, o aceite (o banco, `documentos_bloqueiam_plano`), o
    ligar a cliente e o Excluir/Incluir de novo. O contrato de plano nasce no
    PDV com o pagamento (PT1c). A auditoria das
    regras de 2026-11-18 corrigiu o "no ACEITE", que lia o DC4 ao contrário.
    `documentos_emitir_do_plano` só emite para plano com cliente e aberto
    (rascunho, proposto, aceito). Salvar de novo acompanha o plano: o
    documento de um procedimento que saiu das sessões (ou que foi excluído) é
    cancelado e o link revogado; o que entrou nasce; e o plano cancelado
    (também o que a cliente não aceitou, PL-16) cancela os abertos
    (`trg_documentos_do_plano_cancelado`, "Plano cancelado"; o "Plano
    recusado" fica só nos planos recusados de antes da PL-16) — decisão do
    Claude pelo princípio 3, 2026-11-18 (alinhada à PL-16 em 29/11, 49ª): o
    que a tela do plano mostra é o que está para assinar.
  - A cliente os assina quando quiser — no app (também na página do plano),
    pelo link único ou no aparelho da unidade.
  - **O "Bloqueia" do documento do plano trava a SESSÃO do plano** (D4 da 25ª
    simulação, 2026-11-18 — aplicação, pelo Claude, do "nenhuma porta põe
    IN_PROGRESS com documento BLOQUEIA aberto"): como no pacote, a sessão
    não emite documento seu, e `documentos_pendentes_do_atendimento` conta os
    abertos do plano dela (`appointments.treatment_plan_id`); a trava do
    início já não deixa a sessão de plano passar direto. A janela e a sessão
    de atendimento os mostram (`documentosDoAgendamento`). Prova:
    `e2e/documentos-plano-bloqueia-a-sessao.spec.ts`.
  - **No app, o plano aceito diz onde se assina o contrato** (A35 da 21ª;
    princípio 3): sem o contrato emitido, com o plano ainda não recebido e a
    rede com um contrato de plano ativo, o bloco Documentos diz "O contrato
    do plano se assina no pagamento, na unidade." no lugar de "Nenhum
    documento neste plano" (`avisoDoContratoDoPlanoNoApp`,
    `[data-contrato-no-pagamento]`). E o "Plano aceito!" diz o mesmo (A39
    da 22ª): "…e o contrato do plano se assina lá, no pagamento." — sem
    documento nenhum no app, não promete assinatura por aqui
    (`textoDoPlanoAceitoNoApp`).
  - Prova: `e2e/plano-tratamento-leva-2.spec.ts`.
- **O contrato de plano ativo se TROCA, não se desativa antes** (D-5, decisão
  do Heitor, 2026-10-29: "Fica o fluxo de trocar; sai o de criar outro e
  desativar o atual antes."). O contrato de plano novo nasce INATIVO quando a
  rede já tem um ativo (`documento_modelo_salvar`, migration
  `20261029001602`) — o texto nunca se perde —, e "Tornar ativo"
  (`tornarContratoAtivo` → `documento_contrato_de_plano_ativar`, que serve
  ao de plano e ao de pacote desde o DC1) desliga o atual DO MESMO TIPO e
  liga o escolhido numa transação só. Ligar um contrato de
  plano por `definirModeloAtivo` passa pelo mesmo caminho. O índice único
  continua sendo a garantia. **Salvo inativo, a tela diz** (A8 da 6ª
  simulação, 2026-11-04: só a dica da seção dizia): "O contrato de plano “B”
  foi salvo inativo: a rede já tem um ativo, e só um vale por vez. Para
  usar este, clique em “Tornar ativo”…" (o mesmo para o contrato de pacote) (`nasceuInativo` do salvar,
  `[data-contrato-inativo]`). Prova: `e2e/documentos-modelos.spec.ts`.
  O aviso nomeia o ativo e traz o "Tornar ativo" do novo ali mesmo — "Usar
  este no lugar de “A”?" (A23 da 18ª: quem só salvava seguia vendendo com o
  de antes; `[data-tornar-ativo-o-novo]`). **O "Tornar ativo" da linha
  confirma** (A32 da 15ª, decisão do Claude pelos princípios; a regra de
  02/11 do Heitor é mais estreita — "campo vazio que muda algo pede aviso e
  confirmação" —, e estendê-la ao "Tornar ativo" foi do Claude): "Trocar o contrato?" com "O contrato de pacote “Íris” passa a
  valer; “De fábrica” fica inativo." (`confirmacaoDeTornarAtivo`,
  `lib/documentos/tornar-ativo.ts`). O do aviso já é a resposta à pergunta
  "Usar este no lugar de…?", e troca direto. Sem um ativo, não há o que
  trocar: "Tornar ativo" liga direto; desativar o ativo pergunta antes
  ("Desativar o contrato?"). O "Ativo/Inativo" da linha é selo, não botão
  (A1 da 35ª, decisão do Claude, 27/11; `tests/documentos-selo-e-acao-do-modelo.test.ts`).
- **O documento da cliente sem CPF** (cli-09, revisão do Heitor de
  2026-11-02: "contrato sem documento da cliente vale menos"): `cliente.cpf`,
  sem CPF, é o passaporte (ou o RNE) com o tipo — "Passaporte CB1234567" —, e
  `cliente.documento` diz sempre o tipo ("CPF 123.456.789-01"). O termo da
  cliente estrangeira não fica INCOMPLETO por falta de CPF. A evidência da
  assinatura guarda e mostra o mesmo (`dadosDoAssinante`; no PDF,
  "Passaporte CB***67"). Sem nenhum dos dois, continua INCOMPLETO. Prova:
  `e2e/documentos-passaporte.spec.ts`, `tests/documentos-valores.test.ts`.
- **O responsável legal da menor assina o termo** (decisão 2 do Heitor, 7ª
  simulação, 2026-11-05: "concordo" — "termo assinado pelo responsável
  (avisar, não barrar)"). As variáveis `responsavel.nome`,
  `responsavel.cpf`, `responsavel.parentesco` e `responsavel.telefone` valem
  em todo tipo e são OPCIONAIS no catálogo, na adulta E na menor
  (`variavelObrigatoria(nome)`, sem a idade): a menor sem responsável no
  cadastro NÃO deixa o termo em "faltam dados" nem segura o início — a ficha
  AVISA ("sem responsável legal no cadastro", `[data-aviso-do-menor]`), e o
  responsável sai vazio. A F29 tinha trocado o "avisar" por "barrar"; a
  auditoria das regras de 2026-11-18 voltou à fala. Quem
  assina é ELE: `quemAssina` (`lib/clients/menor.ts`) — o aceite, o "Conferi o
  documento de identidade de", a evidência (`document_signatures.signer_name`
  "Marta Lima, responsável legal de Beatriz Lima", `signer_document` o CPF
  dele; `dadosDoAssinante`) e a tela de assinar (`cliente.assinante`). A
  adulta, ou a menor ainda sem responsável, assina por si. Prova:
  `e2e/ficha-menor-de-idade.spec.ts`. A janela do agendamento da menor sem
  responsável diz, ao lado do "Menor de idade", só "Sem responsável legal no
  cadastro" (A6 da 63ª, DA-11 e princípio 3; decisão do Claude, 02/12: dizia
  "é ele quem assina o termo", e sem ele quem assina é ela). Prova:
  `tests/janela-do-agendamento-menor-sem-responsavel.test.ts`.
  **O CPF do documento da menor é o do responsável** (o Heitor, 17/12, fora
  da lista: "Corrigir"): com a cliente menor e um responsável no cadastro,
  `cliente.cpf` e `cliente.documento` saem com o CPF dele
  (`documentoDaCliente`, `lib/documentos/valores.ts`), e o aviso do contrato
  do plano sem documento (A35) confere o mesmo. A adulta e a menor sem
  responsável seguem com o próprio. Prova: `tests/documentos-fora-da-lista.test.ts` ("1").
- **Cada tipo com as suas variáveis** (`lib/documentos/variaveis.ts`,
  catálogo FECHADO): o termo também serve ao plano, então não usa
  `agendamento.*`; o Documento usa exatamente as do termo; o contrato do
  procedimento é o do avulso; só o contrato de plano usa `plano.*`, só o de
  pacote usa `pacote.*`, e `pagamento.*` vale nos três contratos. Variável fora do tipo é recusada ao
  salvar — sairia em branco num documento assinado.
- **O editor é rico (Tiptap), mas o que se assina é a árvore NOSSA**
  (`lib/documentos/arvore.ts`, v2 — decisão do Heitor, 2026-09-29, que
  substituiu a marcação leve): fonte, tamanho, negrito/itálico/sublinhado/
  tachado, cor, realce, alinhamento, entrelinhas, títulos, listas, tabelas,
  imagens, cabeçalho/rodapé, quebra de página. A tela
  (`DocumentoRenderizado`) e o PDF (`lib/documentos/pdf/diagramacao.ts`)
  desenham a MESMA árvore, com as mesmas medidas (em pontos) e fontes.
  - **A porta única é o conversor** (`editor/converter.ts`): o JSON do editor
    vira árvore só com nó/marca/atributo conhecidos; o resto é ERRO (o JSON vem
    do navegador). Colado do Word é normalizado (fonte do Office → a livre
    equivalente, tamanho → o mais próximo da lista, cor só `#rrggbb`). O JSON
    do editor NUNCA vai para a tela como HTML.
  - A variável é interpolada sobre a árvore (vira texto puro, com o estilo que
    tinha no modelo).
  - **A variável DIGITADA também é variável** (A9 da 9ª simulação, 2026-11-07;
    princípio 3): "{{cliente.nome}}" escrito à mão ficava literal na prévia e
    no documento — só o "Inserir variável" funcionava, e ele depende do cursor
    no lugar. O conversor (a porta única) troca, no texto, cada
    `{{grupo.campo}}` (com ou sem espaços dentro) pela variável, com o
    estilo do texto; a prévia, que usa o mesmo conversor, já mostra o valor de
    exemplo, e o catálogo do tipo vale como no "Inserir" (fora do tipo, recusada
    ao salvar). Chaves que não formam variável ("{{ Nome }}", "{{}}") são
    recusadas dizendo qual — como `chavesMalFormadas` na marcação. A digitada
    em dois estilos (o "{{" em negrito e o resto não) também vira variável: o
    conversor junta os pedaços de texto vizinhos antes de procurar, e a
    variável fica com o estilo de onde começa (P5 da 37ª). Prova:
    `tests/documentos-arvore.test.ts` ("A9 da 9ª").
  - **Os exemplos da prévia fecham a conta** (A16 da 37ª; princípio 3): o
    pagamento de exemplo sai da mesma conta do contrato (`valoresDoPagamento`),
    sobre uma venda do tipo do modelo (o valor, o desconto, a entrada e 3
    parcelas que somam o que se paga), e as datas partem de hoje
    (`exemplosDoTipo`, `lib/documentos/exemplos.ts`; os valores são decisão do
    Claude, 27/11). Prova: `tests/documentos-exemplos-da-previa.test.ts`.
  - A marcação leve de antes ainda vale (versões antigas, o contrato de plano
    semeado, E2E por `p_texto`): `editor/da-marcacao.ts` a converte para o
    MESMO JSON, e ela passa pelo mesmo conversor. A v1 gravada (array) se lê
    por `lerConteudo`/`deV1`.
  - **Fontes**: 12 famílias livres em `public/fontes-documento/` (as do Office
    não se embutem: Arimo = Arial, Tinos = Times, Carlito = Calibri, Cousine =
    Courier, Gelasio = Georgia). A tela as usa por `@font-face` (`doc-<id>`), o
    PDF as embute com `@pdf-lib/fontkit`, `subset: false` (o subset troca
    glifos). ⚠️ O TTF que a API do Google Fonts serve para Arimo, Carlito e
    Cousine QUEBRA o fontkit — vêm do repositório google/fonts
    (`scripts/baixar-fontes.mjs`); o teste embute os 48 arquivos.
  - **Imagens** moram em `modelos-de-documento/<rede>/imagens/<sha256>.<ext>`
    (endereçadas pelo conteúdo). A árvore guarda caminho + sha256 — o hash do
    documento cobre a imagem —; a tela recebe URLs temporárias à parte
    (`urlsDasImagens`), e o PDF confere o sha256 antes de desenhar.
  - `.ttf`/`.woff` ficam fora do matcher do proxy: a página pública do link
    carrega as fontes SEM sessão.
  - **A tela de edição** (`components/admin/editor-rico/`, carregada por
    `next/dynamic`): corpo, cabeçalho e rodapé são três editores Tiptap, numa
    folha com as medidas do documento. Cada nó do editor tem par no conversor
    — nó novo sem par é recusado ao salvar. A imagem sobe por
    `enviarImagemDoModelo` (PNG/JPEG pelo cabeçalho do arquivo, até 2 MB).
  - ⚠️ **O JSON do editor vai à action como cópia JSON pura**: o ProseMirror
    cria os `attrs` sem protótipo, e o React os manda como referência
    temporária — o servidor não lê nenhum campo ("Cannot access textAlign on
    the server").
  - ⚠️ **O foco volta ao texto na HORA** (`view.focus()` na barra): o `focus()`
    do Tiptap espera o próximo quadro, e o que se digitava logo depois de
    escolher numa lista ia para a própria lista.
- **O assinado mostra o nome com que a pessoa ASSINOU** (D1 da 29ª, decisão
  do Claude, 25/11; "assinado, não muda" e o princípio 3): corrigido o nome
  da ficha depois, a linha de assinatura da tela segue com
  `document_signatures.signer_name` — o mesmo do PDF e do `/verificar` (as
  iniciais) —, e o corpo é o conteúdo gravado (o assinado não se monta de
  novo, `garantirRenderizado`). O cabeçalho da tela mostra o nome de hoje e,
  quando difere, "· assinado como <nome>" (`[data-assinado-como]`,
  `nomesDaAssinatura`, `lib/documentos/nome-de-quem-assinou.ts`). A assinar,
  vale o nome de hoje. Prova: `tests/documentos-nome-de-quem-assinou.test.ts`.
- **Versão é retrato**: `documento_modelo_salvar` grava modelo + versão numa
  transação, e só abre versão nova quando o CONTEÚDO muda. Versão não se
  altera (gatilho); modelo não se apaga (desativa).
  - **O documento aberto muda de versão por "Substituir pela versão N"** (D2
    da 49ª; decisão do Claude, 29/11). Aparece na ficha e no atendimento só
    no documento que espera a assinatura (A_GERAR, INCOMPLETO, PENDENTE) cujo
    modelo, ativo, tem versão mais nova (`versaoNova`, `resumirDocumentos`).
    Substitui quem colhe (`assertColheOsDocumentos`, como o "Gerar de novo"),
    no documento ao alcance. Uma transação
    (`documento_substituir_pela_versao_nova`): o velho vira SUBSTITUIDO com o
    link revogado, e nasce outro igual (o mesmo agendamento, plano ou pacote e
    o pagamento combinado) na versão atual, com o nome e a exigência de hoje do
    modelo. Não grava `termo.emitido` (como `documento_substituir`). O assinado
    não muda. Prova: `tests/documentos-substituir-pela-versao-nova.test.ts`.
- **O módulo `documents` é o dos MODELOS; colher não pede permissão de
  documento** (o Heitor, 2026-11-16: "A permissão de gerenciar documentos
  serve para alguém poder criar/editar/excluir os modelos de documentos. É uma
  proteção para que os documentos não sejam modificados por quem não deve. Um
  procedimento/plano/pacote que tenha documentos que precisam de assinatura,
  os documentos precisam ser assinados. É só uma questão de disponibilizar
  para o cliente assinar e isso não representa risco.").
  - **`documents` aceita só NONE/MANAGE** ("Dispensar documentos" na tela de
    Cargos — o Heitor, 26/11, R19: "Trocar o nome para \"Dispensar documentos\""; era
    "Modelos de documento" —, no grupo Gestão ao lado dos "Modelos de ficha" — `forms`, que
    ficou só com as fichas). MANAGE só DISPENSA um documento obrigatório da
    cliente (DQ-02 do catálogo, 24/11), com motivo (`dispensarDocumento`; a tela só mostra "Dispensar" a
    quem pode — `dispensaDocumentos`), e abre a aba Configurações → Documentos
    (a aba é do módulo `documents`). Criar, editar e desativar os modelos é
    configuração da rede toda: só a Admin da rede (o Heitor, 2026-11-18:
    "Configuração da rede toda só pela conta admin"; `recusaDaConfigDaRede` em
    `actions/modelos-de-documento.ts`, `plataforma.md`) — a quem tem o módulo e
    não é ela, a aba diz "Esta configuração é só da Admin da rede." e quem muda.
    O nome e a cópia do módulo na tela de Cargos dizem isso (princípio 3; DQ-02
    do catálogo, 24/11). Ligar o modelo ao procedimento é `procedures`.
    Nenhum modelo de cargo nasce com ele (o Heitor, 2026-11-16, sobre o
    Gerente: "Pode deixar sem"): de saída, só a Admin da rede dispensa; a
    rede dá o dispensar a quem quiser. Os modelos ficam sempre com ela.
  - **Ver os documentos da cliente é de quem vê a cliente** (`clients: VIEW`,
    `veOsDocumentos` em `lib/documentos/acesso.ts`): a aba Documentos da
    ficha, o painel `/documentos` (e a entrada do menu), a trilha, o Copilot.
  - **Colher é de quem está com a cliente na tela** (`colheOsDocumentos`):
    Clientes em Ver (a ficha), o Atendimento em Ver (a tela do atendimento,
    que ele abre desde a UM1 — o Heitor, 2026-11-23), a Agenda em Ver (a
    janela do agendamento) ou quem recebe (`podeReceber`, o PDV). O Prontuário
    em Ver saiu: sozinho, não abre nenhuma dessas telas (DQ-06 do catálogo de
    Documentos, 24/11; decisão do Claude). A vista pessoal só mostra, não
    colhe. Prova: `tests/documentos-assinar-sem-permissao.test.ts`. Na tela, no papel,
    pelo link, pela conversa, pelo app, montar de novo, revogar o link e
    definir o pagamento do contrato. A tela `/documentos/[id]/assinar` e o PDF
    (`/api/documentos/[id]/pdf`) usam a mesma regra. A trava de cada
    documento continua sendo chegar a ele (`documentoAoAlcance`: a rede e a
    unidade ao alcance), com os Documentos no
    PLANO da rede (`temRecurso('documentos')`) e, no que manda algo à
    cliente, `bloqueioDoSuporte`.
  - Saíram com a decisão: a exceção do checkout de 2026-10-20 (quem recebe
    colhia só o documento do plano em checkout — `assertPodeColher`; virou a
    regra), o "A assinatura é colhida por quem tem os Documentos em
    Gerenciar (…)" (D8 da 5ª, A10 da 19ª: `textoDeQuemColhe`,
    `quemColheOsDocumentos`, `[data-quem-colhe]`) e a contagem "N documentos
    esperando" a quem não tinha os Documentos (A9 da 19ª:
    `lib/documentos/esperando.ts`, `[data-documentos-esperando]`) — quem vê a
    ficha vê e colhe os documentos.
  - Migration `20261121600001_documentos_e_o_modelo`: o nível de `documents`
    de cada cargo virou o de quem já mexia nos modelos (MANAGE se o cargo tem
    `forms` em Gerenciar; senão NONE), e os cargos modelo da rede nova nascem
    sem ele. Provas: `tests/documentos-assinar-sem-permissao.test.ts`,
    `e2e/documentos-assinar-sem-permissao.spec.ts`.
- O banco recusa modelo de outra rede no procedimento (chave composta com
  `tenant_id`) e o tipo errado no campo (gatilho
  `trg_procedimento_modelos_do_tipo`).
- PDF enviado: cabeçalho `%PDF-` conferido (não o `type` do navegador), abre
  no `pdf-lib` sem senha, até 10 MB e 50 páginas; mora em
  `modelos-de-documento/<tenant>/<sha256>.pdf`.
- **O documento emitido é `issued_documents`** (`consent_terms` é legado).
  **Todo documento do atendimento nasce AO AGENDAR** (DC4, Bloco Documentos,
  2026-11-14 — saiu o "quando nasce" do modelo e a coluna
  `document_templates.moment`): o gatilho `trg_documentos_no_agendamento`
  emite no INSERT o termo, o contrato e os "Outros documentos" do
  procedimento (`documentos_emitir_do_atendimento` →
  `private.modelos_do_atendimento`), com `issued_documents.moment =
  'AGENDAMENTO'`; cancelar/falta cancela os abertos; reabrir um cancelado (ou
  falta) emite de novo; trocar o procedimento troca os documentos. O check-in
  e o início não emitem nada — saíram a emissão do check-in (D13 da 8ª) e a do
  início (`emitirDocumentosDoInicio`, D7 da 9ª): sem "nascer depois", a trava
  do início não tem mais o que desfazer. O agendamento nasce em cinco
  INSERTs, e todos passam pelo gatilho. "Bloqueia o início ou só avisa"
  continua por documento, e a trava do início
  (`trg_documentos_bloqueiam_inicio`) só CONFERE ("Falta assinar: …"). O
  contrato com `pagamento.*` segue pedindo o "pagamento combinado" antes.
  Prova: `e2e/documentos-tipos-e-nascimento.spec.ts` ("DC4"),
  `e2e/documentos-atendimento.spec.ts`, `e2e/documentos-inicio-da-9.spec.ts`
  ("D7": o termo que a trava pede existe para colher desde o agendamento).
  **Sessão de plano e de pacote não emitem** (PC2: assina-se UMA vez, pelo
  plano ou pelo pacote). O agendamento de plano (`treatment_plan_id`) nunca
  emite. A sessão de pacote AGENDADA nasce ligada (D5 da 37ª simulação: o
  agendamento ficava com o termo cancelado na lista):
  `agendamento_criar_na_sessao_de_pacote` grava o agendamento e liga a sessão
  na MESMA transação, com a marca `bellaris.sessao_de_pacote`, que o gatilho de
  emissão respeita — não nasce documento nenhum, nem cancelado (migration
  `20261216300001`; o `createAppointmentCore` a chama no crédito de pacote, no
  lugar do insert + `ligarCredito`). O agendamento que só DEPOIS se liga ao
  pacote (`agendamento_usar_credito` ou o "abater do pacote"): o gatilho
  `trg_documentos_da_sessao_de_pacote` cancela os abertos dela ("Sessão de
  pacote: os documentos são os do pacote"), e a emissão já não acha modelo
  para agendamento ligado a pacote (reabrir, trocar o procedimento). Desligar
  a sessão do pacote não emite de novo (decisão desta frente: quem desfaz a
  sessão de pacote cancela ou reagenda). O pré-pago
  (`procedure_sale_units`) é avulso e emite. ⚠️ O `termo.emitido` do INSERT
  fica registrado mesmo quando a ligação ao pacote cancela o termo logo
  depois. Prova: `e2e/documentos-tipos-e-nascimento.spec.ts` ("PC2", "D5 da
  37ª"), `tests/documentos-sessao-de-pacote-nao-emite.test.ts`.
  **A janela do agendamento leva a colher** (A23 da 9ª): o termo que falta
  assinar tem "Colher assinatura" (`[data-colher-assinatura]`, a tela
  `/documentos/[id]/assinar` com a volta à agenda) para quem abre a janela —
  colher não pede permissão de documento (2026-11-16). Prova: o mesmo spec ("A23").
- **O texto concorda com o sexo da ficha** (A50 da 6ª simulação,
  2026-11-04: o termo dizia "fui informada(o)" ao Bruno, com o sexo
  cadastrado). Ao montar, o par "a(o)"/"o(a)" no fim de uma palavra — ou
  sozinho, "o(a) paciente" — vira a forma do sexo da ficha (F: "informada",
  "a paciente"; M: "informado", "o paciente"); sem o dado, ou "Outro", fica
  como a rede escreveu (`concordarComOGenero`, `lib/documentos/concordancia.ts`,
  só no texto do MODELO, não no valor das variáveis — o `ajustar` de
  `interpolar`). O documento montado é o que se assina e o que o hash cobre.
  O par em maiúscula também concorda e segue maiúsculo ("O(a) paciente" → "A
  paciente"; D7 da 37ª). Prova: `tests/documentos-concordancia.test.ts`.
- **O gatilho só cria a linha (A_GERAR)**; o texto é montado pelo app
  (`lib/documentos/renderizar.ts` → `documento_registrar_render`), e toda tela
  que mostra um documento chama `garantirRenderizado` antes. Faltou dado
  obrigatório: INCOMPLETO, não assina. **Montado igual ao guardado, nada se
  grava** (A35 da 16ª): mesma situação, mesmo hash, mesmos campos que faltam
  e sem pagamento novo (`montagemMudou`) — nem o código de verificação muda;
  cada abertura gravava de novo e enchia a Auditoria.
- **O agendar diz os documentos que BLOQUEIAM o início** (A9 da 16ª): a
  janela "+ Agendar" nomeia os modelos com "bloqueia" do procedimento ("Sem
  assinatura, o atendimento não se inicia: “X” e “Y”. O “Enviar link de
  assinatura” fica no card do agendamento.", `[data-aviso-documentos-que-bloqueiam]`,
  `faltaNoCadastroAoAgendar().bloqueiam`).
- **A forma canônica é TEXTO** (`issued_documents.content`): jsonb reordenaria as
  chaves e o hash não bateria. O navegador calcula o SHA-256 dos bytes que
  recebeu; `documento_assinar` só aceita se bater com o gravado.
- **O bloqueio é gatilho** (`trg_documentos_bloqueiam_inicio`): nenhuma porta
  põe IN_PROGRESS com documento BLOQUEIA aberto. Dispensar (com motivo) cumpre.
- **A janela da agenda diz os documentos do agendamento** (A34 da 6ª
  simulação, 2026-11-04: só a sessão dizia, e a equipe descobria ao iniciar):
  `DocumentosDaJanela` (`[data-documentos-do-agendamento]`,
  `documentosDaJanela` em `actions/documentos-da-janela.ts`) lista o título e
  a situação — "Assinado", "Falta assinar · bloqueia o início", "Faltam dados
  do cadastro", "Em preparação" — sem o conteúdo, a quem vê a agenda (ou, na
  Minha agenda, no agendamento dela — SM2), com o agendamento da rede e ao
  alcance da unidade. A página do agendamento dela mostra a mesma lista, só
  para ler (`documentosDaVista`, DQ-07, 16/12). Colher
  a assinatura é na sessão, na ficha e, desde a A23 da 9ª, pelo link da
  janela (acima). **A janela aberta relê os documentos** a cada sinal da
  agenda (A13 da 43ª; princípio 3; decisão do Claude, 28/11: `useSinais(['agenda'])`
  — o documento montado de novo, assinado ou dispensado marca o sinal) e
  depois de definir o pagamento. Prova:
  `e2e/agenda-janela-termo.spec.ts`.
  **Os atritos da janela na 46ª simulação** (decisão do Claude, 29/11;
  DQ-07, DD-02, DE-15, DG-01 e o princípio 3):
  - **O concluído segue com os documentos** (D5): o termo que só avisa, ainda
    por assinar, continua na janela do agendamento concluído, com o "Colher
    assinatura" e o link (assinar depois da conclusão vale), sem o "· bloqueia
    o início" (`concluido`). O cancelado e a falta não mostram: os abertos
    foram cancelados (DE-10).
  - **Quem não completa o cadastro lê quem completa** (D3): "Quem tem os
    Clientes em Gerenciar completa o cadastro (…)" ao lado do "Faltam dados"
    (`quemCompleta`, `[data-quem-completa]`, os nomes de `quemCompletaOCadastro`
    da unidade do agendamento). Na Visão geral da ficha, a mesma frase fica à
    vista (era numa dica).
  - **O dispensado diz o motivo**: "Dispensado — Assinou no papel" (A4), só a
    quem vê os documentos da cliente (`veOsDocumentos`: os Clientes em Ver,
    com o recurso no plano); a quem não vê, "Dispensado". Vale na janela, na
    tela do atendimento e na tela de assinar (`semOMotivoSeNaoVe`,
    `lib/documentos/acesso.ts`; o Heitor, 17/12, fora da lista: "Corrigir").
  - **Gerar o link relê a janela** (A6): o link é um por momento, e o novo
    cancela o velho dos outros documentos — `EnviarLinkDeAssinatura` chama
    `aoGerar`, e a janela lê de novo (o "Já há um link valendo" do link velho
    não fica).
  - **O pagamento definido se troca na janela** (A6b; DG-01: troca até a
    assinatura): "Pagamento: …" com "Trocar pagamento" (`podeTrocarPagamento`,
    `[data-trocar-pagamento-do-contrato]`), o mesmo `DefinirPagamento` da
    ficha.
  - **Na ficha, o documento fechado não pede pagamento** (A5): o cancelado, o
    substituído e o dispensado não dizem "Falta definir o pagamento do
    contrato." nem oferecem o "Definir pagamento".
  - Prova: `tests/documentos-na-janela-do-agendamento.test.ts`,
    `e2e/agenda-janela-termo.spec.ts` ("D5 e A4 da 46ª").
- **Assinar é UMA função** para todos os canais (`documentos_assinar`; a
  `documento_assinar` antiga é a mesma, para um): trava, confere hash, grava a
  evidência (`document_signatures`, imutável, sem cascade) e o status numa
  transação. `termo.assinado` sai depois, em TS; `termo.emitido` sai do banco.
- **Uma assinatura para todos, em todo canal** (DC3/AG1/PC10/CA4 — Bloco
  Documentos, leva 2, 2026-11-14). O MOMENTO de um documento
  (`documentosDoMomento`, `lib/documentos/momento.ts`) é o agendamento, o
  pacote vendido ou o plano, de UMA cliente; os abertos prontos dele
  (PENDENTE) vão juntos no link e no aparelho entregue na unidade. No portal, o
  "Assinar todos" (`/[slug]/cliente/documentos/assinar`) leva todos os abertos
  prontos da ficha dela, de qualquer momento (CA4: "Assinar todos os documentos
  abertos de uma vez").
  - A tela (`AssinarJuntos`, `components/shared/assinar-juntos.tsx`) lista os
    documentos; a cliente abre cada um ("Ler"), marca o aceite, que DIZ os
    títulos ("Eu, Ana, li e concordo com os documentos: A, B e C." —
    `textoDoAceite`, montado no SERVIDOR a partir dos títulos do banco), e
    assina UMA vez. O botão diz o que falta, inclusive os que não abriu.
  - Cada documento leva a SUA evidência: a mesma imagem da assinatura, o hash
    DELE (calculado no navegador dos bytes que ela viu e conferido no banco),
    o seu código, o seu PDF e o seu QR; `/verificar` continua por documento.
  - O de "faltam dados" (INCOMPLETO) fica de fora, e a tela diz qual e o que
    falta (`[data-fora-do-link]`). Papel e "dispensar com motivo" continuam
    por documento.
  - Presencialmente, "Entregar ao cliente" leva os abertos do momento juntos
    (`[data-assinam-juntos]`, `assinarJuntosNaTela`); no portal,
    `assinarJuntosNoPortal` (só os da ficha DELA).
  - **A confirmação não depende da lista** (2026-11-17): assinados todos, a
    action revalida a página e o servidor manda a lista vazia. A página do
    portal NÃO redireciona sem pendentes (o redirect levava à lista e
    desmontava "Documentos assinados"): o `AssinarJuntos` vazio guarda a
    confirmação, com os títulos de quando assinou, e a quem chega sem nada a
    assinar diz "Nenhum documento esperando a sua assinatura." Prova: o CA4
    de `documentos-link-unico-e-pacote`.
- **A tela de assinar tem UM gesto** (J-62, 2026-10-30): marcar "li e
  concordo", desenhar no quadro e "Assinar documento". O "Confirmar
  assinatura" do quadro saiu (`SignaturePad` entrega o desenho a cada traço,
  `onChange`, e "Limpar" o tira): era um segundo clique que não provava nada
  — o ato de assinar é o "Assinar documento", que leva o desenho, o texto do
  aceite e o SHA-256 do que se viu juntos a `documento_assinar`, como antes.
  Com o botão apagado, a tela diz o que falta ("Para assinar, falta marcar
  que leu e concorda e assinar no quadro."). Prova:
  `e2e/documentos-assinar-sem-passo-extra.spec.ts`.
- **"Entregar ao cliente" cobre a tela da equipe** (A40 da 5ª simulação: o
  menu, a busca e o usuário da equipe ficavam à vista de quem assinava no
  tablet). A tela da cliente (o documento, o aceite e a assinatura, e o
  "Devolva o aparelho à equipe") vai para a camada de cima do navegador
  (`TelaCheiaDaCliente`, um `<dialog>` com `showModal()` na tela inteira):
  o resto fica coberto e inerte, e o Esc não a fecha. No portal e no link
  ela já está na tela dela. Prova: `e2e/documentos-atendimento.spec.ts`.
  **Assinado no PAPEL, a tela fica com a equipe** (A46 da 7ª simulação,
  2026-11-05: depois de "Confirmar: o cliente assinou o papel" vinha "Devolva o
  aparelho à equipe"): o "Documento assinado" diz "Assinatura no papel
  registrada." (`[data-assinado-no-papel]`), sem a tela cheia da cliente; o
  "Devolva o aparelho" é só de quem assinou no aparelho entregue. Prova:
  `e2e/financeiro-atritos-da-7.spec.ts` ("A46").
  **O "Documento assinado" diz qual** (A2 da 61ª, DA-05; decisão do Claude,
  02/12): o título do documento logo abaixo (`[data-titulo-assinado]`), como
  o `AssinarJuntos` lista os títulos. Prova:
  `tests/documento-assinado-diz-o-titulo.test.ts`.
  **A aba Documentos da ficha diz o relógio** (A1 da 61ª, FU-04; decisão do
  Claude, 02/12): o "atendimento de … às …", o "Pedido no portal em … às …"
  e o "vale até" do link levam a `NotaDoFuso` ("· Horário de Manaus"), que
  cala em Brasília. Prova: `tests/ficha-diz-o-relogio.test.ts`.
- ⚠️ **Releitura na mesma renderização: `abortSignal`.** O React memoriza
  `fetch` GET idênticos numa renderização — a releitura do documento depois de
  montá-lo devolvia a resposta velha. `lerDocumento` passa um sinal novo.
- A ficha do cliente lê a aba por `?aba=` (não `?tab=`).
- **Checkout do plano: Plano → Pagamento → Documentação → Agendamento.** O
  contrato de plano cita a forma de pagamento, então nasce depois dela
  (`prepararDocumentosDoPlano`, `lib/documentos/plano.ts`). O retrato do
  pagamento (`pagamentoNormalizado`, `lib/checkout/pagamento.ts`) fica em
  `issued_documents.payment_snapshot`; trocar o pagamento depois de assinar
  SUBSTITUI o contrato (`documento_substituir`) — **e o checkout PERGUNTA
  antes** (A45 da 5ª simulação: virava SUBSTITUIDO calado, e quem operava só
  via "Colher assinatura" de novo): `prepararDocumentosDoCheckout` devolve
  `substituiContrato` ("O contrato "X" já foi assinado para outro pagamento
  (à vista no Pix)") e não troca nada; só com `{ substituirContrato: true }`
  (o "Substituir o contrato" da tela) substitui. "Manter o pagamento
  combinado" volta ao pagamento. Prova: `e2e/checkout-de-plano.spec.ts` ("A45").
  **"Manter" devolve o combinado assinado aos campos** (A5 da 54ª; DG-03): a
  forma, as vezes, o crediário, as outras formas e o desconto — a pergunta
  fechava e o seletor ficava na forma nova. A pergunta traz o combinado
  (`contratoQueSeriaSubstituido` → `combinado`), e a tela o aplica pela mesma
  conta da abertura (`pagamentoDoPlanoNaTela`, `lib/checkout/combinado-na-tela.ts`).
  O Receber da comanda já fazia (`manterOCombinado`). Prova:
  `tests/plano-manter-o-pagamento-combinado.test.ts`.
  **Reabrir o checkout parte do pagamento ASSINADO** (A36 da 9ª simulação,
  2026-11-07; princípio 3): reabrir o checkout de um plano com o contrato já
  assinado (outra aba, outro dia) mostrava "Receber no atendimento" — o
  pagamento zerado — e o "Assinado" na documentação. Sem o passo guardado na
  aba (ou com ele ainda no passo do plano), o pagamento e o desconto vêm do
  retrato do contrato assinado (`contratoAssinadoDoPlano`,
  `lib/documentos/plano.ts`), e o passo do pagamento diz "O contrato “X” já foi
  assinado com este pagamento: À vista, no Pix. Mudar as condições pede um
  contrato novo: a cliente assina de novo." (`[data-contrato-assinado-com]`); se
  mudar, a pergunta do A45 segue valendo. Prova:
  `e2e/plano-atritos-da-9.spec.ts` ("A36").
  **O contrato emitido e ainda por assinar também** (o Heitor, 17/12, fora da
  lista: "Corrigir"): reabrir o pagamento parte do retrato dele
  (`contratoEmAbertoDoPlano`), e a forma escolhida não se perde.
  **O retrato vale ao ABRIR, não a cada refresh** (F46, a completa de
  2026-11-07): com o `contratoAssinado` nas dependências do efeito que relê o
  passo guardado, cada `router.refresh()` (assinar um documento chama um)
  trazia um objeto novo, o efeito rodava de novo, voltava ao Pagamento e
  remontava a documentação — o "Documento assinado" sumia e o mesmo documento
  reabria para assinar. O efeito roda uma vez por plano (`plan.id`). Prova:
  `e2e/checkout-de-plano.spec.ts` ("o caixa sem o módulo de Termos", que
  espera o refresh e confere que a tela ficou).
- **O contrato do plano sem o documento da cliente AVISA antes de emitir** (A35
  da 9ª simulação; cli-09, o Heitor, 2026-11-02: "contrato sem documento da
  cliente vale menos" — vale menos, não deixa de valer: avisa, e a rede
  decide, princípio 2): com um contrato de plano ativo na rede e a ficha sem CPF,
  passaporte nem RNE, o checkout diz no passo do plano e no do pagamento "O
  cadastro de Renata não tem CPF (nem passaporte ou RNE): o contrato do plano
  sai sem esse documento. Para incluir, complete o cadastro antes de ir para a
  documentação." com "Completar o cadastro" (`[data-contrato-sem-documento]`,
  `contratoSemDocumentoDaCliente`). O checkout segue. Prova: o mesmo spec ("A35").
- **"Completar o cadastro" é de quem edita os Clientes** (A10 da 20ª): colher
  não pede permissão, mas completar o cadastro pede os Clientes em Gerenciar.
  Na tela de assinatura, na visão geral da ficha e no aviso do contrato do
  "Receber o plano" no PDV (A10 da 30ª: `podeCompletarCadastro` no
  `checkout-wizard.tsx`, `cadastroDoPlano` na comanda), quem não edita lê "Quem tem
  os Clientes em Gerenciar completa o cadastro (…)" (`quemCompletaOCadastro`).
  Depois de vender o pacote, o aviso "Completado o cadastro…" vem com o botão
  (A11, `[data-completar-depois-da-venda]`); a aba Documentos vazia diz
  "Nenhum anexo". Prova: `tests/atritos-da-20-vendas.test.ts`. Na aba, os
  termos são "Documentos para assinatura" e os arquivos da cliente,
  "Anexos" (A10 da 43ª, princípio 7: eram dois "Documentos"; decisão do
  Claude, 28/11).
- **O contrato do PROCEDIMENTO também cita o pagamento** (decisão do Heitor,
  2026-09-30): `pagamento.*` vale em CONTRATO e CONTRATO_PLANO. No avulso o
  pagamento só é recebido depois do atendimento, então quem colhe a assinatura
  o DEFINE antes dela (`definirPagamentoDoContrato`, ficha e painel da sessão;
  o mesmo `PagamentoDoPlano` do checkout, guardado em `payment_snapshot`).
  **Em todo lugar de colher** (D4 da 43ª; DG-01 e DQ-06, decisão do Claude,
  28/11): a janela do agendamento (`podeDefinirPagamento`,
  `documentoNaJanela` em `lib/documentos/na-janela.ts`) e a tela de assinar
  (`DocumentoNaTela.pagamento`) têm o "Definir pagamento" com o mesmo
  `DefinirPagamento`, a quem colhe; o "Completar o cadastro" só aparece com
  dado do cadastro faltando (`faltaNoCadastro`, `lib/documentos/o-que-falta.ts`).
  A tela Documentos, que só lê, leva o "Definir pagamento" à ficha, em
  Documentos (`faltaOPagamento`). Prova:
  `tests/documentos-pagamento-do-contrato-onde-se-colhe.test.ts`.
  **O combinado não fala da taxa** (D7 da 43ª; MQ-15: a maquininha se escolhe
  quando o dinheiro entra; decisão do Claude, 28/11): com `semMaquininha`, os
  campos do pagamento não mostram o aviso da taxa do crédito nem a do débito
  (`CampoDaBandeira semTaxa`) — nada se cobra no contrato.
  Definir o combinado é um dado do CONTRATO, não um recebimento: grava só o
  retrato do documento, e por isso fica na tela do atendimento, que não recebe
  nem tem janela de pagamento (PV-13 do catálogo de Vendas): o contrato que
  BLOQUEIA precisa do combinado antes do início, e a comanda só nasce no
  início. O PDV recebe partindo dele.
  - Sem retrato, o pagamento está "não combinado" — diferente de "no
    atendimento" (`{ forma: 'NADA_AGORA' }`): as variáveis ficam vazias e a
    obrigatória (`pagamento.forma`) deixa o contrato INCOMPLETO — não assina,
    não sai por link, e se BLOQUEIA trava o início do atendimento.
  - Troca até a assinatura (o texto e o hash são montados de novo); assinado,
    não muda.
  - O recebimento no PDV já vem com o combinado INTEIRO — a forma, as vezes
    do cartão, o crediário e o desconto (`combinadoDoContratoDoAtendimento`,
    `lib/pdv/contrato-do-atendimento.ts`; D1 da 33ª: só o meio vinha, e o
    "crédito 3x" voltava em 1x) — orienta, não trava.
  - **Com o contrato ASSINADO, receber com outro pagamento (ou outro desconto)
    pergunta antes** (D1 da 33ª, a DG-03 e a VD-10 do catálogo aplicadas à
    comanda do atendimento, como no plano — A45 da 5ª — e no pacote): o PDV
    recebia Pix com desconto num contrato assinado para crédito 3x, calado.
    `confirmPayment` devolve `substituiContrato` sem gravar nada
    (`contratoQueMudaNoReceber`; a regra pura é `mudaOCombinadoDoContrato`,
    `lib/pdv/contrato-combinado.ts`: a comparação do plano, sem a maquininha e
    a bandeira — MQ-15 —; o combinado "no atendimento" não diz a forma, e só o
    desconto dele conta — decisão do Claude, 26/11, princípio 3), e a comanda
    mostra "O contrato “X” já foi assinado para outro pagamento (…)" com
    "Manter o pagamento combinado" (volta ao combinado) e "Substituir o
    contrato" (`[data-substitui-contrato]`). Substituir vale JUNTO do dinheiro:
    `confirmar_pagamento_do_atendimento` chama o `documento_substituir` de
    sempre com `p_dados.substituir_contrato` e grava no novo o combinado de
    agora (`retrato_do_contrato`; migration `20261212400001`); o novo se monta
    e espera a cliente assinar. O recebimento não espera a assinatura do novo
    (o contrato do avulso trava o início, não o dinheiro — decisão do Claude,
    26/11). Prova: `tests/pdv-receber-pergunta-antes-de-mudar-o-contrato.test.ts`,
    `e2e/documentos-contrato-pagamento.spec.ts` ("receber com outro pagamento do que o contrato assinado").
  - **No "entrada + parcelas", o meio é da ENTRADA** (D5/D6 da 6ª simulação,
    2026-11-04): `pagamento.forma` diz "entrada de R$ 1.000,00 no cartão de
    crédito em 3x + 2 parcelas de R$ 1.700,00 no crediário: R$ 1.700,00 em
    04/12/2026 e R$ 1.700,00 em 04/01/2027" — as parcelas são o crediário da rede, não o cartão (dizia
    "+ 2 parcelas … no cartão de crédito"). `pagamento.metodo` é o meio da
    entrada (sem entrada, vazio). O retrato guarda as vezes da entrada quando
    passam de 1. Prova: `e2e/checkout-entrada-no-cartao.spec.ts`,
    `e2e/documentos-contrato-pagamento.spec.ts`.
  - **O voucher e os pontos aparecem na forma** (R97, o Heitor, 10/12: "O
    contrato diz o voucher e os pontos (a proposta)"): no à vista pago em parte
    com a fidelidade, `pagamento.forma` diz quanto entrou em cada meio ("R$ 400,00
    à vista: R$ 360,00 em dinheiro, R$ 20,00 com o voucher e R$ 20,00 em pontos";
    dividido, as formas e a fidelidade no fim, com " + "; no cartão em N vezes,
    as vezes sobre o que foi no cartão). Vale para o contrato do pacote e o do
    plano (o pré-pago não tem contrato). O retrato guarda `voucher` e `pontos`
    quando há: a venda com outros pontos pede para substituir o assinado, como
    outro pagamento. No plano, a documentação recebe a escolha da tela, e o
    fechamento confere o contrato depois da fidelidade. Prova:
    `tests/contrato-diz-a-fidelidade.test.ts`,
    `e2e/contrato-do-pacote-diz-a-fidelidade.spec.ts`.
  - **As parcelas do contrato são as GRAVADAS, cada uma com a data** (D2 e
    A42 da 7ª simulação, 2026-11-05; princípio 3): o contrato da Larissa
    dizia "3 parcelas de R$ 890,67" — a média, que soma R$ 2.672,01 — e o
    banco gravou 890,66 + 890,66 + 890,68. `valoresDoPagamento` divide pela
    MESMA conta dos lançamentos (`dividirEmParcelas`): `pagamento.forma` diz
    "3 parcelas (2x de R$ 890,66 + 1x de R$ 890,68) no crediário: R$ 890,66
    em 05/12/2026, R$ 890,66 em 05/01/2027 e R$ 890,68 em 05/02/2027" (iguais:
    "2 parcelas de R$ 1.700,00 no crediário: R$ 1.700,00 em … e R$ 1.700,00
    em …"; uma só, "1 parcela de R$ 300,00 no crediário, com vencimento em
    05/12/2026"). O "a primeira em 06/12/2026" antes da lista saiu: repetia a
    data da primeira (A39 da 8ª simulação, 2026-11-06). E
    `pagamento.valor_parcela` "R$ 890,66 (a última, R$ 890,68)" — também no
    cartão em N vezes. Prova: `e2e/checkout-entrada-no-cartao.spec.ts`
    ("D2, A42"), `tests/checkout-parcelas-gravadas.test.ts`.
  - **No cartão em N vezes, a frase diz o valor de cada parcela** (o Heitor,
    27/11: "A frase diz o valor de cada parcela (a proposta)"; era só "em
    3x"): "R$ 765,00 no cartão de crédito em 3x de R$ 255,00"; desiguais, "R$
    850,00 no cartão de crédito em 3x (2x de R$ 283,33 + 1x de R$ 283,34)" — a
    divisão dos recebíveis da operadora (`dividirEmParcelas`, a sobra na
    última, a mesma do gatilho de `recebiveis_do_cartao`). Vale para o à vista
    no crédito de uma forma só; a entrada do crediário e o pagamento dividido em
    formas seguem com "em 3x" (a fala foi sobre o à vista). Prova:
    `tests/checkout-pagamento.test.ts`.
- **A trava do checkout vem ANTES do dinheiro** (`recusaDosDocumentosDoPlano`
  em `checkoutTreatmentPlanInterno`): documento que BLOQUEIA aberto, ou contrato
  assinado para OUTRO pagamento, recusam. Ela EMITE antes de conferir — quem
  chama a action direto não escapa por "ainda não havia documento". O gatilho
  `trg_documentos_bloqueiam_plano` é a segunda linha (barra o ACCEPTED que
  `plano_checkout` grava; o checkout é uma transação só desde a F67, C32 —
  a recusa do gatilho desfaz tudo).
- **Toda rede nasce com o contrato de plano padrão e o de pacote padrão**
  (`documentos_modelos_padrao`: migration para as de antes, `registerAction`
  para as novas; o de pacote desde o DC2, 2026-11-14 —
  `system_key = 'CONTRATO_PACOTE_PADRAO'`, semeado também nas redes que já
  tinham o de plano). Sem `cliente.cpf` obrigatório no texto padrão: o
  contrato sem documento da cliente "vale menos" (cli-09, o Heitor,
  2026-11-02), não deixa de valer — o checkout avisa (A35) e a rede decide
  se o modelo dela exige (princípio 2).
  Semear de novo não duplica. Prova: `e2e/documentos-tipos-e-nascimento.spec.ts` ("DC2").
  O texto do contrato de plano semeado tem o título igual ao nome do modelo,
  "Contrato de prestação de serviços" (A5 da 21ª, migration
  `20261122200003`: dizia "…serviços estéticos"); o modelo das redes que já
  existiam não muda.
  O modelo NOVO no editor nasce com o título do tipo: "# Contrato de pacote"
  no de pacote (A25 da 21ª: começava com "Contrato de prestação de serviços").
- `consent_terms` é LEGADO: os assinados foram copiados para `issued_documents`
  (`moment = 'LEGADO'`, assinatura `identity_method = 'LEGADO'`) e o histórico da
  ficha e do portal lê `assinadosDoCliente`. Nada novo é gravado lá.
- **O PDF final** (`lib/documentos/pdf.ts`, `pdf-lib` + `qrcode`): o documento
  desenhado da MESMA árvore (ou o PDF enviado, como está), rodapé com o código
  em toda página e a página de evidências. Sai em `after()` depois de
  `documento_assinar`; o cron `documentos-pdf` recolhe o que falhar,
  reivindicando a linha (`documentos_pdf_reivindicar`, `skip locked`, 5
  tentativas). `documento_registrar_pdf` só grava uma vez. Texto passa por
  `limparParaWinAnsi` — o `pdf-lib` LANÇA com emoji no nome.
- **`/verificar` e `/verificar/[código]` são PÚBLICAS** (no proxy) e mostram
  status, rede, unidade, as INICIAIS do assinante e os dois SHA-256 — nunca CPF,
  nome completo, IP nem conteúdo. "Conferir um arquivo" calcula o hash no
  navegador. O PDF da equipe sai por `/api/documentos/[id]/pdf` (sessão +
  quem colhe — `colheOsDocumentos` — + rede + unidade; 2026-11-16).
- **O link de conferência impresso no PDF é o endereço PÚBLICO do app da rede**
  (D11 da 13ª simulação, F69): `urlDeVerificacao` usa `urlDoAppDaRede()` —
  `CLINICA_URL`, lido em tempo de execução. O `NEXT_PUBLIC_APP_URL` é gravado
  no BUILD, e o PDF assinado saía com o domínio do Railway (o QR de quem
  confere morre com ele). O webhook da uazapi segue a mesma régua. Prova:
  `tests/f69-comunicacao.test.ts` ("D11").
- **Portal do cliente** (`/[slug]/cliente/documentos`): o cliente vê o que pede a
  assinatura dele e os assinados, e assina com a SESSÃO como identidade
  (`assinarNoPortal`, `actions/documentos-portal.ts` — só documento DELE). A
  equipe manda por "Pedir no portal" (`pedirAssinaturaNoPortal`): push com
  texto GENÉRICO — o título pode dizer o procedimento, e o push aparece na tela
  de bloqueio. No Histórico do app, cada assinado abre o documento
  (`/[slug]/cliente/documentos/<id>`, que só abre o DELA — A11 da 18ª).
  **A entrada dos Documentos no app é o Perfil** (A4 da 54ª; DC-01, princípio 7;
  decisão do Claude, 01/12): só se chegava pela URL, pelo aviso, pelo agendar ou
  pelo cartão do Início (que só aparece com algo a assinar). A barra fica com
  os cinco (`tests/app-da-cliente-barra.test.ts`); o Perfil tem "Documentos"
  (`[data-documentos-no-perfil]`). Prova: `tests/app-documentos-no-perfil.test.ts`.
  **O cartão do Início só diz "antes do seu atendimento" com um atendimento
  por vir** (A7 da 63ª, DC-04 e princípio 3; decisão do Claude, 02/12): um
  agendamento ainda não iniciado (`STATUS_ANTES_DO_ATENDIMENTO`) ligado a um
  documento a assinar — o do agendamento, uma sessão do plano ou do pacote
  dele. Sem ele (o atendimento concluído com o termo que só avisa), "Leia e
  assine pelo celular." (`textoDoParaAssinarNoApp`,
  `lib/documentos/para-assinar-no-app.ts`). Prova:
  `tests/app-inicio-documentos-para-assinar.test.ts`, `e2e/documentos-portal.spec.ts`
  ("A7 da 63ª").
  Cliente sem conta no portal: recusado — e **a tela nem oferece**
  (A26 da 7ª simulação, 2026-11-05: o botão aparecia e só no clique dizia que
  ela não tem o app): sem login, "Pedir no portal" some dos Documentos (a ficha e
  o atendimento, `temAcessoAoApp`) e a tela diz antes "Sem acesso ao app:
  colha na tela, por link ou no papel." (`[data-sem-portal]`). Prova:
  `e2e/ficha-cadastro-atritos-da-7.spec.ts` ("A26"). **Sem o portal no
  PLANO da rede, também** (C57a, F69): "Pedir no portal" some, e a action
  recusa ("O plano desta rede não tem o portal da cliente…") sem gravar
  NOTIFICADO_PORTAL — antes respondia "Pedido enviado" e o `notifyClient`
  pulava o aviso calado. O "Enviar à cliente" do anexo recusa igual
  (`enviarDocumentoACliente`) e, desde a F73, nem aparece — no anexo da ficha
  e na foto do atendimento (`portalNoPlano`; o "Tirar do app" do que já foi
  continua). Prova:
  `e2e/documentos-pedir-no-portal-sem-plano.spec.ts`,
  `e2e/documentos-anexo-sem-portal-f73.spec.ts`.
  **O pedido fica na linha e na Auditoria** (D21 da 31ª; decisão do Claude,
  26/11, princípio 3 e AD-04): depois do "Pedir no portal", a linha do
  documento pendente diz "Pedido no portal em dd/mm/aaaa às hh:mm: a cliente
  foi avisada no app." (`[data-pedido-no-portal]`; o NOTIFICADO_PORTAL mais
  recente, `pedidoNoPortalEm` em `lib/documentos/leitura.ts`) e o botão vira
  "Pedir de novo no portal". O pedido marca o documento
  (`issued_documents.pedido_no_portal_em`, migration `20261209100001`), e é a
  marca que o põe na Auditoria — o evento é andamento e fica fora dela; os
  pedidos de antes da migration não ganham a marca. Prova:
  `tests/documentos-pedido-no-portal.test.ts`, `e2e/documentos-portal.spec.ts`
  ("D21").
  **"Faltam dados" diz onde completar** (A22 da 14ª, F73; princípio 7): em
  Documentos, ao lado do "Falta: …", "Completar o cadastro" (o Heitor, 25/11:
  "Completar cadastro"; era "Completar a ficha") leva à aba Dados da
  cliente (`[data-completar-cadastro]`, o mesmo da janela do agendamento) —
  só para quem tem Clientes em Gerenciar, como na janela (`podeCompletar`;
  quem só vê lê o "Falta: …" sem o link — DOC-01 da varredura de 18/11, pelo
  §14 do CLAUDE.md). Prova: `e2e/documentos-completar-a-ficha-f73.spec.ts`.
  Quem só vê lê "Quem tem os Clientes em Gerenciar completa o cadastro (…)"
  (`[data-quem-completa]`, os nomes de `quemCompletaOCadastro` da unidade do
  documento), e na ficha (aba Documentos) o "Falta no cadastro: …" leva o
  mesmo caminho: o link a quem tem os Clientes em Gerenciar, a frase a quem
  não tem (`comOCaminhoDoCadastro`, `lib/documentos/caminho-do-cadastro.ts`;
  D2 da 66ª, DD-02). Prova: `tests/documentos-faltam-dados-o-caminho-da-66.test.ts`,
  `e2e/documentos-faltam-dados-o-caminho-da-66.spec.ts`.
  **O que falta se diz uma vez** (o Heitor, 17/12, fora da lista: "Corrigir"):
  sem documento nenhum na ficha, o CPF e o documento com o tipo eram o mesmo
  dado dito duas vezes; fica "CPF" (`semODocumentoRepetido`,
  `lib/documentos/o-que-falta.ts`, usado pelo `oQueFalta`, pela tela de
  assinar e pelo link). Prova: `tests/documentos-fora-da-lista.test.ts` ("2").
  Quem agenda pelo portal e tem documento a assinar vai direto para ele.
  O detalhe do agendamento no portal tem "Documentos deste atendimento"
  (J-63, `documentosDoAgendamento`): o título e a situação — "Falta a sua
  assinatura" (com "Assinar"), "Assinado em …" (com "Ver"), "Em preparação
  pela equipe", "Dispensado pela equipe". O que falta no cadastro e o
  motivo da dispensa ficam com a equipe. Prova:
  `e2e/portal-cliente-documentos-do-agendamento.spec.ts`.
  **A data de nascimento a cliente completa no app** (o Heitor, 17/12, fora
  da lista: "Corrigir"): o documento em "faltam dados" que pede a data de
  nascimento, com a ficha sem ela, mostra no app "Sua data de nascimento" com
  "Salvar" (`CompletarNascimentoNoApp`, `completarMeuNascimento` em
  `actions/documentos-portal.ts`). Grava só a data, só na ficha DELA, só
  quando falta e um documento dela a pede; salvar monta o documento de novo
  (`atualizarClienteCore`). Na lista, "Falta a sua data de nascimento". O
  resto do que falta segue com a equipe. **O cartão do Início conta o
  "faltam dados"** (o Heitor, 17/12, fora da lista): A_GERAR, INCOMPLETO e
  PENDENTE (`STATUS_PARA_ASSINAR_NO_APP`, na contagem, no "antes do seu
  atendimento" e na lista). Prova: `tests/documentos-fora-da-lista.test.ts`,
  `e2e/documentos-fora-da-lista.spec.ts`.
- **Link público** (`/assinar/[token]`, rota pública; `gerarLinkDeAssinatura`
  na ficha): uso único, 7 dias. **Um link por cliente e momento** (DC3, leva 2):
  leva todos os abertos prontos do momento (`documentos_link_criar` — uma
  linha de `document_sign_links` por documento, o mesmo `token_hash`; gerar
  outro revoga o grupo antigo INTEIRO, e um grupo é de uma cliente só). A
  prova de quem assina vale para o grupo: as tentativas contam em todas as
  linhas e 5 erros revogam todas; assinar consome todas; o pedido tem de
  trazer EXATAMENTE os documentos ativos do link (documento de fora ou a
  metade deles: 409, nada assinado). A ficha diz o que vai no link
  (`[data-vai-no-link]`) e o que fica de fora (`[data-fora-do-link]`).
  - **Só o SHA-256 do token vai para o banco** (`document_sign_links`) — o
    link se mostra UMA vez; perdeu, gera outro.
  - Antes de ver o documento o cliente confirma o CPF, ou a data de nascimento
    se o cadastro não tem CPF (sem nenhum dos dois, o link não é gerado).
    Antes disso a página mostra só a unidade do documento (sem unidade, a
    rede; decisão do Claude, 29/11, 49ª) e quantos documentos são ("um
    documento", "2 documentos" — o link leva todos do momento, DC3; decisão do
    Claude, 29/11, 46ª simulação): não é dado da cliente.
  - A conferência e as contas moram no banco, com o link travado
    (`documento_link_abrir`): 5 erros revogam o link, 20 erros na hora param
    o IP. Devolve jsonb em vez de lançar — a tentativa errada tem de ficar
    gravada.
  - `/api/assinar/abrir` e `/api/assinar/assinar` se defendem pelo link;
    assinar confere a identidade DE NOVO, e `documento_assinar` consome o link
    na mesma transação.
  - `document_sign_links` e `document_link_attempts`: RLS ligada e ZERO
    políticas, como credencial.
  - ⚠️ **IP é o `X-Real-IP`** (a borda do Railway o escreve), não o primeiro
    do `x-forwarded-for`, que o cliente forja à vontade — trocar o cabeçalho a
    cada tentativa furaria o limite (`ipEAparelho`).
  - WhatsApp mínimo: mensagem pronta (genérica) + `wa.me`; não depende de
    caixa conectada nem da janela de 24h.
  - **O texto do link é UM** (`mensagemDoLink`, `lib/saudacao.ts`), o mesmo
    da Ficha de saúde: saúda pelo nome SEM o tratamento
    (`nomeParaSaudar`: "Dona Ivone Becker" é "Olá, Ivone!"; só o tratamento,
    "Olá!") e concorda com o que se confirma — "o seu CPF", "a sua data de
    nascimento". Dizia "Olá, Dona! … confirme o seu data de nascimento" (D19
    da simulação de 2026-10-29). O `{{first_name}}` das campanhas e a
    saudação da home do portal usam o mesmo `nomeParaSaudar`. Prova:
    `tests/saudacao-da-cliente.test.ts`.
  - **Pela conversa do inbox é escolha da REDE**, desligada de nascença
    (`tenants.documentos_link_pela_conversa`, Configurações → Documentos;
    muda só a Admin da rede — configuração da rede toda, o Heitor, 18/11;
    `definirEnvioDoLinkPelaConversa` com `recusaDaConfigDaRede`, DL-05). Ligada, a ficha
    ganha "Enviar pela conversa" (`enviarLinkPelaConversa`): gera um link
    NOVO e o manda por `enviarNaConversa` na conversa de WhatsApp aberta em
    que o cliente falou por último (`conversaDoCliente`: `client_id`, senão o
    telefone), pela caixa DA CONVERSA — nunca pelo número de quem clicou.
    Não exige `crm`: quem manda não lê a conversa. Janela de 24h fechada: não
    sai, e o link volta para copiar. Sem conversa: recusa ANTES de gerar
    (não revoga o link que existe).
    A mesma chave vale para a Ficha de saúde (§9.4 —
    `enviarFichaPelaConversa`, 2026-10-21): a configuração diz os dois.
- **A tela de Documentos** (`/admin/documentos` e `/[slug]/documentos`, corpo
  em `app/_shared/documentos-emitidos.tsx`, menu Atendimento; pedido do
  Heitor, 2026-10-14): todo termo e contrato emitido no período, com a
  SITUAÇÃO — faltam dados, a enviar, enviado, assinado, dispensado,
  cancelado (o substituído só pelo filtro). **O documento por assinar tem UM nome
  nas telas da equipe** (A11 da 58ª; princípios 3 e 7; decisão do Claude,
  01/12 — eram "A enviar" aqui, "Para assinar" na ficha e na tela do
  atendimento, "Falta assinar" na janela): "Falta assinar", com "· bloqueia o
  início" no que bloqueia (`textoDoQueFaltaAssinar`, `FALTA_ASSINAR`,
  `lib/documentos/situacao.ts`). Na linha desta tela ele diz depois se já foi
  mandado: "Falta assinar · a enviar", "Falta assinar · enviado"
  (`rotuloDaSituacaoNaLinha`); o filtro e os números seguem "A enviar" e
  "Enviados". Prova: `tests/documentos-um-nome-para-o-que-falta-assinar.test.ts`. A situação e os números são do
  banco (`documentos_emitidos*`, migration `20261014000002`): o status mais a
  trilha. "Enviado" = há `LINK_GERADO`, `NOTIFICADO_PORTAL` ou
  `LINK_ENVIADO_CONVERSA`; a coluna mostra o envio mais recente, o link
  valendo (ou vencido) e se o cliente abriu (`IDENTIDADE_OK`).
  - É só LEITURA, de quem vê a cliente (`clients: VIEW`, desde 2026-11-16); quem não tem “A rede inteira” vê as dela. A
    janela do documento mostra a trilha (`trilhaDoDocumento`, sem o CPF de
    quem assinou), o PDF e "Abrir na ficha" — as ações ficam na ficha.
  - **O filtro de Tags** (DT-01 do catálogo dos Documentos; CLAUDE.md §1,
    Tags): ao lado da busca, da situação, do tipo e da unidade, na URL
    (`?tags=`; trocar a tag volta à primeira página). Entra o documento cuja
    cliente tem TODAS as tags marcadas (a régua dos Relatórios, TF-02), no
    banco (`p_tags` de `documentos_emitidos_pagina` e
    `documentos_emitidos_resumo`, migration `20261203400003`): a lista, o
    total e os números do topo seguem o filtro.
  - O A_GERAR da página é montado ao listar (`renderizarPendentes`), como na
    ficha: sem isso ele não saberia se falta dado.
- **Salvar o cadastro da cliente monta de novo os documentos INCOMPLETOS
  dela** (D1 da 15ª simulação, 2026-11-15; princípio 3): `atualizarClienteCore`
  (a ficha, o próprio portal e o Copilot) chama `renderizarPendentes` nos
  INCOMPLETOS da cliente. Até a 15ª o contrato do pacote seguia "faltam dados"
  com o endereço já completo, até alguém com os Documentos o abrir — e as
  contagens que leem o status mentiam. Falhar aí não desfaz o cadastro.
- **O aviso da venda do pacote diz o que falta e onde estão** (D1 da 15ª):
  "Falta no cadastro: Endereço (rua, número e bairro)." (`oQueFalta`,
  `lib/documentos/o-que-falta.ts`, o mesmo da janela da agenda) e, a quem vê
  a ficha, "Estão na ficha, em Documentos." (`avisoDosDocumentosDaVenda`,
  `lib/documentos/aviso-da-venda.ts`). Quem vendeu COLHE (2026-11-16: colher
  não pede permissão de documento): "Colher a assinatura agora" aparece a
  quem vendeu, e o aviso não manda mais "falar com quem tem os Documentos"
  (era o D4 da 19ª). Prova: `e2e/documentos-venda-do-pacote-faltam-dados.spec.ts`.
  - Os rótulos da trilha são UM só (`lib/documentos/situacao.ts`), na tela e
    na página de evidências do PDF.
  - Canal de envio novo grava o seu evento em `issued_document_events` e
    entra na lista de envios da função — senão o documento fica "a enviar".
  - Prova: `e2e/documentos-painel.spec.ts`.
- **Os documentos emitidos não se recortam por quem atende** (sem o "só os
  meus", SM1, 2026-11-23; era o "seguem o prontuário 'só os meus'" de
  29/10): quem chega aos documentos vê os de todas as clientes da
  abrangência. Pelo id, `documentoAoAlcance` (toda action de
  `actions/documentos.ts` — abrir, colher, papel, gerar link, pela conversa,
  revogar, pedir no portal, dispensar, montar de novo, a trilha), a tela
  `/documentos/[id]/assinar` e o PDF (`/api/documentos/[id]/pdf`) conferem a
  rede e a unidade ao alcance, e respondem como se o documento não existisse
  fora delas. **A linha do tempo da ficha** (doc-03, o Heitor em 2026-11-02:
  "o histórico não é dado clínico, é o histórico de ações feitas no cliente
  dentro do sistema"): o "Assinado: <título>" leva só o título do modelo e o
  canal, nada do conteúdo. Nenhuma linha do histórico carrega conteúdo
  clínico (sem título de foto, sem texto de evolução).
- **Os atritos dos termos da 11ª simulação** (2026-11-10; princípio 3):
  - **O termo tem a profissional** (A5: o termo de injetável saía com
    "Profissional responsável: ____"): `profissional.nome` ("Profissional que
    atende") vale no TERMO e no CONTRATO. No avulso é a do agendamento; no
    termo do PLANO, que não tem agendamento, a profissional do plano
    (`treatment_plans.professional_id`, que a tela do plano mostra e troca;
    R109) — `dadosDoDocumento`.
    Continua obrigatória: sem ela, INCOMPLETO.
  - **O editor diz TODAS as variáveis erradas de uma vez** (A6: "{{paciente.nome}}",
    salvar, depois "{{data}}"): o conversor anota as chaves mal escritas em vez
    de parar na primeira, e `validarDocumentoDoEditor` junta na mesma mensagem
    as que não existem e as de outro tipo (`problemasDasVariaveis`).
  - **O número digitado no item da lista numerada sai uma vez** (A7: "2. 2.
    Compreendi…"): no conversor (a porta única), o item que começa com o
    PRÓPRIO número ("2. ", "2) ") o perde — a lista já o escreve; número
    diferente fica como foi escrito (`semONumeroDigitado`).
  - **O link de assinatura onde a assinatura é pedida** (A8: só a ficha tinha
    "Enviar link"; sair do checkout para pegá-lo reabria o checkout do início):
    a janela da agenda (`DocumentosDaJanela`, quem colhe — `colheOsDocumentos`,
    o documento PENDENTE) e o passo Documentação do checkout têm "Enviar link de
    assinatura" (`EnviarLinkDeAssinatura`, o mesmo `gerarLinkDeAssinatura` da
    ficha: uso único, 7 dias, gerar outro revoga). O link é um jeito de colher:
    quem recebe o gera (desde 2026-11-16 é a regra, não uma exceção).
  - **A janela diz o que falta no cadastro** (A9: "Faltam dados do cadastro ·
    bloqueia o início", e a Vera salvou o nascimento quando faltava o CPF):
    "Faltam dados: CPF · bloqueia o início", com "Completar o cadastro" (a aba
    Dados, a quem edita Clientes; `[data-completar-cadastro]`).
  - **O PDF de uma página com 521 KB** (A10) é a fonte inteira embutida
    (`subset: false`, Arimo regular e negrito ≈ 870 KB crus): o subset do
    `pdf-lib` troca glifos (acima). Ficou como está — encolher pede um subset
    que não troque glifo.
  - Prova: `e2e/documentos-atritos-da-11.spec.ts`, `tests/documentos-arvore.test.ts`
    ("A5", "A6", "A7 da 11ª").
- **A variável opcional que sai vazia se diz** (D6 da 12ª simulação, 2026-11-11;
  princípios 2 e 3 — avisar, nada se bloqueia): o contrato do plano no Visa 6x
  saiu assinado com "Entrada: , em 6 parcelas de R$ 105,00, primeiro vencimento
  em ." — a cláusula que a rede escreveu juntava `pagamento.forma` (que já é a frase
  inteira) com as opcionais, vazias por desenho quando o pagamento não as tem.
  - O menu "Inserir variável" diz, junto de cada opcional, QUANDO ela sai vazia
    ("Valor da entrada (vazia sem entrada (à vista, cartão em vezes, a
    receber))"; `vaziaQuando` no catálogo, `rotuloNoMenu`), e a forma de
    pagamento diz que é a frase completa ("já diz a entrada, as parcelas e os
    vencimentos").
  - O passo Documentação do checkout — onde se colhe e se manda o link — diz,
    no contrato em aberto, quais saem vazias NESTE plano: "Neste plano saem
    vazias: Valor da entrada e Primeiro vencimento. Confira se o texto do
    contrato fica certo sem elas…" (`[data-variaveis-vazias]`, `avisoDasVazias`).
    A lista é a da montagem (`interpolar` devolve `vazias`;
    `garantirRenderizado` a passa ao documento que acabou de montar, sem gravar;
    `ResumoDeDocumento.vazias`).
  - Prova: `e2e/documentos-defeitos-da-12.spec.ts`, `tests/defeitos-da-12.test.ts` ("D6").
- **Os atritos dos termos da 12ª simulação** (2026-11-11; princípios 1, 2 e 3):
  - **O registro no conselho** (A13; princípio 1): "Registro no conselho
    (opcional)" no cadastro da pessoa da equipe (Adicionar membro e o lápis,
    nos dois portais; `users.registro_conselho`, migration `20261111006002`,
    só o servidor grava — `createTeamMember`/`updateTeamMember`), e a
    variável `profissional.registro` (OPCIONAL, em todo tipo: "vazia sem o
    registro no cadastro da profissional"), da mesma profissional de
    `profissional.nome` (`dadosDoDocumento`).
  - **A profissional no contrato de PLANO** (A14): `profissional.nome` vale em
    todo tipo — no contrato de plano, a profissional do plano
    (`treatment_plans.professional_id`), como no termo do plano (A5 da 11ª).
  - **"{{paciente.x}}" é a cliente, e o colado vira variável na hora** (A15;
    princípio 2: o texto veio de outro sistema): o grupo "paciente" é apelido de
    "cliente" (`nomeDaVariavel`, no conversor — a porta única —, e no editor).
    Colado ou digitado, "{{grupo.campo}}" vira o chip ali mesmo (as regras de
    colar e de digitar do nó `variavel`); antes só virava ao salvar.
  - **Sem o "Lugar da assinatura", a tela diz** (A15): o Ctrl+A/Delete o apagava
    calado. O editor diz "Sem o “Lugar da assinatura”: a assinatura da cliente vai
    no fim do documento…" (`[data-sem-assinatura]`) — a tela e o PDF já a
    punham no fim. Não bloqueia (princípio 2).
  - **O editor abre o que vai ser salvo** (A16): o "1. 1. Objeto" e o "8."
    vazio. `normalizarListasDoEditor` (`editor/converter.ts`, a regra do
    `semONumeroDigitado` da A7 da 11ª, mais o item vazio que sai) roda ao abrir
    o modelo no editor e ao gravar o JSON; o conversor também deixa o item vazio
    fora do documento.
  - **O Agendar diz o que falta no cadastro para o termo** (A17; a F55, A9 da
    11ª, levou o aviso à janela do agendamento, não ao Agendar): escolhidos a
    cliente e o procedimento, "“Termo do peeling” pede no cadastro: Data de
    nascimento · sem isso, não se inicia o atendimento." com "Completar o
    cadastro" (`[data-aviso-falta-no-cadastro]`, `faltaNoCadastroAoAgendar`,
    `actions/documentos-da-janela.ts`: as variáveis do cadastro, obrigatórias,
    da versão atual dos modelos ligados ao procedimento — a régua da montagem,
    `variavelObrigatoria` + `valoresDoDocumento`). Só aviso.
  - Prova: `e2e/documentos-atritos-da-12.spec.ts`, `tests/documentos-atritos-da-12.test.ts`.
- O que os canais têm em comum mora em `lib/documentos/assinar.ts` (IP,
  assinante, o evento e o PDF depois de assinar), fora de `actions/`.
- O export da LGPD traz os documentos na parte GERAL (sem dado
  clínico, por construção) e copia os PDFs assinados para o pacote.
- Prova: `e2e/documentos-modelos.spec.ts`, `e2e/documentos-atendimento.spec.ts`,
  `e2e/checkout-de-plano.spec.ts`, `e2e/documentos-verificacao.spec.ts`,
  `e2e/documentos-portal.spec.ts`, `e2e/documentos-link-publico.spec.ts`,
  `e2e/documentos-link-conversa.spec.ts`, `e2e/documentos-editor-rico.spec.ts` e
  `e2e/documentos-contrato-pagamento.spec.ts`.
- **O documento do atendimento acorda a tela do atendimento** (A4 da 41ª;
  DE-15, princípio 3; decisão do Claude, 28/11): o documento ligado a um
  atendimento marca o sinal da agenda (`trg_sinal_issued_documents_agenda`,
  migration `20261220300001`) na emissão, na assinatura (tela, link, app ou
  papel), no PDF e na dispensa — o "Iniciar" se libera sem recarregar. Prova:
  `tests/atendimento-recebe-a-assinatura-do-termo.test.ts`,
  `e2e/documentos-atendimento.spec.ts`.

---

- **O assinado no PAPEL não se diz eletrônico** (51ª simulação; decisão do Claude, 30/11,
  pelo princípio 3): o /verificar diz "Assinado no papel, presencialmente, em … — assinatura
  registrada no sistema.", e o PDF troca o rodapé por "Assinatura no papel registrada" e a nota
  da Lei 14.063 por uma que diz que foi no papel. Os outros canais seguem "Assinado
  eletronicamente". Um lugar só: `frasesDaAssinatura` (`lib/documentos/frases-da-assinatura.ts`).
  A Auditoria diz o mesmo: "Registrou a assinatura no papel de Y no documento X" (A11 da 54ª,
  decisão do Claude, 01/12; `docs/regras/plataforma.md`, Auditoria).
  Prova: `tests/documento-no-papel-nao-diz-eletronicamente.test.ts`.

## O que nunca fazer aqui

```
❌ Usar em termo/contrato variável fora do catálogo de lib/documentos/variaveis.ts, ou interpolar o TEXTO em vez da árvore
❌ Levar o JSON do editor (Tiptap) à tela ou ao PDF sem passar por converterDocumentoDoEditor (é a porta única do que se assina)
❌ Pôr fonte em documento que não esteja no catálogo e em public/fontes-documento (a tela e o PDF têm de desenhar a mesma)
❌ Alterar uma versão de modelo de documento ou apagar um modelo (edita → versão nova; o que não serve, desativa)
❌ Gravar ou mostrar quem assina fora de quemAssina/dadosDoAssinante (a menor com responsável é assinada por ELE — decisão 2 da 7ª)
❌ Assinar documento fora de documento_assinar, ou emitir documento de agendamento fora do gatilho (DC4: tudo nasce no INSERT; não há emissão no check-in nem no início)
❌ Contar com a emissão feita DENTRO de uma trava que recusa no mesmo update: a recusa desfaz a emissão (D7 da 9ª) — emita antes, num passo gravado
❌ Ligar documento ao procedimento por tabela com chave estrangeira para procedures E document_templates (vira junção no PostgREST — PGRST201); os "Outros documentos" são a coluna procedures.outros_documentos
❌ Pôr contrato de plano ou de pacote no procedimento (são da venda, da rede), ou emitir documento na sessão de pacote ou de plano (PC2)
❌ Voltar com o "quando nasce" (document_templates.moment saiu no DC4); o moment de issued_documents é só o registro
❌ Guardar a forma canônica de um documento em jsonb (reordena as chaves e o hash não bate)
❌ Pôr nas dependências do efeito que relê o passo do checkout um objeto que vem do servidor (cada refresh traz um novo, e a tela volta ao Pagamento — F46)
❌ Gravar o token do link de assinatura (só o SHA-256), ou contar tentativas do link fora de documento_link_abrir
❌ Assinar vários documentos juntos fora de documentos_assinar, ou montar o texto do aceite no navegador (é textoDoAceite no servidor, com os títulos do banco)
❌ Pôr no link, ou na assinatura de juntos, documento de outra cliente ou com "faltam dados"; e no link e no aparelho, de outro momento (no app, o "Assinar todos" leva todos: CA4)
❌ Gravar o dinheiro da venda do pacote antes de contratoDaVendaDoPacote, ou deixá-lo entrar com o contrato de pacote aberto ("primeiro colhe assinatura, depois paga" — PC2; os termos e os outros documentos não seguram a venda, o "Bloqueia" deles trava a SESSÃO)
❌ Emitir os termos e os outros documentos do plano só no aceite (DC4: nascem na criação; o ponto final da edição, encerrarEdicaoDoPlano ao sair do editor e o "Cliente vai pensar", chama emitirDocumentosDoPlano) ou a cada gravação automática (revisão da R78, decisão do Claude, 02/12)
❌ Deixar o termo da menor sem responsável em "faltam dados" (decisão 2 da 7ª: "avisar, não barrar" — variavelObrigatoria não olha a idade)
❌ Esconder de "Outros documentos" um modelo ativo da rede de tipo aceito (PC7: "qualquer documento que tenha sido criado ou anexado"), além do escolhido no campo próprio
❌ Abrir no editor (ou gravar) o JSON do modelo sem normalizarListasDoEditor: a edição mostraria o que o documento não diz (A16 da 12ª)
❌ Montar o link de /verificar com NEXT_PUBLIC_APP_URL (é o do build) — é urlDoAppDaRede() (D11)
❌ Registrar "notificado no portal" (ou dizer "enviado") quando o plano não tem o portal: o aviso não sai (C57a)
❌ Pedir o módulo documents para VER ou COLHER (é dos modelos e do dispensar — o Heitor, 2026-11-16); ver é veOsDocumentos, colher é colheOsDocumentos (lib/documentos/acesso.ts), e a trava do documento é documentoAoAlcance
```
