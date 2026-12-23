# Clientes, contatos, conversas e oportunidades

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

### 9.2 Clientes / CRM
- CPF (`document`) único por `tenantId` — constraint `@@unique([tenantId, document])`
- **O "Documento" tem tipo: CPF, Passaporte ou RNE** (D-11, decisão do
  Heitor, frente de cadastro de 2026-10-29; migration `20261029001001`). O
  CPF continua SÓ em `document` (máscara, `cpfValido`, unicidade, a senha
  inicial do app e `login_de_cliente_para_ligar` não mudaram); passaporte e
  RNE moram em `documento_tipo` + `documento_numero` (texto livre razoável,
  `documentoEstrangeiro`: 5 a 20 letras e números, maiúsculas, um por rede).
  A ficha tem um OU outro (`documentoDaFicha`, `lib/clients/documento.ts`, no
  cadastro e na aba Dados). Prova: `e2e/ficha-cadastro-documento.spec.ts`.
- **Sem CPF, a senha inicial do app é o número do documento da ficha**
  (decisão 1 do Heitor, 7ª simulação, 2026-11-05: "concordo" — a Sophie,
  passaporte 19FR54321, fechou um plano de R$ 7.200 e não via sessões,
  parcelas nem agenda). Até ali a regra de 29/10 era "sem CPF, sem acesso ao
  app por enquanto". Agora o passaporte ou o RNE, como está na ficha (em
  maiúsculas), é a senha inicial, PROVISÓRIA como a do CPF
  (`senha_provisoria`), e o aviso diz qual é ("a senha inicial é o número do
  passaporte, 19FR54321 (em maiúsculas)…" — `avisoDoAcessoCriado` com o
  `documento`). O documento do acesso é UM, `documentoDoAcesso`
  (`lib/clients/documento-do-acesso.ts`): o CPF de 11 dígitos, senão o
  passaporte/RNE — no cadastro, na aba Dados ("Dar acesso ao app") e no
  Copilot (`criar_acesso_ao_app`). **Sem documento nenhum, segue sem acesso**,
  e a tela diz por quê ("precisa do e-mail e de um documento (CPF, passaporte
  ou RNE)"). **A mesma pessoa em outra rede, sem CPF, só se liga com o MESMO
  documento** (tipo e número; decidido pelo §5 do CLAUDE.md — "a mesma pessoa"
  é provada pelo documento): `login_de_cliente_para_ligar_doc` (migration
  `20261105002901`; a de antes, só CPF, ficou sem chamador); outro documento
  com o mesmo e-mail é recusado ("Este e-mail já tem uma conta no BellarisOS
  com outro documento."). **O e-mail que já é o login de outra ficha DESTA
  rede** é recusado (um login, uma ficha por rede — CLAUDE.md §5), e a frase
  diz de quem: "Este e-mail já é o login de Hermínia Sarti. Use outro
  e-mail."; com o mesmo documento é a mesma pessoa: "Esta pessoa já tem acesso
  ao app pela ficha de X (o mesmo CPF)." (A1 da 47ª, decisão do Claude, 29/11;
  `recusaDoLoginDestaRede`, `lib/clients/acesso.ts`; prova
  `tests/acesso-da-cliente-email-de-outra-ficha.test.ts`). A tela de login NÃO diz qual é a senha (o Heitor, 2026-12-03: "na
  pagina de login tem uns avisos ali sobre equipe ou cliente e sobre a senha ser o cpf, tira esses avisos"; até
  ali ela dizia "a senha é o seu CPF…"): quem diz é o aviso do acesso criado, que a rede passa à cliente. O perfil do
  app mostra o documento da ficha (A36 da 26ª, princípio 3: dizia "CPF —"
  a quem entrou com o passaporte): "Passaporte 19FR54321", "RNE …" ou o
  CPF (`documentoDoPerfil`, `lib/clientes/textos-do-app.ts`). Prova:
  `e2e/ficha-acesso-sem-cpf.spec.ts`, `tests/textos-do-cadastro.test.ts`.
  **O documento que o sistema de login recusa como senha** (a proteção contra
  senha vazada do Supabase recusa o passaporte, o RNE ou o CPF fácil de
  adivinhar; decisão do Heitor, 24/11, à R1 da 27ª: "E-mail para criar a
  senha"): o login nasce mesmo assim, com uma senha aleatória forte que
  ninguém recebe (provisória, `senha_provisoria`), a ficha é ligada, e a
  cliente recebe o e-mail "Defina sua senha" — o caminho do "Esqueci a
  senha" (`/auth/confirm` → `/update-password`), mandado pelo cliente de
  serviço depois de a ficha ligar (`ligarLoginAoCliente`). Nenhuma senha
  aparece; o aviso diz à equipe que o documento não foi aceito e que o
  e-mail saiu ("enviamos para esse e-mail o link para criar a senha": o
  Heitor, 26/11, página de perguntas, R02; era "enviamos a ele o e-mail")
  — ou, se não saiu, que o "Esqueci a senha" o manda de novo
  (`avisoDoAcessoCriado` com `emailParaCriarSenha`). Vale no cadastro, na aba
  Dados e no Copilot (`criarLoginDoCliente`, `lib/clients/acesso.ts`; o
  Copilot responde com o mesmo aviso, e o cartão diz que, recusado o
  documento, vai o e-mail — `avisoDaSenhaPorEmail`, catálogo de 24/11). Prova:
  `tests/acesso-da-cliente-senha-recusada.test.ts`,
  `tests/copilot-acesso-senha-por-email.test.ts`. Esse login leva também a
  marca `senha_por_email` (`app_metadata`), e enquanto a pessoa não entra no
  app a ficha diz que o acesso espera a pessoa criar a senha pelo e-mail (ou,
  com a senha inicial, que ainda não entrou): `lerAcessoPendente`,
  `lib/clients/acesso-pendente.ts` (A4 da 31ª, decisão do Claude, 26/11, pelos
  princípios 3 e 7). Prova: `tests/acesso-pendente-na-ficha.test.ts`.
- **A menor de idade e o responsável legal** (decisão 2 do Heitor, 7ª
  simulação, 2026-11-05: "concordo" — a Beatriz tinha 16 anos, e a Lia
  escreveu o nome da mãe nas Anotações). Com `idadeEm` < 18
  (`ehMenorDeIdade`, `lib/clients/menor.ts`, o dia de Brasília), o cadastro e
  a aba Dados abrem "Responsável legal" (`ResponsavelLegal`,
  `components/shared/responsavel-legal.tsx`): nome, CPF (pelos verificadores),
  parentesco e telefone, em `clients.responsavel_*` (migration
  `20261105002901`; `colunasDoResponsavel` confere e só grava na menor).
  **Avisar, não barrar** (princípio 2): nada é obrigatório; sem o nome, a
  ficha (Visão geral, `[data-aviso-do-menor]`) e o atendimento avisam "Menor
  de idade (16 anos), sem responsável legal no cadastro…". A ficha leva "Menor
  de idade" (`[data-menor]`) e a linha "Responsável: Marta Lima (Mãe) · …"; a
  agenda (o bloco da grade, a janela, nos dois portais — `menoresDaAgenda` — e
  o bloco da "Minha agenda" da profissional, com o responsável na dica e, no
  bloco de 60 min ou mais, a linha dele — sobra da F29 feita na F30; D3 da
  59ª) e
  a tela do atendimento mostram "Menor" e o responsável, ou a falta dele. O
  termo cita o responsável e é assinado por ele (`documentos.md`). O que a
  equipe escreveu nas Anotações antes disso não foi migrado. Prova:
  `e2e/ficha-menor-de-idade.spec.ts`, `tests/menor-de-idade.test.ts`.
- `authId` em `Client` é opcional — preenchido quando a REDE dá o acesso ao
  app. **O mesmo login pode estar em várias fichas, uma por rede** (a mesma
  pessoa cliente de várias redes, 2026-10-19 — regras no §5 do
  `CLAUDE.md`). Cada ficha continua da sua rede: a LGPD (pedido, exportação)
  é por ficha, e cada rede responde pelos dados dela.
- **A cliente de balcão** (2026-10-21, decisão do Heitor): "Novo cliente"
  pede só nome e telefone (no Novo agendamento, a quem agenda, com ou sem as
  Clientes: AG-15; a D3 da 83ª os escondeu por engano e voltou no mesmo dia,
  `e2e/agenda-novo-cliente-so-com-agenda.spec.ts`); e-mail e CPF são opcionais
  (preenchidos, válidos).
  O endereço também é opcional, recolhido em "Endereço (opcional)" (A29 da
  22ª = A39 da 23ª, 2026-11-17: o contrato do pacote precisa dele), com o
  MESMO componente de CEP da aba Dados (`CamposDeEndereco`,
  `components/shared/campos-de-endereco.tsx`; `enderecoDoFormulario`). No
  "Unificar com a ficha", só o endereço preenchido vai por cima.
  O acesso ao app é a caixa "Criar o acesso ao app", que só se marca com os
  dois — sem ela, nenhum login nasce. Criado o acesso, a tela
  CONFIRMA (toast: login = e-mail, senha inicial = CPF, trocada no primeiro acesso — em texto
  NEUTRO, sem "ela" nem "a cliente": A20 da 6ª simulação, dizia "Ela" ao Bruno;
  `avisoDoAcessoCriado`, `tests/textos-do-cadastro.test.ts`) e a ficha
  ganha o selo "Tem acesso ao app" ao lado do nome (A13, 2026-10-27). Depois, a aba Dados da ficha dá o acesso
  (`darAcessoAoApp`, com o e-mail e o CPF SALVOS; o núcleo é
  `darAcessoAoCliente`). Prova: `e2e/ficha-cadastro-de-balcao.spec.ts`. O CPF
  digitado que é o da própria ficha diz "É o CPF já salvo nesta ficha." em texto
  neutro (`[data-cpf-da-ficha]`; A34 da 10ª, 2026-11-10: era "CPF já vinculado a
  este cliente." em verde, e parecia erro). Prova: `e2e/ficha-uso-da-10.spec.ts` ("A34").
- **O cadastro confere o que se digita** (D12 e D13 da simulação de
  2026-10-29; cadastro, aba Dados e "Dar acesso ao app"):
  - o CPF pelos dígitos verificadores, recusando a sequência repetida —
    `cpfValido` (`@estetica-os/utils`), a MESMA conta do Copilot e da
    importação. O 11111111111 passava e virava a senha inicial do login;
  - o telefone com 10 ou 11 dígitos nacionais (`telefoneNacional`: o 55 do
    WhatsApp é tirado); "(41) 9920" passava. **O 55 do país e o 0 da discagem
    antes do DDD saem sem levar os do fim** (A17 da 43ª, decisão do Claude,
    28/11, pelo princípio 3: o "+55 (064) 99123-4567" colado virava "(55)
    06499-1234"): `digitosNacionais` (`@estetica-os/utils`), a mesma na
    máscara, na conta do cadastro e na exibição; o "+55" completo vira a
    máscara no campo, como a ficha o grava. **O de outro país começa com
    "+"** e o código (8 a 15 dígitos, não o +55) e passa como foi escrito
    ("+351 912 345 678"; decisão do Heitor, frente de cadastro de
    2026-10-29) — a conta é `telefoneDoCadastro` (`@estetica-os/utils`), no
    cadastro e na aba Dados; o campo do cadastro não o mascara
    (`maskTelefoneDigitando`). Sem o "+" não se adivinha o país. **Vale em
    TODO caminho** (cli-06, revisão do Heitor de 2026-11-02: "a estrangeira
    também chega pelo agendar rápido e pelo Copilot"): o "+ Agendar" com nome e
    telefone (o campo e `garantirClienteRapido`, que grava como o cadastro e
    lê o número só-dígitos do WhatsApp com 12 a 15 dígitos sem o 55 como de
    fora), o Copilot (`telefoneDoCopilot`) e a importação (`normalizarTelefone`
    com 8 a 15 dígitos; a ficha importada guarda o de fora com o "+",
    `telefoneDaFichaImportada`, e a prévia o mostra assim, `telefoneNaPrevia`:
    A5 da 59ª, decisão do Claude, 02/12, pelo princípio 3; mostrava só os
    dígitos; prova `tests/importacao-telefone-de-fora-na-previa.test.ts`).
    **E o Perfil do app o mostra como foi
    escrito** (D5 da 36ª: a máscara própria do Perfil punha o "+33 6 12 34 56
    78" como celular brasileiro): é `maskPhone` (`@estetica-os/utils`), a da
    equipe. Prova: `e2e/clientes-telefone-de-outro-pais.spec.ts`,
    `tests/telefone-de-outro-pais.test.ts`, `tests/telefone-de-fora-no-perfil-do-app.test.ts`.
    **O número com dígitos a mais avisa no campo** (A16 da 18ª na agenda; A2
    da 64ª, decisão do Claude, 02/12, pelo princípio 3): a máscara guarda 11
    dígitos, e todo campo com `maskTelefoneDigitando` (a agenda, a Nova
    oportunidade, o cadastro da cliente, o responsável legal e o telefone da
    rede) diz "Número com dígitos a mais: confira. Ficou …"
    (`temDigitosDeMais`, `AvisoDosDigitosAMais`); o telefone da unidade e
    os do setup (`maskPhoneDigitando`, que corta em 11 também com o "+")
    usam `passaDaMascaraDoTelefone`. Só avisa. O teste acha sozinho todo
    campo com a máscara. Prova:
    `tests/telefone-avisa-digitos-a-mais.test.ts`, `e2e/crm-modal-do-lead.spec.ts`;
  - **a ficha que JÁ EXISTE pergunta, antes de gravar** (r2-cli-01, o Heitor
    em 2026-11-03: "antes de gravar no banco, confere se já existe; se já
    existir, retorna avisando que já existe, perguntando se deseja cadastrar
    mesmo assim ou atualizar a ficha existente"). A ficha ATIVA da rede com o
    mesmo CPF, o mesmo telefone, ou o mesmo nome (sem caixa) com a mesma data
    de nascimento (`fichasQueJaExistem`, `lib/clients/ja-existe.ts`; o texto
    e a leitura da resposta em `ja-existe-texto.ts`): nada se grava, e aparece
    "Já existe a ficha de Valdir com este telefone." com "Cadastrar mesmo
    assim" (`_jaExiste=cadastrar:<id>`, vale para AQUELA ficha e se acumula —
    mãe e filha dividem número) e **"Unificar com a ficha de Valdir"**
    (`atualizar:<id>`; era "Atualizar a ficha", e o Heitor, em 2026-11-03:
    "Vamos nomear esse procedimento de 'mesclar' ou 'unificar', assim fica
    mais claro o que vai acontecer" — r3-f14-02): grava na ficha existente SÓ
    o que foi preenchido agora, sem apagar o que está lá
    (`atualizarFichaComOPreenchido`: o campo vazio não mexe no dela, o
    preenchido toma o lugar, as observações se SOMAM, as tags se juntam, o CPF
    diferente do que ela tem é recusado), liga o card ou a conversa e abre a
    ficha. **O NOME da ficha nunca muda por aqui** (r3-f14-01, escolha do
    Heitor: o nome digitado às pressas costuma ser o pior; renomear é editando
    a ficha) — `PreenchidoAgora` nem tem o campo. **A pergunta mostra antes
    como a ficha fica** (A17 da 6ª simulação, 2026-11-04: a Daniela ficou com
    o e-mail da Renata sem a tela ter dito): "Se unificar, a ficha fica
    assim: Nome: Daniela (o da ficha) · Telefone … · E-mail:
    renata@… (o digitado agora, no lugar de daniela@…)", acompanhando o que
    se digita (`ComoFicaAoUnificar`, `[data-unificar-fica]`; o e-mail e o
    telefone dela vêm em `FichaQueJaExiste.naFicha`). **E com TUDO o que o
    Unificar grava** (D18 da 33ª simulação; CL-08 — decisão do Claude, 26/11:
    gravava o CPF e o nascimento digitados, e a prévia só dizia o nome, o
    telefone e o e-mail): o documento (e, se a ficha já tem outro, "o
    Unificar recusa" antes do clique) e o nascimento sempre; o gênero, o
    endereço, as observações (que se somam), as tags (que se juntam) e o
    acesso ao app quando preenchidos; e "O que ficou em branco aqui não muda
    na ficha." (`linhasDoComoFica`, `lib/clients/como-fica-ao-unificar.ts`).
    O resto do que a ficha tem só vai à pergunta do CADASTRO, que pede
    Clientes em Gerenciar (`fichasQueJaExistem(…, { comOCadastro: true })`):
    os caminhos rápidos e o Copilot seguem no e-mail e no telefone. Prova:
    `tests/unificar-previa-com-tudo.test.ts`,
    `e2e/ficha-cadastro-ja-existe.spec.ts` ("D18"). Pelo CPF, só
    "Unificar" (o CPF é único; o de uma ficha ARQUIVADA é recusado com o
    caminho da busca). Substituiu a pergunta da ficha rápida ("É a mesma
    pessoa?", de 2026-10-29) e o aviso da outra cliente do telefone (D13).
    Vale em TODO caminho de cadastro: o formulário (e o do inbox), o "+
    Agendar" com nome e telefone e o agendar pelo CRM (`garantirClienteRapido`
    com `jaExiste`, `PerguntaJaExiste` na janela; ali a arquivada do telefone
    entra na mesma pergunta, com "Reativar a ficha de X") e o Copilot
    (`cadastrar_cliente` e `agendar` com cliente novo: o cartão troca o
    "Confirmar" pelas duas escolhas — `ResumoDaAcao.escolhas`, `copilot.md`).
    Na importação, a prévia mostra "Completar a ficha de X", desmarcada a
    não ser que o nome case, e deixa escolher (cli-07, abaixo; o Heitor, 25/11). **O "Unificar" fica no Histórico da ficha**
    (A23 da 7ª simulação, 2026-11-05): "Ficha unificada pelo cadastro ·
    Alterou: e-mail · por Lia" (`CLIENT_UNIFIED`, `unificacoesDaFicha`,
    `lib/clients/unificacoes.ts`). O fato mora na corrente de eventos — o
    `cliente.dados_alterados` do núcleo, com a marca `unificado`; sem mudança
    nenhuma, gravado SEM despachar (nenhuma automação de "dados alterados"
    dispara à toa). Vale em todo caminho do "Unificar" (o formulário, o
    agendar rápido, o Copilot — `atualizarFichaComOPreenchido`). Prova: `e2e/ficha-cadastro-ja-existe.spec.ts`,
    `tests/ja-existe.test.ts`, o caso r2-cli-01 de `e2e/copilot-gravacoes.spec.ts`;
  - o telefone de uma PESSOA do CRM (`contacts`, pelas formas do WhatsApp,
    `variantesDoTelefone`) que ainda não é cliente — a oportunidade, até a PERDIDA
    que voltou, ou só a conversa — faz a tela perguntar "É a mesma pessoa do
    contato X?" (D-9, frente de cadastro de 2026-10-29; `pessoaDoCrmDoTelefone`,
    `lib/clients/pessoa-do-crm.ts`. Do Heitor: perguntar e, no "Sim", ligar à
    ficha as oportunidades e as conversas e contar a conversão. Perguntar só a
    quem tem o CRM, ligar só o que ela alcança, perguntar também quando só há
    a conversa e converter a mais recente são decisões do Claude daquela
    frente, anotadas "para revisar"). "Sim" liga à ficha nova as oportunidades
    e as conversas da pessoa que quem cadastra ALCANÇA (`leadAoAlcance`,
    `conversaAoAlcance`; sem o CRM não pergunta): a mais recente segue a
    conversão de sempre (CONVERTED, o clique do anúncio, a API de
    Conversões), as outras ganham `client_id` e CONVERTED. "Não" cadastra sem
    ligar. **Sem a pergunta** (quem cadastra não tem o CRM, ou não alcança nada
    da pessoa — o "Cadastrar «termo» como cliente" do Ctrl K leva ao mesmo
    cadastro), vale a ligação automática (§9.2.1): o contato do telefone, ainda
    sem ficha, passa a ser da ficha nova quando ela é a ÚNICA ficha ativa do
    número, e as tags dos dois se juntam (D9 da 50ª; decisão do Claude, 29/11,
    pela TG-10 e pela regra do Heitor de 18/11, "liga sozinha quando bater com
    uma ficha só"). Só o telefone; duas fichas ativas no número, dois contatos
    nele ou o contato de outra ficha, não liga; as oportunidades e as conversas
    não mudam (`ligarContatoDoTelefoneAFicha`, `lib/contatos/ligacao-pelo-telefone.ts`).
    Prova: `tests/cadastro-liga-o-contato-do-telefone.test.ts`,
    `e2e/tags-da-pessoa.spec.ts` ("D9"). **O contato só da Importação** (sem oportunidade nem conversa)
    também pergunta, a quem vê o CRM (A25 da 15ª simulação): a pessoa já
    existe no CRM. "Sim" acerta o NOME do contato para o da ficha (vale para
    toda pessoa ligada assim). Resposta em `_pessoaDoCrm` (`mesma:`/`outra:<contato>`). Quem
    cadastra pelo card ou pela conversa não é perguntado (já disse quem é), e
    o efeito é o do "Sim" (D4 da 38ª; CL-14, IN-06, princípio 3 — decisão do
    Claude, 27/11, de estender o "Sim" a esses dois caminhos): o contato recebe o
    nome e o e-mail da ficha (o e-mail só quando ela tem), o nome vai às
    conversas e oportunidades dele (`levarAFichaAoContato`,
    `lib/contatos/ficha-no-contato.ts`) — também ao unificar ou reativar a ficha
    por ali. O contato de outra ficha não muda. Prova:
    `tests/cadastro-pela-conversa-leva-a-ficha-ao-contato.test.ts`,
    `e2e/inbox-contato-email.spec.ts` ("D4").
    **A pessoa da oportunidade criada à mão também é achada** (A16 da 6ª simulação,
    2026-11-04: a Alice, criada no quadro com "(81) 99600-0070", virou uma
    ficha solta na unidade, e a Pri não soube que ela agendou): o gatilho da
    oportunidade gravava o identificador "81996000070", sem o 55. Agora a pessoa nasce
    no formato do WhatsApp (abaixo), e a busca do cadastro olha também a forma
    antiga, sem o 55 (`formasParaAcharAPessoa`, `lib/importacao/normalizar.ts`).
    Prova: `e2e/ficha-cadastro-mesma-pessoa-do-lead.spec.ts`;
  - **e o inverso: a oportunidade NOVA com o telefone de uma cliente** (D11 da 9ª
    simulação, 2026-11-07: a "Camila D. (repetida)" nascia em Novo, sem "✓
    Cliente", com o telefone da Camila Duarte). O "Nova oportunidade" pergunta, junto
    ao telefone e antes do clique, "Este telefone é da ficha de Camila Duarte.
    É a mesma pessoa?" (`fichaDoTelefoneDoLead`, as fichas ATIVAS por
    `fichas_do_telefone`; `[data-ficha-do-telefone]`): "Sim, é ela" → a
    oportunidade nasce ligada à ficha (`leads.client_id`); "Não, é outra
    pessoa" → sem ficha, numa pessoa NOVA com o nome digitado (`pessoaNova`
    do `criarOportunidadeCore`, também no cartão do Copilot): pelo telefone o
    gatilho acharia a pessoa da ficha, e o card mostrava o nome dela (D1 da
    45ª). Sem resposta, "Criar oportunidade" não envia e diz o que falta
    (`[data-falta-responder]`), e o `createLead` confere de novo e recusa. Quem
    não vê Clientes lê "de uma cliente da rede", sem o nome. A pessoa que
    veio da busca (`_contatoId`) já disse quem é. Prova:
    `e2e/crm-atritos-da-9.spec.ts` ("D11");
  - o telefone de uma ficha ARQUIVADA (A20 da 5ª simulação — virou o "Valdir
    Duplicado" do D10) pergunta primeiro: "Reativar a ficha de X" (a ficha
    volta como estava, com o histórico, ligada ao card ou à conversa de onde
    veio o cadastro; o que se digitou não é gravado — `_arquivada=reativar:<id>`)
    ou "É outra pessoa" (`nova:<dígitos>`, vale para o número). As fichas do
    número vêm de `fichas_do_telefone` (ativas e arquivadas, da mais antiga);
  - **as perguntas aparecem JUNTO ao telefone, antes do clique** (A18): a
    tela confere assim que o número está completo, e a cada resposta
    (`conferirTelefoneDoCadastro`, só lê, com o CPF já digitado), na ordem
    arquivada → a ficha que já existe → pessoa do CRM (`perguntaDoTelefone`, a
    MESMA conta do `addClient`, que confere de novo — e também o nome com o
    nascimento, que só o envio tem). Respondida antes do clique, a resposta
    só fica guardada; a que veio do clique reenvia. Antes aparecia no pé da
    página só depois do primeiro "Cadastrar", e o clique parecia não fazer
    nada. Prova: `e2e/ficha-cadastro-telefone-ja-cadastrado.spec.ts`.
    **"Cadastrar" com a pergunta sem resposta diz o que falta** (A22 da 7ª
    simulação, 2026-11-05: o clique não fazia nada nem dizia por quê): o
    formulário não envia, rola até a pergunta e diz junto do botão
    "Responda antes de cadastrar: é a mesma pessoa do contato X? (“Sim, é a
    mesma pessoa” ou “Não, é outra pessoa”, logo abaixo do telefone e do
    e-mail)" (`oQueFaltaResponder`, `[data-falta-responder]`);
    a resposta dada depois disso envia, como a que veio do clique. Prova:
    `e2e/ficha-cadastro-atritos-da-7.spec.ts` ("A22");
    **o rodapé repete a pergunta da TELA** (D5 da 14ª, F73; princípio 3): os
    botões com o nome que eles têm e só os que aparecem — pelo CPF não há
    "Cadastrar mesmo assim" (`podeCadastrarMesmoAssim`), e o rodapé mandava
    clicar nele. A pergunta do CPF e a do nome com o nascimento aparecem
    logo abaixo do documento e do nascimento (`perguntaJuntoDoDocumento`),
    a do telefone logo abaixo do telefone e do e-mail, e o rodapé diz o
    lugar certo. Prova: `tests/falta-responder-no-cadastro.test.ts`;
    **a ficha que já existe se pergunta UMA vez** (A11 da 45ª, decisão do
    Claude, 28/11, pelo princípio 7): a caixa "Já existe a ficha de X …" com
    os dois botões ("Cadastrar mesmo assim", "Unificar com a ficha de X");
    o rodapé do "Cadastrar" só aponta onde ela está ("Responda antes de
    cadastrar: a pergunta sobre a ficha de X está logo abaixo do …",
    `ondeEstaAPerguntaDaFicha`). O contato do CRM e a ficha arquivada seguem
    com `oQueFaltaResponder`. Prova:
    `tests/cadastro-e-app-uma-pergunta-um-botao.test.ts`;
  - **o "Sim" diz o que muda no contato** (A15 da 17ª; princípio 3): "Com o
    Sim: o contato X passa a se chamar Y, com o e-mail Z." (`textoDoSimDaPessoa`,
    `lib/clients/textos-do-cadastro.ts`) — e o Sim grava no contato o nome e o
    e-mail da ficha (`ligarPessoaDoCrmAoCliente`). Prova: `tests/atritos-da-17-cadastros.test.ts`;
  - **o cadastro grava uma vez** (D10): o mesmo envio (a chave da tela) é um
    cadastro só — o mecanismo de `convencoes.md` ("O envio que chega duas
    vezes"). Sem a chave, a trava calada dos 60 s SAIU (r2-cli-01): as
    chegadas do mesmo nome e telefone se enfileiram (`umaVez` com
    `soEnfileirar`), a primeira grava e as outras caem na pergunta "Já existe a
    ficha de X". Prova: `e2e/ficha-cadastro-uma-vez.spec.ts`;
  - o erro do Auth vai à tela em português (`erroDoAuth`,
    `lib/erro-do-auth.ts`; também na Equipe e na troca de senha). A senha
    fraca, na cliente, é o documento: o acesso sai com o e-mail para ela
    criar a senha (acima, 24/11). Nunca a mensagem crua do Supabase.
  - O formulário não se apaga com o erro nem com o aviso (`onSubmit` em vez
    do reset automático da action).
  Prova: `e2e/ficha-cadastro-validacao.spec.ts`,
  `packages/utils/tests/validacao.test.ts`, `tests/erro-do-auth.test.ts`.
- **O portal fala com a pessoa pelo sexo da ficha** (`clients.gender`: F, M,
  O ou vazio; D17 da simulação de 2026-10-29): "Bem-vinda"/"Bem-vindo" e, sem
  sexo ou "Outro", "Boas-vindas" (`boasVindas`, `lib/saudacao.ts`). O que a
  EQUIPE diz (o fim da ficha, a assinatura recebida) é neutro ("Tudo certo!",
  não "Obrigada!"). Texto novo do portal no feminino fixo é o defeito de
  volta. Prova: `e2e/portal-cliente-tratamento.spec.ts`.
- **Quem atende não tem gênero na tela** (a revisão de 24/11): rótulo, dica
  e mensagem dizem "quem atende" ou "a pessoa" ("Trocar quem atende de A para
  B?", "Escolha quem atende.", "para a pessoa responsável"), nunca "a
  profissional" — o feminino fixo de um cargo. "Profissional" sem artigo (o
  nome do campo) fica. Prova: `tests/textos-neutros-de-quem-atende.test.ts`.
- **O portal diz o NOME da rede, não "clínica"** (CA1, a recomendação que o
  Heitor aprovou em 13/11 com "Concordo"; a revisão de 24/11 tomou o "a
  equipe" do 16/11 por defeito): "Crédito em Estética Bella", "fale com
  Estética Bella", "Falar com Estética Bella" (o WhatsApp), "Telefone de
  Estética Bella: …" — sem artigo, porque o gênero do nome não se adivinha
  (decisão do Claude, catálogo de 24/11). As frases saem de `falaDaRede`
  (`lib/clientes/fala-da-rede.ts`): na página, `falaDaRedeDoPortal(slug)`; no
  componente do navegador, `useFalaDaRede()` (o layout do portal põe o nome).
  "A equipe" fica onde é quem age ("a equipe registra o atendimento", "peça
  um novo à equipe"). Onde a REDE fala com a cliente — pede a assinatura,
  enviou as fotos e os arquivos, libera o prontuário na LGPD, recebe o motivo
  do cancelamento —, o nome (D13 da 29ª; o "A clínica enviou um documento" do
  CA1; decisão do Claude, 25/11, da linha entre os dois; no navegador,
  `useNomeDaRede()`). As recusas das actions do portal também (a troca pelo
  app, o prazo do remarcar, a arquivada, o plano cancelado — `falaDaRedeDoId`)
  e os links públicos de assinatura e da ficha, com o remetente que a página
  mostra (`mensagemDoEstado`, `mensagemDoLinkDaFicha`; sem ele, "a equipe").
  Os avisos no celular dizem o nome da unidade (NA-04). Prova:
  `tests/portal-nome-da-rede.test.ts`.
- **O cartão "A unidade" do app** (J-66, 2026-10-30): o fim da home do
  portal mostra a unidade do ENDEREÇO (o slug) — nome, endereço, telefone,
  horário (`resumoDoHorario` da unidade) e os botões WhatsApp e Ligar. A
  leitura é UMA, `aUnidadeDoEndereco` (`lib/clientes/a-unidade.ts`), a mesma
  do "Falar com <a rede>" do plano proposto. **O WhatsApp é o número
  CONECTADO** (por-03, revisão do Heitor de 2026-11-02: a conversa cai no
  inbox e fica registrada): o ativo rotulado com a unidade do endereço, senão
  o padrão da rede; sem nenhum, o telefone da unidade (ou o da rede). Só o
  número sai de `whatsapp_numbers`, pelo servidor — nunca a credencial. O
  "Ligar" é sempre o telefone. **"Falar com <a rede>" abre com a mensagem
  pronta** (A66, `comMensagem`): o plano proposto ("Vi no app o plano de
  tratamento proposto (N sessões, R$ X)…") e o agendamento ("Quero falar
  sobre o meu agendamento de X em DD/MM HH:MM"). Sem nenhum dado cadastrado,
  o cartão não aparece. **E o cadastro da unidade diz isso** (A3 da 9ª
  simulação, 2026-11-07): junto do telefone, no setup e em Unidades, "Em
  branco, o app da cliente mostra o telefone da rede…"
  (`[data-telefone-vazio-no-app]`; prova: `e2e/setup-atritos-da-9.spec.ts`).
  Prova: `e2e/portal-cliente-a-unidade.spec.ts`,
  `e2e/portal-cliente-plano-proposto.spec.ts`,
  `e2e/portal-cliente-alterar-agendamento.spec.ts`.
- **Os atritos do portal da 8ª simulação** (2026-11-06; princípio 3, o que a
  tela mostra é o que vale):
  - **A sessão "A agendar" do plano diz quem marca** (A51): com procedimento que
    não está no app (o laser), "quem marca é a equipe — fale com ela para
    escolher o dia"; com todos no app, "agende pelo app em Agendar"
    (`[data-quem-marca-a-sessao]`, o cartão do plano fechado do Início).
    **E cada sessão diz a dela** (A47 da 9ª simulação, 2026-11-07): o plano que
    alterna criolipólise (fora do app) e drenagem (no app) dizia "quem marca é
    a clínica" para todas, e o app deixava a Luana marcar a drenagem. Cada
    sessão "A agendar" diz "A agendar · pelo app" ou "A agendar · quem marca é
    a equipe" (`[data-sessao-do-plano]`), e o resumo separa: "Sessão 2: agende
    pelo app em “Agendar” (faz parte do seu plano)." / "Sessões 3 e 5: quem
    marca é a equipe…" (`quemMarcaAsSessoes`, `lib/plano-de-tratamento/textos.ts`;
    dizia "já está paga no plano" — o plano aceito pode não ter sido recebido).
    A régua é a do agendar do app (`agendavelPeloApp`,
    `lib/clientes/agendavel-no-app.ts`; era `pagoParaAgendar` e o PRIMEIRO
    procedimento no app): desde o PT3 (revisão do Heitor, 2026-11-13: "se for
    uma sessão de plano ou pacote, pode agendar") a sessão do plano ACEITO vai
    pelo app mesmo com o procedimento fora do "Permitir auto agendamento", e
    só a de procedimento INATIVO (o primeiro da sessão) fica com a equipe — o
    laser e a criolipólise do A51 e do A47 também. Prova: `e2e/plano-atritos-da-9.spec.ts`
    ("A47"), `tests/textos-do-plano-da-9.test.ts`. A tela do plano ("Ver o
    plano") diz o mesmo em cada sessão a agendar (D19 da 31ª,
    `textoDaSessaoAAgendarNoApp`; prova `tests/plano-no-app-quem-marca-a-sessao.test.ts`).
  - **O Confirmar avisa ANTES quando o horário fica dentro do prazo do app**
    (A52; `tenants.portal_prazo_alteracao_horas`): "Este horário fica a menos
    de 12 horas: pelo app, a remarcação e o cancelamento vão até 12 horas
    antes…" (`[data-dentro-do-prazo]`). O agendamento continua permitido.
  - **O Confirmar diz quando o crédito interno vale** (A6 da 31ª, decisão do
    Claude, 26/11, pelo princípio 3 e CI-04): com saldo e sem o "já pago",
    "Crédito em <a rede>: R$ X. Agendar não usa o crédito: ele pode pagar este
    atendimento na hora do pagamento." (`textoDoCreditoNoConfirmar`,
    `[data-credito-no-confirmar]`). Prova: `tests/agendar-no-app-diz-o-credito.test.ts`.
  - **O Início e o Histórico dizem a unidade** (A53): com duas ou mais
    unidades, o próximo agendamento mostra o nome e o endereço da unidade
    DELE (`[data-unidade-do-agendamento]`) — a drenagem da Água Verde aparecia
    no portal do Batel sem dizer onde —, e cada atendimento do Histórico diz
    onde foi (`[data-unidade-do-atendimento]`). O cartão "A unidade" segue o do
    endereço.
  - **A nota dada se lê** (A54): as estrelas do Histórico dizem "4/5" e se
    anunciam ("Atendimento: 4 de 5 estrelas", `[data-avaliacao-dada]`);
    "Aguardando sua confirmação" diz que é opcional, e o link é "Confirmar e
    avaliar (opcional)".
  - **A nota do procedimento tem nome próprio** (A55): na tela de confirmar, o
    grupo é "Procedimento: Avaliação" (era "Avaliação", o mesmo nome do
    resumo).
  - Prova: `e2e/portal-cliente-atritos-da-8.spec.ts`.
- A conta de pontos (`loyalty_accounts`) nasce com o cliente, por `fidelidade_conta` — e sob demanda, se faltar. A fidelidade tem seção própria: §9.2.2.
- **"Indicada por" é a ligação a OUTRA ficha da rede** (`clients.indicada_por`;
  decisão do Heitor, 2026-11-10 — a regra inteira, com o prêmio, está em
  `fidelidade.md` §9.2.2, "A indicação que premia"): escolhida pela busca no Novo
  cliente, no Agendar com cliente nova e na aba Dados; a Visão geral diz "Indicada
  por: Ana Clara" e "Indicou: Marina (…)". A importação liga pelo nome que bate com
  UMA ficha e, senão, guarda o texto (`referred_by`) e diz que não ligou. Prova:
  `e2e/fidelidade-indicacao.spec.ts`.
- Tags como `String[]` no registro; o VOCABULÁRIO é da rede (`tags`, abaixo).
  `CLIENT_TAGS` (`packages/utils/client-tags.ts`) virou só as oito com que a
  rede nova nasce.

**Não existe tag de unidade** (H16, o Heitor, 2026-11-13: "não existem tags
de unidade, existem tags, a rede cria a tag que quiser e usa elas como filtro
depois, do que quiser, com nome que quiser. Não complica." — e antes: "o
cliente não é da unidade, o cliente é da rede. Se a rede quiser ela pode
colocar um tag pra ajudar a filtrar"). A cliente é da REDE (H5). Tag é só da
rede: quem cria, dá nome e usa como filtro é ela. O sistema NÃO cria tag
e não dá significado a nenhuma pelo nome. Isto desfaz:
- o gatilho `trg_appointment_unit_tag` (julho de 2026), que punha
  "Unidade: X" na ficha a cada agendamento — sai (CLAUDE.md §1, Tags: "O
  sistema não coloca tag nenhuma automaticamente em ninguém por nenhum
  motivo"). As "Unidade: …" que ele gravou NÃO viram tags da rede: o
  sistema não põe tag, e o banco é zerado antes do lançamento — não sobra
  nenhuma (auditoria das regras, 2026-11-18; era "ficam como tags comuns da
  rede e entram no vocabulário", leitura do Claude que promovia a tag do
  sistema a tag da rede). Uma tag que a REDE crie com esse nome é uma tag
  como outra qualquer ("com nome que quiser", H16): nenhum nome é pulado
  nem tem significado (`registrar_tags` não olha o nome);
- toda leitura que tomava "Unidade: X" como "a unidade da cliente" (C6/C45
  da F68, `tags_das_unidades`): o público das campanhas e o "Buscar
  clientes" das automações filtrados por unidade, as novas clientes por
  unidade (cartão, série, "Por unidade"), o "Reativar", a lista de Clientes
  do portal da unidade e o A25 da F73 (`unidadeDaTag`, a tag escolhendo a
  unidade do Agendar);
- a conta pela unidade de CADASTRO (`clients.branch_id`) também não volta:
  ela é só onde a ficha nasceu.
Onde uma tela ou conta precisa de "a cliente nesta unidade", vale o FATO: a
cliente atendida (agendamento) naquela unidade — nunca uma tag nem o
cadastro. A lista de Clientes da unidade é a da rede inteira (a cliente é da rede).

**Feito no Bloco Tags do plano de adaptação (2026-11-14, T1–T4, CL1–CL3,
AG2, MK2; migration `20261114800001_tags_sem_unidade`):**
- **T1** — o gatilho e `on_appointment_add_unit_tag` saíram (drop), e
  `registrar_tags` registra também a "Unidade: …". `tags_das_unidades` saiu.
  As novas clientes de uma unidade (`metrics_core`, `metrics_new_clients_series`,
  `metrics_by_branch`) e o "Reativar" da unidade
  (`metrics_clientes_para_reativar`, sem o `p_tag`) são as clientes com
  agendamento NÃO CANCELADO na unidade; o recorte que é a rede inteira
  (`recorte_e_a_clinica`: nulo, ou todas as unidades ativas — a rede de uma
  unidade só) conta todas. Quem foi atendida em duas conta em cada uma, e uma
  vez no total (o ranking diz isso). A tela diz "atendidas na unidade".
  **Desfeito na 24ª simulação** (o Heitor, 2026-11-18): a "atendida na
  unidade" era uma leitura do Claude. "Novos clientes" só existe na rede, e o
  "Reativar" é sempre o da rede (`indicadores.md`); a função por unidade
  (`metrics_clientes_para_reativar`) saiu em 25/11 (migration `20261206700001`).
- **T2** — a conversa que chega de anúncio e a oportunidade criada à mão não
  ganham a origem como tag (`deriveLeadSource`/`resolveLeadSource` não têm
  mais `tags`): a origem é a ORIGEM.
- **T3** — a importação não transforma a coluna "Origem" em tag (ver
  "Importação").
- **T4** — a ação da automação é "Adicionar tag" (`automacoes.md`).
- **A trava**: `tests/tags-so-quem-marca.test.ts` — nenhum caminho grava
  `tags` fora da lista de quem pode (a pessoa, ou a ação "Adicionar tag"),
  ninguém monta nem lê "Unidade: X", e as contas do banco não leem tag.
  Prova no banco e na tela: `e2e/tags-sem-unidade.spec.ts`.
- **CL1–CL3** — a lista de Clientes é a da REDE nos dois portais
  (`getCachedNetworkClients`; `getCachedBranchClients` saiu): sem a unidade
  na linha, sem o filtro "Unidade", sem contador por unidade
  (`getClientesAtivos` conta só a rede), e a última visita é a da rede —
  contada em DIAS DE CALENDÁRIO no fuso do portal (o da unidade; no `/admin`,
  o da rede): "Hoje", "Ontem", "N dias", "há 20 dias" não mudam no correr do
  dia (D9 da 33ª; CLAUDE.md §14 — `rotuloDaUltimaVisita`,
  `lib/clientes/ultima-visita.ts`; prova
  `tests/ultima-visita-da-lista-de-clientes.test.ts`). O "Reativar clientes"
  dos dois dashboards conta os dias sem vir pela mesma conta
  (`diasDesdeAUltimaVisita`, no fuso do recorte; era `differenceInDays`, blocos
  de 24 h — decisão do Claude, 26/11; prova
  `tests/reativar-clientes-dias-de-calendario.test.ts`). A
  busca "fora da unidade" (A17 da 8ª) saiu com `actions/clientes-da-clinica.ts`.
  A ficha não tem mais "Unidades que frequenta"; a oportunidade não tem mais o evento
  "Unidade" (`UNIT_CHANGED` fica só para os antigos).
- **AG2** — o "Agendar" do card e do inbox escolhe a unidade numa caixa
  simples, que só aparece com mais de uma unidade (com uma, ela já vem
  escolhida); a tag não escolhe nada (`unidadeDaTag` saiu).
- **MK2** — ver `automacoes.md` (o público da campanha sem "Unidades").

**As tags da rede** (2026-10-13, pedido do Heitor; **Configurações → Tags**,
nos dois portais). Criar, renomear e arquivar é só da **Admin da rede** (o
Heitor, 2026-11-18: "Configuração da rede toda só pela conta admin" — CLAUDE.md
§11; era a H7 de 2026-11-01, quem tinha “A rede inteira” com `clients` OU
`crm` em Gerenciar): para os outros a aba diz "Esta configuração é só da Admin
da rede.", e `criarTag`/`renomearTag`/`arquivarTag` recusam
(`recusaDaConfigDaRede`, `plataforma.md`). Até aqui a
ficha oferecia oito tags fixas no código, e a tag que vinha de fora
(importação, automação, o card) ficava gravada e INVISÍVEL na ficha.
- **Um vocabulário só para a ficha e o CRM** (decisão: a tag descreve a
  pessoa). A ficha, o cadastro, o painel do inbox, o card da oportunidade
  (sugestões), as automações e as campanhas oferecem as ATIVAS
  (`tagsAtivasDaRede`, `useTagsDaRede` no navegador). A ficha mostra também a
  tag que o cliente já tem fora do vocabulário (`opcoesDeTag`).
- **Nenhuma tela marca tag que não existe** (D7 da 18ª: o card da
  oportunidade tinha uma entrada livre, e o gatilho punha a tag nova no
  vocabulário — quem não tem “A rede inteira” criava tag da rede). O card
  escolhe pelo `TagPicker`, como o inbox; e `createLead`, `updateLead`,
  `atualizarContato`, o cadastro (`addClient`, também no "Unificar com a
  ficha") e a ficha (`updateClientContactData`) guardam só o que está no
  vocabulário (com o nome dele) e o que o registro já tinha
  (`tagsDoVocabulario`, `lib/tags/escolha.ts`; o cadastro e a ficha entraram
  na varredura de 18/11, CRM-01). Criar tag é em Configurações → Tags. Prova:
  `tests/crm-atritos-da-18.test.ts`, `tests/tags-so-quem-marca.test.ts`.
- **A tag é da PESSOA** (o Heitor, 18/11, noite — a pergunta: "a tag é uma
  só, da pessoa? Marcou na ficha, no inbox ou na oportunidade, vale em todo
  filtro. Ou a oportunidade pode ter tags próprias?"; a resposta: "a tag é da
  pessoa e pode ter mais de uma tag"). UMA lista por pessoa, marcada na
  ficha, no painel do inbox ou no card da oportunidade, e que vale em TODO
  filtro (Clientes, inbox, quadro, campanhas, automações, Copilot,
  Financeiro, Agenda, Relatórios). Mora na ficha (`clients.tags`) e nos
  contatos dela (`contacts.tags`, ligados por `contacts.client_id`) — e o
  BANCO as mantém iguais (os espelhos da `20261125500001`): cada leitor lê a
  sua coluna, e as duas dizem o mesmo. A pessoa sem ficha tem as do contato.
  - **A oportunidade não tem tag própria**: o card mostra e edita as da
    pessoa dele (a ficha; sem ela, o contato — `EMBED_TAGS_DA_PESSOA`,
    `lib/tags/pessoa.ts`); `createLead`/`updateLead` gravam nela
    (`gravarTagsDaOportunidade`, `lib/tags/da-pessoa.ts`). `leads.tags` saiu
    (`20261125500002`); a coluna "Tags da oportunidade" da importação virou a
    de Tags (da pessoa).
  - **Quando a ficha e o contato se encontram** (o "Cadastrar como cliente" do
    card, o "É a mesma pessoa", a conversa da ficha, a ligação automática
    abaixo), as tags dos dois se JUNTAM, sem repetir e sem distinguir a caixa.
    A ligação é posta pelo banco, num lugar só (`private.ligar_contato_a_ficha`,
    gatilhos em `leads` e `conversations`), e NUNCA religa o contato que já
    é de outra ficha.
  - **Toda tag gravada sai com o nome do vocabulário** (gatilho em `clients` e
    `contacts`, `private.juntar_tags`): o `@>`/`cs` dos filtros acha "VIP"
    mesmo que alguém tenha escrito "vip" (decisão do Claude, 18/11).
  - **A sessão só LÊ a ficha e o contato** (CLAUDE.md §4, F63): com o espelho,
    gravar `contacts.tags` pela chave pública mudaria a ficha sem a trava da
    action. Os escritores do app são todos do servidor. Prova:
    `e2e/rls-sessao-so-le.spec.ts` ("contato e ficha").
  - Prova: `tests/tags-da-pessoa.test.ts`, `e2e/tags-da-pessoa.spec.ts`.
- ⚠️ **O vocabulário cresce por GATILHO** (`trg_registrar_tags` em clients
  e contacts; o de leads saiu com a coluna): toda tag gravada por quem pode marcar entra, qualquer
  que seja o nome (até o Bloco Tags, 2026-11-14, as `Unidade: …` — que eram
  do sistema — eram puladas; o sistema não põe mais tag nenhuma). Gravar tag
  por um caminho novo não precisa registrar nada — e não deve.
- **Um nome por rede, sem caixa** (índice em `lower(nome)`): "VIP" e "vip" são
  a mesma. Marcar usa o nome do vocabulário; desmarcar tira qualquer grafia
  (`lib/tags/escolha.ts`).
- **Renomear troca em todo lugar numa transação** (`renomear_tag`: clients,
  contacts e a semente das conversas — as oportunidades não têm tag desde
  18/11). O uso na aba conta PESSOAS: as fichas e os contatos sem ficha
  (`tags_da_rede`). Nome que já existe JUNTA as duas
  (fica a que existia, com o nome dela, sem repetir na pessoa). O fluxo de
  automação que cita o nome antigo NÃO é reescrito (versão publicada não muda
  sozinha): a tela lista quais ajustar (`automacoes_que_citam_tag`).
- **A lista de clientes filtra pelo vocabulário** (2026-10-14): Situação
  (Ativos, Novos, Inativos — escolha única) e Tags (várias, todas valem juntas,
  sem caixa) no `PickerCompacto`, como o quadro. O segmento fixo "Todos / VIP /
  Novos / Inativos" saiu: VIP é uma tag como as outras — e nenhum nome de tag
  vira selo na lista nem cor própria na tela do atendimento (D3 da 40ª, TG-01 e
  CL-20: o selo "VIP" e o realce da tag 'VIP' saíram; os selos são só os
  calculados, Arquivada, Novo e Regular). Prova: `tests/tags-so-quem-marca.test.ts`.
  Sem tag nenhuma na rede, o filtro Tags não aparece, como nas outras telas
  (D5 da 45ª; decisão do Claude, 28/11, pela AG-28, FN-08, TF-01 e DT-01).
  Prova: `tests/clientes-filtro-de-tags-so-com-tag.test.ts`.
- **O filtro de Tags é E em todo lugar** (decisão do Heitor, 19/11: "Quem tem
  TODAS (E)", entre E, OU e a pessoa escolher; proposta do Claude em 18/11 pelo
  princípio 7, quando a lista de Clientes era E e o quadro e as campanhas, OU): com duas tags
  marcadas, entra quem tem AS DUAS — a lista de Clientes e o quadro de
  oportunidades sem caixa (`temTodasAsTags`, `lib/crm/filtro-de-tags.ts`; o
  quadro era OU, `temAlgumaTag`), o inbox (`contacts.tags @>`), as listas do
  Financeiro (`cs`, `vendas-financeiro.md` §9.6) pelo nome gravado, que é o do
  vocabulário (`tagsDoVocabulario`), e o público das campanhas e o "Buscar
  clientes" das automações (`clientes_do_publico`, era `&&`, OU — 18/11; a
  prévia diz "Tags (todas)" com mais de uma). Os três `?tags=` (Financeiro,
  Agenda, Relatórios) usam o mesmo leitor (`lib/tags/filtro-na-url.ts`: a
  vírgula do nome vai escapada). Prova:
  `tests/quadro-de-oportunidades-da-25.test.ts`, `e2e/campanha-cada-filtro-chega.spec.ts`.
- **Tratamentos e a lista do PDV têm o filtro de Tags** (A15 da 45ª; decisão
  do Claude, 28/11, pela regra das tags do Heitor, 13/11: "onde tiver for
  passível de filtro"): são telas que filtram PESSOAS. Entra o plano / a
  comanda cuja cliente tem TODAS as tags; sem cliente, sai enquanto houver
  tag. Na consulta: o plano pela cliente em embed INNER com o `cs`
  (`listarPlanejamentos`); a comanda, pela lista de sempre lida inteira e
  recortada pelas clientes que `clientes_com_as_tags` devolve (a régua
  `metrics_tem_as_tags`, no banco). No PDV a tag recorta só a
  LISTA; o topo (as abertas, o recebido hoje) segue sem ela, como os cartões
  do Financeiro (FN-08). O Financeiro → Resumo e os Relatórios → Estoque não
  têm o filtro (filtram período e produto). Prova:
  `tests/tags-em-tratamentos-e-no-pdv.test.ts`.
- **"Selecionar" e "Marcar tag" na lista de Clientes** (A21 da 16ª,
  2026-11-17; Clientes em Gerenciar): escolhe-se uma a uma (ou "Todas da
  lista", a do filtro) e uma tag do VOCABULÁRIO; muda só quem ainda não a
  tem, e as tags da ficha ficam (`marcarTagEmClientes`, `actions/clients.ts`;
  `marcacoesDaTag`, `lib/tags/marcar-em-varias.ts`; até 200 de cada vez; cada
  ficha pelo `atualizarClienteCore`). É a pessoa que marca — o sistema nunca
  põe tag sozinho (CLAUDE.md §1). Prova: `tests/pendencias-area-3.test.ts`.
- **"Aniversariantes de novembro"** na Situação (A9 da 8ª simulação,
  2026-11-06: só havia a automação desligada): quem faz aniversário no mês de
  Brasília, decidido PELO BANCO (`clientes_aniversariantes`, só o servidor;
  `aniversariantesDoMes`, `lib/clientes/aniversariantes.ts` — §14: nada de
  filtrar no app depois de ler um lote), as ativas, em ordem de dia, com
  "Aniversário dia 05/11" na linha (`[data-aniversario]`). Nos dois portais.
  Prova: `e2e/clientes-aniversariantes.spec.ts`.
- **Arquivar a cliente** (menu "Mais ações" da ficha, `clients: MANAGE`; era "Desativar") a tira das
  LISTAS (clientes, aniversariantes, reativar, a base ativa dos relatórios) — e **não muda quantas
  clientes novas houve** (auditoria das regras, 2026-11-18; decisão do Claude pelos princípios 3 e 5:
  "Novos clientes" é o fato do período, e arquivar hoje não desfaz que ela virou cliente naquele
  mês). Até 18/11 as três contas (`metrics_core`, `metrics_by_branch`, `metrics_new_clients_series`)
  filtravam `is_active` (A24), e o número do mês passado mudava ao arquivar; o filtro saiu (migration
  `20261124200005`). Prova: `e2e/clientes-arquivar.spec.ts`, `tests/novos-clientes-arquivar-nao-muda.test.ts`.
  **A ficha arquivada abre só para leitura** (LG-15; D4 da 67ª): a tela não oferece gesto de gravar
  (`fichaArquivadaSoParaLer`, `lib/clientes/ficha-arquivada.ts`: Dados, Anotações, pontos, crédito,
  anexos, ficha de saúde, injetáveis, plano, receber, estornar, dispensar termo); fica o "Mais ações"
  com o Reativar e o Exportar da LGPD, e o "+ Agendar" desligado com o motivo. O servidor recusa
  ("Esta ficha está arquivada e abre só para leitura…", `recusaDaFichaArquivada`) as gravações que só
  a ficha faz: `updateClientContactData`, `darAcessoAoApp`, `grantInternalCredit`, `ajustarPontos` e o
  anexo pela ficha (`uploadClientDocument` sem atendimento). Decisão do Claude, 03/12: o que serve ao
  agendamento já marcado da arquivada (CL-26) não se tranca no servidor, só some da ficha: a tela do
  atendimento, o receber e o estorno dele, a troca de pontos na comanda (`resgatarRecompensa`) e o
  colher dos termos pendentes. Prova: `e2e/clientes-arquivada-so-leitura.spec.ts`,
  `tests/ficha-plano-e-prontuario-da-67.test.ts`.
- **A ficha da cliente não se recorta por quem atende** (o Heitor, 2026-11-07, 9ª simulação: "ve tudo,
  só os meus não se aplica para visualização de clientes pq os clientes são da clinica, isso já foi
  decidido antes"; e o "só os meus" saiu de todo módulo, SM1, 2026-11-23): quem abre a ficha vê a
  Visão geral e o Histórico inteiros — os atendimentos de todas as profissionais, os valores, o plano
  e o contrato. As abas de módulo seguem o módulo: a aba Prontuário (o Prontuário em Ver), a aba
  Financeiro (o Financeiro em Ver ou quem recebe — `financeiroDaFicha`) e a aba **Oportunidades**,
  que é dado do CRM, não da ficha (varredura de 18/11, CRM-03): com o CRM em Ver, todas as
  oportunidades da cliente; sem o CRM (ou sem as oportunidades no plano) a aba some; e a leitura que
  falha diz "Não consegui ler as oportunidades desta cliente." em vez de "Nenhuma oportunidade"
  (`oportunidadesDoCliente`, `lib/crm/oportunidades-do-cliente.ts`). Prova:
  `tests/crm-varredura-de-18-11.test.ts`. A lista vazia diz só "Nenhuma oportunidade." (A6 da
  35ª, princípio 7: mandava abrir uma "pela conversa no Inbox", também na rede sem WhatsApp).
- **A ficha abre também com o Prontuário em Ver, sem o Clientes — só na aba Prontuário** (o clínico
  é do Prontuário: CLAUDE.md §11, "cada passo do atendimento, um módulo", o Heitor, 2026-11-23; a
  forma é decisão do Claude, 25/11, no arremate da 28ª). As duas fichas travam por `assertAbreAFicha`
  (o Clientes em Ver, ou o Prontuário em Ver) e, sem o Clientes (`fichaSoDoProntuario`), montam a aba
  Prontuário e mandam à tela só o que `soOProntuarioDaFicha` deixa (`lib/clientes/ficha-so-do-prontuario.ts`,
  uma lista do que FICA): o nome e o clínico — nada do cadastro (telefone, documento, nascimento,
  endereço, tags, notas), dos números do topo, do financeiro, das outras abas nem das ações. O
  caminho até ela é a busca universal (`TAMBEM_ABRE` em `lib/busca/tipos.ts`), que, sem o Clientes,
  mostra só o nome (`semOCadastro`). **O cartão de cada atendimento não diz "Não informado"** no
  cadastro que ela não recebe (D6 da 30ª; princípio 3): com `semOCadastro`, o `AttendanceRecordCard`
  mostra só o nome, e as linhas CPF, Nascimento e Telefone somem; "Não informado" fica para o nulo de
  verdade. Prova: `tests/ficha-so-do-prontuario.test.ts`, `tests/cartao-do-atendimento-identidade.test.ts`,
  `e2e/clinico-so-com-prontuario.spec.ts`. **O "Ver ficha" da comanda do PDV segue a mesma régua** (D11
  da 48ª; CLAUDE.md §14, o botão que a pessoa não pode usar some): só com `abreAFicha` (`podeAbrirAFicha`,
  `app/_shared/pdv.tsx`). Prova: `tests/pdv-ver-ficha-so-a-quem-abre.test.ts`.
- **A ficha monta só a aba aberta** (C77, F65): as duas fichas (`app/[slug]/clients/[id]` e
  `app/admin/clients/[id]`) leem o `?aba=` (`abaDaFicha`, `lib/clientes/aba-da-ficha.ts` — as chaves da
  tela; o resto é a Visão geral) e montam sempre o que a Visão geral e o topo usam; a linha do tempo só
  no Histórico, os links assinados só em Documentos, as negociações só em Oportunidades, os lotes, os
  planejamentos e a lista de acessos só no Prontuário. As outras leituras vão num `Promise.all`. Dado
  novo que uma aba só mostra entra na condição dela; o que a Visão geral usa, fora. Prova:
  `e2e/clientes-ficha-carrega-a-aba-aberta.spec.ts`.
- **A ficha é da REDE, não da unidade de cadastro** (H5, "A cliente é da clínica, pode agendar
  em qualquer unidade da clínica"; F6 da 5ª simulação, o Heitor: "concordo"): quem tem Clientes em
  Gerenciar edita os dados, as anotações e as tags e ARQUIVA/REATIVA a ficha de qualquer cliente da
  rede, mesmo cadastrada em outra unidade — quem tem só a Zona Sul (com Clientes em Gerenciar) cuida da Marlene da
  Moinhos. Toda gravação da ficha vai pelo SERVIDOR (cliente de serviço) com a rede na consulta:
  `atualizarClienteCore` e `toggleClientStatus` (até 2026-11-02 o arquivar ia pela sessão, e a RLS
  de `clients`, que recortava pela unidade de cadastro, o recusava com "Esta cliente é de outra
  unidade."). Prova: `e2e/ficha-de-outra-unidade.spec.ts`, `e2e/abrangencia-unidade.spec.ts`.
  **E a RLS também é da rede** (auditoria das regras, 2026-11-18; o Heitor: "o cliente não é da
  unidade, o cliente é da rede", H16, e "Como o cliente pertence à clínica, a unidade, o portal da
  unidade vê todos os clientes", CL-P1): `clients_select`/`clients_update` e as políticas do mapa
  e das aplicações de injetáveis conferem a REDE (`tenant_id` da sessão; `cliente_da_minha_rede`),
  não `can_access_branch(clients.branch_id)` — era "a RLS não foi alargada", uma decisão do Claude
  contra a H5. O lado CLIENT segue em `clientes_do_login()`, a leitura `to authenticated`, as
  RESTRICTIVE do suporte ficam, e a trava do módulo (Clientes em Gerenciar) é da action. O
  `clients_insert` aceita a ficha na rede da sessão, com a unidade "onde nasceu" (se vier) entre
  as da pessoa. Migration `20261124200001`. Prova (com o token de um membro de UMA unidade):
  `e2e/rls-cliente-da-rede.spec.ts`.
  **E a lista da unidade é a da rede** (CL3 do Bloco Tags, 2026-11-14): o
  portal de qualquer unidade lista TODAS as clientes da rede — quem tem
  só o Batel acha a Helena da Água Verde na própria lista. A busca "Não
  está nesta unidade?" da A17 da 8ª (2026-11-06), que remendava a lista pela
  tag, saiu junto. Prova: `e2e/tags-sem-unidade.spec.ts` (CL3).
- **As abas da ficha são ABAS** (`tablist` "Abas da ficha" / `tab`, a escolhida com
  `aria-selected`; continuam links, a aba mora na URL — A17 da 5ª simulação):
  a aba "Oportunidades" e o "Oportunidades" do menu lateral (o quadro geral)
  eram dois links com o mesmo nome, e quem procura pelo nome caía no quadro.
  Teste que abre uma aba da ficha usa `getByRole('tab')`. Prova:
  `e2e/clientes-ficha-aba-oportunidades.spec.ts`.
- **Arquivar** tira das opções; quem já tem continua com ela, e a ficha a
  mostra marcada. Não há apagar.
  **Como FILTRO, a arquivada segue oferecida em toda tela enquanto alguém a
  tiver** (o Heitor, 18/12, R126: "Se alguem possui uma tag, ela precisa estar
  nos filtros. Arquivar uma tag só impede de colocar ela em alguem."; antes, A6
  e Decisão D da 33ª simulação — decisão do Claude, 26/11, pela
  regra das Tags do Heitor de 13/11, "onde tiver for passível de filtro, um dos
  filtros que ela pode usar são as tags", e o princípio 3): arquivar tira das
  opções de MARCAR, não do filtro. A Agenda, o Quadro, o Financeiro, as
  Comissões, os Documentos e os Relatórios liam só as ativas e a perdiam, e
  Clientes e Inbox a ofereciam. Uma fonte só: `comAsArquivadasEmUso`
  (`lib/tags/vocabulario.ts`, as ativas mais as arquivadas com uso em
  `tags_da_rede`; `opcoesDoFiltroDeTags`, `lib/tags/escolha.ts`); a que ninguém
  tem não se oferece. Prova: `tests/tag-arquivada-no-filtro.test.ts`,
  `e2e/tags-da-rede.spec.ts` ("a arquivada segue como filtro").
  O PÚBLICO DA CAMPANHA por tag também é filtro (decisão do Claude, 26/11, no
  arremate da 33ª): o construtor de públicos (18/12) oferece a mesma lista
  (`opcoesDoPublico`, `lib/publicos/ler.ts`). Marcar — a ficha, o cadastro, o card, a
  ação "Pôr a tag" e "Remover tag" da automação — segue só com as ativas. Prova:
  `tests/campanha-publico-com-a-tag-arquivada.test.ts`.
- **As sobras do arquivar** (A19 da 5ª simulação, 2026-11-02):
  - a confirmação diz os agendamentos MARCADOS dela (agendado ou confirmado,
    daqui para a frente: "Ela tem 1 agendamento marcado (12/11 às 10:00), que
    continua na agenda: arquivar não o cancela") — `avisoDosAgendamentosAoArquivar`;
  - o menu "Mais ações" fecha ao arquivar (`BotaoComConfirmacao.aoFeito`);
  - a BUSCA UNIVERSAL acha a arquivada (`busca_clientes_arquivados`, a
    regra de casar da `busca_universal`), com "Arquivada" na linha e a ação
    "Reativar" (`acoesDaArquivada`, Clientes em Gerenciar), que abre a ficha
    com o menu e o "Reativar cliente" à vista (`?acao=reativar`) — também
    quando a ficha dela já está aberta (o menu abre quando o pedido chega, A2
    da 40ª). Achada
    uma arquivada, a busca não oferece "Cadastrar … como cliente" (era a
    duplicata);
  - o botão desligado PARECE desligado também no secundário e no fantasma
    (`.btn-secondary:disabled`, `.btn-ghost:disabled`, em `globals.css`): o
    "Vender" da arquivada parecia ativo.
  Prova: `e2e/clientes-arquivar.spec.ts` (os testes A19).
- **A rede nova nasce SEM tag nenhuma** (o Heitor, 2026-11-16: "tiro e deixo
  o catálogo começar vazio?" — "Sim"). Até aqui nascia com oito (VIP,
  Indicação, Retorno, Alergias, Gestante, Idoso, Plano, Desconto —
  `trg_rede_ganha_tags`, `private.tags_padrao()`, `CLIENT_TAGS`): saíram o
  gatilho, as funções e a lista (migration `20261121500001`). Nas redes que
  já existiam, saíram do catálogo as dessas oito que ninguém usava (nenhuma
  pessoa, oportunidade, conversa, fluxo de automação, campanha ou
  importação com o nome; 104 tags em 13 redes); a que estava em uso ficou —
  é da rede.
- Prova: `e2e/tags-da-rede.spec.ts`, `tests/tags.test.ts`,
  `tests/decisoes-de-16-11.test.ts`.
- `InternalCredit`: saldo de crédito do cliente (concessão manual, cancelamento de plano pago, estorno de um pagamento feito com crédito); usado como método de pagamento `INTERNAL_CREDIT`, que o desconta (§9.6)
- **A lista de clientes é cache** (`clients:<rede>`, 120 s; rede e unidade): quem
  cria, edita, importa ou etiqueta cliente a expira com
  `revalidateTag(tag, { expire: 0 })` — vale dentro e fora de Server Action
  (Copilot). Com `'max'` a lista abria sem o cadastrado; e, na prova de
  2026-10-21, nem o `updateTag` derrubou este `unstable_cache` (daí a regra do
  CLAUDE.md §14 valer para todos os caches). Prova:
  `e2e/ficha-lista-de-clientes.spec.ts`.
- **Sem Clientes, a lista responde como as outras telas sem acesso** (D11 da
  7ª simulação, 2026-11-05): `/clients` dava HTTP 500 e `/agenda` 200, com a
  mesma tela "Você não tem acesso a esta área". A trava LANÇADA no layout de
  Clientes (os dois portais) sai antes do streaming, fora do Suspense do
  `loading.tsx`. Agora o layout, sem o módulo, não lê nada e só deixa passar a
  página — e a página (`page.tsx` da lista, que não conferia nada) lança o
  `semAcesso()`, como toda tela. O "Minified React error #441" do console é
  esse lançamento no Server Component: o previsto (`e2e.md`, "Lendo o log da
  completa"). Prova: `e2e/permissoes-clientes-sem-acesso.spec.ts`.
- **A Visão geral da ficha diz o que trava e o que faltou** (A24 e A25 da 7ª
  simulação, 2026-11-05): o documento aberto que o CADASTRO trava — "“Termo
  X” não pode ser assinado: falta no cadastro CPF." com "Completar o
  cadastro" (`faltaNoCadastro`, `[data-falta-no-cadastro]`; era só na janela
  do agendamento e na aba Documentos) — e as faltas — "Não compareceu 1 vez: a
  última em 02/11/2026 (Toxina)." com "Ver no Histórico"
  (`[data-faltas-da-cliente]`; o "Histórico de procedimentos" segue só o que
  ela fez, J-26). Prova: `e2e/ficha-cadastro-atritos-da-7.spec.ts`.
- **Quem só vê os clientes não cadastra nem edita** (D4/D5 da 5ª simulação,
  2026-11-01; o Heitor: "quem só pode ver só pode ver"). Com Clientes em Ver,
  o inbox não oferece "Cadastrar como cliente" nem o "Vender" de quem não tem ficha
  (`ConversationCard.podeCadastrarCliente`), o quadro não oferece "Converter",
  e a ficha mostra a aba Dados e as anotações só para ler (os campos num
  `fieldset` desligado, sem "Salvar dados" nem "Dar acesso ao app", com a
  frase "Seu cargo só consulta o cadastro"), sem "Mais ações" (arquivar) — e a
  janela da ficha de saúde do agendamento não oferece o "Editar o cadastro"
  (`SituacaoDoPreAtendimento.podeEditarCadastro`; A10 da 27ª). As
  actions `addClient` e `updateClientContactData` devolvem
  `SO_CONSULTA_CLIENTES` (`lib/clients/so-consulta.ts`) em `{ error }`: o
  `semAcesso()` lançado dentro do `useActionState` derrubava o inbox inteiro
  em "Você não tem acesso", e a promessa rejeitada da aba Dados dava 500 mudo.
  Quem não tem as Clientes nem em Ver recebe "Cadastrar e editar clientes
  pedem Clientes em Gerenciar.", sem o "só consulta" (A3 da 62ª, decisão do
  Claude, 02/12, pela CL-24; `recusaDoCadastroDeClientes`).
  Prova: `e2e/permissoes-quem-so-ve.spec.ts`,
  `tests/clientes-recusa-de-quem-nao-tem-clientes.test.ts`.
- **A ficha só leva à tela do atendimento quem tem o Atendimento em Ver**
  (UM1, o Heitor, 23/11: abrir a tela do atendimento é desse módulo; a agenda
  já escondia o "Retomar atendimento", `abreOAtendimento`): sem ele, os
  eventos do Histórico e o "Atendimento de …" do anexo (Documentos e Anexos
  clínicos) ficam como texto, sem o link a `/agenda/<id>`
  (`linkDoAtendimento`, `lib/clients/historico-do-agendamento.ts`). Prova:
  `tests/ficha-link-do-atendimento.test.ts`.
- **O Histórico da ficha diz a hora gravada do fato** (A11 da 27ª, princípio
  3): o plano aceito é o `aceito_em` (o gatilho `plano_aceito_em`), não o
  `updated_at` — que muda depois, a cada mexida no plano —, sem o "Checkout
  realizado" (o aceite é a cliente dizer sim, sem dinheiro: PT1b). A tag do
  topo é o nome que a rede deu, sem nível inventado (D7 da 27ª: o "VIP"
  aparecia com um "Ouro"). Prova: `tests/ficha-e-atendimento-o-que-a-tela-oferece.test.ts`.
- **A aba Financeiro da ficha é do financeiro** (2026-10-20): os pagamentos e
  o crédito interno do cliente só são carregados para `financial: VIEW` ou
  quem recebe (`podeReceber`), e a aba some para os outros. Carregava para
  quem tinha só o cadastro, e quem tinha só Clientes e o CRM via cada pagamento. Os KPIs da visão geral
  (LTV, ticket) ficam: são agregados comerciais. Prova:
  `e2e/ficha-financeiro-so-com-modulo.spec.ts`.
- `LgpdRequest`: pedido de acesso aos dados pelo titular. Só `type: "export"`
  está implementado — a exclusão continua fora de escopo por conflitar com a
  guarda legal de prontuário e de registros fiscais. **Confirmado pelo Heitor
  no levantamento das regras** (H15, 2026-11-11, opção a: "não agora"): o
  sistema não registra pedido de eliminação; a cliente pede a eliminação pelo
  contato da rede, que responde à mão. **E a /privacidade diz isso** (D6,
  de acordo; princípio 3 e "LGPD: só exportação" de 09/09): a página pública
  deixa de prometer uma eliminação que o sistema não faz — a eliminação é
  feita sob pedido, pelo contato da rede, respeitando as guardas legais
  (prontuário 20 anos, fiscal 5 anos). (C30, feita na F70: a /privacidade diz
  como pedir e os prazos; prova em `e2e/privacidade-publica.spec.ts`.)
  **A cliente exclui a CONTA pelo app** (o Heitor, 2026-12-03: "precisamos
  adicionar a exclusão de conta"; R85: "Apaga o login e avisa cada rede do
  pedido de eliminação (a proposta)"). Perfil → "Excluir minha conta" pede a
  senha de novo e apaga o login (e-mail e senha) na hora: o acesso ao app
  acaba em todas as redes e os aparelhos dela param de receber avisos
  (`push_tokens` e `web_push_subscriptions` das fichas saem). As fichas FICAM
  com cada rede, sem o login (`clients.auth_id` nulo; prontuário e financeiro
  têm guarda). Cada rede recebe no sino "<nome> excluiu a conta do app e
  pediu a eliminação dos dados" (`lgpd.pedido`, para quem responde à LGPD,
  `quemResponde`; o aviso abre a ficha), e trata o pedido como hoje, à mão:
  o sistema continua sem registrar nem executar eliminação (H15). Se a rede
  der o acesso de novo, nasce um login novo. A senha se confere com limite
  por conta (5 em 15 minutos, `conta_exclusao_tentar`; J-68), a sessão de
  suporte não exclui, e a gravação é a transação `conta_excluir` (só o
  service_role executa; migration `20270116500001`). A página pública
  `/excluir-conta` explica o que se apaga e o que fica (a loja exige a URL), e
  a /privacidade leva a ela. Prova: `tests/exclusao-de-conta.test.ts`,
  `e2e/conta-exclusao.spec.ts` (escrito, não rodado). A sessão que já
  estava aberta em outro aparelho também cai na hora: página, action, a rota
  do token e o Realtime com o token velho (D1 da 68ª; o como está em
  `plataforma.md`, "Excluir a própria conta, a equipe"). A Auditoria diz
  "Excluiu a própria conta" (D5 da 68ª). O aviso
  do pedido de exportação com prontuário chega também a quem tem o Prontuário
  em Gerenciar, e a aba LGPD abre para ela — é quem libera o prontuário
  (`quemResponde`, `lib/lgpd/aviso-do-pedido.ts`). A aba LGPD está nos DOIS
  portais (D8 da 25ª): quem tem só unidades abre a da unidade, o aviso e a
  ficha a levam lá (`caminhoDaAbaLgpd`, `lib/lgpd/caminho-da-aba.ts`). **A aba
  abre com Clientes em Ver** (LG-08 e Q08: "Ver vê, Gerenciar mexe"; D1 da 51ª,
  decisão do Claude, 30/11 — o texto daqui dizia Clientes em Gerenciar, e quem
  só via lia "Você não tem acesso a esta área") e para quem libera o
  prontuário (o Prontuário em Gerenciar) — não para quem só tem Configurações
  (`ABAS_DE_CONFIGURACAO`: o módulo `clients` com `nivel: 'VIEW'`, e o
  `medical_records`). Responder ao pedido segue de quem tem Clientes em
  Gerenciar (Q09), e é a ela que o aviso e a ficha levam. As páginas de
  Configurações deixam entrar quem abre alguma aba do portal
  (`abreAlgumaAba`), e o menu mostra Configurações a quem tem um dos dois
  (`soLeriaAsConfiguracoes`). Prova: `tests/lgpd-quem-responde.test.ts`,
  `tests/configuracoes-lgpd-de-quem-ve-e-o-que-cada-portal-oferece.test.ts`,
  `e2e/lgpd-atritos-da-9.spec.ts`. Fluxo: o cliente solicita
  em `/[slug]/cliente/perfil`, `actions/lgpd.ts` grava o pedido e processa em
  `after()` (não há fila no projeto) — e SÓ a action grava: até a F63 a
  política `lgpd_requests_insert` deixava a cliente gravar pela chave pública
  o próprio pedido com qualquer status, o prontuário "aprovado" e o caminho
  do arquivo de outra pessoa (C1; a migration `20261112006302` tira a
  política, prova em `e2e/rls-sessao-so-le.spec.ts`); `/api/cron/lgpd-exports` recolhe o que
  ficar para trás. O pacote sai em PDF (legível) + JSON (portabilidade) no
  bucket privado `lgpd-exports`, com download por signed URL e validade de
  30 dias. Um pedido em aberto por cliente, garantido por índice único parcial.
  O JSON fica (o Heitor, 2026-12-03, perguntado se era necessário: "pode manter
  o json entao."): é a cópia "em formato que permita a sua utilização
  subsequente" da LGPD (art. 19, §3º); o PDF é para ler.
- **A equipe também exporta, pela FICHA** (A21 da 6ª simulação,
  2026-11-04; até aqui só o portal pedia, e a cliente sem o app ficava sem
  caminho): "Mais ações" → "Exportar dados (LGPD)" (`ExportarLgpdDaFicha`,
  `exportarDadosPelaEquipe`) para quem tem Clientes em Gerenciar — o MESMO
  pacote, em segundo plano, com o download na janela
  (`baixarExportacaoPelaEquipe`, o endereço do sistema; ver abaixo). O pedido fica registrado:
  `requested_via = 'equipe'`, `requested_by` (users.id, sem chave
  estrangeira) e `requested_by_name` (o do ctx; migration
  `20261104002202`). **O prontuário só com o Prontuário em Gerenciar** (a
  régua de liberar): incluído, o pedido já nasce liberado e o acesso vai a
  `prontuario_acessos`; baixar o pacote com prontuário pede o mesmo. O
  suporte não exporta (`bloqueioDoSuporte`). O pacote da equipe não aparece
  nos pedidos da cliente no app. Prova: `e2e/lgpd-exportacao-pela-equipe.spec.ts`.
  **O "Baixar" é um endereço do sistema, que gera o link na hora** (A11 da
  67ª, LG-10; o Heitor, 03/12, à R89: "Endereço do sistema, que gera o link
  na hora (a proposta)"). O link assinado de 10 minutos, feito ao abrir a
  janela e clicado depois, abria um JSON cru do armazenamento ("InvalidJWT").
  Agora o "Baixar" (PDF e JSON), na ficha da equipe e no app da cliente,
  aponta para `/api/lgpd/exportacoes/<id>/<pdf|json>` (`enderecoDoBaixar`,
  `lib/lgpd/baixar-o-pacote.ts`), que as actions devolvem
  (`baixarExportacaoPelaEquipe`, `getExportDownloadUrls`) e que não vence.
  A rota se defende sozinha: sem sessão, o login; com ela, as mesmas travas
  das actions (`recusaDoBaixar`: a equipe com Clientes em Gerenciar, o pacote
  da rede gerado pela ficha e, com o prontuário, o Prontuário em Gerenciar; a
  cliente, o pacote de uma ficha do login; os dois, pronto e no prazo). Passou,
  ela assina o arquivo naquele instante (10 minutos, já com o nome do arquivo)
  e redireciona; a recusa nunca é JSON: volta à tela de onde a pessoa veio (o
  Referer deste endereço; sem ele, o início dela) com o aviso do sistema
  (`?aviso=lgpd-…`, J-29). Prova: `tests/lgpd-baixar-pelo-endereco-do-sistema.test.ts`,
  `e2e/lgpd-exportacao-pela-equipe.spec.ts`, `e2e/api-sem-credencial.spec.ts`.
  **"Pronto" vem com o "Baixar"** (D13 da 48ª; decisão do Claude, 29/11, princípio 3): a janela
  punha o pacote na tela antes de pedir os links, e reaberta dizia "Pronto" sem o download. O pacote,
  os links e a recusa chegam juntos (`lerAJanelaDaExportacao`, `lib/lgpd/janela-da-exportacao.ts`), e
  o título diz "Pronto" só com o download à mão; gerado sem ele (com o prontuário a quem não o
  baixa, o prazo vencido), "Gerado", com a recusa. Prova:
  `tests/lgpd-exportacao-da-ficha-pronto-com-o-baixar.test.ts`.
- **O pedido feito pelo app avisa a equipe, e a ficha aponta onde responder**
  (A49 da 9ª simulação, 2026-11-07: a Beatriz procurou o pedido da Marina na
  ficha e no sino; ele estava em Configurações → LGPD). O `requestDataExport`
  avisa no sino, no `after()`, quem responde — Clientes em Gerenciar (a
  cliente é da rede; revisão de 24/11: "Configurações em Gerenciar da rede
  toda" era o critério de antes de 18/11) e a Admin da rede (`avisarPedidoDaCliente`,
  `lib/lgpd/aviso-do-pedido.ts`): "Pedido de dados (LGPD): Marina — … Responder
  até 22/11/2026 (15 dias do pedido), em Configurações → LGPD", com o "Abrir"
  da aba (`data.caminho`). A Visão geral da ficha diz o pedido do app
  (`[data-pedido-lgpd-da-ficha]`): o em aberto, "responder até …", e o dos
  últimos 30 dias já entregue, "o pacote já está no app dela"; a quem responde,
  o link "Abrir Configurações → LGPD"; aos outros, nada sobre a aba (A17 da
  39ª: a frase "A resposta é em Configurações → LGPD" apontava uma aba que
  eles não têm). O pacote da equipe (`requested_via =
  'equipe'`) não entra. Prova: `e2e/lgpd-atritos-da-9.spec.ts`.
- **O plano cancelado diz o cancelamento no pacote** (sobra da F41, 9ª
  simulação): `cancelamento: { em, valorUsado, valorQueCaiu }` no JSON e, no
  PDF, "cancelado em 07/11/2026: valeu R$ 800,00 (as sessões feitas); as que
  sobraram (R$ 1.500,00) saíram do plano" — saía só "Cancelado", sem o dia nem
  o valor (o pacote cancelado já dizia "cancelado em"). Prova:
  `tests/lgpd-plano-no-pacote.test.ts`.
- **O plano vai com as sessões, os procedimentos e os valores; a
  comunicação, com a hora** (A21): `planosDeTratamento` traz `total` e
  `sessoes[{ numero, procedimentos[{ procedimento, valor }] }]` (sem a
  anotação da profissional), e o PDF ganhou a seção "Planos de tratamento"; as
  comunicações no PDF dizem dia e hora (`lib/lgpd/plano.ts`). Prova: o mesmo
  spec e `tests/lgpd-plano-no-pacote.test.ts`.
- **O prontuário do pacote leva as anotações e as versões de antes** (bloco
  Prontuário, PR2c, 2026-11-14): cada atendimento do JSON tem `anotacoes[{
  texto, por, em }]` (o que se escreveu depois de concluir) e
  `versoesAnteriores[{ evolucao, intercorrencias, fichaDoProcedimento, por,
  substituidaEm }]` (o que o "Editar registro" substituiu, com quem corrigiu);
  o PDF, as linhas "Anotação de …" e "Versão anterior: …" sob o atendimento.
  A ficha de saúde sai com o nome "Ficha de saúde" (o retrato velho
  "Pré-atendimento" também — PR3). **O PDF leva também a ficha do
  prontuário** (D3 da 33ª; decisão do Claude, 26/11, por LG-12 e o princípio
  3): a que a equipe preenche no atendimento (`general_anamnesis`) ia só ao
  JSON, e o PDF dizia "Nenhuma ficha de saúde respondida"; a que já veio por um
  pedido respondido (a mesma hora ou as mesmas respostas) não se repete
  (`fichasDeSaudeDoProntuario`, `lib/lgpd/prontuario-legivel.ts`). Prova:
  `tests/lgpd-ficha-de-saude-no-pdf.test.ts`. Cada "Versão anterior" do PDF diz o que
  AQUELA correção trocou — "a evolução dizia: …", "as intercorrências
  diziam: …", "a ficha de atendimento dizia: …" (A33 da 26ª: o "Editar
  registro" grava a ficha e a evolução em dois passos, e as duas linhas
  repetiam a mesma evolução; `linhasDasVersoesNoPdf`). Prova:
  `e2e/prontuario-anotacoes-e-versoes.spec.ts` ("PR2c").
- **A ficha de atendimento (a do procedimento) vai legível** (D1 da 26ª, 2026-11-18): a ficha é
  gravada `{ formId, name, rows, answers }`, e o pacote lia `nome`/`respostas`
  — o atendimento saía sem resposta nenhuma. `fichaDoProcedimento` (no
  atendimento e em cada versão) é `{ ficha, respostas[{ pergunta, resposta,
  pontos? }] }`, lida por um lugar só (`lib/lgpd/prontuario-legivel.ts`,
  que aceita os dois formatos): o planejador de injetáveis vira o retrato em
  palavras ("Toxina testa: 3 pontos — Toxina 6 U (planejado)", com cada
  ponto em `pontos`), a foto vira "Foto anexada" (o caminho do arquivo tem
  ids) e nada sai "[object Object]". O PDF leva a ficha sob o atendimento,
  pergunta a pergunta, com os pontos. Prova:
  `e2e/lgpd-exportacao-pela-equipe.spec.ts`,
  `tests/lgpd-plano-no-pacote.test.ts`.
- **O cadastro do pacote leva o responsável legal e o documento estrangeiro**
  (sobra da F29, decisões 1 e 2 da 7ª simulação, 2026-11-05): a menor tem o
  "Responsável legal" na ficha (`clients.responsavel_*`), e o pacote não o
  levava. O JSON tem `cadastro.responsavelLegal` (`{ nome, cpf, parentesco,
  telefone }`, o CPF formatado; nulo na adulta) e `cadastro.documento`
  ("Passaporte 19FR54321", "RNE …"; nulo com CPF); o PDF, as linhas
  "Responsável legal" ("Marta Lima (Mãe) · CPF … · telefone") e "Documento"
  nos dados cadastrais (`responsavelNoPacote`, `documentoNoPacote`,
  `lib/lgpd/responsavel.ts`). É dado do cadastro: parte geral. Prova:
  `e2e/lgpd-responsavel-legal.spec.ts`, `tests/lgpd-responsavel-no-pacote.test.ts`.
- **O pedido diz o PRAZO** (A60 da 5ª simulação; `data-request-card.tsx`): em
  preparo, "costuma ficar pronto em poucos minutos"; com o prontuário à espera
  da liberação de <a rede> (o nome, CA1), "responde até DD/MM/AAAA (15 dias do
  pedido)" — com o ano, como a aba da rede (D12 da 29ª; LG-05) — o prazo da LGPD
  (art. 19, II). Prova: `e2e/lgpd-exportacao.spec.ts`. **A aba LGPD da rede
  diz o MESMO prazo** (A50 da 8ª simulação, 2026-11-06: a cliente via "até
  21/11" e a equipe não via nada): "Responder até 21/11/2026 (15 dias do
  pedido)" (`[data-prazo-de-resposta]`) no pedido com o prontuário a liberar ou
  ainda em preparo, e, decidido o prontuário, "Prontuário liberado em 06/11/2026
  · o pacote novo, com o prontuário, fica pronto em poucos minutos" (ou
  "negado em", `[data-liberado-em]`, de `medical_reviewed_at`) — ficava "Em
  preparo" sem data. A conta do prazo é UMA, `prazoDeResposta`
  (`lib/lgpd/prazo.ts`), no portal e na aba. Prova: `e2e/lgpd-atritos-da-8.spec.ts`.
  (A decisão 3 do Heitor sobre a 8ª: revogar o consentimento e pedir a exclusão
  pelo app ficam como estão — "mantem do jeito que tá".)
  **E o cartão diz a quem pedir** (A23 da 29ª; decisão do Claude, 25/11; LG-01,
  LG-03, princípio 7): uma linha no fim do "Meus dados pessoais" — "Para
  apagar os seus dados ou retirar o seu consentimento, fale com <a rede>."
  (`[data-lgpd-a-rede]`, `falaDaRede`). Só o texto: o pedido pelo app segue
  fora (a decisão 3 acima; a sugestão 45). Prova:
  `tests/portal-textos-da-rede-e-do-pre-pago.test.ts`.
- **Prontuário no pacote depende de liberação**: `include_medical` marca o que o
  titular pediu e `medical_status` (`not_requested | pending | approved |
  denied`) registra a decisão de quem tem `medical_records: MANAGE`, na aba
  LGPD de `/admin/settings`. Aprovar recoloca o pedido em `pending` e o pacote
  é regerado com a parte clínica. **Negar também refaz o pacote** (D2 da 33ª;
  decisão do Claude, 26/11, por LG-05 e LG-07): o pronto dizia "em análise —
  quando ela decidir, um pacote novo", e o negado ficava com ele; agora o
  pedido volta a `pending` e o pacote novo sai sem o prontuário, dizendo que
  não foi liberado (só o liberar registra o acesso ao prontuário), e a aba diz
  "o pacote novo, sem o prontuário, fica pronto em poucos minutos". Prova:
  `tests/lgpd-negar-refaz-o-pacote.test.ts`, `e2e/lgpd-atritos-da-8.spec.ts`
  ("D2"). Na aba, o pacote pronto com o prontuário
  ainda a liberar é "Parte geral entregue", não "Entregue" (A15 da 27ª,
  decisão do Claude pelo princípio 3; o app já dizia "Parte geral pronta" —
  `situacaoDoPedidoNaAba`, prova `tests/lgpd-situacao-do-pedido-na-aba.test.ts`).
  Sem o prontuário, o pacote diz POR QUÊ
  (`textoDoProntuarioForaDoPacote`): não pedido, pedido e em análise, ou não
  liberado — era sempre "não incluído", como se não tivesse pedido
  (simulação de 2026-10-20). O não pedido diz que ela não pediu e como pedir
  (um novo pedido no app, em Perfil, com "Incluir também meu prontuário"), e
  não "procure a unidade" (D18 da 31ª, decisão do Claude, 26/11, por LG-07).
  **E o pedido também** (A56 da 8ª): ao lado do
  `solicitacao.incluiProntuario`, `solicitacao.prontuario` diz "pedido —
  pendente de liberação pela equipe", "pedido — liberado e incluído neste
  pacote", "pedido — não liberado pela equipe" ou "não pedido"
  (`prontuarioNaSolicitacao`, `lib/lgpd/situacao-do-prontuario.ts`). Prova:
  `tests/lgpd-situacao-do-prontuario.test.ts`, `e2e/lgpd-exportacao.spec.ts`.
  **Liberar pede confirmação** (o prontuário vai para a cliente; a confirmação
  nasce ABAIXO do botão, nunca no lugar dele: trocado debaixo do cursor, o
  mesmo clique liberava), e a aba mostra os pedidos esperando: "LGPD (n)".
  A lista pede Clientes (Ver): sem o módulo, a aba diz o porquê (era a tela
  inteira em "sem acesso") — menos a quem tem o Prontuário em Gerenciar, que
  vê os pedidos com o prontuário a liberar, e só esses (D2 da 39ª,
  `pedidosDaAbaLgpd`). **O que é "o prontuário" se diz igual nos três
  lugares** (A35 da 26ª, princípio 3): a caixa do app, a confirmação do
  Liberar e o PDF dizem "a ficha de saúde respondida e o registro de cada
  atendimento (evolução, ficha de atendimento, dores, intercorrências,
  insumos e anotações)" (`CONTEUDO_DO_PRONTUARIO`). E cada pedido do app diz
  o que é (A34 da 26ª): "Pedido de 18/11/2026, com o prontuário" / "sem o
  prontuário" (`oQueOPedidoLeva`) — eram dois cartões empilhados sem dizer
  qual era qual.
- **O pacote é legível para o titular** (J-65, 2026-10-30): o JSON fala
  português — situações por extenso ("Concluído", "Receita", "Pago", "Pix",
  o gênero "Feminino" e não "F": `generoNoPacote`, D18 da 31ª),
  a unidade pelo nome, os valores em número — e não leva id nem nome de
  coluna: as listas são montadas campo a campo e `paraOTitular`
  (`lib/lgpd/export.ts`) é a rede de segurança (tira `id`/`…_id`/`…Id`,
  `snake_case` → camelCase, em qualquer nível). O id do pedido saiu.
  O "gerado em" do PDF diz o relógio fora do de Brasília ("gerado em
  01/12/2026 10:05 (horário de Porto Velho)", `geradoEmDoPacote`; Decisão D2
  da 54ª, decisão do Claude, 01/12, pela FU-04 e pela FU-05). Prova:
  `tests/lgpd-pacote-diz-o-relogio.test.ts`.
  `contaNoApp.primeiroAcesso` é `clients.app_account_created_at` — a hora da
  primeira entrada, e não a da criação: o PDF diz "primeiro acesso em" (A3 da
  31ª, decisão do Claude, 26/11, pelo princípio 3; era "criada em").
  `contaNoApp.ultimoAcesso` é `clients.last_app_login_at`, gravado na entrada
  do portal junto com `portal_ultima_entrada_em` (`registrarEntradaNoPortal`;
  as fichas de antes herdaram a última entrada, migration `20261029001203`).
  **Com o prontuário em análise, o pedido continua em andamento**: o cartão
  do perfil diz "Parte geral pronta" + "Prontuário em análise" (não
  "Pronto"), deixa baixar a parte geral e NÃO oferece "Solicitar meus dados";
  `requestDataExport` recusa o segundo pedido. Prova:
  `e2e/lgpd-portal-pacote-legivel.spec.ts`.
- **As fotos de cada atendimento contam a foto da TELA dele** (D16 da 6ª
  simulação, 2026-11-04): no prontuário liberado, o `fotos` de cada
  atendimento soma `record_photos` e a foto clínica anexada pelo cartão
  "Fotos do atendimento" (`client_documents` com o `appointment_id` dele,
  categoria `foto_clinica`, não apagada) — no JSON e no PDF. Dizia "fotos: 0"
  com a foto anexada. O arquivo continua listado em "Documentos anexados",
  com a categoria por extenso ("Foto clínica", não "(foto_clinica)"), como o
  canal e a situação do termo assinado (A33 da 26ª: J-65, sem nome de
  coluna nem código).
  Prova: `e2e/lgpd-exportacao.spec.ts`.
- **Os insumos de cada atendimento vêm do ESTOQUE** (D18 da 8ª simulação,
  2026-11-06): o pacote lia `medical_record_entries.products_used`, que
  nenhuma action nem função grava, e dizia `insumos: null` no atendimento que
  baixou 1 Gel condutor. O consumo mora no movimento `PROCEDURE_USAGE` com o
  `appointment_id` (a conclusão o grava): `insumosDosAtendimentos`
  (`lib/lgpd/insumos.ts`) leva, por atendimento do prontuário liberado, o
  produto, a quantidade na unidade de consumo (`unidadeDoInsumo`) e o lote da
  baixa — no JSON (`insumos`, lista vazia quando nada foi usado) e no PDF ("—
  insumos: Gel condutor 1 un"). A entrada sem atendimento segue com o
  `products_used` de antes. Prova: `e2e/lgpd-insumos-do-atendimento.spec.ts`.
- **A ficha de saúde no pacote** (2026-10-21): o
  HISTÓRICO (`fichasDeSaude`: quando foi mandada, ficha completa ou
  confirmação, a situação, quando e por onde foi respondida) vai na parte
  geral; as perguntas e respostas, pergunta a pergunta e com o rótulo da
  ficha do ENVIO, só no prontuário liberado (`prontuario.fichasDeSaude`).
  Prova: `e2e/lgpd-exportacao.spec.ts`.

**O importador de contatos (CSV)** (2026-10-13; **Configurações → Importações**,
nos dois portais — pedido do Heitor, saiu de Clientes e de Oportunidades;
`/importar-contatos` só redireciona para a aba; corpo em
`app/_shared/importar-contatos.tsx`, `lib/importacao/`): arquivo → colunas →
prévia → importação em segundo plano. ⚠️ A aba abre com `clients` OU `crm` em
Gerenciar (`alternativas` em `lib/configuracoes/abas.ts`, lidas por
`abaLiberada` na tela, na busca e no menu; a página de Configurações aceita
`MODULOS_DAS_ABAS`), mas importar é só da Admin da rede (abaixo): para os
outros, a aba diz "Esta configuração é só da Admin da rede.". O destino que se
oferece segue o módulo (clientes com `clients`, contatos com `crm`).
- **O arquivo escolhido antes de a tela hidratar vale** (A54 da 7ª simulação,
  2026-11-05: o "Continuar" ficava desligado — o `onChange` do React ainda não
  existia, e o arquivo ficava no campo sem chegar ao estado): ao montar, o
  importador lê o arquivo que já está no campo. Prova:
  `e2e/importacao-antes-da-hidratacao.spec.ts` (o JavaScript da página
  segurado até o arquivo estar escolhido).
- **A importação é de quem é da REDE** (H8 do levantamento das regras, o
  Heitor, 2026-11-11: "Importações é da rede, ela que vai importar os seus
  clientes ou o que for, e na importação poder escolher se aquilo pertence a
  uma unidade"): desde 18/11, só a Admin da rede importa (a configuração da
  rede toda é "só pela conta admin"; `recusaDaConfigDaRede`; a aba diz "Esta
  configuração é só da Admin da rede.", e o "Importar planilha" da lista de
  Clientes só aparece para ela). A C73 entrou na F70: quem não tinha “A rede
  inteira” importava para a unidade dela. `plataforma.md`, "A configuração da
  rede toda". **A unidade só se escolhe para os PACOTES de antes** (decisão do
  Claude, 2026-11-18, pelas H5/H16 — "A cliente é da clínica", a ficha é da
  REDE — e pelo princípio 7): a ficha não pertence a unidade nenhuma, e a
  unidade sobra só para o pacote trazido de fora, que precisa de uma. Sem a
  coluna do pacote, a importação não pergunta unidade nenhuma, e a ficha nova
  nasce sem (`clients.branch_id` nulo, como no cadastro pela rede). A fala
  da H8 ("poder escolher se aquilo pertence a uma unidade") é anterior à
  H16.
- **O destino é escolhido a cada importação**: *clientes* (a ficha, da rede;
  `clients: MANAGE`) ou *contatos do CRM* (só a
  pessoa: nome, telefone, e-mail, rede social, tags; `crm: MANAGE`). Oportunidade no funil é
  opcional (`crm: MANAGE` + recurso `oportunidades`; responsável que não é
  quem importa só com `podeTrocarResponsavel`) e não duplica: quem já tem uma
  aberta no mesmo funil não ganha outra — e a que já existe NÃO é completada
  (a planilha não mexe no card que alguém está trabalhando).
- **Os campos que se oferecem dependem da importação** (`camposDoDestino`,
  2026-10-13 — "quanto mais completa, melhor"): a oportunidade se decide no
  PASSO 1, antes das colunas, porque com ela entram os campos do CARD —
  origem (as origens DA REDE primeiro — `crm_origens`, A14 da 7ª —, depois
  os apelidos: "facebook" é Meta Ads; o desconhecido vira "Outro", não erro;
  `normalizarOrigem` com `refs.origens`), valor estimado ("R$ 1.500,00"),
  observações, procedimento de interesse, etapa (do funil escolhido), responsável
  (nome ou e-mail da equipe ativa) e UTM source/medium/campaign (as tags são da
  PESSOA — 18/11 —: a coluna "Tags da oportunidade" casa com a de Tags). Etapa e responsável da linha vencem os da tela; vazio, valem os
  da tela. ⚠️ A COLUNA de responsável distribui oportunidades: a action a recusa para
  quem não tem `podeTrocarResponsavel` (a tela nem a oferece). Com mais de um
  funil, o campo da tela se chama "Funil e etapa" (as etapas vêm agrupadas por
  funil; A40 da 23ª, `rotuloDaEtapaDaImportacao`).
- **O que a linha cita por nome** (unidade, etapa, responsável, procedimento) é
  resolvido sem acento nem caixa; não achado — ou ambíguo, como dois membros
  com o mesmo nome — recusa a linha com o motivo. A prévia usa as listas que a
  página manda; o servidor monta as suas (`referenciasDaRede`,
  `lib/importacao/referencias.ts`).
- **No cliente**: a situação (ativo/inativo) vale só para quem NASCE (quem já
  existe fica como a rede tem). A unidade é a dos **pacotes de antes**: com a
  coluna "Pacote de antes" escolhida, o passo das colunas pergunta "Unidade dos
  pacotes de antes" (com UMA unidade, só a diz — A2 da 10ª), oferece a coluna
  "Unidade (dos pacotes de antes)" por linha, e a escolhida vale para as linhas
  sem; sem o pacote, nada se pergunta (`camposDoDestino`, `importarContatos`).
  Quem importa é a Admin da rede, que alcança todas as unidades (desde a C73
  ninguém de unidade importa). Prova: `e2e/importacao-contatos.spec.ts`.
  A rede social não é da ficha: no destino clientes ela só vai para o card.
- **O arquivo é lido no navegador** (`csv.ts`: UTF-8 ou Windows-1252, `;` `,`
  ou tabulação, aspas RFC 4180; `campos.ts` sugere a coluna pelo cabeçalho);
  **o servidor valida cada linha de novo** com o MESMO `normalizar.ts` — a
  prévia não é confiável. Até 5 MB e 10 mil linhas.
- **O telefone se EXIBE formatado em toda tela, seja qual for o formato gravado** (A25, 2026-10-27):
  `maskPhone` (`@estetica-os/utils`) aceita só dígitos, máscara, "+55" e o 55 do WhatsApp, e devolve
  como veio o que não é número nacional. Tela nova que mostra telefone passa por ele; a ficha
  criada (cadastro, conversão da oportunidade) grava `(48) 99000-0011`, como a de balcão. Prova:
  `e2e/telefone-formatado.spec.ts`, `packages/utils/tests/format.test.ts`.
- **Telefone no formato do WhatsApp** (só dígitos, 55 + DDD + número): é o que
  `contacts.identifiers` guarda e o webhook manda. Sem DDD é erro (não se
  adivinha a cidade). ⚠️ Para ACHAR a pessoa, as duas formas do celular
  (`variantesDoTelefone`): o WhatsApp guarda muito número SEM o nono dígito, e
  a planilha o traz COM — procurar uma só dobrava a pessoa. A oportunidade vai
  com o telefone da pessoa ACHADA (o gatilho a liga pelo número exato).
- **Quem já existe só tem o VAZIO completado** e as tags juntadas — nunca se
  troca o que a rede tem; importar de novo é seguro. Cliente: pelo CPF; sem
  achar, a ficha SEM CPF do mesmo telefone (`cliente_por_telefone`,
  `p_sem_cpf`) — a regra do cadastro manual (telefone de ficha com CPF pode
  ser de outra pessoa). **Com mais de uma ficha sem CPF no telefone, vale a de
  MESMO NOME** (sem acento, caixa nem espaço a mais); sem ela, a mais antiga
  (D4 da 29ª, decisão do Claude, 25/11, pelo princípio 3: a linha da Filomena
  completava a ficha da Edna, com a da Filomena ali; `p_nome` em
  `cliente_por_telefone` e o nome da linha em `importacao_cruzamento`,
  migration `20261205500001`). A caixa "Completar a ficha de X" vem marcada
  só quando o nome casa (abaixo, 25/11).
  Prova: `tests/importacao-ficha-do-mesmo-nome-no-telefone.test.ts`,
  `e2e/importacao-previa-cruzamento.spec.ts` ("D4"). Contato: pelo telefone
  exato; sem telefone, pelo e-mail (sem caixa).
- **A prévia diz o que vai JUNTAR** (A15 da 5ª simulação: "10 linhas prontas",
  e a "Renata Quintas" sumiu na Luana Prado pelo telefone — só o resultado
  dizia "1 completado"): quem cada linha pronta encontra na rede, pela regra
  da importação (`cruzamentoDaImportacao` → `importacao_cruzamento`, só lê) —
  "completa a ficha de X (o mesmo CPF)", "junta com X (o mesmo telefone)", a
  linha que repete o telefone de outra, e quem entra sem telefone. **A ficha
  SEM CPF completada pelo TELEFONE se desmarca** (cli-07, revisão do Heitor de
  2026-11-02: a filha com o telefone da mãe completava a ficha rápida da mãe):
  desmarcada, a linha vira ficha nova (`importacoes.nao_completar`; o CPF
  continua juntando, é a mesma pessoa). **E vem desmarcada, a não ser que o
  nome case** (o Heitor, 25/11, escolheu "Vem desmarcada, a não ser que o nome
  case"; princípio 4): "Completar a ficha de Marlene" na linha da filha vem
  desmarcada ("vira uma ficha nova (com o mesmo telefone de Marlene)"); só vem
  marcada quando o nome da linha casa com o da ficha (`nomeDiferente`). A
  pessoa marca ou desmarca, e a escolha dela vale (`linhasQueNaoJuntam` monta
  o `naoCompletar`; `linhasDeOutroNomeQueJuntam`, as de outro nome que ela
  marcou, `importacoes.juntar`; os dois em `lib/importacao/o-que-entra.ts`).
  **O servidor confere sozinho** (`gravarCliente`): a ficha achada pelo
  TELEFONE cujo nome não casa só recebe a linha que está em `juntar`; sem a
  marca, a linha vira a ficha dela — também quando a prévia não conseguiu
  cruzar a planilha ou a pessoa importou antes de o cruzamento chegar
  (migration `20261208400001`). Prova: `e2e/importacao-previa-cruzamento.spec.ts`,
  `tests/importacao-mesmo-telefone-outro-nome-desmarcada.test.ts`,
  `tests/importacao-servidor-mesmo-telefone-outro-nome.test.ts`.
  **A prévia espera o cruzamento** (D2 da 62ª; decisão do Claude, 02/12, pela
  IM-12 e pelo princípio 3: a planilha já importada dizia "ficha nova" nas
  linhas que já existiam). Até ele chegar, nenhuma linha tem destino e o botão
  diz "Conferindo o cadastro…", desligado; o erro aparece com "Tentar de novo".
  "Importar outro arquivo" esquece o cruzamento de antes. O servidor cruza em
  lotes de 500 linhas (o PostgREST corta em 1.000), e `importacao_cruzamento`
  lê as fichas sem CPF uma vez e só chama `telefone_casa` nas que têm os 8
  dígitos finais da linha (era ~5 s para 12 linhas numa rede de 1.062 fichas;
  migration `20270111200001`). O mesmo filtro vale em `cliente_por_telefone`
  (a gravação, a cada linha), `fichas_do_telefone`, nas buscas e no inbox
  (`20270111200002`). O acompanhamento da importação que não consegue ler
  tenta de novo a cada 2 s e, na terceira falha seguida, diz "Não consegui
  acompanhar a importação." (`acompanhamentoFalhou`). Prova:
  `tests/importacao-previa-espera-o-cruzamento.test.ts`,
  `tests/telefone-casa-com-o-filtro-dos-digitos-finais.test.ts`,
  `tests/importacao-acompanhamento-diz-quando-falha.test.ts`,
  `e2e/importacao-previa-cruzamento.spec.ts` ("62ª").
  **O botão conta o que entra** (A14 da 17ª; princípio 3): "Importar 10
  linhas: 9 contatos novos, 1 linha junta com outra" — e "N completam quem já
  existe" (`textoDoBotaoDeImportar`, `lib/importacao/o-que-entra.ts`). Todas
  novas, só "Importar N linhas". Prova: `tests/atritos-da-17-cadastros.test.ts`.
  **A prévia diz "sem mudança", como o placar** (R82, o Heitor, 03/12: "A
  prévia diz \"sem mudança\", como o placar (a proposta)"): na importação de
  clientes, a linha que vai para uma ficha que já existe e não muda nada nela
  diz "sem mudança na ficha de Ana (o mesmo CPF)", e o botão conta como o
  placar: "Importar 31 linhas: 28 fichas novas, 1 completa quem já existe, 2
  sem mudança". O "sem mudança" é a MESMA conta da importação, numa função
  só (`mudancaNaFicha` / `mudaAFicha`, `lib/importacao/mudanca-na-ficha.ts`):
  o vazio da ficha, as tags novas, o "Indicado por" que liga (com uma ficha
  só, `indicacaoLiga`) e o pacote de antes que ela ainda não tem. A importação
  grava linha a linha, e a prévia faz a conta do mesmo jeito
  (`contaDaPrevia`): o que a linha de cima grava (o vazio, as tags, a
  indicação, o pacote) vale para a linha seguinte da mesma ficha, também na
  ficha que nasce na planilha e recebe outra linha ("sem mudança na ficha da
  linha 2 · Ana (o mesmo telefone)", que o botão conta como "sem mudança"),
  e a ficha nova de uma linha de cima conta no "Indicado por" de uma linha
  seguinte. O destino também: pelo telefone a gravação só acha a ficha sem CPF
  (`cliente_por_telefone`, acima), e a linha de cima que dá o CPF à ficha a
  tira do alcance das seguintes. A seguinte sem CPF do mesmo telefone vai à
  ficha sem CPF desse telefone que uma linha de cima criou (a de mesmo nome;
  sem ela, a mais antiga; o nome que não casa só com a marca de juntar) ou
  vira ficha nova: "ficha nova (a ficha de Ana ganha o CPF da linha 3)", e o
  botão conta igual. A ficha sem CPF desse telefone pode ser também outra da
  REDE (o limite anotado na 66ª, corrigido na 67ª; decisão do Claude, 03/12):
  a gravação acha qualquer uma pelo telefone, a da rede antes das que a
  planilha cria (é mais antiga). Nas linhas cruzadas pelo telefone que dividem
  a ficha ou o telefone com outra linha (`linhasQuePedemAsFichasDoTelefone`),
  o servidor devolve as fichas sem CPF da rede no telefone, só o id e o nome
  (`outrasFichasDoTelefone`, pela `fichas_do_telefone`), com os fatos de
  sempre; a linha diz "completa a ficha de Rosilda (o mesmo telefone; a ficha
  de Gilvanete ganha o CPF da linha 2)". **A caixa de juntar sai da mesma
  conta** (D1 e A1 da 67ª; DC4, decisão do Claude, 03/12; IM-13, IM-15):
  `oQueAMarcaFaz` faz a conta em série com a linha marcada. Se marcada ela
  vira ficha nova do mesmo jeito, a caixa não aparece e a linha diz o destino;
  se marcada ela vai a outra ficha, a caixa diz qual ("Juntar Bia com Ana",
  "Completar a ficha de Rosilda"). O que a caixa faz fica à vista, não só no
  aria-label. O "Vai completar N fichas que já existem" é o número do botão
  (só as linhas que completam). O servidor só dá os fatos do banco, em lote e sem os valores
  (`fatosDaPrevia`: o que cada ficha tem preenchido, as tags, a indicação, a
  idade, os pacotes de fora e as fichas com cada nome de quem indicou); as
  escolhas da prévia decidem quem junta com quem. A leitura com os dados tem as travas de `importarContatos`:
  só a Admin da rede, a unidade da tela e a de cada linha da rede e ao
  alcance, e o pacote de antes só com o Financeiro em Gerenciar; cada uma
  recusa com o motivo. Trocar a unidade refaz o cruzamento sem desfazer o que
  a pessoa marcou na prévia. Só o texto muda: o que se grava é o mesmo. Prova:
  `tests/importacao-previa-sem-mudanca-r82.test.ts`,
  `tests/importacao-previa-sem-mudanca-revisao-r82.test.ts`,
  `tests/importacao-previa-em-serie-r82.test.ts`,
  `tests/importacao-caixa-pela-conta-da-67.test.ts`,
  `tests/importacao-previa-cpf-em-serie-r82.test.ts`,
  `e2e/importacao-previa-cruzamento.spec.ts` ("62ª"),
  `e2e/importacao-contatos.spec.ts` ("a prévia diz o destino de CADA linha").
  **Nos contatos do CRM, igual** (R84, o Heitor, 03/12: "Igual à ficha:
  \"sem mudança\" na prévia dos contatos (a proposta)"): a linha que cai num
  contato que já existe e não muda nada diz "sem mudança em Ana (o mesmo
  telefone)" no lugar de "junta com Ana", e o botão conta como o placar
  ("Importar 3 linhas: 1 contato novo, 1 completa quem já existe, 1 sem
  mudança"). A conta é a da gravação, numa função só (`mudancaNoContato`): o
  vazio do contato (o nome que é só o número conta como vazio) e as tags
  novas. A prévia confere linha a linha na ordem da planilha, e o que uma
  linha completa vale para a seguinte do mesmo contato (`contatosSemMudanca`,
  os contatos lidos num pedido por lote). A leitura tem as travas da
  gravação: o CRM em Gerenciar e só a Admin da rede. A junção de duas linhas
  da planilha segue "junta com a linha N". Só o texto muda. Prova:
  `tests/importacao-previa-contatos-sem-mudanca-r84.test.ts`,
  `e2e/importacao-previa-cruzamento.spec.ts` ("A15").
  **Os números com o milhar** (A1 e D13 da 40ª; decisão do Claude, 27/11,
  como o resto do sistema): "Importar 1.235 linhas", "1.235 novos · 0
  completados · 15 recusadas", "1.250 de 1.250 linhas". Prova:
  `tests/importacao-numeros-com-milhar.test.ts`.
- **O contato entra com o telefone OU o e-mail** (D-10, decisão do Heitor,
  frente de cadastro de 2026-10-29): a linha só com e-mail vira pessoa sem
  telefone (`identifiers` vazio), e a oportunidade dela vai para ESSA pessoa
  (`criarOportunidadeCore(…, { contatoId })` — sem telefone, o gatilho criaria
  outra). Sem os dois, a linha é recusada; a tela pede a coluna de um dos dois
  (`colunasQueFaltam`). A FICHA (clientes) continua exigindo o telefone
  (`clients.phone` é NOT NULL).
- **No contato, o telefone repetido JUNTA** (D-10): não é "Repetida na
  planilha" — a segunda linha completa o vazio da pessoa que a primeira
  criou e junta as tags (as da coluna de tags da planilha). A ORIGEM da
  linha NÃO vira tag (T3 do Bloco Tags, 2026-11-14): com oportunidade, ela é
  a origem da oportunidade; sem oportunidade, não há coluna de origem. Na
  ficha (clientes) a repetida continua recusada (mesmo CPF, ou sem CPF o
  mesmo telefone COM O MESMO NOME). Prova: `e2e/importacao-contatos.spec.ts` ("só com e-mail").
  **A coluna da origem** (A16 da 7ª simulação, 2026-11-05, revista no Bloco
  Tags): a "Origem (vira tag da pessoa)" sem oportunidade saiu com o T3 — o
  contato sem oportunidade não tem coluna de origem ("Não importar"). Com
  oportunidade, a prévia diz "A origem de cada linha é a origem da
  oportunidade:" (`OrigensDaPlanilha`), e o texto do telefone repetido diz
  "as tags se juntam, e o nome e o e-mail que ficam são os da primeira
  linha". **E o e-mail que se perde** (A17): "— o e-mail desta linha (joana@…)
  não entra: fica o da linha 2 (marta@…)"; com quem já existe, "o e-mail
  desta linha só entra se X ainda não tiver um". A regra D-10/A14 não mudou.
  A prévia (passo 3) diz as colunas da planilha que ficaram em "Não
  importar": "A coluna “origem” não será importada." (A19 da 20ª,
  `colunasQueNaoEntram`). Sem oportunidade, e a quem pode criá-la, a coluna
  que o card levaria diz como: "Importando com oportunidade (passo 1), ela
  vira a origem da oportunidade." (A20 da 21ª, `colunasQueAOportunidadeLeva`).
  Prova: `e2e/crm-atritos-da-7.spec.ts` ("A16/A17"), `tests/importacao.test.ts`.
- **O mesmo telefone com OUTRO nome na planilha** (A14 da 6ª simulação,
  2026-11-04; princípios 1 e 3: a Karina sumia na Bianca, calada): não é a
  repetida. **Na ficha**, a prévia mostra "Linha 3 · Karina tem o mesmo
  telefone da linha 2 · Bianca" com a caixa "Juntar Karina com Bianca",
  DESMARCADA (o Heitor, 25/11: "Vem desmarcada, a não ser que o nome case" —
  aqui o nome nunca casa, que o mesmo nome é a repetida): a Karina vira a
  ficha dela, com o mesmo telefone; marcada (`importacoes.juntar`, a mesma
  conferência do servidor do cli-07), completa só o vazio da ficha da Bianca,
  como a ficha que já existe. O nome compara sem caixa, acento e espaço (`nomeDiferente`); o
  mesmo nome segue "Repetida na planilha". **No contato** não há escolha: um telefone é
  uma pessoa só (a conversa do WhatsApp é uma, e dois contatos com o mesmo
  identificador é o defeito do §9.2.1), e a prévia diz "… junta com a linha 2
  · Bianca (o mesmo telefone) — o nome que fica é Bianca", também na pessoa
  que já existe, e manda importar como clientes quem são duas pessoas.
  `marcarRepetidas` (a prévia) e `processarImportacao` (o servidor) dividem a
  regra. Prova: `e2e/importacao-previa-cruzamento.spec.ts` ("A14"),
  `tests/importacao.test.ts`. **O mesmo telefone com OUTRO CPF** (D5 da 59ª;
  decisão do Claude, 02/12, pela IM-12 e pela CL-07): são duas pessoas, sem a
  caixa de juntar; a prévia diz "Linha 6 · Dirce tem o mesmo telefone da linha
  5 · Carmelita: cada uma vira a sua ficha" (`mesmoTelefoneComCpf`,
  `[data-mesmo-telefone-com-cpf]`) e o destino "ficha nova (o mesmo telefone
  da linha 5 · Carmelita)". Prova:
  `tests/importacao-mesmo-telefone-com-cpf-na-previa.test.ts`,
  `e2e/importacao-previa-cruzamento.spec.ts` ("D5"). **A linha com CPF depois
  da linha SEM CPF, o mesmo telefone e o mesmo nome** (achado da 59ª; decisão
  do Claude, 02/12, pela IM-12, "pela mesma conta do botão", e pelo princípio
  3): o servidor não acha o CPF, acha pelo telefone a ficha sem CPF que a
  linha anterior criou e, com o nome casando, a completa (`gravarCliente`). A
  prévia diz "completa a ficha da linha 5 · Ana (o mesmo telefone)"
  (`completaAFichaDaLinha`), e o botão a conta em "linha junta com outra"
  (antes, diziam "ficha nova" nas duas e contavam 2). Prova:
  `tests/importacao-linha-com-cpf-completa-a-da-linha-sem-cpf.test.ts`,
  `e2e/importacao-previa-cruzamento.spec.ts` ("59ª").
- **Cliente novo**: só as tags da planilha (a tag de unidade saiu no Bloco
  Tags, 2026-11-14) e conta de
  fidelidade (`fidelidade_conta`); **SEM acesso ao portal** (cria-se na ficha).
  A importação de clientes não cria contato do CRM: a ficha se liga à pessoa
  quando a conversa começar, como no cadastro manual.
- ⚠️ **Nenhum evento de domínio** (`criarOportunidadeCore(…, { semEventos })`,
  e cliente/contato gravados direto): uma planilha não pode virar mil
  automações de boas-vindas.
- **Só o impossível recusa a linha; o campo opcional ilegível vira AVISO**
  (D2 da 8ª simulação, 2026-11-06; decidido pelo princípio 2 — "só se recusa
  o impossível; no máximo avisar"). A Isabela (CPF 123.456.789-00) sumia
  inteira, com nome, telefone e nascimento bons. Agora a linha entra SEM o
  campo ruim e diz por quê: "CPF inválido ("123.456.789-00"): importada sem o
  CPF." — o CPF, o e-mail, o nascimento, o gênero, o CEP, a UF, a situação
  ("importada como ativa"), a unidade ("o pacote de antes vai para a unidade
  escolhida na tela"), as datas e o responsável legal; no card, o valor, a etapa, o
  responsável e o procedimento ("a oportunidade entra sem ele"/"na etapa
  escolhida na tela"); no contato, o telefone ruim com um e-mail bom ("importada
  só com o e-mail"). Recusa só: sem nome (na ficha), a ficha sem telefone que
  preste (`clients.phone` é NOT NULL), o contato sem telefone nem e-mail
  válido, e a repetida na planilha. `validarLinha` devolve `erros` (recusam)
  e `avisos` (entram); a prévia e o resultado mostram as duas listas
  ("Linha 5 · Isabela: …", `[data-linhas-recusadas]`,
  `[data-importadas-com-aviso]`), e o servidor as guarda (`importacoes.erros`
  e `.avisos`, com o nome da linha; `com_aviso`). Prova:
  `e2e/importacao-migracao.spec.ts`, `tests/importacao-migracao.test.ts`.
- **O relatório e o histórico** (A6 da 8ª simulação: a aba voltava ao passo 1
  sem histórico, e quem importava só descobria a recusada pela ausência). O CSV
  (`/api/importacoes/[id]/erros`, "Baixar o relatório") traz "Linha; Nome;
  Situação; Motivo" — as recusadas e as importadas com aviso. A aba mostra
  "Importações anteriores" (`importacoesAnteriores`,
  `lib/importacao/historico.ts`; `[data-importacao-anterior]`): só à Admin da
  rede (revisão de 24/11: as Importações são configuração da rede toda — a
  tela inteira, o histórico e o relatório), com o placar e o
  relatório enquanto ele vale (7 dias). **O placar soma as linhas** (A5 da
  23ª; princípio 3: "8 novos · 0 completados · 1 sem mudança · 1 com aviso ·
  1 recusada" eram 11 de 10): "com aviso" é parte das linhas
  (`placarDaImportacao`, `lib/importacao/o-que-entra.ts`). **A linha sem
  mudança não entrou** (o Heitor, 01/12 (R72): "A linha sem mudança fica fora
  das que entraram (a proposta)"; era "das 9 que entraram"): entraram só as
  novas e as completadas — "8 novos · 0 completados · 1 sem mudança · 1
  recusada · das 8 que entraram, 1 com aviso". O aviso da linha sem mudança
  vai junto dela, "3 sem mudança (2 com aviso)" (decisão do Claude, 01/12,
  pela R72): a importação guarda, das `com_aviso`, as das linhas sem mudança
  (`importacoes.sem_mudanca_com_aviso`, migration `20270104000001`; as de
  antes ficam com 0). Com alguma delas na lista do resultado, o título é "N
  linhas com aviso" (cada linha diz "Já estava em X" ou "Entrou em X"). Sem
  nada novo nem completado (o mesmo arquivo de novo), nada entrou: "0 novos ·
  0 completados · 11 sem mudança · 0 recusadas · 4 com aviso", e a lista é "4
  linhas com aviso" (`rotuloDasLinhasComAviso`; A9 da 55ª, decisão do Claude,
  01/12). Prova: `tests/importacao-placar-misto-sem-mudanca.test.ts`.
- **O fim diz onde estão os importados** (A19 da 21ª simulação: os contatos
  sem oportunidade não aparecem em Clientes, Oportunidades nem Inbox, e
  pareciam não ter entrado; `ondeEstaoOsImportados`): as fichas em Clientes,
  os com oportunidade no quadro (o funil da importação), e os sem oportunidade
  na busca, em "Contatos do CRM", com o botão "Abrir a busca"
  (`lib/busca/abrir.ts`, o evento que a busca da topbar escuta) — a quem não
  cria oportunidade (a busca não os mostra), "aparecem no Inbox quando a
  conversa começar". **A lista de Clientes tem o atalho "Importar planilha"**
  (A21 da 21ª), para quem importa clientes: Clientes em Gerenciar e a Admin da
  rede (`mexeNaConfigDaRede`, desde 18/11). Prova: `tests/importacao-atritos-da-21.test.ts`.
- **A linha que juntou com quem já existe diz em quem entrou e o que ficou
  de fora** (A30 da 22ª simulação; princípio 3: o resultado dizia só "1 sem
  mudança"). Com o nome ou o e-mail diferentes dos de quem já existe (só o
  vazio se completa — D-10), a linha entra com aviso: "Entrou em Helena
  Prado (o mesmo telefone). Ficaram de fora: o nome “Júlia Menezes” e o
  e-mail julia@… — Helena Prado já tem." (`avisoDaLinhaJuntada`,
  `lib/importacao/o-que-entra.ts`; no contato e na ficha). Nada de fora,
  nada a dizer. A linha que não mudou nada (importar de novo) diz "Já estava
  em Helena Prado (o mesmo CPF). …" (A9 da 55ª; IM-10; decisão do Claude,
  01/12). Prova: `tests/atritos-da-22-montar-crm-app.test.ts`,
  `tests/importacao-importar-de-novo-diz-o-que-aconteceu.test.ts`.
- **A migração: as colunas "Cliente desde", "Última visita", "Pacote de antes"
  e o responsável legal** (decisão 1 (c) do Heitor sobre a 8ª simulação,
  2026-11-06: "concordo"; A5, A7, A8; migration `20261106003502`):
  - **"Cliente desde"** (`clients.cliente_desde`, data; aceita "03/2021" e
    "2019"): a ficha de antes do mês NÃO conta como cliente nova dele — os
    novos clientes contam por `coalesce(cliente_desde, created_at)` (e a
    visita de antes, abaixo; `indicadores.md`), e o selo "Novo" da lista também — que diz, na dica
    ao lado do contador e no `title` do selo, que é calculado e não é tag (A12
    da 24ª). **E a tela diz o
    dela** (D6 da 10ª simulação, 2026-11-10; princípio 3): a ficha e o
    atendimento diziam "Cliente desde nov 2026" (o cadastro no sistema) para
    quem a planilha diz desde 2021. "Cliente desde" na ficha, no cabeçalho do
    atendimento e no pacote LGPD é o `cliente_desde`, senão o cadastro — UMA
    regra, `lib/clientes/cliente-desde.ts` (o dia gravado lido como dia: o
    01/03 não vira fevereiro); o pacote LGPD diz também o "Cadastro no
    sistema" quando os dois existem. Prova: `e2e/ficha-atritos-da-10.spec.ts`,
    `e2e/atendimento-atritos-da-10.spec.ts` ("D6"), `tests/cliente-desde.test.ts`.
  - **"Última visita"** (`clients.ultima_visita_antes`, data): a última
    visita no sistema de ANTES. **Não vira atendimento** (nada se inventa: sem
    agendamento, prontuário, receita nem comissão); entra onde a tela pergunta
    "quando ela veio por último" — o "Reativar clientes" (sumida = sem visita,
    nem a de antes, nos 90 dias; a "última visita" é a mais recente das duas,
    com "antes_do_sistema"), o público "sem retorno" das campanhas e a "Última
    visita" da lista de Clientes (decidido pelo princípio 3: o que a tela
    mostra é o que vale na conta). **A ficha só com a "Última visita" (sem
    "Cliente desde") é cliente de antes** nas duas listas (D7 da 25ª, decisão
    do Claude pelo princípio 3): o "é cliente antes do corte" é o mais antigo
    entre o "cliente desde" (ou o cadastro) e a visita de antes — migration
    `20261125000001`; prova: `e2e/importacao-migracao.spec.ts` ("D7").
    **E no selo "Novo" da lista de Clientes** (D2 da 29ª): os dois layouts
    usam a mesma régua, `ehNovaNaLista` (`lib/clientes/selo-novo.ts`). **E nos
    "Novos clientes"** (o Heitor, 28/11, à R48: "Cliente de antes: o painel
    também não a conta como nova (a lista já faz assim)"): o painel, a coluna
    por unidade, o gráfico, os Relatórios e o Copilot usam a mesma régua
    (migration `20261223100001`; `indicadores.md`). A
    importação concluída expira `clients:` e `appointments:` (a "Última
    visita" da lista mora no cache das últimas visitas — D3 da 29ª), e
    `ultimas_visitas` não recorta a visita de antes por `clients.branch_id`
    (migration `20261205300001`). Prova: `tests/selo-novo-da-lista-de-clientes.test.ts`,
    `tests/importacao-ultimas-visitas-na-hora.test.ts`.
    **A prévia avisa quando falta a coluna "Cliente desde"** (A22 da 25ª,
    princípio 3): "Sem uma coluna em “Cliente desde”, as fichas novas contam
    como clientes novas a partir de hoje (em “Novos clientes” e no selo
    “Novo”)." (`avisoSemClienteDesde`, `[data-sem-cliente-desde]`). Prova:
    `tests/atritos-da-25-ficha-estoque-app.test.ts`,
    `tests/importacao-aviso-sem-cliente-desde.test.ts` (a coluna em "Não
    importar" avisa; mapeada, não). **Só com ficha nova** (A8 da 63ª, IM-12 e
    princípio 3; decisão do Claude, 02/12: a mesma planilha de novo avisava
    sem nenhuma): o aviso espera o cruzamento e sai só quando a importação
    cria alguma ficha, pela mesma conta do botão (`quantasNovas`). Prova:
    `tests/importacao-aviso-sem-cliente-desde-so-com-ficha-nova.test.ts`.
  - **"Pacote de antes (procedimento; total; usadas)"** — e, opcionais, o valor
    de referência e a validade ("Limpeza de pele; 10; 7; 1500; 31/12/2027";
    mais de um com "|"; `lerPacotesDaPlanilha`): cria o pacote trazido de
    fora (`vendas-financeiro.md` §9.3.1) na unidade da linha (ou na escolhida
    no passo das colunas — a unidade dos pacotes, acima), pela mesma porta
    da ficha (`trazerPacoteCore`). Só se oferece a quem traz pacote de fora (o
    Financeiro em Gerenciar; a action recusa a coluna aos outros). Importar de
    novo não o traz duas vezes (o mesmo procedimento, total e usadas). O que
    não se entende fica de fora com o motivo (D2). As sessões seguem a regra
    da ficha (o Heitor, 25/11: "Se não for impossível, ainda que improvável,
    pode ser feito."; era até 200): só fica de fora o acima de 32.767, o
    limite do registro ("Pacote de antes acima do limite…"; decisão do Claude,
    25/11; `lib/pacotes/tamanho-e-valor.ts`). **O Histórico do app diz o
    que veio de antes** (A42 da 10ª simulação, 2026-11-10: as 5 sessões da
    Ana Clara apareciam só no cartão da home): "Antes do sistema — 5 sessões
    de Limpeza de pele, do pacote que você trouxe · Última visita antes do
    sistema: 12/09/2026" (`[data-de-antes-do-sistema]`, a última visita é a
    `ultima_visita_antes`). Não vira atendimento: sem data, profissional nem
    avaliação. Prova: `e2e/portal-cliente-historico-da-10.spec.ts`.
  - **O responsável legal** (A5: nome, CPF, parentesco, telefone): só na
    MENOR (pelo nascimento que a ficha fica tendo — a regra de
    `colunasDoResponsavel`); na adulta, "Responsável legal não gravado" —
    na prévia e no resultado, pela mesma `avisoDoResponsavelNaoGravado`
    (`lib/importacao/normalizar.ts`; D6 da 43ª, IM-09: nascia só no
    processamento). A menor que fica sem responsável é avisada na prévia e no resultado ("Menor
    de idade (15 anos), sem responsável legal no cadastro…") — avisar, não
    barrar.
  - Quem já existe só tem o VAZIO completado, como sempre (inclusive as datas
    e o responsável).
  Prova: `e2e/importacao-migracao.spec.ts`.
- **A prévia mostra uma amostra, e o pacote se explica antes** (A7 da 10ª
  simulação, 2026-11-10; princípios 3 e 4: dizia só "20 linhas prontas", e o
  pacote sem valor só se via depois, na ficha). O passo das colunas, com a
  coluna do pacote escolhida, diz o formato ("procedimento; total; usadas" e,
  se tiver, o valor e a validade — `[data-formato-do-pacote]`); a prévia mostra
  como entra CADA linha pronta (nome, telefone, e-mail, os pacotes e o DESTINO
  dela: "ficha nova", "completa a ficha de X (o mesmo CPF)", "junta com a
  linha N", "contato novo, sem telefone" — `[data-amostra-da-importacao]`,
  `[data-destino-da-linha]`; A13 da 33ª, IM-12: eram só as três primeiras, sem
  o destino). O destino sai da mesma conta do botão (`destinoDeCadaLinha`,
  `lib/importacao/o-que-entra.ts`); a lista abre com 10 e cresce de 50 em 50
  ("Mostrar mais", `[data-mostrar-mais-linhas]`: sem barra de rolagem na área
  de conteúdo, `design.md`). Prova: `tests/importacao-previa-de-cada-linha.test.ts`. E avisa "N pacotes de antes sem valor de
  referência: … não geram comissão de execução (R$ 0) nem entram na receita"
  (`[data-pacotes-sem-valor]`, `pacotesDaLinha`). **Com UMA unidade, a
  unidade dos pacotes não se pergunta** (A2 da 10ª, `design.md`). Prova:
  `e2e/configuracoes-atritos-da-10.spec.ts` ("A7").
  **O formato diz as cinco partes, e a amostra diz o que leu** (A22 da 29ª,
  IM-22): "procedimento; total; usadas; valor de referência; validade"
  (`FORMATO_DO_PACOTE_DE_ANTES`), e cada pacote da amostra sai com as sessões, o
  valor e a validade — ou "sem valor de referência", "sem validade", "vencido em
  …" (`pacoteDeAntesLegivel`, `lib/importacao/pacote-legivel.ts`;
  `[data-pacotes-da-amostra]`). Prova: `tests/importacao-pacote-de-antes-com-o-formato.test.ts`.
- Roda em `after()` (`lib/importacao/processar.ts`), no padrão do histórico do
  WhatsApp: `importacoes` reivindicada com uma `execucao` nova, e TODO sinal de
  vida e a gravação final filtram por ela — a passagem que perdeu a vez para de
  gravar. Sinal a cada 100 linhas, ANTES de tirar o pedaço de
  `importacao_linhas` (cair no meio regrava o pedaço, o que é seguro; o
  contrário perderia as contagens). O sinal que o banco recusa (o tempo limite
  de um engasgo) é tentado mais duas vezes, com 2 s e 5 s de pausa, antes de a
  importação virar "Falhou" (F26, 2026-11-05: na 3ª completa UMA gravação do
  andamento derrubou a importação inteira, com as linhas já gravadas). Prova:
  `tests/importacao-andamento.test.ts`. Interrompida, "Tentar de novo" continua de
  onde parou; upload que falha no meio apaga a importação inteira (retomar uma
  truncada importaria meio arquivo em silêncio).
- **Ler, retomar e baixar os erros** são só da Admin da rede (revisão de
  24/11; `mexeNaConfigDaRede` em `importacaoAoAlcance`, no histórico e no
  `/api/importacoes/[id]/erros`; prova `tests/importacao-historico-so-da-admin.test.ts`)
  e conferem o módulo do DESTINO, sem recorte por unidade — nem nos clientes: a
  ficha é da REDE (o Heitor: "o cliente não é da unidade, o cliente é da
  rede" — H16), e importar é configuração da rede toda, só da Admin da rede
  (o Heitor, 2026-11-18). Até 18/11 a importação de clientes sumia para quem
  não tinha a unidade escolhida no envio (auditoria das regras). Prova:
  `tests/importacao-sem-alcance-de-unidade.test.ts`. O relatório guarda o valor
  errado (dado pessoal): expira em 7 dias, também na falha, conferido na leitura
  e varrido pelo cron `importacoes` (hora em hora). O "Linha N" é o da
  planilha (`lerCsv` devolve `numeros`: linha em branco e célula de várias
  linhas contam). A etapa da oportunidade é de funil ATIVO.
- Prova: `e2e/importacao-contatos.spec.ts`, `tests/importacao.test.ts`.

### 9.2.1 Contato, conversa, oportunidade e cliente — quem é quem

**Os nomes na tela: "Contato" e "Oportunidade"** (CR1 do bloco CRM, a revisão
do Heitor de 2026-11-13: "leads e oportunidades sao entidades diferentes, pq
lead é a pessoa"; a escolha: "contato e oportunidade"). A PESSOA é o
**contato**; o CARD no funil é a **oportunidade**. "Lead" não aparece em texto
nenhum que se lê — tela, aviso, erro devolvido pela action, o "Não consegui
___" do `ler`/`gravar`, rótulo de evento, relatório, importação, a resposta e
a descrição das ferramentas do Copilot (o prompt manda usar só os dois nomes).
O nome no código e no banco FICA (`leads`, `lead_events`, `leadId`,
`?lead=`). A trava é `tests/oportunidade-no-texto.test.ts` (lê o texto pela
árvore do TypeScript, como a do PR3); os sinônimos de cabeçalho da importação
("nome do lead") ficam, porque são como a planilha de outro sistema vem.
- No quadro: "Nova oportunidade", "Editar oportunidade", "Criar oportunidade",
  "Ações da oportunidade", "N oportunidades no funil".
- **"Cadastrar como cliente" em todo lugar** (CR2; o botão, revisão de 24/11,
  Q13: era "Cadastrar cliente"): o card do quadro e o painel do inbox dizem
  "Cadastrar como cliente" e abrem a janela "Cadastrar como cliente", cujo
  envio é "Cadastrar cliente" (era "Converter" / "Converter em cliente") — no quadro da unidade E no da
  rede, para quem tem Clientes em Gerenciar (varredura de 18/11, CRM-04: o da
  rede escondia o botão para "escolher a unidade de cadastro", que saiu com a
  H5; a ficha nasce da rede).
- A pergunta do cadastro pelo telefone diz "É a mesma pessoa do contato X?"
  nos dois casos (com oportunidade ou só com a conversa).
Prova na tela: `e2e/crm-contato-e-oportunidade.spec.ts`.

São quatro entidades e é fácil confundi-las. A regra é:

| | O que é | Cardinalidade |
|---|---|---|
| **`contacts`** | a **PESSOA** | uma por rede |
| **`conversations`** | a **THREAD** — um canal, uma caixa | várias por pessoa |
| **`leads`** | a **OPORTUNIDADE** no funil | várias por pessoa |
| **`clients`** | a **FICHA** na rede (CPF, prontuário, financeiro) | no máximo uma por pessoa |

**O contato sabe a ficha dele** (`contacts.client_id`, 18/11, com a tag da
pessoa): posto pelo banco quando a oportunidade ou a conversa ganha a ficha,
nunca religado. Não é único — a mesma pessoa pode ter dois contatos (Instagram
e WhatsApp sem identificador em comum), os dois da mesma ficha. E não existe a
volta (`clients.contato_id`): duas chaves entre as duas tabelas deixariam o
embed do PostgREST ambíguo (PGRST201).

**A conversa que chega pelo telefone de UMA ficha liga sozinha a ela** (o
Heitor, 18/11, noite — a pergunta: "Quando chega uma conversa no WhatsApp pelo
telefone de uma ficha que já existe, ela deve se ligar sozinha a essa ficha? …
só quando o telefone bate com UMA ficha; com mais de uma (mãe e filha no mesmo
número) não liga e deixa para a equipe"; a resposta: "sim, liga sozinha quando
bater com uma ficha só"). No banco, para todo caminho que cria conversa
(`trg_conversa_liga_a_ficha` → `private.ligar_conversa_a_ficha`): o contato sem
ficha cujo telefone casa com EXATAMENTE UMA ficha ATIVA da rede ganha a ficha
(e a conversa sem ficha, também), e as tags se juntam. A régua do telefone é a
da importação (D11: o nacional de 10 ou 11 dígitos sem o 55, ou o de fora com
"+"; `private.ficha_unica_do_telefone`). Zero ou duas+ fichas: não liga. Só o
telefone (nem e-mail nem nome), e nunca o contato que já é de outra ficha. A
oportunidade nova de quem já tem ficha nasce com o contato DELA
(`fn_oportunidade_ganha_contato`), não com o primeiro do telefone. Prova:
`e2e/tags-da-pessoa.spec.ts`.

**A conversa NÃO é a pessoa.** Ela era, e isso funcionava enquanto cada pessoa
tinha uma conversa só. Deixou de funcionar com vários números: o dedup inclui a
caixa — de propósito, porque no celular do cliente são duas conversas mesmo —,
então a mesma pessoa falando com duas caixas virava duas fichas de contato, com
dois nomes, duas listas de tags e duas atribuições de anúncio. E
`leads.conversation_id` é singular, então o card ficava preso numa delas
enquanto o atendimento acontecia na outra.

O buraco aparecia exatamente no **handoff** — o contato entra pelo número de
marketing, quem cuida do comercial qualifica e agenda, a unidade assume por outro número —, que é
o momento em que ler o histórico é o que mais importa. E já acontecia antes dos
múltiplos números, entre Instagram e WhatsApp: ali a mesma pessoa sempre foram
duas conversas.

- **Contato não vira `clients` automaticamente.** Quem pergunta "abrem sábado?"
  não pode entrar na base clínica e financeira — e `LoyaltyAccount` nasce junto
  no cadastro (§9.2).
- **A identidade é `contacts.identifiers`** — telefone, @lid, BSUID, PSID,
  IGSID, todos na mesma lista. A invariante é: `contact_aliases` de cada conversa
  é **subconjunto** de `identifiers` do contato dela. Se um alias novo ficar só
  na conversa, a próxima mensagem que chegar por ele não acha a pessoa e nasce um
  segundo contato — em silêncio.
- ⚠️ **A ligação é feita por GATILHO no banco**
  (`trg_conversa_ganha_contato`, `trg_contato_aprende`), não no TypeScript. Há
  três pontos que criam conversa e vão existir mais; instrumentar um a um é
  garantir esquecer o próximo — mesmo argumento de `pagamento.*` e `estoque.*`
  (§9.9). Quem lê o código não vê isso acontecer, e
  `lib/inbox/resolve-conversation.ts` diz onde olhar. De brinde, o contato criado
  pelo gatilho é desfeito junto quando o insert da conversa colide no `23505`.
- **A busca do contato não tem recorte de canal nem de caixa** — é justamente o
  cruzamento que interessa. Com filtro, cada caixa criaria o seu contato e o
  problema voltaria com outro nome.
- **Contato órfão (sem thread) não é defeito.** Em produção conversa não se
  apaga. O que é defeito é a mesma pessoa cadastrada duas vezes, ou seja, dois
  contatos com identificador em comum — nenhum índice proíbe sobreposição de
  array, então a trava é `e2e/contato-espinha.spec.ts`.
  **Mas ele se acha** (A15 da 6ª simulação): a pessoa sem oportunidade e sem
  conversa (a importada sem card) aparece na busca universal ("Contatos do
  CRM"), e abrir cria a oportunidade dela no quadro (`busca.md`).

**E-mail e rede social também são da pessoa** (`contacts.email`,
`contacts.social_media`, 2026-10-13): o importador os grava nela (só o vazio)
mesmo sem oportunidade, e o painel do inbox os mostra e edita na seção do
contato (`atualizarContato`). Não propagam: a oportunidade tem a SUA cópia
(`leads.email`, `social_media`), que é o card e se edita no card. Prova:
`e2e/inbox-contato-email.spec.ts`.
- O "Cadastrar como cliente" do inbox vem com o e-mail da pessoa e, sem ele, o da
  oportunidade (A16 da 5ª simulação: a cópia do card tinha o e-mail e o
  cadastro vinha sem); o telefone do painel aparece FORMATADO (`maskPhone`) e,
  ao editar, como está gravado — formatar o valor faria o salvamento
  automático regravar o número da pessoa, que é o destino da conversa. Prova:
  `e2e/inbox-contato-email.spec.ts` (A16).

**As TAGS são da pessoa** (`contacts.tags`; com ficha, as MESMAS de `clients.tags`
— o Heitor, 18/11: "a tag é da pessoa e pode ter mais de uma tag"; ver "A tag é
da PESSOA", no §9.2), e sempre eram — o comentário em
`conversations.tags` já dizia "Tags do CONTATO: descrevem a pessoa, não o
negócio". `conversations.tags` sobrevive como **semente**: escrita uma vez no
nascimento da thread (desde o Bloco Tags, 2026-11-14, nasce vazia: a origem
do anúncio não vira tag — T2), lida pelo
gatilho que a leva para a pessoa, e **nunca lida pelo app**. **Fica** — decisão
do Heitor em 2026-09-28: tirá-la obrigaria cada ponto que cria conversa a
escrever na pessoa, que é o que o gatilho existe para evitar (comentário na
coluna, migration `20260928000008`).

⚠️ **Variável de plpgsql não pode se chamar como uma coluna.** `declare tags
text[]` num gatilho de `contacts` fez a referência ficar ambígua (`42702`)
dentro do `update`, o INSERT da conversa falhar e a mensagem do cliente ser
DESCARTADA — e só no caso de quem já tem contato, que é o que esta frente existe
para suportar. As colunas no `update` do gatilho são qualificadas (`c.tags`) para
isso não voltar em silêncio.

**A atribuição do anúncio NÃO mudou de casa, e é deliberado.**
`conversations.attribution` aponta para o último anúncio *daquele* retorno
(`marcarAnuncioNaConversa` a reescreve quando a pessoa volta por outro) — é
informação da THREAD. O que seria do contato é a PRIMEIRA origem, e isso é um
dado novo, não uma mudança de casa: não entra antes de alguém precisar dele.
- ⚠️ Mas quem procura "o anúncio deste cliente" tem de procurar a conversa mais
  recente **que tenha anúncio**, não simplesmente a mais recente: com várias
  threads, a última a receber mensagem costuma ser a do atendimento, não a que
  veio da campanha. `on_transaction_paid` fazia isso errado e mandava a compra
  para a API de Conversões da Meta com `ad_id` nulo — ROI menor do que é, sem
  nada acusando.

**A fila do inbox vem de 30 em 30, filtrada no BANCO** (`inbox_pagina`,
migration `20260928000007`), e o fim da lista busca a próxima pelo cursor
`(last_message_at, id)`. Eram as 200 mais recentes filtradas no navegador: a
201ª não aparecia nunca, nem procurando. Consequências:
- **Filtro e busca vão ao servidor.** `passaNosFiltros` continua no navegador
  só como guarda do que chega pelo realtime — as duas definições têm de
  continuar iguais (a da função cita a do componente).
- **As opções dos menus vêm da rede** (`inbox_opcoes`), não das conversas
  carregadas: o dono que só aparece na página 5 sumiria do menu.
- **O realtime recarrega o tanto que já está na tela**, com os filtros de
  agora — recarregar "do zero" encolheria a lista de quem rolou.
- O alcance entra na mesma consulta: as caixas do cargo (`p_caixas`, de
  `caixasDoAlcance`). Sem dono nem modo desde a SM3 (2026-11-23).
- **O filtro "Número"** (r2-cfg-06, 2026-11-03): as conversas de um número
  de WhatsApp — também o REMOVIDO, cujas conversas ficam no inbox
  (`whatsapp-push.md`). `p_filtros.numeros`, `inbox_opcoes.numeros`.
  VÁRIOS de uma vez (r3-f14-11, o Heitor: "a recepção que cuida de dois
  números vê os dois juntos"): pastilhas que acumulam (`.chip-filtro` +
  `aria-pressed`, no grupo "Número de WhatsApp"), uma por linha, o nome
  longo cortado com reticências dentro do painel — era uma escolha só.
  Prova: `e2e/whatsapp-remover-numero.spec.ts` ("r3-f14-11").
- Prova: `e2e/inbox-paginado.spec.ts`, numa rede `[e2e]` própria.

**A fila do inbox é de CONVERSAS** — a mesma pessoa em duas caixas são duas
linhas, cada uma com o nome da caixa quando a rede tem mais de uma. Foi por
pessoa por um dia (2026-09-25/26) e voltou por decisão do Heitor, vendo um caso
real: a linha única escondia em qual conversa o clique cairia, e alternar entre
as threads ficou confuso. **A pessoa une as conversas no PAINEL, não na fila.**
"A rede tem mais de uma" conta as caixas ATIVAS da rede, não as conversas
carregadas (`mostraACaixaNaFila`, `lib/inbox/caixa-na-fila.ts`; A6 da 58ª,
01/12: com as conversas à vista de uma caixa só, o nome sumia). Prova:
`tests/inbox-caixa-na-fila.test.ts`.

**O cruzamento é o que conserta o handoff.** `getConversationCard` devolve
`outrasThreads` — as outras conversas da mesma pessoa —, e o painel do inbox as
mostra na seção do CONTATO (não na das oportunidades: é sobre a pessoa). Clicar
abre aquela thread. **Respeita o alcance do inbox pela mesma regra da lista**
(as caixas do cargo, `caixasDoAlcance`, ver abaixo): abrir exceção ali seria
furar, por uma tela, a regra que vale na tela ao lado.

**A oportunidade é da PESSOA** (`leads.contato_id`, NOT NULL). `leads.conversation_id`
continua existindo com outro sentido: a thread onde a oportunidade **nasceu**.
Ninguém pergunta mais "as oportunidades desta conversa" — lista do inbox, card
do contato, histórico, checagem de duplicata e propagação de nome leem por
`contato_id`, e o card do quadro mostra a atividade de todas as threads da
pessoa (`lib/crm/atividade-da-pessoa.ts`).
- **A duplicata no MESMO funil avisa pelo inbox, pelo quadro e pelo Copilot** (OP-05; D1
  da 58ª, decisão do Claude, 01/12: a "Nova oportunidade" do quadro criava a
  segunda sem aviso): "Já existe uma oportunidade aberta neste funil.", com
  "Ver a que existe" (o card, `?lead=`) e "Criar mesmo assim". Uma conferência
  só, `oportunidadeAbertaNoFunil` (`lib/crm/duplicata-no-funil.ts`): o inbox a
  chama, e o quadro a pede ao núcleo (`criarOportunidadeCore`, `duplicataNoFunil`),
  que acha a pessoa antes de gravar na ordem do gatilho (`pessoaDaNovaOportunidade`).
  Prova: `tests/crm-duplicata-no-funil.test.ts`, `e2e/oportunidade-da-pessoa.spec.ts`.
- ⚠️ **O dono é posto por GATILHO** (`trg_oportunidade_ganha_contato`): a
  pessoa da conversa de origem, senão a do telefone (só dígitos, o formato do
  webhook), senão uma nova. O cadastro manual (`createLead`) nunca gravou
  `conversation_id`, e a oportunidade nascia sem pessoa — o motivo de não ser código.
  **O telefone digitado vira o do WhatsApp** (A16 da 6ª simulação; migration
  `20261104002301`): o número nacional (10 ou 11 dígitos, sem "+") ganha o
  55, a busca olha as duas formas do celular e a forma antiga sem o 55, e a
  pessoa nova nasce com o 55. O escrito com "+" é de outro país e guarda os
  dígitos que vieram, sem o 55. As pessoas gravadas sem o 55 antes disso não foram reescritas: as
  buscas do gatilho e do cadastro as acham.
- **A oportunidade tem "Agendar"** (A16 da 6ª simulação, 2026-11-04): o
  card do quadro (os dois portais) tem o botão ao lado de "Ir para a
  conversa", a MESMA janela do painel do inbox (`ScheduleModal`,
  `createCrmAppointment`): nome e telefone da oportunidade, a ficha nasce ligada ao
  card (`leads.client_id`), o agendamento é COMMERCIAL e a linha do tempo
  do card diz que houve o agendamento. Aparece com o CRM em Gerenciar, a
  Agenda em Gerenciar e a agenda no plano (`podeAgendar` no quadro, `comAgenda`
  no inbox), e `createCrmAppointment` pede os dois: quem não marca horário na
  Agenda não marca pelo CRM (decisão do Claude pelo princípio 3, 2026-11-18,
  na auditoria das regras — agendava só com o CRM). Prova: `e2e/crm-agendar-liga-oportunidade.spec.ts` ("A16").
  **Na rede de duas ou mais unidades, a janela nasce SEM unidade** (sobra da
  F33 da 8ª simulação, 2026-11-06; princípio 3): nascia na primeira em ordem
  alfabética; agora "Selecione a unidade…" (`unidadeInicial`,
  `lib/unidades/unidade-inicial.ts` — com uma só, ela). Prova:
  `tests/agenda-sobras-da-f33.test.ts`. **A unidade é uma caixa simples**
  (AG2 do Bloco Tags, 2026-11-14): aparece só com mais de uma unidade — com
  uma, ela já vem escolhida e a caixa some. A tag da oportunidade não escolhe nada (o
  A25 da 14ª, `unidadeDaTag`, saiu: não existe tag de unidade). Prova:
  `e2e/tags-sem-unidade.spec.ts` ("AG2").
  **As unidades da caixa são as da PESSOA, nos dois portais** (D2 da 41ª,
  OP-35 e CLAUDE.md §11): no portal da unidade, o card usava só a do
  endereço (a vendedora de duas unidades trocava de portal para agendar na
  outra), e o inbox oferecia as da rede inteira, também as fora do alcance.
  Agora as dela, ativas (`unidadesDaPessoa`, `lib/unidades/do-membro.ts`, sobre
  `unidadesParaCriar`; "A rede inteira" = todas): duas ou mais, a caixa vazia;
  uma, já escolhida e sem caixa. Prova:
  `tests/agendar-do-crm-nas-unidades-da-pessoa.test.ts` e
  `e2e/tags-sem-unidade.spec.ts` ("AG2 (D2 da 41ª)").
- **Os separadores de dia da conversa são do dia de Brasília** (sobra da F33):
  agrupavam por `created_at.slice(0, 10)`, o dia em UTC — a mensagem das
  23:30 caía no separador do dia seguinte. É `agruparPorDia`
  (`lib/inbox/dias-da-conversa.ts`, `dayKeyTZ`). Prova: o mesmo teste.
- `on delete restrict`: pessoa com oportunidade não se apaga.
- **Oportunidade não se apaga** (decisão do Heitor, 2026-09-28): apagar levava
  o histórico junto (`lead_events` em cascata). A que não vai adiante é marcada
  perdida. Não há action, botão nem política de DELETE — e `lead_events` é
  append-only pela sessão (ler e acrescentar). Prova: `e2e/lead-nao-se-apaga.spec.ts`.
- **O inbox não se recorta por dono** (SM3, o Heitor, 2026-11-23: "no crm acho
  que não se aplica diretamente e talvez o melhor caminho seja pelo filtro de
  dono da oportunidade, quem quer ver só as oportunidades que é dono, aplica o
  filtro"): quem tem o CRM em Ver vê as conversas de todas as caixas que o
  cargo vê (`inbox_caixas`). Saiu o refino "pela pessoa × pela conversa"
  (`tenants.inbox_visibilidade`, `alcanceDoDono`). Quem quer só as suas usa o
  filtro de responsável (o dono, no inbox; "Responsável", no quadro).
  - A regra mora em UM lugar (`lib/inbox/alcance.ts`: `caixasDoAlcance`,
    `passaNasCaixas`), usado pela lista, pelos atalhos das outras threads e
    pela abertura por id.
  - Erro ao ler o alcance mostra NADA, nunca tudo.
  - ⚠️ **Esconder da lista não basta: a abertura por id é trancada.** Toda
    action que recebe o id de uma conversa ou de uma mensagem passa por
    `conversaAoAlcance` / `mensagemAoAlcance` (o CRM em Ver + as caixas do cargo) e, fora
    do alcance, responde como se a conversa não existisse. Até 2026-09-27
    `/admin/inbox?c=<id>` entregava as mensagens de qualquer conversa da rede.
    Action nova de conversa sem esse portão é o furo de volta. O "Abrir a
    conversa" do card (`openLeadConversation`) também: abre a mais recente
    das que o cargo VÊ (`passaNasCaixas`, como o painel), e, se a pessoa só
    tem conversas fora disso, diz que a conversa é de um número de WhatsApp
    fora do que o cargo vê — não abre nem cria
    outra (varredura de 18/11, CRM-10).
  - O mesmo vale para a **oportunidade**: `leadAoAlcance` (`lib/crm/alcance.ts`:
    a rede, o CRM em Ver e as oportunidades no plano) vale para toda action que
    recebe o id de uma — inclusive fora do inbox (`createCrmAppointment`, `addClient` com
    `_leadId`). Os dois portões exigem `crm: VIEW`: `clients: MANAGE` não é
    passe para mexer em card nem em conversa.

**O que falta escolher num cargo são as abas de Relatórios** (A2 da 12ª
simulação, 2026-11-11; princípio 3 — o "só os meus × todos" de cada módulo,
que também nascia sem escolha, saiu com a SM1, 2026-11-23): o Relatórios em
"Ver" pede ao menos um relatório antes de salvar. Salvar sem escolher não grava
um padrão escondido: a tela diz o que falta (`[data-falta-escolher]`,
`textoDoQueFaltaNoCargo`) e a action recusa ("Marque ao menos uma aba de
Relatórios — ou deixe Relatórios em “Sem acesso”."). Prova:
`e2e/configuracoes-atritos-da-12.spec.ts` ("A2"). **E o Salvar leva ao que
falta** (A14 da 15ª simulação, princípio 7: o aviso morava no pé da página): a
tela rola até o módulo sem escolha e o destaca
(`[data-destacado="1"]`) até a escolha — com o aviso fixo NO módulo
(`[data-falta-no-modulo]`, A20 da 19ª: no celular o toast sumia e o aviso do
Salvar ficava fora da vista). Prova:
`e2e/configuracoes-atritos-da-15.spec.ts` ("A14"),
`tests/atritos-da-19-atendimento.test.ts` ("A20").

**O RESPONSÁVEL da oportunidade** (`leads.owner_id`, 2026-10-09). Na tela e no
histórico é sempre "Responsável", nunca "Dono" (decisão do Heitor: o mesmo
conceito não pode ter dois nomes) — no código segue `owner`.
- Nasce de quem cria a oportunidade; o card mostra as iniciais (o nome no `title`), e
  o modal da oportunidade tem o campo "Responsável" (os membros ATIVOS da rede, mais
  "Sem responsável").
- **A oportunidade nova ABRE com quem a cria, e o vazio só tira o responsável quando
  a tela mostrou o campo** (D1 da 11ª simulação, 2026-11-10; princípio 3: a
  Tatiane criou 6 oportunidades seguidas e 4 nasceram "Sem responsável"). Da 2ª
  abertura do "Nova oportunidade" em diante a lista de responsáveis já estava em
  memória: o select aparecia em "Sem responsável" até o servidor responder, e
  a oportunidade gravada nesse meio-tempo mandava `owner_id=''`. Agora o modal abre
  com o `eu` da lista em memória, a resposta que chega depois não troca o que
  a pessoa escolheu, e o select vai com a marca `_responsavelNaTela`; sem ela,
  o `owner_id` vazio não troca nada (`responsavelDoForm`, `createLead` e
  `updateLead`). Prova: `e2e/crm-defeitos-da-11.spec.ts` ("D1").
- **Troca quem tem o CRM em Gerenciar** (`podeTrocarResponsavel`,
  `lib/crm/responsavel.ts`; sem o "só os meus", SM3, 2026-11-23). O servidor
  confere de novo — quem não pode e manda `owner_id` no form não muda nada.
- Tela e automação ("Definir responsável") passam pelo MESMO núcleo,
  `trocarResponsavelCore`: a pessoa é da rede e ativa, e a linha do tempo diz
  DE quem PARA quem (até 2026-10-09 a automação gravava sempre "de: —").
  Prova: `e2e/crm-responsavel.spec.ts`.
- **Desativar a pessoa oferece repassar as oportunidades abertas dela** (H6,
  2026-11-01; a regra inteira em `atendimento.md` §9.1): para quem tem o CRM
  ou "Sem responsável", pelo mesmo `trocarResponsavelCore`. O filtro
  "Responsável" do quadro marca "(inativo)" quem foi desativado e ainda é
  responsável por algum card. O padrão segue "sem repasse" (princípio 6), e a
  janela diz, antes do Desativar, o que fica com ela: "1 agendamento e 3
  oportunidades ficam com X, que não entra mais." (`[data-fica-com]`, A19 da
  15ª simulação). Prova: `e2e/equipe-desativar-repassa.spec.ts`.

**O filtro de situação do quadro** é "Já é cliente / Ainda não é cliente"
(2026-10-09; era "Convertidos / Não convertidos", que se lia como "ganho").
Olha só se a oportunidade tem um cliente ligado (`leads.client_id`, gravado
ao cadastrar o cliente pelo card, pelo inbox ou ao agendar pelo CRM) — não a
etapa nem o desfecho: há card ganho sem cliente e card perdido com cliente.
É SÓ filtro: a conversão do quadro é da oportunidade (as na etapa de ganho ÷
as do funil; sem etapa de ganho, "—" — `indicadores.md`, 2026-10-29).
Situação e período têm a forma dos outros filtros da barra (`PickerCompacto`
de escolha única com o MESMO marcador quadrado dos vizinhos — `marcadorQuadrado` —,
o gatilho mostra a escolhida, e sem divisor entre eles), e o período tem
"Personalizado": De/Até no rodapé do painel, que só filtra ao aplicar e
compara o DIA da criação no fuso do negócio (`dayKeyTZ`).
**Com filtro, o quadro diz o recorte** (A17 da 16ª, princípio 3): "Mostrando
2 de 3 oportunidades: os números do topo são do funil inteiro."
(`[data-filtro-do-quadro]`) — o resumo do topo continua o do funil.
**O selo do "Limpar" conta cada filtro marcado** (A10 da 38ª, princípio 3):
duas tags são 2, como no inbox; situação e período contam 1 cada
(`contarFiltrosDoQuadro`, `lib/crm/filtros-do-quadro.ts`). Prova:
`tests/quadro-conta-cada-filtro.test.ts`, `e2e/crm-atritos-da-16.spec.ts` ("A10 da 38ª").
**O campo "Etapa" da janela lista só as etapas do funil do card** (A16 da
16ª: com dois funis, "Perdido" aparecia duas vezes); mudar de funil é o
"Mover para outro funil" do menu "···" do card. O menu abre num portal
(`posicaoDoPainel`), inteiro na tela, também no card da primeira coluna e no
celular (A15). Prova: `e2e/crm-atritos-da-16.spec.ts`.
**A etapa aberta nova entra antes das de fechamento** (A28 da 20ª; princípio
7): "+ Etapa" grava a aberta antes do bloco final de Ganho/Perdido do funil,
e as de fechamento andam uma posição (`posicaoDaEtapaNova`,
`lib/crm/posicao-da-etapa.ts`); a de fechamento nova vai para o fim. O
arrastar continua mudando a ordem.

**O funil da rede NOVA** (`DEFAULT_STAGES`, `packages/nucleo/src/lib/crm/funil-padrao.ts`,
reexportado de `lib/crm.ts`): Novo, Em contato, Avaliação, Em negociação,
Agendado, Fechado, Perdido. "Em negociação" entrou em 2026-10-21 (decisão do
Heitor) — as redes que já existiam não mudaram. Prova:
`tests/crm-etapas-padrao.test.ts`. O funil e as etapas nascem numa transação
só, com a rede travada (`crm_funil_padrao`, só `service_role`, migration
`20261027000071`; 2026-10-27): o primeiro acesso de vários ao mesmo tempo dava
"duplicate key uq_crm_funnels_default", e quem caísse entre as duas idas ao
banco deixava funil sem etapa. Prova: `e2e/crm-funil-padrao.spec.ts`,
`tests/crm-funil-padrao.test.ts`.
**A rede nasce com o funil** (OP-12; D2 da 69ª, decisão do Claude, 04/12):
`semearRede` (o cadastro público e o "Nova rede" do sistema) chama
`crm_funil_padrao` junto com o contrato de plano padrão. A rede que ainda não
tem funil (a de antes disto, a criada por script) o ganha no primeiro acesso ao
CRM (`seedDefaultFunnel`: o quadro, o inbox, o dashboard, as Importações). Nos
dois caminhos a gravação é do sistema (`comoOSistema`, plataforma AD-05): a
Auditoria diz "O sistema", nunca quem abriu a tela. Até a 69ª, a Antônia abriu
as Importações e a Auditoria disse "Antônia Juá: Criou o funil Funil de vendas".
Prova: `tests/funil-padrao-nasce-com-a-rede.test.ts`.

**O card não anda sozinho** (crm-05, revisão do Heitor de 2026-11-02: "não
existe movimento automático padrão nos funis; caso queiram, podem fazer isso
através do módulo de automações com as regras que quiserem, lembre-se, o
objetivo é ser o mais flexível possível"). Quem move é a pessoa (arraste,
painel do inbox, modal, Copilot) ou uma AUTOMAÇÃO da rede ("Mover de
etapa", "Marcar ganho/perdido"). Agendar não leva mais o card à etapa
"Agendado" (era o A12, pela `crm_stages.marca`, que ficou sem leitor); a
linha do tempo continua dizendo que houve o agendamento. Para ter o
movimento, o modelo "Agendou: o card muda de etapa" (`automacoes.md`). As
redes que já existiam ficam com os funis e os cards como estão; o card só não
anda mais ao agendar. Prova: `e2e/crm-agendar-liga-oportunidade.spec.ts`.
**E nenhum outro fato move o card** (r2-cfg-04, o Heitor em 2026-11-03:
"nenhum card se movimenta sozinho, toda e qualquer automação deve ser feita
através dos módulos de automações"). Conferido em 03/11: a etapa
(`leads.crm_stage_id`) só é gravada por `moverEtapaCore` (a pessoa: arraste,
painel do inbox, mudar de funil, Copilot a pedido dela), `updateLead` (o modal)
e as ações de automação (`moverDeEtapa`, `marcarDesfecho`). Concluir o
atendimento, pagar, a conversa nova e o cadastro do cliente só escrevem na
linha do tempo (`CONVERTED`, `APPOINTMENT_CREATED`) ou ligam a ficha; nenhuma
função nem gatilho do banco grava a etapa (`crm_funil_padrao` só cria as
etapas). A trava é `tests/card-so-anda-pela-pessoa.test.ts`: gravar a etapa
em outro arquivo falha.

**Quem monta o funil é Configurações** (D-1, decisão do Heitor, 2026-10-29):
criar, renomear, reordenar, arquivar, apagar e escolher o padrão de funis e
etapas, a cor e o desfecho da etapa e os motivos de perda pedem
`settings: MANAGE` (mais `crm: VIEW`, de quem vê o quadro) — nas actions
(`actions/crm-funnels.ts`, `crm-stages.ts`, `crm-motivos.ts`) e na tela
("Configurar funis" só aparece com Configurações, nos dois portais). Mover os
cards, criar e editar oportunidades continua com quem opera o quadro
(`crm: MANAGE`). Antes bastava o CRM em Gerenciar, e quem tinha só o CRM mexia no funil da
rede inteira. Prova: `e2e/crm-funis-pede-configuracoes.spec.ts`. E é da
**Admin da rede** (o Heitor, 2026-11-18: "Configuração da rede toda só pela
conta admin" — CLAUDE.md §11; era a H7 de 2026-11-01, quem tinha “A rede
inteira”): mais ninguém configura o funil, nem com Configurações em Gerenciar
(`recusaDaConfigDaRede`; o botão some do quadro). A busca universal oferece
"Configurar funis" pela mesma régua (`adminDaRede`, `paginasDaBusca`; CRM-05
da varredura de 18/11 — oferecia a quem tinha o CRM em Gerenciar). Prova:
`e2e/permissoes-config-de-quem-tem-uma-unidade.spec.ts`,
`tests/busca-configuracoes.test.ts`.
O funil criado na janela abre selecionado, com as etapas dele (A19 da 16ª:
`createFunnel` devolve o id). Prova: `e2e/crm-atritos-da-16.spec.ts` ("A19").
E diz que elas são as iniciais (A6 da 23ª): "Funil criado com as etapas
iniciais (Novo, Em andamento, Ganho e Perdido): renomeie, remova ou acrescente
as suas." (`AVISO_DO_FUNIL_NOVO`, `lib/crm.ts`; `[data-funil-novo]`).
**O quadro abre no funil que tem oportunidade, ou no último escolhido** (A28
e A34 da 23ª): sem `?funil=`, o último escolhido no seletor (o cookie
`bellaris-funil`, `lib/crm/funil-lembrado.ts`) e, sem ele, o padrão — que,
vazio, cede ao primeiro funil com oportunidade no recorte do quadro
(`funilDoDashboard`, a regra do Dashboard; `indicadores.md`). Prova:
`e2e/crm-atritos-da-23.spec.ts`. O `?funil=` que abriu a tela também fica
lembrado (A42 da 24ª; `funilParaLembrar`), e a dica do seletor diz que o
lembrado é DESTE navegador. Prova: `tests/atritos-da-24-crm-clientes-cadastros.test.ts`.
Clicar no nome do funil, na janela, também o seleciona (A12 da 17ª). E
**tirar a ÚLTIMA etapa de perda do funil avisa, não recusa** (A11 da 17ª;
princípio 2): excluir a etapa ou mudar o desfecho dela abre "Este funil fica
sem etapa de perda: o “Marcar como perdido” e os motivos de perda não terão
para onde levar a oportunidade.", com "Excluir mesmo assim"/"Mudar mesmo
assim" (`ehAUltimaDePerda`, `lib/crm.ts`). Prova: `tests/atritos-da-17-cadastros.test.ts`.
E **toda exclusão de etapa pergunta antes** (A23 da 19ª; princípio 7): "Excluir
a etapa “X”? Não dá para desfazer.", com "Excluir a etapa"/"Cancelar"
(`perguntaAoExcluirEtapa`). Prova: `tests/crm-atritos-da-19.test.ts`.
**A etapa com oportunidades diz isso na pergunta** (A32 da 21ª; princípio 3:
era "Excluir?" e, depois do sim, a recusa): a lixeira conta as oportunidades
da etapa (`oportunidadesNaEtapa`, todas as da rede) e, com alguma, a linha diz
"A etapa “X” tem 2 oportunidades. Mova-as para outra etapa no quadro antes de
excluir.", com "Entendi" e sem o "Excluir". A recusa da action e a do funil
dizem o mesmo, no plural certo (`recusaDaEtapaComOportunidades`,
`recusaDoFunilComOportunidades`; nada de "oportunidade(s)"). Prova:
`tests/atendimento-crm-atritos-da-21.test.ts`, `e2e/crm-estrutura.spec.ts`.
**E ali mesmo: "Mover as N para [etapa]"** (A35 da 22ª, 2026-11-17): abaixo
da pergunta, as outras etapas do funil (sem a perdida — nela o quadro pede o
motivo de cada uma) e o "Mover" (`moverOportunidadesDaEtapa`,
`actions/leads.ts`: Configurações e CRM em Gerenciar, e a Admin da rede —
CLAUDE.md §11, 18/11 —,
mesmo funil; uma a uma pelo `moverEtapaCore` — a que não se move fica, e a
linha diz quantas). **Decisão do Heitor
(17/11): se mover à mão dispararia automações, PERGUNTAR se dispara ou não**
— `automacoesDoMovimento` lista as ligadas que aquela mudança dispararia;
com alguma, "Mover dispara a automação “X”. Disparar?" com Sim/Não. No
"Não", o movimento se registra (a linha do tempo, o evento), mas não vai ao
motor (`semDespachar`, de `moverEtapaCore` a `emitirEvento`). Movidas todas,
a pergunta volta ao "Excluir a etapa". Prova: `tests/pendencias-area-3.test.ts`.

**A mesma pergunta ao mover UM card pela tela** (o Heitor, 2026-11-18:
"Também ao arrastar um"). Vale em todo caminho de mover pela tela: o
arraste do quadro, o "Mover para a etapa" e o ganho/perda do menu do card, o
"Mover para outro funil", o seletor de etapa do painel do inbox, o
"Ganhou"/"Perdeu"/"Reabrir" do inbox e a etapa do modal da oportunidade.
Antes de mover, a tela consulta (`automacoesAoMoverOCard` em
`actions/leads.ts`, `automacoesAoDefinirSituacao` em `actions/inbox.ts`) e,
com automação que dispararia, pergunta (`usePerguntaDasAutomacoes`,
`components/branch/pergunta-das-automacoes.tsx`): "Sim" move e dispara,
"Não" move sem disparar (`updateLeadStage`, `definirSituacaoOportunidade` e
o `_disparar` do `updateLead` levam o `semDespachar`), fechar a janela não
move. Sem automação, move direto, como antes. Indo para a etapa perdida, a
pergunta das automações vem antes do "Por que perdeu?". **O Copilot também
pergunta** (auditoria das regras, 2026-11-18: ele move a pedido da pessoa,
e a fala do Heitor é sobre mover à mão): o cartão de confirmação do
`mover_etapa` diz "Mover dispara a automação “X”. Disparar?" e dá "Disparar"
ou "Não disparar" (a mesma régua, `automacoesQueOMovimentoDispara`; o "Não"
leva o `semDespachar`); sem automação, o cartão de sempre. Se uma automação
passou a disparar entre o cartão e o "Confirmar", ele não move e pede para
refazer. Prova: `tests/copilot-mover-pergunta-automacoes.test.ts`. Só as
próprias automações movem sem perguntar.
- **A pergunta cita só a automação que DE FATO dispararia**: a que está
  ligada, assina o movimento (ou o ganho/a perda, no destino de desfecho) e
  cujo gatilho casa com a mudança — o funil e a etapa de destino e os
  filtros do gatilho, avaliados sobre o fato como ele sairia
  (`automacoesQueOMovimentoDispara`, `lib/crm/automacoes-do-movimento.ts`),
  pela MESMA régua do despacho (`gatilhoCasa`, `lib/automacoes/gatilho-casa.ts`).
  No "Mover as N", basta uma das oportunidades casar. Sem as automações no
  plano, na sessão de suporte (nada vai ao motor) ou com o card já na etapa,
  não pergunta.
- **Mudar a etapa pelo modal agora emite o movimento** (`updateLead`): antes
  não emitia evento nenhum, e a automação de "mudou de etapa" não via o card
  movido por ali.
- Prova: `tests/automacoes-ao-mover-o-card.test.ts`.

**O motivo da perda** (2026-10-21, decisão do Heitor). Levar a oportunidade
a uma etapa de desfecho `LOST` pela TELA pergunta "Por que perdeu?": um
motivo da lista da REDE (`crm_motivos_perda`, editada em Configurar funis →
"Motivos de perda"; desativar tira da escolha sem apagar) e uma observação
opcional. Vale no arraste do quadro, no painel do inbox (marcar perdida ou
escolher a etapa) e no modal da oportunidade.
- Tudo passa por `moverEtapaCore` com `exigirMotivo: true` (`updateLeadStage`,
  `definirSituacaoOportunidade` — que até então gravava a etapa direto, sem
  linha do tempo nem evento de ganho/perda) ou por `camposDaPerda`
  (`updateLead`). Sem motivo, a action recusa.
- O Copilot e as automações movem sem perguntar: a oportunidade fica sem motivo e
  conta como "Sem motivo" no relatório.
- Na oportunidade: `motivo_perda_id`, `motivo_perda_obs`, `perdido_em`; sair da
  etapa perdida limpa os três (a linha do tempo guarda o histórico, com o
  motivo na mudança do `STAGE_CHANGED`).
- Relatórios → Comercial → "Motivos de perda": `metrics_motivos_de_perda`
  (`getMotivosDePerda`), pelo `perdido_em` no período, da rede inteira. O
  quadro filtra por "Motivo da perda".
- **O card perdido diz o motivo** (A17 da 18ª): na etapa de desfecho
  perdido, "Perdida: Preço" (a observação no title; sem motivo, "sem motivo
  informado") — `perdaNoCard`, `lib/crm/perda-no-card.ts`.
- **O quadro de quem não é a Admin da rede diz de quem são os funis** (A18
  da 18ª; desde 18/11 a configuração da rede toda é só da Admin): sem o
  "Configurar funis", a frase "Esta configuração é só da Admin da rede." e o
  "Quem muda: …" (R91, o Heitor, 04/12: "A mesma frase das outras") —
  `avisoDosFunis`, `lib/configuracao-da-rede.ts`.
  Prova: `tests/crm-atritos-da-18.test.ts`.
  **Só onde a pessoa tenta configurar** (o Heitor, 17/12, fora da lista:
  "Corrigir"): no quadro, com o pedido de configurar no endereço
  (`?configurar=funis`, o de "Oportunidades → Configurar funis");
  aberto sem ele, o quadro não diz a frase. Prova:
  `tests/crm-aviso-dos-funis-so-ao-configurar.test.ts`.
- No modal da oportunidade, o lembrete "Escolha o motivo da perda para salvar." é neutro até o salvar
  barrar (o `invalid` do campo), e só então vermelho (A31 da 19ª).
- Sem escolher o motivo o botão "Marcar como perdido" não fica apagado: o clique não grava e diz
  "Escolha o motivo da perda…" (A14, `06d740f2`; o texto corrigido na 79ª, Decisão 7), e "Outro" vem
  sempre por último na escolha (`motivosComOutroPorUltimo`, A15). O inbox vazio manda ligar o
  WhatsApp com atalho só para a Admin da rede; os outros leem "Peça à Admin da rede para conectar o
  WhatsApp" (A16; a Admin da rede desde 18/11, IG-03).
- Rede nova nasce com Preço, Sem retorno, Fechou com a concorrência, Sem
  horário que sirva, Desistiu, Outro (gatilho `trg_motivos_perda_na_rede_nova`).
- **A janela diz de qual oportunidade** (A34 da 22ª): embaixo do "Por que
  perdeu?", o nome, os procedimentos e, com mais de um funil, o funil
  (`rotuloDaOportunidade`, `lib/crm.ts`; `[data-oportunidade-da-perda]`), no
  quadro e no painel do inbox.
Prova: `e2e/crm-motivo-da-perda.spec.ts`.

**As origens da oportunidade são da REDE** (A14 da 7ª simulação, 2026-11-05;
princípio 1, "a rede decide"): eram uma lista fixa (`LEAD_SOURCES`), e a
Gardênia não tinha onde pôr "Feira de noivas". `crm_origens` (migration
`20261105003101`; RLS sem política permissiva, com as restritivas do suporte),
editada em Configurar funis → "Origens das oportunidades" como os motivos de perda
(`OrigensDoLeadConfig`, `actions/crm-origens.ts`: Configurações em Gerenciar,
e só a Admin da rede — CLAUDE.md §11, 18/11; era a H7). A rede nasce com as de sempre (Meta Ads, Google Ads, Orgânico,
Instagram, Indicação, WhatsApp, Telefone, Site, Evento, Outro — gatilho
`trg_origens_na_rede_nova`; as redes que já existiam ganharam as mesmas).
Desativar tira da escolha sem apagar. `leads.source` segue o NOME (texto): nada
se reescreve, e a origem do anúncio continua vindo da atribuição. Oferecem as
da rede: o modal da oportunidade (o select passou a controlado — a lista chega
depois de abrir), o painel do inbox (`useOrigensDaRede`), o Copilot
(`criar_oportunidade`) e a importação (acima). Prova:
`e2e/crm-atritos-da-7.spec.ts` ("A14"), `e2e/crm-funis-pede-configuracoes.spec.ts`.

**Enter grava o nome da etapa e do funil** (A11 da 7ª simulação): só gravava
ao sair do campo, e o Enter não fazia nada visível. Enter grava, Esc desfaz, a
linha diz "Salvo" (`data-etapa-salva`), e `renameStage`/`renameFunnel`
devolvem `{ error }` — a recusa aparece (o resultado era descartado). Prova:
o mesmo spec ("A11").

**O card diz o que a cliente ligada fez** (A18 da 7ª simulação, 2026-11-05):
"Agendado 06/11 10:30" (o próximo agendamento marcado dela,
`data-agendado-em`) e, quando ela COMPROU depois de a oportunidade nascer
e o card segue aberto, "Comprou Pacote X. A oportunidade segue aberta." com
"Mover para Fechado" (`data-sugere-ganho`). **Compra** é: o pacote vendido —
não o trazido de fora, que "não é venda" (`vendas-financeiro.md`; CRM-02 da
varredura de 18/11) —, o pré-pago e o **plano no PRIMEIRO recebimento**, não
no aceite (o Heitor, 18/11: "Uma coisa só foi vendida se foi paga."; o
aceite é a cliente dizer sim, sem dinheiro). Migration `20261124700001`. É
SUGESTÃO: nada se move sozinho (crm-05, princípio 6) — quem move é a pessoa,
no botão, pelo `updateLeadStage` de sempre. Uma ida ao banco para o quadro
inteiro (`crm_sinais_do_quadro`, só `service_role`; `lib/crm/sinais-do-card.ts`). **Os lembretes do CRM são avisos para a pessoa, nunca o card andando** (A42 da
9ª simulação, 2026-11-07; princípio 6). Migration `20261107004302`.
- **O lembrete de retorno** (A42: quem cuidava do card só tinha as Observações para "ligar de
  novo na quinta"): o card tem "Lembrete de retorno" — "Retornar em" (o DIA,
  `leads.retornar_em`) e "O que fazer no retorno" (`retornar_obs`), no "Nova
  oportunidade" e na edição (`diaDoRetorno`, `lib/crm/retorno.ts`) — e o quadro diz
  "Retornar 12/11", "Retornar hoje" (aviso) ou "Retorno atrasado (10/11)"
  (`[data-retornar-em]`, `textoDoRetorno`). **No card ganho ou perdido, o dia
  sem destaque** ("Retornar 27/11", nem "hoje" nem "atrasado": esse card não
  avisa no sino — A7 da 35ª, Decisão C2, decisão do Claude, 27/11, pelo
  princípio 3; `retornoNoCard`, com o desfecho da etapa do card; prova
  `tests/crm-retorno-no-card-fechado-e-aba-vazia.test.ts`). No dia, o cron `crm-lembretes` (de
  hora em hora) avisa o RESPONSÁVEL no sino: "Retorno de hoje: X" a partir das
  7h de Brasília (o de madrugada tocaria o celular), ou "Retorno atrasado: X
  (10/11)" — e o texto do atrasado sem observação diz "O dia combinado para
  retomar o contato com X era 10/11." (era "Hoje é o dia combinado…";
  `avisoDoRetorno`, CRM-07 da varredura de 18/11); uma vez por dia marcado (`retorno_avisado_em`, reivindicado antes
  de sair; trocar a data o zera). Card ganho ou perdido não avisa; sem
  responsável, não há a quem avisar (o card mostra). **De quem é a decisão**:
  do Claude, na 9ª simulação, pelos princípios — é o lembrete do dia que a
  PRÓPRIA pessoa marcou no card, como um despertador, e não uma automação da
  rede (o Heitor não falou deste aviso; o D-12, "vira lembrete à recepção e
  gatilho de automação", era do "Retorno em N dias" do atendimento, que saiu).
  Se a rede quiser um aviso diferente (outro texto, outra pessoa, WhatsApp), é
  uma automação dela.
- **O ganho a marcar** (A45: uma pessoa criou a oportunidade, outra vendeu o plano, e
  o card ficou em "Mover para Fechado") é um MODELO das Automações, não do cron
  (auditoria das regras, 2026-11-18; r2-cfg-04: "toda e qualquer automação deve
  ser feita através dos módulos de automações"; princípio 6). Até ali o cron
  `crm-lembretes` mandava "Marque o ganho" a todas as redes, sem desligar. Agora:
  o fato `lead.cliente_comprou` (gatilho no banco, migrations `20261124100001`
  e `20261124700001`: a cliente ligada compra — o pacote, o pré-pago e o
  plano no primeiro recebimento pago (o pacote desde `20270206100001`, o
  pré-pago desde `20270206200001`; o Heitor, 17/12: "pode igualar o pacote ao
  plano" e, na R110, "Iguala o pré-pago ao plano"), não o pacote trazido de
  fora — com a
  oportunidade aberta e criada antes, a régua da sugestão do card, A18 da 7ª;
  uma vez por oportunidade e por compra) e o modelo "Marque o ganho"
  (`lib/automacoes/modelos.ts`), que nasce rascunho: "Avisar a equipe" a
  "Quem cuida da oportunidade" com o texto de antes. `crm_lembretes_de_ganho`
  saiu; a coluna `ganho_lembrado_em` fica (dado gravado), e nada mais a grava.
  Prova: `tests/marque-o-ganho-vira-automacao.test.ts`.
- O aviso abre o card: `data.caminho` (`/admin/oportunidades?lead=` ou o da
  unidade do responsável), que o sino da equipe mostra como "Abrir" (só caminho
  deste app, `caminhoInterno`).
- Prova: `e2e/crm-lembretes.spec.ts` (o cron só do retorno, uma vez, sem mover o card),
  `e2e/crm-atritos-da-9.spec.ts` ("A42", o campo e o card).

**O resumo do quadro diz a base e leva aos perdidos** (A44 da 9ª simulação,
2026-11-07): "0,0% de conversão: 0 ganhas de 7 oportunidades do funil (abertas,
ganhas e perdidas)" (`ResumoDoQuadro`, `[data-resumo-do-quadro]`) — era "0 de 7
ganhas", sem dizer que a base é toda oportunidade; e o "N perdidos" é um botão que leva
à coluna de desfecho LOST, fora da primeira dobra (`IrParaOsPerdidos`). A
conta não mudou. **"Ir para a conversa" sem canal diz que não há canal** (A43):
sem conversa da pessoa e sem WhatsApp conectado (`redeTemWhatsapp`),
`openLeadConversation` não cria mais a conversa de WhatsApp com o banner "não
está conectado": diz "Ainda não há conversa com X, e a rede não tem um
WhatsApp conectado…", com o caminho (Configurações → Integrações, ou pedir a
quem administra). Prova: `e2e/crm-atritos-da-9.spec.ts` ("A43", "A44").
**Quem tem o CRM em Ver abre a conversa que existe, e não cria outra** (A16
da 27ª; CLAUDE.md §14, "quem só pode ver só pode ver"): abrir uma conversa
nova é gravar, e pede o CRM em Gerenciar — sem ela, "Ainda não há conversa
com X. Abrir uma conversa nova pede o CRM em Gerenciar."
(`semConversaParaQuemSoVe`, `lib/crm/conversa-da-oportunidade.ts`). O erro
do botão fica no cabeçalho preso do modal (`[data-erro-da-conversa]`), e o
modal de quem só vê diz "Só leitura", com o porquê na dica
(`[data-oportunidade-so-leitura]`). Prova: `tests/crm-card-conversa-e-pessoa.test.ts`,
`e2e/crm-atritos-da-9.spec.ts` ("A16 da 27ª").
**No card, a origem não é tag** (A17 da 27ª; T2, "a origem é a ORIGEM"): a
origem vem como texto com o ícone (`[data-origem-do-card]`, "Origem: X" no
title), a pílula é só da tag, e a tag da pessoa aparece sempre — a com o
nome da origem também (era escondida, do tempo em que a origem virava tag).
Prova: o mesmo spec ("A17 da 27ª").

**A idade do card é pelo DIA de Brasília** (D12 da 12ª simulação, 2026-11-11;
princípio 3): a oportunidade criada às 23:20 de 10/11 dizia "hoje" às 00:05 de 11/11 —
era `differenceInDays`, 24 h corridas. "hoje", "ontem" e "há N dias" são os
dias de calendário (`idadeDoLead`, `lib/crm/idade-do-lead.ts`, por `dayKeyTZ`).
Prova: `tests/defeitos-da-12.test.ts` ("D12").
**Ganhar ou perder sem rolar**
(A19): a 1440 px as colunas de desfecho ficam fora da tela; o menu do card tem
"Marcar como ganho (Fechado)" e "Marcar como perdido (Perdido)", e arrastando
um card aparece embaixo "Soltar em Fechado / Soltar em Perdido"
(`data-soltar-desfecho`) — soltar ali é soltar na coluna (o perdido pergunta o
motivo). Prova: o mesmo spec ("A18", "A19").

**Nome e telefone são da pessoa, e as cópias acompanham** (2026-09-28). A conversa
e a oportunidade guardam cópia, e a edição em qualquer
um dos dois lugares — painel do inbox (`atualizarContato`) ou card da
oportunidade (`updateLead`) — passa por `propagarDadosDaPessoa`
(`lib/contatos/propagar.ts`):
- **nome** → a pessoa, TODAS as conversas e TODAS as oportunidades;
- **telefone** → a pessoa (que passa a ser achada pelo número novo) e as
  conversas com o MESMO número antigo ou sem número. Conversa com outro número
  é outro WhatsApp da pessoa, e ali o telefone é o DESTINO da mensagem: não
  muda. Nas oportunidades vai para todas;
- cada oportunidade que mudou registra o de → para na linha do tempo.
Prova: `e2e/contato-propaga.spec.ts`. Editar cópia sem passar por aí é o
defeito de volta.
**A ficha renomeada também propaga** (A21 da 7ª simulação, 2026-11-05: o card
seguia "Lead 3 Cardoso" com a ficha já "Patrícia"): `atualizarClienteCore`
(a aba Dados e o Copilot), quando o nome muda, leva-o às pessoas ligadas à
ficha — pelas oportunidades (`leads.client_id`) e pelas conversas
(`conversations.client_id`) — pelo mesmo `propagarDadosDaPessoa`. Prova:
`e2e/crm-atritos-da-7.spec.ts` ("A21").

**A tela lê o NOME da pessoa, não a cópia** — lista, busca (`inbox_pagina`),
card do contato, "virar cliente", template, agendamento pelo CRM e o evento da
conversa (embed `pessoa:contacts!conversations_contato_id_fkey(name)`; a cópia
só na falta) — e o card do quadro, nos dois portais (A18 da 27ª; o Heitor,
24/11, "1": o card sempre mostra o nome do contato. Duas oportunidades da
mesma pessoa mostravam a cópia de cada uma; `nomesDasPessoas` e `nomeNoCard`,
`lib/crm/nome-da-pessoa.ts`). O e-mail e a rede social do card seguem a cópia
dele (acima, "Não propagam"). O **telefone da conversa não é cópia**: é o destino daquela thread,
e é dele que o envio, a lista e o card leem. Prova:
`e2e/inbox-nome-da-pessoa.spec.ts` (a pessoa renomeada com a cópia velha).

Em teste, limpar conversa é `apagarConversas()` de `e2e/apoio/banco.ts`, que tira
o contato junto.

**Os atritos do CRM da 11ª simulação** (2026-11-10; princípios 3 e 1):
- **O "Agendar" da oportunidade traz o procedimento** (A1: a Tatiane abria o
  Agendar da Beatriz, interessada em Bioestimulador, e tudo vinha em
  "Selecione…"). O `ScheduleModal` (o card do quadro e o painel do inbox) recebe
  os procedimentos de interesse e escolhe o primeiro que a unidade oferece; sem
  interesse no card, a AVALIAÇÃO da unidade quando há UMA (categoria "Avaliação"
  ou o nome) — `sugestaoDoAgendar`, `lib/crm/sugestao-do-agendar.ts`. A tela diz
  de onde veio (`[data-procedimento-sugerido]`); a pessoa troca à vontade, e o
  crédito já pago continua fixando o dele.
- **A aba que o cargo não abre avisa** (A2: `?aba=fichas` da Comercial caía calado
  na Visão geral): "Seu cargo não abre a aba Prontuário desta ficha: abrimos a
  Visão geral." (`[data-aba-sem-acesso]`, `ClientProfile`). A regra de quem vê
  não mudou. **E diz onde a pessoa ficou, e também a aba que não existe** (A8
  da 29ª; o análogo do `comAviso`, CLAUDE.md §6): quem só tem o Prontuário ouve
  "Você está na aba Prontuário" (era "na Visão geral"); `?aba=` que a ficha não
  tem diz "A aba “x” não existe nesta ficha." (`[data-aba-inexistente]`); e
  `?aba=prontuario` (o nome da aba) é o Prontuário (`chaveDaAbaPedida`,
  `lib/clientes/aba-da-ficha.ts`). Prova: `tests/ficha-aba-pedida-diz-por-que.test.ts`.
- **O menu "…" do card move de etapa** (A3: só tinha ganho e perdido; no celular
  arrastar pesa): "Mover para a etapa" lista as outras etapas ABERTAS do funil
  (`[data-mover-para-etapa]`), pelo `updateLeadStage` de sempre — e a recusa
  (antes descartada) volta o card e diz por quê. Tem também "Agendar"
  (`[data-agendar-do-card]`, A29 da 20ª), a mesma janela do editor, sem
  abri-lo; aparece quando o card tem o Agendar (`podeAgendar`).
- **O card da cliente que comprou diz o VENDIDO** (A4: depois do plano de
  R$ 8.400, o card da Beatriz seguia com R$ 2.600, o preço do procedimento de
  interesse). Com a compra que o card já sugere marcar como ganho (A18 da 7ª),
  o valor do card é o vendido dela — "R$ 8.400,00 vendido"
  (`[data-valor-vendido]`): o pacote menos o cancelado, o pré-pago, o plano
  (a soma dos procedimentos vendidos menos o cancelado). `crm_sinais_do_quadro`
  (migration `20261110005501`, só `service_role`) é a conta de
  `crm_sinais_dos_clientes` com o valor ao lado (a de antes ficou sem quem a
  chame desde 18/11, com a mesma régua de compra — `20261124700001`). Nada se
  move sozinho (princípio 6).
- Prova: `e2e/crm-atritos-da-11.spec.ts`, `tests/crm-sugestao-do-agendar.test.ts`.

---

## Correções de 25/11 na ficha (decisões do Claude)

- **O Financeiro da ficha mostra o dia do pagamento** (D4, princípio 5): a
  linha paga diz `paid_at`; a em aberto, o vencimento (`isoDaLinha`,
  `lib/clientes/ordem-das-transacoes.ts`).
- **As tags em leitura** (D10): sem poder editar, a ficha mostra só as tags
  marcadas (selos), não as opções desligadas.
- **Um cartão por pacote em andamento** (D17, princípio 3): dois pacotes
  iguais aparecem os dois (`pacotesEmAndamento`/`pacoteDaFicha`,
  `lib/clientes/pacotes-da-ficha.ts`).
- **LGPD: o nascimento sai como dia** (D5): a exportação grava `AAAA-MM-DD`
  (`diaSemHora`, `lib/lgpd/export.ts`), sem passar por `Date` (a meia-noite
  UTC virava a véspera).
- **A ficha diz a hora no relógio da unidade do agendamento** (D3 da 30ª,
  FU-02): os próximos agendamentos, o histórico de procedimentos, a última
  falta e o aviso do arquivar saem no fuso da unidade de cada um e, quando
  não é o da tela, dizem qual ("15:00 (horário de Fernando de Noronha)" —
  `quandoNaFicha`/`diaNaFicha`, `lib/clientes/hora-na-ficha.ts`; a página
  manda o `fuso` de cada agendamento).
  **A linha do tempo também** (D4 da 47ª, decisão do Claude, 29/11, pela
  FU-02): o evento de um agendamento (aba Histórico) sai no fuso da unidade
  dele (`comOFusoDoAgendamento`, `lib/clients/historico-do-agendamento.ts`,
  nas duas fichas), e o pagamento, no da unidade do lançamento
  (`ProfileTransaction.fuso`, de `financeiroDaFicha`); o lançamento sem
  unidade e o resto (plano, pacote), no da tela. Prova:
  `tests/ficha-linha-do-tempo-no-relogio-da-unidade.test.ts`,
  `tests/ficha-linha-do-tempo-pagamento-no-relogio-da-unidade.test.ts`.
- **O "Agendamento" da linha do tempo diz como foi agendado** (D5 da 52ª,
  decisão do Claude, 30/11; princípio 3): o horário, quem atendia e o relógio
  da unidade de então, não os de agora. Cada um é o "de" da PRIMEIRA linha do
  histórico que o mudou: a remarcação (`de_scheduled_at`, desde a A2 da 31ª;
  `horarioQueFoiAgendado`), a troca de profissional (`old_professional_id`, ou
  `de` no repasse; `profissionalQueFoiAgendado`) e a troca de unidade
  (`old_branch_id`; `unidadeQueFoiAgendada`), nas duas fichas. Sem o "de"
  gravado, a linha não diz o horário nem o nome (princípio 4); o relógio fica
  o da unidade de agora. Prova:
  `tests/ficha-agendamento-no-horario-agendado.test.ts`,
  `e2e/ficha-historico-autor-e-avaliacao.spec.ts`.

## Correções de 25/11 no card e nos funis (decisões do Claude)

- **O valor do card** (D1 da 30ª; OP-01, IM-07; princípios 3 e 4): o
  vendido da cliente ligada; senão o valor ESTIMADO da oportunidade
  (`leads.value` — a importação o traz, e a janela tem o campo "Valor
  estimado", na criação e na edição); senão a soma dos preços de tabela dos
  procedimentos de interesse. A linha diz qual é ("R$ 1.600,00 estimado",
  "R$ 2.600,00 de tabela", "R$ 510,00 vendido"; `valorDoCard`,
  `lib/crm/valor-do-card.ts`, `[data-valor-do-card]`). O valor ilegível ou
  negativo é recusado com o motivo (`lerValorEstimado`) — virava nulo e
  apagava o que estava —, e a troca entra na linha do tempo ("Valor
  estimado"). Com o CRM em Ver, o campo aparece desligado, como os outros.
  **E o que o registro não guarda** (o Heitor, 25/11: "Se não for impossível,
  ainda que improvável, pode ser feito."; o impossível é o tipo da coluna,
  decisão do Claude, 25/11): acima de R$ 9.999.999.999,99 (`leads.value`,
  numeric(12,2)) — "No máximo 9.999.999.999,99 reais (o limite do registro).",
  na janela (`lerValorEstimado`, na criação e na edição) e no núcleo
  (`criarOportunidadeCore`, que o Copilot e a importação chamam; ele confere
  também o negativo). Era o "numeric field overflow" do banco, em inglês. A
  regra é UMA (`recusaDoValorEstimado`, `LIMITE_DO_VALOR_DA_OPORTUNIDADE`),
  que o Copilot lê. Prova: `tests/nucleo-recusa-o-que-o-registro-nao-guarda.test.ts`.
  **O nome, o e-mail e o telefone** eram varchar (255, 255, 30), e os da ficha
  e do contato, de onde vêm, `text`: a janela não os limita, e acima de 255 o
  banco recusava em inglês (a ficha de nome mais longo não virava
  oportunidade). Decisão do Claude, 25/11 (princípio 2): viraram `text`, como
  na ficha (migration `20261208000001`); o Copilot recusa o mesmo que a janela.
  Prova: `tests/oportunidade-nome-e-contato-cabem.test.ts`.
- **O card GANHO segue dizendo o vendido** (D2 da 30ª; OP-30): a sugestão
  "Comprou X…" é só do card aberto, mas o vendido vale também no ganho
  (`compraNoCard`, `lib/crm/sinais-do-card.ts`, a mesma nas duas páginas do
  quadro). No perdido, nada: a compra não foi daquela oportunidade.
- **A linha do tempo diz o gravado** (D11 da 30ª; OP-09, OP-26): o
  responsável de quem para quem ("Sem responsável" no vazio) e, no movimento
  à etapa perdida, o motivo com a observação (`trocaDoResponsavel`,
  `motivoDaPerdaNoEvento`, `lib/crm/linha-do-tempo.ts`).
- **"Ir para a conversa" sem WhatsApp** (D12 da 30ª; CLAUDE.md §11, 18/11):
  a quem não configura, "Peça à Admin da rede para conectar o WhatsApp"; a
  quem configura (Configurações em Gerenciar e a Admin da rede), o caminho
  (`semWhatsappParaConversar`, `lib/crm/conversa-da-oportunidade.ts`).
- **"Cadastrar como cliente" mostra as tags que vêm** (A1 da 30ª; TG-10,
  princípio 3): as tags da pessoa do card abrem MARCADAS e fixas no
  formulário (`prefill.tags`, `[data-tag-que-vem]`): elas chegam à ficha ao
  ligar o contato, então desmarcá-las não as tiraria. O do painel do inbox
  faz o mesmo com as tags do contato, e o formulário diz "vêm do contato"
  (`prefill.tagsDe`; decisão do Claude, 25/11). O campo de valor do painel se
  chama "Valor estimado", o nome do card (princípio 3).
- **Com o CRM em Ver, o card não oferece editar as tags** (A2 da 30ª;
  CLAUDE.md §14): só os selos, sem o "x" nem o "Editar tags".
- **Arquivar funil com oportunidades pergunta antes** (A3 da 30ª; decisão do
  Claude 4, OP-15 por analogia, princípio 7): "Arquivar o funil “X”? As N
  oportunidades dele (M abertas) saem do quadro e dos relatórios. Reativar o
  funil as traz de volta.", com "Arquivar mesmo assim" e "Cancelar"
  (`perguntaAoArquivarFunil`, `lib/crm/arquivar-funil.ts`;
  `oportunidadesNoFunil`). Não recusa; o funil vazio arquiva direto.

## A campanha por WhatsApp no inbox e na ficha (23/12)

- **A conversa aparece na lista já no envio** (o Heitor, 2026-12-23: "acho que
  faz mais sentido aparecer na lista, independente de resposta, assim quem tiver
  atendendo sabe que a msg foi enviada"), com "Campanha · <nome>" no lugar de
  quem enviou. Usa a conversa daquele celular naquele número, ou abre uma.
- **A mensagem de campanha não é resposta da equipe** (proposta do Claude,
  aprovada): `messages.de_campanha` não tira de "aguardando resposta", não conta
  na 1ª resposta, não cria oportunidade e não dispara automação. A resposta da
  cliente é uma mensagem recebida comum.
- **Não precisa consentir para receber, e a rede pode exigir** (proposta do
  Claude, aprovada): cada CELULAR aceitou, pediu para sair ou não tem registro
  (`campanha_preferencias`, `lib/campanhas/preferencia.ts`). Quem pediu para sair
  nunca recebe; na campanha, "Quem não pediu para sair" (o padrão) ou "Só quem
  aceitou". Registra-se na ficha e no cadastro (Clientes em Gerenciar), no perfil
  do portal, na importação e respondendo "quero receber" (a confirmação só diz
  "volta a receber" a quem tinha saído).
- **Sair**: quem já recebeu campanha responde só "parar", "pare", "sair", "stop"
  ou "descadastrar". Vale para todas as fichas daquele celular. O sistema
  confirma uma vez, e o "PARAR" não põe em "aguardando". Parar pelo próprio
  WhatsApp (131050, `user_preferences`) tem o mesmo efeito. A planilha e o
  cadastro não desfazem a saída.
- **A palavra se reconhece pela conversa ou pelo celular naquele número**
  (`campanha_resposta`): o WhatsApp responde muitas vezes sem o nono dígito, e a
  mensagem cai na conversa que já existe com ele (`resolveConversation`,
  `variantesDoTelefone`). Vale também para quem ficou sem confirmação e para a
  campanha já excluída.
- Prova: `e2e/campanha-whatsapp-inbox.spec.ts`, `e2e/campanha-whatsapp-descadastro.spec.ts`,
  `e2e/campanha-whatsapp-excecoes.spec.ts`.

## Correções de 26/11 no inbox e no CRM (decisões do Claude)

- **A resposta que não saiu não conta** (D2 da 32ª, a Decisão A; princípio
  3): só a mensagem de saída ACEITA pelo provedor (`sent`, `delivered`,
  `read`) tira a conversa de "aguardando" e conta a 1ª resposta. A "Não
  enviada" (e a que ainda está "enviando") deixa `awaiting_since` como
  estava; a que é aceita DEPOIS conta quando passa a aceita
  (`on_new_message` no INSERT e `on_mensagem_aceita` no UPDATE da situação,
  migration `20261210100001`). Os dados de antes que o banco prova (a
  falhada entre a mensagem da cliente e a primeira aceita) foram
  recalculados na mesma migration (princípio 4: o resto fica). A tela segue
  a coluna. Prova: `tests/inbox-resposta-nao-enviada.test.ts`,
  `e2e/mensagens-saida.spec.ts`.
- **A recusa do servidor não zera a janela da oportunidade** (D3 da 32ª;
  princípio 3): o envio passa pelo `onSubmit` (sem o reset automático do
  `<form action>` do React 19), e cada abertura da janela começa do zero
  (a chave do formulário muda a cada abertura). Prova:
  `tests/crm-oportunidade-recusa-mantem-o-formulario.test.ts`.
- **Sem número ligado, o inbox diz por quê** (A1 da 32ª; IN-15): quando o
  cargo mostra só as caixas da pessoa (`inbox_caixas = 'minhas'`) e nenhuma
  está ligada a ela (`caixasDoAlcance` devolve `[]`), a lista diz que só
  aparecem as conversas sem número e quem liga (a Admin da rede, em
  Configurações → Integrações; ligar a pessoa ao número é configuração da
  rede, CLAUDE.md §11). `AVISO_SEM_NUMERO_LIGADO`,
  `lib/inbox/aviso-sem-numero.ts`, `[data-inbox-sem-numero]`.
- **A bolha enviada diz por qual número saiu** (A2 da 32ª; WL-06): só quando
  a rede tem mais de um número (o removido não conta para "mais de um", mas
  segue nomeando as dele): "pelo número Comercial", também na "Não enviada"
  (o número por onde tentou). `comNumeroDeSaida`,
  `lib/inbox/numero-da-bolha.ts`, `[data-numero-de-saida]`.
- **A bolha que falhou aparece uma vez** (A3 da 32ª; princípio 3): na falha,
  a otimista dá lugar à mensagem gravada que a action devolve, com o id real
  (`trocarOtimista`, `lib/inbox/bolha-otimista.ts`).
- **"Tentar de novo" na bolha que não saiu** (o Heitor, 26/11, página de
  perguntas, R11: "Está no escopo: o botão 'Tentar de novo' na bolha que não
  saiu"; IN-18). A "Não enviada" de saída tem o botão `[data-tentar-de-novo]`,
  só para quem pode mandar naquela conversa (o CRM em Gerenciar, a mesma
  régua do campo de resposta); quem só vê não tem o botão, e a action
  (`reenviarMensagem`, `actions/inbox.ts`) recusa: "Seu cargo não responde
  conversas.". As travas são as de um envio comum: o recurso do plano,
  `bloqueioDoSuporte`, a mensagem ao alcance (`mensagemAoAlcance`: a rede, a
  conversa e as caixas do cargo), a conversa encerrada ou de número removido
  não reenvia, e a janela de 24 h medida na caixa por onde sai
  (`ultimoInboundNaCaixa`). O núcleo é `reenviarNaConversa`
  (`lib/inbox/reenviar.ts`):
  - sai a MESMA mensagem (texto, mídia com a legenda, resposta citada; o
    modelo aprovado com os valores refeitos do texto gravado,
    `valoresDoTextoDoModelo`) pelo MESMO número; se ele saiu do ar ou foi
    removido, pelo da conversa (`numeroDoReenvio`,
    `lib/inbox/numero-do-reenvio.ts`). O número de outra pessoa (nem o dela,
    nem o da conversa) não se usa: a tela diz para escrever de novo
    (decisão do Claude, 26/11, pela regra do número ligado, `whatsapp-push.md`
    §9.8.0);
  - **sem bolha nova**: a mesma linha passa de `failed` a `sending`
    (reivindicada pelo `status = 'failed'`: dois cliques, um envio só — o
    segundo ouve "Esta mensagem já está saindo." ou "Esta mensagem já
    saiu.") e a `sent` com a hora do reenvio; a bolha vai ao fim da conversa
    (decisões do Claude, 26/11);
  - a 1ª resposta e o "aguardando" contam UMA vez, quando ela passa a aceita
    (`on_mensagem_aceita`, migration `20261210100001`, acima); o fato
    "mensagem enviada" não se emite de novo (decisão do Claude, 26/11: a
    automação já viu a mensagem quando ela foi escrita);
  - o provedor recusou de novo: volta a "Não enviada", com o motivo
    (`falhaDoEnvio`).
  Prova: `tests/inbox-tentar-de-novo.test.ts`, `e2e/mensagens-saida.spec.ts`
  ("Tentar de novo").
- **O painel da conversa acompanha a linha do tempo** (A4 da 32ª; AG-18):
  a linha nova de `lead_events` marca o sinal de cada conversa da pessoa da
  oportunidade (`private.sinal_da_linha_do_tempo`, migration
  `20261210100002`), e o painel, ao sinal, recarrega o card e a linha do
  tempo pelo servidor; o "Agendar" do painel também recarrega a linha do tempo.
- **O "Só leitura" da oportunidade parece leitura** (A5 da 32ª; princípio
  7): os campos do fieldset desligado têm o fundo do card, a linha fina e o
  cursor comum (`CSS_SO_LEITURA`, no modal).
  E sem nada que convide a mexer (A9 da 38ª; CLAUDE.md §14, princípio 7):
  sem a seta do seletor, sem o calendário da data (a data de retorno é
  texto), sem a alça das observações, sem o "Preencha pelo menos um dos
  campos abaixo", o vazio como "—" e os procedimentos de interesse só os
  escolhidos, em texto (`[data-procedimentos-so-leitura]`). Prova:
  `tests/crm-oportunidade-so-leitura-sem-cara-de-campo.test.ts`,
  `e2e/crm-atritos-da-9.spec.ts` ("A9 da 38ª").
- **O filtro "Etapa" do inbox não mistura os funis** (A5 da 32ª; princípio
  7): cada etapa da conversa leva o funil DELA (`stage_funnel_ids`, alinhado
  a `stage_ids`); escolhido o funil, só as etapas dele; com mais de um funil
  e nenhum escolhido, a etapa diz o funil ("Vendas · Novo" — `rotuloDaEtapa`,
  `lib/inbox/rotulo-da-etapa.ts`).

## Correções de 27/11 no inbox (38ª; decisões do Claude)

- **Quem só vê não tem o campo de resposta** (D1 da 38ª; CLAUDE.md §14): com
  o CRM em Ver, a conversa se lê, e o compositor (campo, anexo, áudio,
  respostas rápidas, modelo), o contexto da resposta e os avisos de envio (a
  outra caixa, a janela de 24 h) não aparecem — um bloco só, aberto por
  `canEdit`, em `crm-inbox.tsx`. `sendMessage`, `sendMediaMessage`,
  `sendTemplateMessage` e `editMessage` devolvem "Seu cargo não responde
  conversas." (`{ error }`, como o `reenviarMensagem`) em vez de lançar. Prova:
  `tests/inbox-quem-so-ve-nao-responde.test.ts`.
- **A faixa "N aguardando resposta" é da rede inteira ao alcance** (D6 da
  38ª; IN-10): conta no banco (`inbox_aguardando`), com as caixas do cargo, os
  filtros e a busca da lista, sem o corte da página; a cor é a da que espera
  há mais tempo. O filtro mora num lugar só, `private.inbox_filtradas`, de onde
  leem a página (`inbox_pagina`) e a contagem (migration `20261217100002`). A
  primeira página (`getConversations` sem cursor) traz `aguardando`
  (`aguardandoDoInbox`, `lib/inbox/pagina.ts`). Prova:
  `tests/inbox-aguardando-da-rede-inteira.test.ts`.
- **A prévia e a "Última interação" contam só o que saiu ou chegou** (A6 e A7
  da 38ª; IN-18): a saída que não foi aceita pelo provedor não mexe no texto,
  na hora nem na direção da última mensagem (`on_new_message`); passa a mexer
  quando é aceita (`on_mensagem_aceita`, sem passar por cima de uma mais nova).
  A conversa sem nenhuma mensagem que conte fica na lista com a hora da
  primeira (a "Não enviada" com o "Tentar de novo" segue à vista). Na tela,
  nada de prévia otimista: `comPreviaDaMensagem` (`lib/inbox/previa.ts`) no que
  o servidor devolve. Migration `20261217100001` (com os dados de antes).
  Prova: `tests/inbox-previa-so-o-que-saiu.test.ts`.
- **O `?c=` de uma conversa da rede fora das caixas do cargo avisa** (A8 da
  38ª; CLAUDE.md §6): a página volta com `?aviso=conversa-fora-do-alcance`
  ("Essa conversa é de um número de WhatsApp que o seu cargo não vê no
  Inbox."), uma vez, mantendo o `?c=` — as mensagens seguem trancadas por
  `conversaAoAlcance`. O id que não é da rede não avisa (diria que existe).
  `conversaDoEnderecoForaDoAlcance`, `lib/inbox/conversa-do-endereco.ts`.
  Prova: `tests/inbox-conversa-fora-do-alcance-avisa.test.ts`.

## Correções de 27/11 na LGPD (35ª; decisão do Claude)

- **O pacote que a equipe gerou pela ficha sem o prontuário diz que foi a
  equipe** (D10 da 35ª; LG-07, LG-10): dizia "Você não pediu o prontuário…
  faça um novo pedido no app", como se a cliente tivesse pedido. Com
  `requested_via = 'equipe'` e o prontuário fora, o PDF diz "Este pacote foi
  gerado pela equipe sem o prontuário (…)." e o JSON "Não incluído: o pacote
  foi gerado pela equipe sem o prontuário." (`textoDoProntuarioForaDoPacote` e
  `prontuarioNaSolicitacao` com `{ pelaEquipe }`, `processExportRequest`). O
  pedido da cliente segue como era. Prova: `tests/lgpd-pacote-da-equipe-sem-prontuario.test.ts`.

## Correções de 27/11 na LGPD (39ª; decisões do Claude)

- **Quem libera o prontuário vê o pedido sem Clientes** (D2; LG-06, LG-08): o
  aviso chamava quem tem o Prontuário em Gerenciar, e a aba dela escondia tudo
  ("o cargo precisa de Clientes (Ver)"). Sem Clientes em Ver e com o
  Prontuário em Gerenciar, a aba lista os pedidos com o prontuário a liberar,
  com o Liberar/Negar (`pedidosDaAbaLgpd`, `lib/lgpd/pedidos-da-aba.ts`; a
  `listDataRequests` filtra no banco). O resto da lista segue pedindo
  Clientes em Ver (Q08). Prova: `tests/lgpd-aba-de-quem-libera-o-prontuario.test.ts`.
- **As fotos vão no pacote, com o link** (D14; LG-12): vinham só contadas
  ("fotos: 1"). Cada foto clínica viva da ficha vai com um link assinado do
  arquivo, com a validade do pacote (30 dias): a do atendimento sob ele
  (`fotosDoAtendimento`; no PDF, 'Foto "Antes" (…): <link>'), as outras em
  "Prontuário — fotos anexadas à ficha" (`fotosAnexadasAFicha`). O arquivo que
  não existe mais diz "o arquivo não foi encontrado" (`lib/lgpd/fotos.ts`). A
  contagem (`fotos`) continua.
- **A ficha de saúde não se repete no JSON** (D14; LG-12): a do prontuário
  (`general_anamnesis`, versão 2) ia como `anamneseGeral` E, pelo pedido
  respondido, em `fichasDeSaude`. Ela entra em `fichasDeSaude` pela regra do
  PDF (`fichasDeSaudeDoProntuario`), uma vez; a ficha antiga (sem a versão 2)
  segue em `anamneseGeral`. Prova: `tests/lgpd-fotos-e-ficha-no-pacote.test.ts`.

## Correções de 28/11 na LGPD (44ª; decisão do Claude)

- **O app diz por que o prontuário ficou fora** (D9; LG-07): o pedido negado
  dizia só "Prontuário não incluído"; o PDF e o JSON diziam que a equipe não
  liberou. O rótulo do app é "Prontuário não liberado pela equipe", da mesma
  constante do pacote (`rotuloDoProntuarioNoApp` e `prontuarioNaSolicitacao`,
  `lib/lgpd/situacao-do-prontuario.ts`). Prova:
  `tests/lgpd-o-app-diz-por-que-o-prontuario-ficou-fora.test.ts`.

## Correções de 29/11 no card (48ª; decisões do Claude)

- **A compra cancelada diz o vendido que ficou** (D5; OP-30, "o pacote menos
  o cancelado"; princípio 3): o pacote cancelado e estornado deixava o card
  ganho em "R$ 480,00 estimado". O sinal do quadro (`crm_sinais_do_quadro`)
  conta o pacote, o pré-pago e o plano pago também cancelados, com o que
  ficou (o pacote menos o cancelado, o pré-pago menos as unidades
  canceladas, o plano menos o cancelado), e `valorDoCard` diz "vendido" com
  R$ 0,00. A cancelada inteira não sugere "Comprou X" e perde para uma compra
  que ficou. Prova: `tests/crm-card-da-compra-cancelada.test.ts`.
- **A linha do tempo do card diz o que a cliente ligada fez** (D4; OP-01):
  desde que a oportunidade nasceu, o check-in, o atendimento (com quem), a
  falta, o cancelamento do agendamento, a compra (o pacote vendido, não o de
  fora, o pré-pago e o plano, no primeiro recebimento pago; o Heitor, 17/12)
  e a compra cancelada
  (`crm_fatos_da_cliente`, lido pelo servidor em `getLeadEvents`). O que é da
  agenda aparece a quem tem a Agenda ou os Clientes em Ver; a compra, a quem
  vê o card. São de todas as unidades da rede, como o Histórico da ficha
  (H5). O "sem movimento há" conta só o que se fez no card. Prova:
  `tests/crm-linha-do-tempo-com-o-que-a-cliente-fez.test.ts`, o caso "D5 e
  D4 da 48ª" de `e2e/crm-lembretes.spec.ts` (escrito, não rodado).

## Correções de 30/11 no PDF da LGPD (51ª; decisões do Claude)

- **O PDF diz o que o JSON diz** (D7; LG-11, princípio 3): a transação leva
  a forma de pagamento (o mesmo `rotuloDaForma` do `formaDePagamento`; sem
  forma, nada), e a "Conta no aplicativo" o último acesso — "primeiro acesso
  em 29/11/2026 — último acesso em 30/11/2026, 10:12"
  (`linhaDaTransacaoNoPdf`, `lib/lgpd/linhas-do-pdf.ts`; `linhaDaContaNoApp`).
- **"pela equipe", não "por a equipe"** (D10): o PDF diz quem respondeu a
  ficha com a contração (`porQuem`); o JSON segue com `respondidaPor: 'a
  equipe'`. Prova: `tests/lgpd-pdf-diz-o-que-o-json-diz.test.ts`.

## Correções de 30/11 no CRM (51ª; decisões do Claude)

- **As etapas de desfecho são do funil, não da permissão** (D8; princípio
  3): com o CRM em Ver, o card que comprou dizia "(este funil não tem etapa
  de ganho)" num funil com o Fechado. O quadro lê o ganho e o perdido do funil
  sempre (`desfechosDoFunil`, `lib/crm/desfechos-do-funil.ts`); o "Mover
  para…", o menu e o arraste seguem só com o CRM em Gerenciar. Prova:
  `tests/crm-card-comprou-diz-o-ganho-a-quem-so-ve.test.ts`.
- **O botão "Configurar funis" diz o nome** (A6; princípio 7): era só o
  ícone. Prova: `tests/crm-configurar-funis-com-rotulo.test.ts`.
- **"Outro" por último também nas origens** (A8; princípio 7): a origem nova
  entrava depois de "Outro", e o motivo novo, antes. `origensDaRede` passa por
  `motivosComOutroPorUltimo`, na configuração e em toda escolha. Prova:
  `tests/crm-origens-outro-por-ultimo.test.ts`.
- **O e-mail da pessoa chega à ficha que nasce do card** (A9; princípio 3): o
  "Cadastrar como cliente" do card vem com o e-mail do contato e, sem ele, o do
  card (`emailParaAFicha`, a regra do inbox, A16 da 5ª; o quadro lê
  `emailsDasPessoas`). A ficha que o "Agendar" do CRM cria nasce com ele
  (`emailDaPessoaDoAgendar` → `garantirClienteRapido.emailAoNascer`); a ficha
  que já existe não ganha nada por ele. O card segue mostrando a sua cópia.
  Prova: `tests/crm-email-da-pessoa-chega-a-ficha.test.ts`.
- **O aviso do card só na linha que cria o card** (A10; IM-18): o relatório
  dizia "a oportunidade entra com…" também na linha de quem já tinha card
  aberto no funil (IM-06). O servidor separa os avisos do card
  (`validarLinha(…, { avisosDoCard })`) e só os junta quando o card nasce; sem
  card, a linha não conta "com aviso" por eles.
  Prova: `tests/importacao-aviso-do-card-so-com-o-card.test.ts`.
- **A prévia também (IM-12)**: a linha que não cria card não mostra os avisos
  do card, e o destino dela diz por quê, curto. São dois casos: a pessoa que a
  linha encontra já tem oportunidade aberta no funil escolhido ("· já tem
  oportunidade aberta neste funil"), ou uma linha anterior da mesma pessoa
  cria o card ("· a oportunidade é a da linha N"; o "junta com a linha N" já
  diz isso). A mesma pessoa é o mesmo telefone, com ou sem o nono dígito, ou,
  no contato só com e-mail, o mesmo e-mail. A linha anterior cujo card vai para
  uma etapa fechada (ganho, perdido) não conta. Quem já tem o card aberto vem
  do servidor (`cruzamentoDaImportacao`, com a etapa da tela) e sai da MESMA
  conta da importação (`contatosComOportunidadeAberta`,
  `lib/importacao/oportunidade-aberta.ts`). Sem "Criar oportunidade no funil",
  nenhuma linha mostra aviso do card. O botão conta pessoas, não cards, e não
  muda. Prova: `tests/importacao-previa-sem-card-novo.test.ts`.

## Correções de 30/11 no card (53ª; decisões do Claude)

- **"Comprou Pacote 3 limpezas", sem repetir a palavra** (A4; OP-29,
  princípio 7): o card e a linha do tempo diziam "Comprou Pacote Pacote 3
  limpezas" — o banco punha "Pacote " na frente de um nome que já começava por
  ela. A palavra não se repete quando o nome já começa por "Pacote" (sem
  diferença de maiúscula; "Pacotão" não é a palavra), no sinal do quadro e da
  ficha, nos fatos da cliente e no fato gravado da compra
  (`private.nome_de_pacote`, migration `20270101200002`). O fato já gravado
  fica como está (é o retrato). Prova: `tests/crm-comprou-sem-repetir-pacote.test.ts`,
  o caso "A4 da 53ª" de `e2e/crm-lembretes.spec.ts` (escrito, não rodado).
  **A mesma régua no sistema inteiro**: onde o sistema escreve a palavra antes
  do nome do pacote, é `nomeDePacote(nome, palavra)` no app
  (`lib/pacotes/nome-de-pacote.ts`) e `private.nome_de_pacote(nome, palavra)`
  no banco — o extrato das comissões ("Venda do Pacote 3 limpezas", "Sessão
  do…", "… (responsável)"), a sessão do pacote e o crédito ao agendar, o botão
  "Usar o pacote", a Auditoria ("Vendeu o Pacote 3 limpezas"), o Copilot, a
  descrição do lançamento da venda ("Pacote — 3 peelings" segue; "Pacote 3
  limpezas" não repete), a nota do pacote cancelado e a descrição gravada na
  comissão da venda (migrations `20270101200003` e `20270101200004`). O que já
  foi gravado fica. O "Cancelamento do pacote “…”" (R43, nome entre aspas)
  segue como está. Prova: `tests/pacote-nome-sem-repetir-a-palavra.test.ts`.

## A conversa encerrada não aguarda (01/12)

- **Encerrar tira o "aguardando"; a cliente que escreve de novo reabre**
  (o Heitor, 01/12, R74: "Sai do aguardando; reabre"; achado 1 da montagem
  da rede de demonstração; IN-10 e IN-18). A conversa encerrada não aguarda
  resposta: sai da faixa "N aguardando resposta" e do filtro "Aguardando".
  A mensagem RECEBIDA numa conversa encerrada, em qualquer canal, a reabre
  (`open`) e volta a marcar aguardando desde ela. A mensagem importada é
  histórico: não reabre nem marca. A regra mora no banco, para valer em todo
  caminho que encerra: o gatilho `trg_conversa_encerrada_nao_aguarda` (antes
  de gravar a conversa) zera `awaiting_since` da encerrada, `on_new_message`
  reabre a encerrada na recebida, e a restrição
  `conversations_encerrada_nao_aguarda` prova o invariante (migration
  `20270106300001`, com os dados de antes). A tela tira o "aguardando" da
  linha ao encerrar, sem esperar a volta do servidor. A cliente que só diz
  "obrigada" continua aguardando: o sistema não interpreta o texto, e
  encerrar é como a equipe diz que acabou. Prova:
  `tests/inbox-encerrada-nao-aguarda.test.ts`.
- **Reabrir à mão volta a aguardar** (decisão do Claude, 01/12, pela IN-18:
  "aguardando" é a mensagem da cliente ainda sem resposta aceita, e a R74 o
  tira só enquanto a conversa está encerrada). A conversa encerrada que alguém
  reabre pelo status aguarda de novo desde a primeira mensagem recebida
  depois da última resposta aceita (a importada não conta), a mesma conta dos
  dados de antes da `20261210100001`; sem recebida depois dela, não aguarda.
  É o mesmo gatilho, `trg_conversa_encerrada_nao_aguarda` (migration
  `20270106300002`). A reaberta pela mensagem nova aguarda desde ela, como
  acima. Na tela, se a troca de status não grava, volta só o status: o
  aguardando fica com o que o servidor trouxer. Prova: o mesmo teste.

### A Conferência 2 no CRM e Inbox (15/12)

O que a conferência regra por regra corrigiu (`docs/conferencias/06-crm-inbox.md`):

- **O documento é um OU outro, também no Unificar** (CL-01, CL-08): o CPF não
  entra na ficha que tem passaporte ou RNE. Prova:
  `tests/unificar-documento.test.ts`.
- **A conversa se acha também pelo telefone que ela mostra**: editado o número
  da pessoa, `contact_phone` muda e os `contact_aliases` não. A mensagem do
  número novo batia no índice único da caixa e se perdia, com o webhook
  respondendo 200. `resolveConversation` procura pelos dois. Prova:
  `e2e/contato-propaga.spec.ts`.
- **A perda feita por automação grava a data** (OP-26), como a feita à mão.
  Prova: `tests/automacao-perda-tem-a-data.test.ts`.
- **A tag no endereço vale em qualquer grafia** (TG-07): `comONomeDoVocabulario`
  antes do filtro, no Financeiro e nos Tratamentos. O filtro do inbox oferece
  as arquivadas em uso (TG-14).
- **"Também falou aqui" abre a conversa que está fora das 30 da lista** (IN-13).
  Prova: `e2e/inbox-paginado.spec.ts`.
- **Os Documentos da ficha arquivada são só leitura** (LG-15): ficam o "Ver" e o
  "PDF". Prova: `tests/ficha-arquivada-documentos-so-leitura.test.ts`.
- **O pacote da LGPD entrega os arquivos**: o link de cada PDF assinado (LG-11,
  `lib/lgpd/pdfs-assinados.ts`) e o de cada foto dos campos da ficha de
  atendimento (LG-12, `linksDasFotosDasFichas`); a foto cujo arquivo não existe
  diz isso. O "Cliente desde" é o da ficha, com o `cadastroNoSistema` ao lado
  (IM-20). Provas: `tests/lgpd-pacote-entrega-o-pdf-assinado.test.ts` e
  `tests/lgpd-foto-do-campo-com-link.test.ts`.
- **Na importação, a origem da linha vale mais que a UTM** (IM-08, princípio 3:
  é a que a prévia mostra; `origemDaLinha`), e o valor negativo ou acima do
  limite diz isso, em vez de "ilegível" (OP-37). Prova:
  `tests/importacao-origem-e-valor-da-linha.test.ts`.
- **O "Agendar" do inbox abre com o telefone formatado** (A25). Prova:
  `e2e/telefone-formatado.spec.ts`.

### Fora da lista (o Heitor, 17/12: "Corrigir")

- **Duas pessoas no mesmo telefone, uma com ficha e outra sem: a mensagem
  nova cai na da ficha**, sempre. O gatilho `fn_conversa_ganha_contato` acha a
  pessoa pela ficha primeiro, depois a mais antiga (era `limit 1` sem ordem;
  migration `20270207500001`), e a oportunidade da conversa nova, em
  `resolveConversation`, vai pela mesma ordem (`oportunidadeDoTelefone`,
  `lib/inbox/oportunidade-do-telefone.ts`). Provas:
  `tests/mensagem-cai-na-pessoa-com-ficha.test.ts` e
  `e2e/contato-mesmo-telefone-cai-na-ficha.spec.ts`.
- **A frase dos funis só onde a pessoa tenta configurá-los** (ver A18 da 18ª,
  acima).
- **O menu "Ações" do card abre dentro da tela**, também na coluna que a
  borda da janela corta: o painel fica entre as bordas, mesmo com o botão
  fora delas, e se mede depois de abrir (`posicaoDoPainel`,
  `components/shared/picker-compacto.tsx`). Prova:
  `tests/menu-do-card-dentro-da-tela.test.ts`.
- **A "Nova oportunidade" aberta pela busca traz a rede social do contato**,
  como a aberta pelo inbox (`pessoaParaNovoLead`). Prova:
  `tests/nova-oportunidade-da-busca-traz-a-rede-social.test.ts`.
- **As fichas criadas por uma importação aparecem agrupadas na Auditoria**:
  uma linha da importação ("Importou a planilha X: criou N fichas, completou
  M fichas e criou K oportunidades") que abre cada registro. A escrita da
  importação leva a via `importacao:<id>` (`comViaDaImportacao`), o gatilho a
  grava na coluna `via` (migration `20270207500002`), a tela junta as linhas da
  mesma via (`lib/auditoria/importacao-agrupada.ts`) e a leitura por gravação
  traz a importação inteira que a página começou. Prova:
  `tests/auditoria-importacao-agrupada.test.ts`.
- **O envio da planilha que falha no meio diz que a importação foi
  descartada** ("O envio da planilha falhou e a importação foi descartada.
  Envie de novo."): a falha ao guardar as linhas, depois de apagada a
  importação, e o envio que cai no navegador (`IMPORTACAO_DESCARTADA`,
  `lib/importacao/descartada.ts`). Prova:
  `tests/importacao-envio-falho-diz-descartada.test.ts`.

## O que nunca fazer aqui

```
❌ Marcar "aguardando" numa conversa encerrada (a encerrada não aguarda; a recebida a reabre — R74, 01/12)
❌ Mover a oportunidade pela TELA sem a pergunta das automações (usePerguntaDasAutomacoes) — o "Não" do Heitor sumiria nesse caminho
❌ Pôr tag sozinho (gatilho, origem, unidade, importação de outra coluna) — só a pessoa marca, ou a ação "Adicionar tag" que a rede montou (tests/tags-so-quem-marca trava)
❌ Entrada livre de tag numa tela (o gatilho põe a tag nova no vocabulário da rede): é o TagPicker, e a action passa por tagsDoVocabulario (D7 da 18ª)
❌ Dar sentido a um nome de tag (selo, cor, regra que compara a tag a um nome fixo) — nenhum nome tem significado para o sistema (TG-01; tests/tags-so-quem-marca trava)
❌ Ler uma tag como "a unidade da cliente" — não existe tag de unidade (H16); "a cliente nesta unidade" é a atendida nela
❌ Recortar a lista de Clientes por unidade — a cliente é da rede (CL1–CL3)
❌ Gerar exportação de LGPD dentro do request — usar after() + o cron de retomada
❌ Entregar pacote de LGPD com consulta que falhou em silêncio — no export, erro aborta
❌ Ler os insumos do atendimento de medical_record_entries.products_used (nada grava ali) — moram no estoque: o movimento PROCEDURE_USAGE do appointment_id (D18 da 8ª)
❌ Tratar a conversa como a pessoa — a pessoa é contacts, a conversa é uma thread
❌ Editar nome/telefone numa cópia (conversa, oportunidade) sem propagarDadosDaPessoa
❌ Buscar oportunidades por leads.conversation_id (é a thread de ORIGEM; a pessoa é contato_id)
❌ Ler leads pela SESSÃO numa tela que roda na unidade (a política de leitura só deixa passar quem é da rede, e a oportunidade é sempre da rede: o quadro da unidade via "0 leads" até 2026-10-20) — o servidor lê pelo cliente de serviço, com a rede na consulta
❌ Agrupar a fila do inbox por pessoa — é uma linha por conversa (decisão de 2026-09-26)
❌ Ler tags de conversations.tags (é semente; a fonte é contacts.tags)
❌ Dar tag própria à oportunidade, ou ler/gravar leads.tags — a tag é da PESSOA (o Heitor, 18/11): o card lê EMBED_TAGS_DA_PESSOA e grava por gravarTagsDaOportunidade
❌ Gravar contacts.client_id fora de private.ligar_contato_a_ficha (ou de um update com .is('client_id', null)), ou religar o contato que já é de outra ficha
❌ Ligar a conversa à ficha por e-mail, nome ou com DUAS fichas no telefone — só o telefone de UMA ficha ativa (o Heitor, 18/11: "liga sozinha quando bater com uma ficha só")
❌ Criar clients.contato_id (a volta da ligação): duas chaves entre clients e contacts deixam o embed ambíguo (PGRST201)
❌ Abrir escrita pela sessão em contacts ou clients (o espelho das tags mudaria a ficha sem a trava da action)
❌ Filtro de tag com && (OU) — é E em todo lugar, como o público das campanhas desde 18/11
❌ Procurar "o anúncio do cliente" na conversa mais recente em vez da mais recente COM anúncio
❌ Ligar conversa a contato no TypeScript (é gatilho; senão o próximo ponto esquece)
❌ Filtrar por canal ou caixa ao procurar o contato (é o cruzamento que interessa)
❌ Mostrar o nome da conversa (contact_name) em vez do da pessoa (contacts.name)
❌ Oferecer apagar oportunidade (lead) — a que não vai adiante é marcada perdida
❌ Escrever "lead" em texto que se lê (tela, aviso, erro da action, o "Não consegui ___", rótulo, relatório, Copilot) — a pessoa é o "contato", o card é a "oportunidade" (CR1; tests/oportunidade-no-texto trava)
❌ Chamar o cadastro da pessoa do card de "Converter" — é "Cadastrar como cliente", o botão e a janela, no quadro e no inbox (CR2; revisão de 24/11, Q13 — o envio do formulário segue "Cadastrar cliente")
❌ Mover o card sozinho por um fato do sistema (agendar, concluir, pagar) — "não existe movimento automático padrão nos funis": é a automação da rede (crm-05)
❌ Levar oportunidade a etapa perdida pela tela sem o motivo, ou gravar crm_stage_id fora de moverEtapaCore / camposDaPerda (o motivo e o perdido_em ficam velhos)
❌ Importar (planilha, lote) emitindo evento de domínio, ou trocando dado que a ficha já tem
❌ Recusar a linha da planilha por um campo OPCIONAL ilegível (CPF, e-mail, data, unidade, etapa…): ela entra sem ele, com o aviso — só o impossível recusa (D2 da 8ª, princípio 2)
❌ Gravar a "última visita" da planilha como atendimento (inventa agendamento, receita e comissão): é clients.ultima_visita_antes (F35)
❌ Contar como cliente nova do mês a ficha importada com "cliente desde" ou "última visita" de antes — é least(coalesce(cliente_desde, created_at), ultima_visita_antes), a régua da lista (o Heitor, 28/11)
❌ Escrever "Cliente desde" pelo created_at, ou ler cliente_desde com new Date (vira a véspera): é lib/clientes/cliente-desde.ts (D6 da 10ª)
❌ Gravar telefone importado fora do formato do WhatsApp (55 + DDD + número, só dígitos) — a pessoa não se acha depois
❌ Escrever "Dono" na tela para o responsável da oportunidade (é "Responsável" em todo lugar)
❌ Trocar leads.owner_id fora de trocarResponsavelCore (o histórico perde o "de")
❌ Ler o owner_id vazio sem a marca _responsavelNaTela como "Sem responsável", ou abrir a "Nova oportunidade" com um Responsável diferente do que a tela vai mandar (D1 da 11ª)
❌ Oferecer tag de uma lista fixa (a CLIENT_TAGS saiu) ou do que está em uso — é o vocabulário da rede (tagsAtivasDaRede)
❌ Semear tag no catálogo da rede (na rede nova, na migration, no seed): a rede nasce sem tag e cria as dela (2026-11-16)
❌ Oferecer a origem da oportunidade da lista fixa (LEAD_SOURCES) onde a rede escolhe — são as origens dela (crm_origens: origensDaRede, useOrigensDaRede); LEAD_SOURCES fica para a atribuição do anúncio e o fallback (A14 da 7ª)
❌ Dizer "hoje"/"ontem" de um registro por 24 h corridas (differenceInDays) — é o dia de Brasília (idadeDoLead, dayKeyTZ — D12 da 12ª)
❌ Mover o card porque a cliente comprou — o card SUGERE ("Mover para Fechado"), quem move é a pessoa (A18 da 7ª, crm-05)
❌ Renomear a ficha sem levar o nome às pessoas ligadas a ela (atualizarClienteCore → propagarDadosDaPessoa — A21 da 7ª)
❌ Renomear tag com update à mão em uma tabela só (é renomear_tag, em todas, numa transação)
❌ Política de `clients` (ou de tabela que segue a ficha: injetáveis…) que confere `clients.branch_id` / `can_access_branch` da ficha — a ficha é da REDE: a equipe confere a rede (`tenant_id` da sessão, `cliente_da_minha_rede`), a cliente `clientes_do_login()` (auditoria das regras, 18/11; prova `e2e/rls-cliente-da-rede.spec.ts`)
❌ Lançar a trava de módulo (assertPermission) num layout.tsx de seção: sai antes do streaming e a resposta é 500 — o layout sem o módulo só deixa passar a página, e a trava é dela (D11 da 7ª)
❌ Recusar o acesso ao app de quem tem passaporte ou RNE, ou escolher a senha inicial fora de documentoDoAcesso (o CPF, senão o documento da ficha — decisão 1 da 7ª)
❌ Ligar a ficha à conta de outra rede sem o MESMO documento (login_de_cliente_para_ligar_doc: o CPF, ou o tipo e o número do passaporte/RNE)
❌ Comparar telefone pelos últimos 8 dígitos no SQL (dois números do mesmo final viram a mesma pessoa): é private.telefone_casa com o número inteiro (≥ 10 dígitos), e no navegador telefoneCasaComDigitos (F70, C28)
❌ Gravar o telefone da oportunidade, do contato ou do card sem telefoneParaGravar (lib/contatos/propagar.ts): o formato do WhatsApp, e o incompleto recusado (F70, C28)
❌ Editar o card (updateLead) sem leadAoAlcance ANTES de gravar, nem conferir a linha devolvida (F70, C27)
❌ Procurar cliente com ilike no nome ou no telefone cru (Copilot, seletores): é a regra única buscar_clientes / clienteCasaComBusca (D6 da 8ª; F70, C5)
❌ Importar (importarContatos, retomarImportacao) sem recusaDaConfigDaRede: as Importações são da rede, e só a Admin da rede as faz (H8; F70, C73; 18/11)
❌ Unificar ficha trocando o documento que ela já tem (CPF por passaporte, um passaporte por outro): a ficha tem UM documento (F70, C31)
❌ Barrar o cadastro ou o atendimento da menor sem responsável (é aviso — princípio 2), ou decidir "menor" fora de ehMenorDeIdade
❌ Oferecer cadastrar ou editar cliente a quem tem Clientes em Ver, ou recusar isso lançando semAcesso dentro do useActionState (é { error: recusaDoCadastroDeClientes(…) }: "só consulta" só a quem vê as Clientes)
❌ Mostrar o destino da linha ou liberar o "Importar" antes de o cruzamento chegar, ou descartar o erro dele (a linha que já existe vira "ficha nova" na tela — D2 da 62ª)
❌ Chamar private.telefone_casa em toda ficha, contato ou conversa da rede sem o filtro barato dos dígitos finais antes (0,4 ms por chamada; 20270111200001, 20270111200002)
❌ Mostrar o campo de resposta do inbox a quem tem o CRM só em Ver, ou recusar o envio lançando (é { error: SO_VE_AS_CONVERSAS } — D1 da 38ª)
❌ Criar oportunidade pela TELA (quadro, inbox) sem a conferência da duplicata no funil — é oportunidadeAbertaNoFunil, uma só (D1 da 58ª)
❌ Decidir o nome da caixa na fila pelas conversas carregadas — são as caixas da rede (mostraACaixaNaFila; A6 da 58ª)
❌ Contar a fila do inbox ("aguardando") pelas conversas carregadas — é inbox_aguardando, do mesmo filtro da página (private.inbox_filtradas; D6 da 38ª)
❌ Pôr na prévia da conversa (ou na "Última interação") a mensagem que ainda não saiu — só a aceita ou a que chegou (comPreviaDaMensagem; A6/A7 da 38ª)
❌ Mensagem de campanha sem de_campanha (tiraria a conversa de "aguardando" e contaria como 1ª resposta)
❌ Guardar o consentimento da campanha na ficha — é do celular, por rede (campanha_preferencias, sempre por campanha_preferencia_gravar)
```
