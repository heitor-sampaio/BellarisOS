# Plataforma: suporte, sistema e assinaturas

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

### Plataforma e suporte (2026-10-03; em apps e hosts próprios desde 2026-10-06)

A PLATAFORMA é a equipe do BellarisOS que atende as redes que assinam. Desde
2026-10-06 ela mora em DOIS APPS, cada um no seu serviço e no seu host — nada
dela fica no app da rede:

| App | Host | Quem entra | O que tem |
|---|---|---|---|
| `apps/sistema` | `admin.bellarisos.com` (`SISTEMA_URL`) | ADMIN (administra) e GERENTE (só vê) | início, redes em teste (o follow-up), redes, financeiro, configurações (planos, equipe, webhooks, auditoria), cobrança/Asaas, webhook do Asaas, cron `assinaturas`, primeiro admin |
| `apps/suporte` | `suporte.bellarisos.com` (`SUPORTE_URL`) | SUPORTE e ADMIN | chamados, redes (consulta e diagnóstico), reenviar acesso, reativar membro, a abertura do "entrar como" |

Por que dois hosts: o app da rede desenha conteúdo de fora (WhatsApp, editor de
documentos), e um script injetado ali alcançava a sessão de quem é da
plataforma na mesma origem. Origem separada = cookie separado (host-only) e
um muro que não depende de cada trava do código.

- **Quem é da plataforma não é membro de rede**: é um login do Auth com
  `app_metadata.plataforma` (`SUPORTE` | `ADMIN` | `GERENTE`) e uma linha em
  `platform_staff` — a fonte de verdade. Sem `tenant_id`, nenhuma RLS de rede
  o alcança: o painel lê pelo servidor (service role), conferindo a pessoa em
  cada página e action com `getPlatformContext`
  (`packages/nucleo/src/lib/plataforma/contexto.ts`).
- **O que cada papel alcança** é `papelAlcanca` (`lib/plataforma/destino.ts`,
  2026-10-07): `administrar` (gravar no sistema) só o ADMIN; `ver-sistema`
  (abrir as telas do sistema) o ADMIN e o GERENTE; `atender` (o suporte) o
  SUPORTE e o ADMIN. No código: toda ACTION do sistema pede
  `getPlatformContext({ papel: 'ADMIN' })`; toda PÁGINA do sistema,
  `{ verSistema: true }` (menos `/redes/nova`, que só serve para criar); o
  suporte usa o padrão, que é o atendimento — o padrão NEGA o Gerente, e papel
  novo não alcança nada até entrar em `papelAlcanca`.
- **O GERENTE** (pedido do Heitor, 2026-10-07) vê o sistema inteiro e não
  edita nada: as telas trazem as partes editáveis num
  `<fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>` (o
  navegador trava todo controle de dentro; `display: contents` tira a caixa do
  layout), sem "Nova rede" nem o link para o suporte, com o aviso "Só para
  ver" no topo. Não entra no suporte, e o banco recusa abrir sessão de suporte
  para ele (`suporte_sessao_abrir`). Prova: `e2e/plataforma-gerente.spec.ts`.
- **A porta de cada host é o proxy** (`proxyDaPlataforma`, núcleo): nega por
  padrão; sem sessão, só o acesso e as rotas públicas do host (health, e no
  sistema o webhook e o cron; `/api/interno/expirar` nos dois); sessão de quem
  não é do host (membro, cliente, SUPORTE no sistema) é DESFEITA ali mesmo e
  volta ao login. A regra é uma só: `aceitaNoHost`/`recusaDoHost`
  (`lib/plataforma/destino.ts`). O login de cada app recusa pelo mesmo
  motivo (`entrarNaPlataforma`, `lib/plataforma/acesso.ts`).
- **O proxy do app da rede redireciona o POST com 303, e o login só envia
  hidratado** (D17 da 6ª simulação, 2026-11-04): o 500 do primeiro login do
  Bruno foi `POST /login 307` → `POST /…/cliente 307` → `POST
  /update-password 500` ("Failed to find Server Action", log do Railway às
  06:37:25Z; o Supabase sem nenhum 5xx). O formulário saiu antes de o React
  hidratar (o POST nativo da action), o Next desenhou /login já com a sessão e
  redirecionou com 307, que REPETE o POST — e o 307 da senha provisória no
  proxy repetiu de novo. Agora o "Entrar" fica desligado até hidratar
  (`useSyncExternalStore`), e todo redirecionamento do proxy
  (`lib/supabase/middleware.ts`, `redirecionar`) de um pedido que não é
  GET/HEAD é 303. Prova: `e2e/autenticacao-login-antes-da-hidratacao.spec.ts`.
- **Com a senha provisória, nenhuma tela de `/auth/` abre** (D5 e D6 da 58ª,
  01/12): o proxy deixava passar todo `/auth/…`, e o seletor de rede
  (`/auth/clinicas`) abria antes da troca. A escolha redirecionava pela
  action; o pedido interno caía na troca, que aparecia no endereço do portal,
  sem o `?primeiro=1` ("Nova senha"), e o envio da senha dali levava o 303 do
  proxy ("Algo deu errado"). Passam só as telas de entrada (`/login`,
  `/update-password`, `/auth/confirm`, `/auth/suporte-*`) e as `/api/*`. Prova:
  `tests/proxy-senha-provisoria.test.ts`, `e2e/autenticacao-senha-inicial.spec.ts`.
- **O app da rede recusa a marca da plataforma**: o proxy dele desfaz a sessão e
  manda a `/login?acesso=plataforma` ("a equipe da plataforma entra por…"); o
  `buildContext` (ANTES do padrão CLIENT — sem `role`, o atendente viraria
  cliente final), o `loginAction`, `/auth/redirect`, `/conta-suspensa` e
  `/api/auth/session` recusam também.
- **A sessão salva de quem foi desativada também chega a
  `/login?acesso=desativado`** (CLAUDE.md §11; D25 da 31ª, decisão do Claude,
  26/11, sobre o caminho): com o token vivo barra o `buildContext`; com o
  token vencido, o Auth recusa a renovação da conta bloqueada (`user_banned`),
  e o proxy leva ao aviso (só no GET; o POST do login é outra pessoa entrando).
  Prova: `tests/proxy-sessao-de-desativado.test.ts`.
- **O login só nasce pelo servidor** (o Heitor, 2026-12-14: "tudo que envolve
  registro no banco tem que ser feito pelo servidor"). O cadastro do site
  (`registerAction`) cria o login por `auth.admin.createUser` com a senha que
  a própria pessoa escolheu (não é provisória). O
  cadastro aberto do Supabase fica desligado ("Allow new users to sign up";
  `enable_signup = false` no banco de teste): a chave pública não cria login.
  Prova: `e2e/autenticacao-cadastro-pelo-servidor.spec.ts`,
  `tests/cadastro-pelo-servidor.test.ts`.
- **O cadastro entra direto, e o e-mail se confirma ao assinar** (o Heitor,
  2026-12-23: "pode deixar entrar direto, e coloca o whatsapp no cadastro, a
  gente pede para confirmar o email quando for assinar um plano"). O cadastro
  pede nome (o Heitor, 27/12: "altere para começar a pedir nome no cadastro
  tambem"), e-mail, WhatsApp e senha, grava o WhatsApp na rede e em quem se
  cadastrou, e leva ao `/setup` com a sessão aberta. Nenhum e-mail sai.
  - O login é liberado no Auth DEPOIS de a rede existir e fica com a marca
    `app_metadata.email_a_confirmar`. É ela que diz que o e-mail não foi
    provado, nunca o `email_confirmed_at`: o primeiro admin do sistema
    (`primeiro-admin.ts`) e a aba "Em teste" olham as duas coisas.
  - Assinar ou trocar de plano (`assinarPlano`, `trocarPlano`,
    `assinarNaContaSuspensa`) recusa com `confirmarEmail` enquanto a marca
    estiver lá: a janela mostra o e-mail, manda o link e segue de onde parou.
    O e-mail digitado errado se corrige ali, só enquanto não foi confirmado
    (decisão do Claude).
  - O link é `/auth/email?t=…`, com um token assinado pelo servidor, que vale 7
    dias e em qualquer aparelho. O e-mail sai pelo modelo "Magic link" do Auth;
    o HTML mora em `supabase/templates/confirmar-email.html` (o painel do
    Supabase é cópia). Entrar por um link de senha também confirma.
  - Quem se cadastrou antes de 23/12 e não abriu o e-mail entra pelo login com
    a senha certa (`liberarQuemFicouNoMeio`).
  - Dez cadastros por hora do mesmo endereço de internet (`cadastro_tentar`;
    decisão do Claude): o limite de envio de e-mails, que segurava um robô, saiu.
  - Prova: `e2e/assinatura-confirma-o-email.spec.ts`,
    `tests/email-a-confirmar.test.ts`, `tests/login-libera-quem-nao-confirmou.test.ts`.
- **Nenhum login do app da rede sem vínculo** (o Heitor, 5ª simulação,
  2026-11-01: "não deve ter como ter um login sem vínculo, ou é rede ou é
  unidade"): todo login do app da rede é membro de uma rede (abrangência rede ou
  unidade) ou cliente com ficha; os da plataforma (`platform_staff`) seguem
  como são. Quem cria login e grava o vínculo depois passa por `comLoginNovo`
  (`lib/login-novo.ts`): o passo que lança ou falha apaga o login NOVO (o
  cadastro da rede nova e o "Novo membro"; o acesso da cliente tem
  `desfazerLogin`, e o "Nova rede" e o primeiro admin do sistema já
  desfaziam). Desfazer vínculo não deixa sobra: não existe remover membro,
  apagar cliente nem apagar rede — desativar bane o login e mantém a linha;
  arquivar mantém a ficha. O login sem vínculo que sobrar não entra
  (`contaSemVinculo`, `lib/destino-da-sessao.ts`, no banco e não nos claims):
  a sessão recém-aberta é desfeita e a tela diz "Esta conta não tem acesso a
  nenhuma rede." Prova: `e2e/autenticacao-login-sem-vinculo.spec.ts`,
  `tests/login-novo.test.ts`.
- **Verificação em duas etapas (TOTP do Supabase, `aal2`) é OPÇÃO do admin
  do sistema** (decisão do Heitor, 2026-10-06 — era obrigatória desde
  2026-10-03): `platform_settings.exigir_verificacao`, em Configurações do
  sistema, nasce DESLIGADA. A regra é uma só (`verificacaoPendente`,
  `lib/plataforma/verificacao-exigida.ts`), usada pelo `getPlatformContext` e
  pelos layouts:
  - já verificada → entra; a plataforma exige → `/verificacao`;
  - não exige, mas a pessoa TEM autenticador → `/verificacao` (o cadastro
    não pode deixar de valer);
  - não exige e sem autenticador → entra só com a senha. `/verificacao`
    continua aberta para quem quiser cadastrar ("Agora não" volta ao painel).
  - A opção é lida a cada requisição, sem cache (o sistema e o suporte a veem
    na hora); erro ao ler conta como EXIGE. Mudar fica em
    `platform_audit_log` (`plataforma.configurada`).
  - Vale em CADA host: quem é ADMIN entra nos dois, com uma sessão (e, com
    autenticador, um código) em cada. Não há atalho de um host para o outro
    (o seletor saiu em 2026-10-06, a pedido do Heitor): cada um se abre pelo
    seu endereço.
- **URL entre hosts vem do ambiente** (`urlDoHost`, `urlDoAppDaRede`), nunca do
  pedido. O e-mail de "definir senha" volta pelo app da rede para membro de rede e
  pelo host do papel para atendente (`linkDeDefinirSenha`).
- **Cache que um app muda e outro guarda** (`expirarEm`/`expirarNoAppDaRede`,
  `lib/plataforma/expirar-no-app-da-rede.ts`): a situação da rede (`rede:`), a
  sessão de suporte (`suporte-sessao:`) e o membro (`user:`) moram no APP DA REDE;
  a pessoa da plataforma (`plataforma:`) também no SUPORTE. Quem muda chama
  `/api/interno/expirar` do dono, com `INTERNO_SECRET` (32+, tempo constante)
  e a lista fechada de `lib/interno.ts`. Acessório: o TTL e a RLS seguem
  valendo se o aviso falhar.
- **CSP estrita com nonce nos dois hosts** (`politicaDeConteudo`,
  `lib/plataforma/porta.ts`): script só com o nonce da requisição; sem
  moldura; `form-action` só para o próprio host (e o app da rede, no suporte).
  Lista de IPs opcional (`PLATAFORMA_IPS`, pelo `X-Real-IP`).
- **Tudo o que a plataforma faz vai para `platform_audit_log`**
  (`registrarNaPlataforma`, só acrescenta), inclusive abrir o painel de uma
  rede ou um chamado — e a rede vê isso. O chamado aberto tem registro próprio,
  com o número ("Abriu o chamado", `registrarVisitaDoChamado`; SI-07,
  Conferência 2, 16/12): uma vez por meia hora, por pessoa e por chamado, como
  o painel da rede. Até então só o painel da rede ficava registrado. Prova:
  `e2e/suporte-chamado-aberto-fica-registrado.spec.ts`. Registro DEPOIS de um efeito que
  já saiu (resposta no chamado) não devolve erro se falhar: a pessoa
  repetiria e o efeito sairia duas vezes — vai para o log.
- **Fato que a plataforma grava na corrente da rede não dispara
  automação** (`gravarEvento`, `lib/events/gravar.ts`, sem despacho): é o
  princípio do modo suporte. Hoje: `membro.reativado` pelo suporte.
- **Diagnóstico sem segredo e sem dado de cliente**
  (`apps/suporte/lib/plataforma/diagnostico.ts`): das caixas e integrações só
  o estado (lista fechada); dos eventos só nome, entidade, ator e hora.
- **O primeiro admin nasce pela variável `PLATAFORMA_ADMIN_EMAIL`** — SÓ no
  sistema (`apps/sistema/lib/plataforma/primeiro-admin.ts`): quem entra com
  esse e-mail no login do sistema é promovido (sessão renovada para o token
  vir com a marca); sem conta ainda, o "Esqueci minha senha" do sistema cria o
  login já marcado. O app da rede não promove ninguém. Membro de rede com esse
  e-mail NÃO é promovido, e só e-mail CONFIRMADO é promovido. Os seguintes, o
  ADMIN cadastra em Equipe (SUPORTE ou ADMIN). E-mail de membro de rede é
  recusado.
  - **Ninguém digita senha no cadastro**: o login nasce sem senha e o
    CONVITE (o e-mail de "definir senha", `enviarConvite` em
    `apps/sistema/lib/equipe/convite.ts`) leva ao host do papel. O resultado
    do envio é conferido: e-mail que não saiu vira AVISO na tela (o cadastro
    fica), e o "Reenviar convite" da linha manda de novo (só ADMIN, só
    ativo, `equipe.convite_reenviado` na auditoria). As pessoas `[e2e]` só
    aparecem na Equipe com `?teste=1`.
- Tabelas da plataforma: RLS ligada e ZERO políticas, como credencial.
- Prova: `e2e/plataforma-hosts.spec.ts` (os três hosts, a CSP), 
  `e2e/suporte-plataforma.spec.ts`, `e2e/sistema-portal.spec.ts` e
  `e2e/plataforma-primeiro-admin.spec.ts` — todos contra o build, com os três
  servidores (`docs/regras/e2e.md`).

**O menu do Sistema** (o Heitor, 28/12/2026: "to achando o sistema de admin do
sistema, meio bagunçado"; e, ao plano, "pode esconder as simulações e seguir com o
plano"; e, em 31/12, "tira a infra de uma aba de configurações e deixa ela como pagina do
menu principal"; as Conversas entraram em 01/01/2027). Sete entradas, e o resto em abas dentro delas:

| Entrada | Abas |
|---|---|
| Início (`/`) | |
| Em teste | Acompanhamento (`/em-teste`), Funil (`/em-teste/funil`), E-mails (`/emails`) |
| Redes | Redes (`/redes`), Uso (`/redes/uso`) |
| Conversas (`/conversas`) | |
| Financeiro | Receita (`/relatorios`), Custos (`/custos`), Copilot (`/copilot`) |
| Infra (`/infra`) | |
| Configurações | Geral (`/configuracoes`), Planos, Equipe, Webhooks, Auditoria |

- O menu mora em `apps/sistema/lib/menu.ts`; tela nova entra ali, e
  `apps/sistema/tests/menu.test.ts` recusa a que ficar de fora. Os endereços de antes
  não mudaram.
- No celular, a marca e o Sair ficam numa linha e as entradas noutra, que rola de lado
  com a aberta à vista. O app do suporte tem o menu dele, sem esta regra.
- **A rede de simulação (`[sim]`) não aparece em lista nenhuma do Sistema** e segue
  fora de todo número (`apareceNaLista`, `ehSimulacao`,
  `apps/sistema/lib/redes/simulacao.ts`). "Mostrar simulações" (`?sim=1`) a traz de
  volta em Redes, Em teste, Copilot e Auditoria; o Início não tem o botão. A contagem de redes por
  plano também não a conta. Troca a regra de 02/12 ("não tira as redes de teste em nada,
  só não conta para as metricas") na parte das listas. As `[e2e]` só com `?teste=1` no endereço, sem botão (na
  Auditoria, os registros delas aparecem).
- **A Auditoria da plataforma** tem a busca (o que foi feito, quem fez, o nome da rede) e o
  filtro por rede. A busca vai a todos os registros, não só aos da tela, que mostra os 200
  mais recentes que casam (`recentesQueCasam`, `apps/sistema/lib/auditoria.ts`). O registro
  sem rede aparece sempre; a rede escolhida pelo endereço mostra os dela mesmo se for `[sim]`.
  Prova: `e2e/sistema-auditoria.spec.ts`, `apps/sistema/tests/auditoria-busca.test.ts`.
- **O Início** é o painel do estado do sistema (o Heitor, 31/12/2026: "O ideal dela é ser um
  dashboard de resumo geral do estado do sistema"; e, ao desenho, "aprovado, pode escrever o
  desenho e construir"). De cima para baixo: quatro números (MRR, em teste,
  cadastros em 30 dias, acessaram em 7 dias), "Precisam de atenção", a saúde do sistema, o
  funil em quatro etapas e o dinheiro do mês. Cada bloco usa a conta da aba dele e leva a ela.
  - **Precisam de atenção** é uma linha por motivo, com a quantidade, que abre ali as redes
    (`gruposDeAtencao`, `apps/sistema/lib/inicio/atencao.ts`; os motivos de cada rede saem de
    `listaDeTrabalho`). A rede com dois motivos está nos dois. Contato para hoje, teste
    acabando, teste que acabou, fatura vencida e chamado esperando aparecem também zerados;
    em atraso ou suspensa sem fatura vencida, desligada à mão e WhatsApp parado, só quando há.
    O chamado abre a página da rede: não há atalho para o app do suporte.
  - **O teste que acabou sem assinar não é atraso**: o banco guarda os dois como `past_due`
    (e `suspended`), e o que separa é a fatura. Sem nenhuma (a removida não conta), é teste
    que acabou; com uma `OVERDUE`, é fatura vencida. No funil, em atraso só conta como
    "Assinaram" se já pagou.
  - **A saúde**: os e-mails do teste e os webhooks dos últimos 7 dias, a pior situação dos
    números oficiais (`whatsapp_saude`, que o app da rede grava: o Sistema não fala com a
    Meta), a leitura dos custos e a infra numa linha. `apps/sistema/lib/inicio/saude.ts`.
  - **Os custos carregam à parte** (`lerCustos`, a mesma leitura da aba Custos): dependem de
    serviços de fora, e a falha deles não derruba o Início.
  - **As redes internas** (`platform_redes_internas`) ficam fora do Início e da Receita, como
    as `[sim]` (na Receita, regra do Claude: o MRR não pode divergir entre as duas telas).
- **A página da rede** tem a situação, o plano, o valor e o próximo vencimento no topo, e
  quatro abas (`?aba=`): Assinatura (com os dados da rede e o acesso), Contato, Equipe e
  Registro (os 100 últimos). O Contato tem as anotações e os e-mails do teste, e vale para
  a rede em qualquer situação; quem a criou aparece na que está em teste ou saiu há até 30
  dias. O ADMIN anota ali ou na janela de Em teste; o GERENTE lê.
- Prova: `e2e/sistema-inicio-e-rede.spec.ts`, `e2e/sistema-inicio-whatsapp.spec.ts`,
  `apps/sistema/tests/inicio.test.ts`, `apps/sistema/tests/lista-de-trabalho.test.ts`,
  `e2e/sistema-menu.spec.ts`, `apps/sistema/tests/menu.test.ts` e
  `apps/sistema/tests/simulacao.test.ts`.

**Administração do sistema (`apps/sistema`) e assinaturas (2026-10-03):**
- **A rede BLOQUEADA é uma regra só** (`lib/redes/situacao.ts`, igual a
  `private.rede_bloqueada`): `tenants.is_active = false` (DESLIGADA à mão
  pelo admin — abuso, pedido; a cobrança nunca religa) OU `plan_status` em
  `suspended`/`canceled` (a assinatura, que a cobrança escreve e desfaz).
  - **O portão é `buildContext`**: rede bloqueada → `/conta-suspensa`, para
    página e action da equipe e para o cliente final (a rede dele vem de
    `getCachedRedeDoCliente`). `getCachedRede` tem tag `rede:<id>`: quem muda a
    situação EXPIRA a marca (actions, webhook, cron); sem isso vale até 60 s.
  - `/conta-suspensa` fica fora dos layouts e não chama `getTenantContext`
    (voltaria para ela): lê pelos claims. A Admin da rede (o cargo de sistema
    gravado, `ehAdminDaRede` do membro em cache) vê a fatura em aberto e o
    "Pagar"; os outros membros, só que a conta está suspensa; o paciente vê
    "Portal indisponível".
  - **A RLS também barra**: `jwt_claim` devolve nulo para o token de membro de
    rede bloqueada (o estado da rede é lido uma vez por transação, GUC
    `bellaris.rede`, em `private.rede_estado`) — sem isso o membro seguia
    lendo e gravando pelo PostgREST e pelo Realtime com a chave pública.
  - **Saída para o paciente PAUSA** com a rede bloqueada (`redeEstaBloqueada`):
    automação (o despacho não cria run; o run na fila volta a esperar sem
    gastar tentativa — o "esperar 3 dias" não se perde), campanha e lembrete
    (o cron pula a rede; a agendada NÃO é marcada concluída) e todo push ao
    paciente (`notifyClient`). O que CHEGA (webhook do WhatsApp) continua
    sendo gravado.
- **A rede nasce num caminho só** (`semearRede`, `lib/redes/criar.ts`): o
  cadastro público e o "Nova rede" do `/sistema` (este cria o login do
  responsável e manda o e-mail de definir senha; a unidade fica para o
  `/setup`). Rede não se apaga — cancela.
- **O `/setup` retoma de onde parou** (2026-10-20): os dados já gravados da
  rede vêm preenchidos (o campo vazio grava nulo — sem isso, confirmar apagava
  o telefone), a rede que já tem unidade ativa vai direto ao "Tudo pronto!"
  (sem isso, a única saída era criar uma segunda unidade), e o passo da
  unidade tem "Voltar". Prova: `e2e/setup-retoma.spec.ts`.
- **O setup se dá por concluído quando a unidade existe** (A1 da 9ª simulação,
  2026-11-07): criada a unidade, toda URL do `/admin` voltava ao "Tudo pronto!"
  até o clique em "Acessar o painel", e quem fechava a aba no fim caía nele de
  novo (os dois times). O layout do `/admin` só manda ao `/setup` a rede SEM
  unidade ativa; o "Tudo pronto!" segue a quem abre o `/setup`. **E o passo da
  unidade** (A2, A7): "Repetir o horário de segunda em todos os dias (domingo
  incluído)" no editor de horário (`[data-repetir-horario]`; a unidade 24 h
  preenchia 14 campos) e o "Número" do endereço, que entra depois do
  logradouro ("Rua Padre Chagas, 123 — Moinhos de Vento",
  `enderecoComNumero`, `lib/unidades/endereco-com-numero.ts`; também no "Nova
  unidade"). O número sem o logradouro é recusado ao criar e ao editar ("Preencha
  o logradouro: o número entra depois dele.", `numeroSemLogradouro`; A8 da 33ª,
  decisão do Claude, 26/11: o "200" sozinho virava o endereço). Prova:
  `tests/unidade-numero-sem-logradouro.test.ts`. O `id="br-phone"` em dobro não se reproduziu: o passo 1 usa
  `net-phone`, e o setup tem um campo só. Prova: `e2e/setup-atritos-da-9.spec.ts`,
  `tests/endereco-com-numero.test.ts`. **O sentido da numeração vai depois do
  número** (A32 da 32ª, decisão do Claude, 26/11): em Chapecó os Correios (e o
  ViaCEP) escrevem "Avenida Getúlio Dorneles Vargas - N"; a letra é dado, e com o
  número a unidade grava "Avenida Getúlio Dorneles Vargas, 123-N — Centro" (sem
  número, como os Correios escrevem). Prova: `tests/endereco-sentido-da-numeracao.test.ts`.
  **O bairro que veio do CEP se confere**
  (A18 da 19ª: o CEP geral pôs "Centro" na unidade da Aldeota): "O bairro
  “Centro” veio da busca do CEP e entrou no logradouro: confira." embaixo do
  logradouro (A9 da 23ª: a unidade não tem campo de bairro, e o aviso pedia
  para conferir um)
  (`avisoDoBairroDoCep`, `lib/cep.ts`; `[data-confira-o-bairro]`), até a
  pessoa mexer no campo. Só avisa. **O CEP que não traz a cidade a pede ali**
  (A28 da 22ª: o "CEP não encontrado" deixava seguir sem cidade nem UF, e o
  app da cliente mostrou "100, 65075-000"): "CEP não encontrado: escreva a
  cidade e a UF abaixo." (`CEP_NAO_ENCONTRADO`) e, com o CEP e sem a cidade,
  "Escreva a cidade e a UF: o CEP não as trouxe." à vista
  (`avisoDoEnderecoQueFalta`, que também diz a UF que falta) — no `/setup`,
  na Nova unidade e na edição. Avisa, não recusa (princípio 2).
- **"Aberta 24 horas, todos os dias"** (A11 da 11ª simulação, 2026-11-10: a
  Renata abriu a Violeta 24 h com 7 pares de hora e o domingo à mão; o
  "Repetir" existia e não foi notado): no editor de horário (o setup, Unidades
  e a Equipe), ao lado do "Repetir", o atalho grava os 7 dias de 00:00 a 24:00
  (`[data-aberta-24-horas]`), e o dia inteiro aparece como "24 horas" com
  "Escolher o horário" (`[data-dia-inteiro]`) — o campo de hora não mostra
  24:00. Prova: `e2e/setup-atritos-da-11.spec.ts`. **E se desfaz com um
  toque** (A1 da 12ª simulação, 2026-11-11: a Helena e a Cláudia deixaram o
  24 h ligado por engano, e desfazer era 7 × "Escolher o horário"): ligado, o
  atalho fica marcado (`aria-pressed`) e diz "Ligado. Toque de novo para
  voltar ao horário de antes." (`[data-desfazer-24-horas]`); o segundo toque
  devolve o horário de antes do atalho. Prova:
  `e2e/configuracoes-atritos-da-12.spec.ts` ("A1"). Sem o horário de antes
  (o horário já veio em 24 h — o da pessoa numa unidade aberta 24 horas),
  desligar vale para todos os dias: o dia em 24 h na base sai das 24 h, o dia
  com horário volta a ele, o fechado fica fechado (`aoDesligarAs24Horas`; A24
  da 34ª, decisão do Claude, 26/11 — voltava às 24 h da unidade, e nada
  mudava). Prova: `tests/horario-desligar-as-24-horas.test.ts`.
- **O endereço que se dá à cliente é o do APP DA CLIENTE, inteiro** (A4 da
  6ª simulação, 2026-11-04; princípio 3): Configurações → Geral mostrava como
  "Endereço do portal" o identificador da rede (`/{tenants.slug}`), que não
  abre tela nenhuma, e Unidades o da unidade (`/begonia-savassi`); quem administra a
  rede não sabia qual dar. Agora Geral diz "App da cliente:
  https://…/begonia-savassi/cliente" (por unidade ativa, com "Qualquer
  unidade abre a mesma ficha" quando há mais de uma) e para que serve, e o
  cartão de cada unidade em Unidades diz o dela (`lib/unidades/app-da-cliente.ts`,
  com o domínio de `origemPublicaDe`). O identificador da rede saiu da tela.
  Prova: `e2e/configuracoes-endereco-do-app.spec.ts`.
- **O fim do `/setup` leva ao tour** (o Heitor, 14/12; RB-04): "Conhecer o
  sistema" é o botão principal, e "Acessar o painel →" fica ao lado. A lista de
  próximos passos abaixo saiu nesse dia, com `lib/setup/proximos-passos.ts`;
  o que segue conta a ordem das dependências, que vale para quem monta a rede.
- **Antes de 14/12, sugeria os próximos passos, NA ORDEM** (A3 da 6ª
  simulação, 2026-11-04: o procedimento nascia antes da equipe e do estoque —
  "Ninguém atende…", "o insumo precisa existir antes"): Equipe → Estoque →
  Procedimentos → Taxas da maquininha, cada um com o porquê
  (`PROXIMOS_PASSOS`, `[data-proximos-passos]`), e o clique conclui o setup e
  leva à tela dele. Prova: `e2e/setup-retoma.spec.ts` ("A3").
  **São LINKS e citam o resto do que o procedimento pede** (A1 da 7ª
  simulação, 2026-11-05: o procedimento escolhe a ficha e o termo que JÁ
  existem): Equipe → Estoque → Fichas → Documentos → Procedimentos →
  Taxas da maquininha → Fidelidade → Funil de oportunidades, cada um um `<a>`
  com o endereço (o clique comum conclui o setup antes de ir; o do meio abre
  em outra aba). O passo de uma funcionalidade fora do plano da rede não
  aparece (`foraDoPlano`). **O domingo fechado está à vista** (A2): o passo
  da unidade diz "O domingo vem fechado. Se a unidade abre aos domingos (ou
  24 horas), marque o domingo…" (`data-domingo-fechado`). Prova: o mesmo spec
  ("A3/A1", "A2").
  **Cada passo é o nome e o link, sem o porquê** (A10 da 39ª; princípio 7,
  o Heitor, 26/11: "intuitivo não é explicativo"; decisão do Claude, 27/11):
  a ordem diz o que vem antes. Só duas frases curtas ficam, porque dizem ONDE
  (não por quê): a das taxas ("Em Configurações → Comissões e taxas.") e a da
  outra unidade ("Depois, na Equipe, quem atende nela."). O "cada um com o
  porquê" e o "o porquê dele diz" deste item valem só para essas duas. Prova:
  `tests/catalogo-plano-e-equipe-o-que-a-tela-mostra.test.ts` ("A10").
  **E passam pela 2ª unidade e pelas Salas, com o painel em destaque**
  (A1 da 8ª simulação, 2026-11-06): "Outra unidade (se a rede tiver)" é o
  ÚLTIMO passo (A2 da 10ª: era o primeiro, e a rede de uma unidade — o tamanho
  real do cliente, CLAUDE.md §1 — lia primeiro o que não tem; o porquê dele diz
  que, cadastrada, se marca na Equipe quem atende nela), e "Salas" vem logo
  depois da Equipe, antes do Estoque e do Procedimento (`lib/setup/proximos-passos.ts`; o das Salas leva a `/admin/settings?tab=unidades#salas`;
  com duas unidades, as salas ficam no "Ver detalhes" de cada uma — o passo
  não diz mais, A10 da 39ª). O "Acessar o painel →" é o botão principal, logo abaixo do "Tudo
  pronto!", e a lista vem depois ("Ou comece pelos próximos passos"). Prova:
  `e2e/setup-retoma.spec.ts` ("A3/A1").
- **A unidade nova NÃO herda o CNPJ da rede calada** (cfg-01, revisão do
  Heitor de 2026-11-02: "se em branco, avisa e confirma decisão. Talvez uma
  clínica possa ter 2 unidades físicas operando no mesmo CNPJ. Uma unidade
  física não precisa necessariamente de um novo CNPJ. Flexibilidade é a
  palavra"). `createBranch` com o CNPJ vazio (ou sem o campo) não grava:
  devolve `perguntaCnpj` com o CNPJ da rede formatado, e a tela ("Nova
  unidade" e o passo da unidade do `/setup`) mostra o aviso "A unidade vai
  ficar sem CNPJ…" com "Usar o CNPJ da rede (…)" e "Criar sem CNPJ" (`_cnpj=sem`). Duas
  unidades com o MESMO CNPJ podem existir (não há índice único). O `/setup`
  continua trazendo o CNPJ da rede preenchido, à vista (J-6), e o "Nova
  unidade" também (A20 da 15ª simulação, princípio 7: o mesmo do `/setup`;
  `settings-branches.tsx` passa o da rede ao `BranchForm`) — apagado, volta
  a pergunta. Prova: `e2e/configuracoes-unidade-cnpj.spec.ts` ("A20"). O "Nova
  unidade" grava uma vez por envio (`umaVez`) e passou a gravar a inscrição
  estadual (o campo existia e se perdia). **A inscrição estadual é OPCIONAL**
  (r2-cfg-05, o Heitor, 2026-11-03: "manter, mas opcional"): o campo diz
  "Inscrição Estadual (opcional)" no criar e no editar a unidade, e nem a tela
  nem o servidor nem o banco a exigem (vazia grava nulo). Prova:
  `e2e/configuracoes-unidade-cnpj.spec.ts`, `e2e/setup-passo-da-unidade.spec.ts`.
- **Planos**: catálogo em `platform_plans` (não se apaga, desativa); a rede
  guarda o RETRATO do valor em `tenant_subscriptions.valor_centavos` — é o
  preço especial e o que o catálogo novo não muda. `tenants.plan_name` é a
  cópia do nome para leitura.
- **O plano define o que a rede USA** (2026-10-06, decisão do Heitor): as
  funcionalidades (liga/desliga) e os limites (unidades, membros, números de
  WhatsApp; 1 a 10 ou ilimitado). O catálogo é FECHADO em
  `packages/nucleo/src/lib/planos/recursos.ts`; o plano guarda
  `platform_plans.recursos`, e a rede, o RETRATO
  (`tenant_subscriptions.recursos`).
  - **Sem plano, sem retrato = tudo liberado** (nenhuma rede antiga tinha
    plano — decisão do Claude, 2026-10-06; a do Heitor é o plano definir e já
    valer). O gatilho `trg_retrato_sem_plano` zera o retrato quando o
    `plan_id` vira nulo.
  - O retrato só muda quando o PLANO da rede muda (trocar só o valor não traz
    a versão nova) ou no "Aplicar a versão atual do plano"
    (`aplicarPlanoAtual`). Mudar o plano da rede expira `rede:<id>` aqui e no
    app da rede — o retrato vem no `getCachedRede`.
  - **Onde vale, no app da rede:**
    - funcionalidade que é um MÓDULO inteiro: `buildContext` derruba o módulo
      para NONE (`modulosForaDoPlano`) — inclusive para a Admin da rede; somem
      também as abas de Relatórios dela (`abasForaDoPlano`) e o módulo da tela
      de Cargos;
    - o que é PARTE de um módulo (pacotes, pré-pago, planos de tratamento,
      inbox, oportunidades, templates, campanhas, anúncios, comissões, e desde
      2026-10-07 o planejador de injetáveis e a personalização de fichas):
      `assertRecurso(ctx, …)` na página e na action que cria ou altera; o
      item do menu, a aba de Configurações e a página da busca declaram o
      `recurso` e somem;
    - o portal do cliente: o paciente vai para "Portal indisponível";
    - o que roda sem tela confere `redeTemRecurso` (automações, campanhas,
      push ao paciente, API de Conversões, responsáveis por módulo); no banco,
      `private.rede_tem_recurso` (o ponto de fidelidade, os bônus e a emissão
      de documentos e o pendente, que sem o módulo não trava atendimento nem
      checkout — ninguém conseguiria assinar nem dispensar);
    - dentro do inbox, o painel da conversa esconde as oportunidades sem
      `oportunidades` e o "Agendar" sem `agenda` (`comOportunidades`,
      `comAgenda` no cartão); a busca tira conversa, oportunidade e pacote
      pelo plano (`RECURSO_DO_TIPO`); a sessão de atendimento não oferece
      montar plano sem `planos_de_tratamento`; sem `injetaveis`, o construtor
      de fichas não oferece o campo do planejador e o campo das fichas que já o
      têm fica só para ver; sem `fichas`, a aba Fichas some e criar/editar
      ficha é recusado — as fichas que existem seguem no atendimento.
  - **Os limites** (`lib/planos/limites.ts`: `conferirLimite`, que conta os
    ATIVOS): criar e REATIVAR unidade (`createBranch`, `toggleBranchStatus`),
    membro (`createTeamMember`, `reactivateTeamMember`, o reativar do
    suporte) e número de WhatsApp (o formulário, a uazapi, o cadastro
    incorporado). A action de formulário devolve `{ error }` com o limite; o
    reativar da unidade também (`toggleBranchStatus`; o botão `ReativarUnidade`
    mostra a recusa ao lado dele — D10 da 33ª, decisão E do Claude, 26/11: a tela
    inteira virava "Limite do plano atingido"; `tests/unidade-reativar-no-limite-do-plano.test.ts`,
    `e2e/planos-recursos.spec.ts`); e o reativar do MEMBRO (`reactivateTeamMember`;
    o `ReativarMembro` da Equipe mostra a recusa ao lado do botão — o mesmo
    defeito, que dizia "Não deu certo"; decisão do Claude, 26/11;
    `tests/membro-reativar-no-limite-do-plano.test.ts`). Nenhuma action lança
    mais o limite; a
    que fosse chamada por formulário que não lê o retorno lançaria `limiteDoPlano`
    (digest `BELLARIS_LIMITE_DO_PLANO`, em `limite-digest.ts`, que a tela de
    erro e `erroParaTela` reconhecem). EDITAR o que existe não confere limite.
    O que já existe acima do limite não cresce, e a Admin da rede escolhe o
    que fica (abaixo, "O plano com menos do que a rede usa").
    - **O plano com menos do que a rede usa** (R111-7, R120 e R122, o Heitor,
      17/12). "Pode fazer mais de uma unidade, se no teste ele criar mais de
      uma e regredir para um plano com menos unidades, precisa escolher qual
      manter, as outras são deletadas, com cuidado de não apagar nada alem dos
      acessos" (R111-7). Deletar é DESATIVAR (R120-1, "Sim, desativar (a
      proposta)"): a unidade, o histórico e a caixa ficam. Membros e números
      também: "Igual às unidades: a Admin escolhe quais ficam" (R120-3).
      Quem escolhe é a Admin da rede (o cargo de sistema gravado), fora da
      sessão de suporte; ela não se desmarca, e fica pelo menos uma unidade.
      - **Pela Assinatura** ("Mudar plano"): a simulação devolve o que passa
        (`excede`, de `private.excedente_no_retrato`) e a recusa "Escolha o
        que fica no plano." até a escolha fazer caber; a janela mostra o que
        está ativo e a Admin desmarca o que sai. A troca que já vale (subir,
        escolher) desativa na hora; a descida guarda a escolha com o agendado
        e desativa quando passa a valer (R122-2, "Quando o plano menor começa
        a valer, no próximo ciclo"): o cron do sistema aplica a descida e pede
        ao app da rede (`/api/interno/escolha-do-plano`, pelo segredo entre os
        apps) que desative, em nome de quem escolheu (`comoOAtor`).
      - **Pelo sistema ou no fim do teste**: "A equipe inteira fica parada
        até a escolha" (R122-1). O portão do `buildContext`
        (`destinoPeloPlano`, pela situação da rede em cache, que leva o
        `excede` de `rede_excedente_do_plano`) leva a Admin da rede a
        `/escolha-do-plano` e o resto da equipe ao aviso "A Admin da rede
        precisa escolher o que fica no plano."; páginas e actions, como a rede
        bloqueada. Os webhooks e a cobrança da plataforma seguem.
      - **Como desativa**: pelos núcleos do Desativar de hoje, sem duplicar:
        `desativarUnidade` (`lib/unidades/desativar-unidade.ts`, a principal
        passa adiante, R51), `desativarMembro` (`lib/equipe/desativar.ts`: o
        repasse, o bloqueio no Auth, a autorização de suporte, o evento) e
        `desligarNumero` (`lib/whatsapp/desligar.ts`). De cada membro que sai,
        a tela pede o repasse (R122-3, "A tela da escolha pede o repasse de
        cada um, como o Desativar de hoje"); o número da uazapi desconecta
        (R122-4, "Desconecta, e as mensagens para ele param de chegar"), o da
        Cloud API só desliga; o "Atende" fica (R122-5, "Mantém o Atende, como
        no desativar de hoje"). A última Admin ativa não sai.
      - **O registro**: `assinatura.escolha_do_plano` na plataforma, com quem
        escolheu e o que saiu; cada desativação na Auditoria da rede, em nome
        dela. Núcleo: `aplicarEscolha` (`lib/planos/aplicar-escolha.ts`).
        Prova: `tests/plano-menor-a-admin-escolhe.test.ts`,
        `e2e/assinatura-pela-rede-plano-menor.spec.ts`.
    - **O banco é a segunda linha** (`private.limite_do_plano`, gatilho
      `trg_limite_do_plano` em `branches`, `users` e `whatsapp_numbers`):
      toda linha que FICA ativa (insert ativo, ou inativa → ativa) trava a
      rede com `pg_advisory_xact_lock`, conta os ativos e recusa com P0001 e
      hint `BELLARIS_LIMITE_DO_PLANO`. Cobre a linha que nasce inativa e é
      ligada depois (uazapi, cadastro incorporado) e dois cliques ao mesmo
      tempo.
    - **A Admin da rede conta em membros** — é um membro ativo como os outros.
  - A rede vê o plano em Configurações → Assinatura (`PlanoDaRede`): cada
    funcionalidade dentro ou fora, e o uso de cada limite ("2 de 3").
  - Templates continuam utilizáveis pelo inbox mesmo com `templates` fora:
    a funcionalidade é a TELA de criar e editar modelos; a resposta de 24 h
    da Cloud API precisa do modelo aprovado que já existe.
  - O que só LÊ não trava (a ficha do cliente lê pacotes e planos que já
    existem), e o que JÁ foi vendido continua valendo (agendar a sessão de um
    pacote vendido). A comissão continua sendo calculada no banco; trava a
    tela, a configuração e o fechamento.
  - **O PDV e a Auditoria são de TODO plano** (PL1, Bloco Plataforma do plano
    de adaptação, 2026-11-16 — o Heitor: "Sim"): é pelo PDV que entra o
    dinheiro (como Clientes, que não é opção), e a auditoria é segurança da
    rede. Nenhuma funcionalidade do catálogo cobre o `cashier` nem o `audit`,
    e o único caminho pelo qual o plano tira um módulo é `modulosForaDoPlano`
    (no `buildContext` e nos interessados dos avisos) — então plano nenhum, nem
    o teste grátis (tudo, com o Copilot desde 27/12), nem a rede bloqueada que volta com o
    retrato dela, os tira. Trava: `tests/planos-pdv-e-auditoria.test.ts`
    (funcionalidade nova que liste um dos dois quebra o teste).
  - **Os rótulos do catálogo seguem os nomes da revisão** (PL1): "Documentos
    (assinatura eletrônica)" (era "Termos e contratos…", DC1), "Fichas de
    atendimento personalizadas" (era "Personalização de fichas de
    atendimento", FC1), "Portal e app da cliente" (era "do cliente"). Moram só
    no código (`recursos.ts`): o banco guarda as CHAVES, então o sistema, a
    aba Assinatura, o comparativo e o site mudam juntos, sem migration.
  - ⚠️ **Chave nova no catálogo exige migration NOVA**: retratos e planos
    antigos não a têm, e `lerRecursos` a trata como fora (falha fechada). A
    migration decide, com `jsonb_set`, se ela entra nos planos e retratos
    existentes. A trava `tests/planos-recursos.test.ts` ("a migration") compara
    o catálogo com a lista da migration 20261006000003 — quando o catálogo
    crescer, ela passa a comparar com a lista mais a da migration nova.
  - ⚠️ **A trava do plano é do APP** (menos os limites, que o gatilho também
    garante), como a de módulo sempre foi: a RLS não conhece o plano, e um membro que fale direto com o PostgREST pela chave
    pública alcança as tabelas que a rede dele alcança.
  - Prova: `e2e/planos-recursos.spec.ts` e `tests/planos-recursos.test.ts`.
- **O comparativo dos planos** (2026-10-07): no topo da tela de Planos do
  sistema, tudo o que cada plano inclui, lado a lado — preço, funcionalidades
  por grupo, limites e adicionais à venda. A montagem é pura
  (`comparativoDosPlanos`, `apps/sistema/lib/planos/comparativo.ts`) e sai do
  catálogo: item novo em `recursos.ts` aparece sozinho. Só lê (o Gerente vê).
  No celular é `cards-mobile` (um bloco por linha, o plano no `data-label`),
  sem rolagem lateral; no computador, os nomes dos planos ficam presos no topo
  (o card usa `overflow: clip`, não `hidden`, para o `sticky` funcionar).
  Prova: `e2e/planos-comparativo.spec.ts` e `apps/sistema/tests/comparativo.test.ts`.
- **Os ADICIONAIS do plano** (2026-10-07): conexões de
  WhatsApp além do limite e o Copilot avulso, SOMADOS à mensalidade — uma
  assinatura só no Asaas, com o total. Do Heitor: o preço de cada adicional
  mora no plano, contratam o sistema E a rede, o valor soma na mensalidade e
  o Copilot avulso já se vende. O resto deste bloco (o preço retratado, as
  quantidades, recusar tirar conexão em uso, trocar de plano encerrar o que
  ele já inclui, quem contrata no app da rede, o suporte e a rede cancelada
  não contratarem) é decisão do Claude, 2026-10-07.
  - **O plano oferece** (`recursos.adicionais`, `{ whatsapp: { valor_centavos },
    copilot: { valor_centavos } }`), no editor do plano ("Adicionais à
    venda"). Ausente = não oferece. A oferta vale pelo plano do CATÁLOGO (não
    pelo retrato): oferecer depois num plano vale para quem já o assina.
    WhatsApp extra só em plano COM limite de
    números; Copilot avulso só em plano que NÃO o inclui
    (`adicionalCabeNoPlano`). O catálogo é `ADICIONAIS` em
    `lib/planos/recursos.ts`; o contratado, `lib/planos/adicionais.ts`.
  - **A rede contrata** (`tenant_subscriptions.adicionais`,
    `{ chave: { quantidade, valor_centavos } }`) pelos DOIS lados: o sistema
    (tela da rede, `definirAdicional`, pode dar preço especial) e a rede
    (Configurações → Assinatura, `contratarAdicional`, sempre o preço do
    plano). A ÚNICA porta de escrita é `assinatura_adicional_definir` (banco,
    só service role): confere se cabe no plano, a quantidade (WhatsApp 0 ou mais, sem teto desde 2026-10-19;
    Copilot 0–1) e, ao tirar conexão, se os números ativos cabem — sob a
    mesma trava do gatilho do limite.
  - **O preço é RETRATADO** ao contratar: aumentar a quantidade mantém o
    contratado; mudar o preço no catálogo vale para quem contratar depois.
  - **Preço especial** (o sistema deu um preço diferente da oferta: cortesia,
    desconto) fica marcado (`especial: true`): a rede cancela, mas não
    aumenta a quantidade dele — senão uma conexão de cortesia virava dez de
    graça. Tirar o último adicional pago com o plano a R$ 0 (cortesia ou 100%
    de desconto) deixa a mensalidade em R$ 0 e é aceito: a rede vira de
    cortesia (abaixo) e a cobrança no Asaas é pausada (verificação de
    2026-10-07, migration `20261007000008`; até ali era recusado). Prova:
    `e2e/planos-adicionais.spec.ts`, "com a cobrança ligada, tirar o único
    item pago vira cortesia".
  - **No app da rede contrata a Admin da rede** (o cargo de sistema; o
    Heitor, 18/11: a configuração da rede toda é "só pela conta admin" —
    até ali, quem tinha “A rede inteira” com configurações MANAGE; a recusa
    é `recusaDaConfigDaRede`); a sessão de suporte não contrata
    (`bloqueioDoSuporte`). Rede cancelada não contrata. Cada mudança vai à
    auditoria da plataforma (`assinatura.adicional`, com a origem).
  - **Pelo app (Android), não se contrata nem se muda de plano** (o Heitor,
    2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar plano,
    apenas pela versão desktop"). A loja exige o faturamento dela para
    serviço digital comprado dentro do app, e a cobrança é pelo Asaas. O
    pedido do app se reconhece pela marca `BellarisOSApp` que a casca põe no
    FIM do user-agent (`ehUserAgentDoApp`, `lib/app-nativo/marca-do-app.ts`,
    com `includes`; no servidor, `pedidoVemDoApp`); a versão que já está na
    Play não manda a marca, e a tela confere também o
    `Capacitor.isNativePlatform()` (`useNoApp`, `lib/app-nativo/no-app.ts`;
    `ForaDoApp` para a tela do servidor). No app, a aba Assinatura mostra o
    que a rede tem, só para ler: o adicional contratado sem os botões (o que
    o plano oferece e ela não tem não aparece, `adicionaisNaTela`; decisão
    do Claude), sem a dica de contratar nem a de ampliar o plano, sem "A
    cobrança é feita pelo Asaas…" e sem Assinar, Trocar de plano, Cancelar
    assinatura e Desfazer (a frase "Para mudar de plano, fale com o BellarisOS
    pela Ajuda" saiu em 09/12, quando a rede passou a trocar sozinha, abaixo;
    no app a linha do que está agendado fica, só para ler); o Copilot fora
    do plano diz só que está fora. Nenhuma frase explica que "no app não dá"
    (princípio 7). `contratarAdicional` recusa o pedido com a marca ("Só pela
    versão para computador."). Prova: `tests/app-nativo-sem-contratar.test.ts`
    e `e2e/planos-adicionais-pelo-app.spec.ts`.
  - **No app, os links de pagar somem** (o Heitor, 2026-12-03, a R88: "No
    app, os links de pagar somem (a proposta)"). Somem o "Pagar" e o "Ver
    fatura" de cada fatura na aba Assinatura, o "Pagar agora" da
    `/conta-suspensa` e o link do aviso "Pagamento em atraso" que abre a
    fatura (`avisoDaAssinatura` não manda a URL ao pedido com a marca, e
    `aviso-da-assinatura.tsx` confere o Capacitor; no app o aviso leva à aba
    Assinatura). As faturas continuam à vista, com valor, vencimento e
    situação, e o aviso de atraso continua. Nenhuma frase manda pagar no
    computador: a Play recusa texto que mande pagar fora da loja. No app, a
    dica do Plano em Configurações → Geral diz "Veja as faturas na aba
    Assinatura." (sem "e pagamento"), e a rede sem plano fora do teste lê só "Todas
    as funcionalidades, sem limite, menos o Copilot." (`oQueSemPlanoLibera(planStatus, true)`,
    sem o "ele entra com um plano que o inclua"); no teste, "Teste grátis: tudo liberado,
    inclusive o Copilot.". Prova:
    `tests/app-nativo-sem-pagar.test.ts` e o bloco "os links de pagar pelo
    app" de `e2e/planos-adicionais-pelo-app.spec.ts`.
  - **O que a rede usa é o EFETIVO** (`recursosEfetivos`): o limite de
    WhatsApp do retrato + as conexões extras, e o Copilot contratado entra nas
    funcionalidades. `getCachedRede` já devolve o efetivo (é o que o
    `buildContext`, `conferirLimite` e a aba Assinatura leem); no banco,
    `limite_do_plano` soma o extra e `rede_tem_recurso` conta o avulso.
  - **Trocar de plano** (ou aplicar a versão nova) tira o adicional que o
    plano novo já inclui; o resto fica, com o preço contratado. Sem plano (ou
    sem retrato), saem todos. Quem tira é o gatilho `trg_retrato_sem_plano`,
    no MESMO comando que muda o plano — o app não regrava a lista (um
    adicional contratado pela rede no meio sumiria).
  - **A mensalidade** é `valor_total_centavos` — cada item (o plano e os
    adicionais) já com a cortesia ou o desconto dele, mantida pelo gatilho
    `trg_total_da_assinatura` (deixou de ser coluna gerada em 2026-10-07) —
    `AssinaturaLida.totalCentavos`. `valor_centavos` é só a
    base (o plano ou o preço especial). O Asaas recebe o total ao ligar a
    cobrança e em cada mudança (`levarValorAoAsaas`, com
    `updatePendingPayments`: a fatura em aberto também muda), e
    `valor_no_asaas_centavos` anota o que foi levado — só se o total ainda for
    aquele: duas levadas ao mesmo tempo chegam fora de ordem, então, depois de
    levar, relê e leva de novo se o total mudou.
  - **O app da rede não fala com o Asaas**: grava pela função do banco e pede ao
    sistema (`pedirAoSistemaLevarValor` → `POST /api/interno/levar-valor`,
    `INTERNO_SECRET`; só o id da rede vai no pedido, o valor sai do banco).
    Falhou: a rede é avisada ("chega à cobrança em até uma hora"), e o
    cron `assinaturas` do sistema leva o que ficou pendente
    (`levarValoresPendentes` / `pendentesNoAsaas`: total ≠ valor no Asaas).
  - ⚠️ **Adicional novo exige migration**: o gatilho do total, a função de
    escrita e o rótulo do banco conhecem as chaves pelo nome.
  - Prova: `e2e/planos-adicionais.spec.ts`, o bloco "os adicionais levam o
    total ao Asaas" de `e2e/assinaturas-asaas.spec.ts` e
    `tests/planos-adicionais.test.ts`.
- **Cortesia e desconto** (2026-10-07), na tela da rede do
  sistema ("Cortesia e desconto"). Do Heitor: cortesia ou desconto em
  qualquer item, o desconto em percentual OU em reais, a data de fim
  opcional, a rede toda de cortesia ativa e sem cobrança (nunca suspensa) e a
  rede vendo a condição. O resto deste bloco (a cobrança que pausa e religa
  sozinha em 3 dias, o "sem cobrança" quando não religa, o mínimo de R$ 5,00,
  perdoar o atraso, trocar de plano tirar a condição do plano) é decisão do
  Claude, na verificação de 2026-10-07. A regra: por ITEM — o plano, as conexões de
  WhatsApp, o Copilot avulso —, desconto em percentual (1 a 100) ou em reais,
  ou cortesia (de graça), com data de fim opcional (vale o dia inteiro).
  - Mora em `tenant_subscriptions.condicoes`; a conta é
    `lib/planos/condicoes.ts` e, no banco, `private.valor_com_condicao` — o
    E2E compara as duas caso a caso. A escrita é
    `assinatura_condicao_definir` (service role), pela action
    `definirCondicao` (ADMIN), que leva o total ao Asaas e registra
    (`assinatura.condicao`).
  - **Rede de cortesia = TEM PLANO e NADA A PAGAR**, seja por cortesia, por
    100% de desconto, por desconto do tamanho do preço ou por preço zero
    (verificação de 2026-10-07). O gatilho `trg_cortesia_pela_mensalidade`
    (depois de gravar, venha a mudança de onde vier) a põe "active", perdoa o
    atraso (`atraso_perdoado_ate`) e, sem cobrança ligada, marca a cobrança
    `cortesia`. Com cobrança ligada, `levarValorAoAsaas` PAUSA: tira a
    assinatura do Asaas e marca `cortesia` — sem `cancelada_em` (não é
    cancelamento, não entra em "canceladas no mês"). `assinaturas_aplicar_regras`
    não move rede com plano e total zero.
  - **Voltou a ter valor** (a cortesia acabou, a rede contratou algo pago,
    o plano mudou): `levarValorAoAsaas` RELIGA a cobrança sozinha
    (`religarDepoisDaCortesia`, primeiro vencimento em 3 dias). Não deu (sem
    CPF/CNPJ, o Asaas recusou): a cobrança vira "sem cobrança" (o painel conta),
    fica registrado (`assinatura.cortesia_sem_cobranca`) e o erro sobe a quem
    pediu.
  - **O mínimo do Asaas (R$ 5,00)**: a mensalidade é zero ou pelo menos isso —
    o gatilho do total recusa o meio, em qualquer caminho (o Asaas recusaria e
    seguiria cobrando o valor antigo). Boleto pode exigir mais (R$ 10,00).
  - **Trocar de plano** tira a condição do PLANO (cortesia no Básico não deixa
    o Pro de graça); as dos adicionais ficam.
  - **O fim**: no dia seguinte, o cron `assinaturas` tira a condição
    (`assinaturas_encerrar_condicoes_vencidas`, registrado como
    `assinatura.condicao_vencida`) ANTES de levar os valores pendentes — o
    Asaas recebe o preço normal na mesma passagem.
  - Item com condição é condição especial: a rede cancela, não aumenta. Tirar
    o adicional tira a condição dele; sem plano, nenhuma.
  - A rede vê cada condição na aba Assinatura ("Condições do BellarisOS"),
    com o preço cheio riscado e o que fica.
  - Prova: `e2e/planos-condicoes.spec.ts`, o fim do bloco dos adicionais em
    `e2e/assinaturas-asaas.spec.ts` e `tests/planos-condicoes.test.ts`.
- **A situação é recalculada POR ESTADO no banco**
  (`assinatura_aplicar_cobranca`): os eventos do Asaas chegam fora de ordem e
  repetidos, então a função olha as faturas (`subscription_invoices`) — em
  atraso = em aberto com vencimento passado. Só PAGAR (ou o Asaas remover a
  cobrança vencida) tira do atraso; cancelada não volta sozinha.
  - ⚠️ **Fatura PAGA não volta a "em aberto/vencida"** por um evento atrasado
    (estorno e contestação, sim). E a cobrança que chega antes de o app gravar
    o id da assinatura é achada pelo CLIENTE.
  - **"Marcar em dia" e "Estender teste" perdoam o atraso até hoje**
    (`tenants.atraso_perdoado_ate` = o dia em que se marcou; a fatura que
    vencer depois dele conta): sem isso o próximo evento recalculava o
    atraso antigo e o cron suspendia na hora seguinte.
  - O dia do pagamento é o de São Paulo (o banco roda em UTC).
  - Ligar a cobrança tem TRAVA (`tenant_subscriptions.ativando_em`): dois
    cliques não criam duas assinaturas. Estorno e contestação ficam no
    registro (`assinatura.contestacao`); a situação, quem decide é o admin.
- **As regras de tempo** (`assinaturas_aplicar_regras`, cron `assinaturas`):
  teste vencido sem pagamento → em atraso (contado do fim do teste); em
  atraso além de `platform_settings.dias_de_carencia` → suspensa. A condição
  do update é a reivindicação. ⚠️ Teste que a chama passa `p_tenant`.
- **O Asaas** (`lib/asaas/cliente.ts`): cliente procurado pelo
  `externalReference` (o id da rede) antes de criar — o Asaas aceita
  duplicado e não tem chave de idempotência; assinatura MENSAL com
  `billingType: UNDEFINED` (a rede escolhe Pix, boleto ou cartão); o teste
  fica só no nosso banco (a assinatura vence no fim dele).
- **O webhook** (`/api/webhooks/asaas`) se defende pelo `asaas-access-token`
  (tempo constante; sem token de 32+ caracteres configurado, recusa tudo),
  GRAVA o evento pela chave do Asaas (o repetido bate no 23505), responde 200
  na hora e processa em `after()`; o cron recolhe o que ficou parado.
- **Depois de cada mudança** (`depoisDaMudanca`): expira a marca da rede,
  avisa no sino a Admin da rede (tipo `assinatura`; `quemAvisar` lê só o
  cargo de sistema `NETWORK_ADMIN`) e registra as automáticas em
  `platform_audit_log` sem pessoa.
- **O lado da rede**: Configurações → Assinatura (só da Admin da rede; o
  "Pagar" some no modo suporte) e o aviso no topo para a Admin da rede
  (`administraARede`, `lib/redes/aviso.ts`: o cargo gravado, nunca o
  `settings: MANAGE` — a conta com o BellarisOS é configuração da rede toda, o
  Heitor, 18/11: "Configuração da rede toda só pela conta admin"; catálogo de
  24/11, AS-15/16/17/20) — teste acabando em 7 dias; em atraso, com a data da
  suspensão e o link da fatura. A dica do Plano em Configurações → Geral só
  manda à aba Assinatura a Admin da rede (`daAdmin = ctx.isNetworkAdmin`); a
  quem tem "A rede inteira" e não é a Admin, diz "A assinatura fica com quem
  administra a rede." (AS-15, A da 28ª; `tests/configuracoes-assinatura-so-da-admin.test.ts`).
  - **O teste diz quantos dias faltam** (A30 da 25ª, o Heitor: "Mostra"):
    "Período de teste até 18/12/2026 — termina em 30 dias"
    (`[data-dias-do-teste]`); no penúltimo dia "termina amanhã", no último
    "termina hoje". A conta é UMA, pura, `diasDoTeste`/`textoDoFimDoTeste`
    (`lib/redes/dias-do-teste.ts`), a mesma do aviso do topo: dias de
    CALENDÁRIO em Brasília entre hoje e o último dia (a hora do dia não muda o
    número); o último dia conta inteiro, porque o banco grava `trial_ends_at`
    às 23:59:59 de São Paulo e o cron vence por esse instante; passado ele,
    nada. Brasília e não o fuso da unidade (decisão do Claude pelo princípio 3):
    a data na tela e o vencimento são desse relógio, e no de outra unidade o
    dia da conta e o da data divergiriam. O aviso do topo era `Math.ceil` do
    instante e dizia "termina em 1 dia" no último dia. Prova:
    `tests/assinatura-dias-do-teste.test.ts`.
- Prova: `e2e/sistema-redes.spec.ts` (criar, editar, desligar, as regras) e
  `e2e/assinaturas-asaas.spec.ts` (contra o build, com o Asaas falso).

**A rede assina sozinha (o Heitor, 2026-12-09)**: "a qualquer momento durante o
teste, ou ao final, escolher um plano e fazer uma assinatura, usando a
integração com o asaas", e "a rede pode trocar plano, contratar ou
descontratar adicionais e cancelar" (conferiu o conjunto das regras: "Tá
certo"). Desenho em `docs/superpowers/specs/2026-12-09-assinatura-pela-rede-design.md`.
Onde a regra abaixo diz "decisão do Claude", foi escolha dele, que o Heitor viu
e pode mudar. Só a Admin da rede (`recusaDaConfigDaRede`, o cargo gravado), só
pelo computador (`pedidoVemDoApp`: pelo app não se assina, troca, contrata,
cancela nem desfaz) e nunca a sessão de suporte (`bloqueioDoSuporte`).
- **O ciclo**: a mensalidade é paga adiantada. O "mês pago" é o ciclo da fatura
  paga, do vencimento dela ao próximo (`private.ciclo_pago`).
- **Assinar** no teste ou depois dele (a rede cancelada não assina). A primeira
  fatura vence no último dia do teste; teste já vencido, no dia em que assina.
  Até o fim do teste vale o teste, com tudo e o Copilot (`docs/regras/copilot.md`): o plano escolhido
  passa a valer no fim do teste ou quando ela paga a fatura adiantado, o que
  vier primeiro (o webhook antecipa: `aplicarCobranca` de `trial` para `active`
  chama `aplicarAgendadas({ antecipar: true })`). A tela diz "Plano Pro a
  partir de 18/12: R$ 300,00/mês." enquanto o plano não vale. Sem CPF/CNPJ na
  rede, o formulário pede e grava antes de criar o cliente no Asaas (decisão do
  Claude: o Asaas não cobra sem ele).
- **Subir** (o total mensal novo é maior, ou igual com plano diferente; este
  último é decisão do Claude): vale na hora. Com mês pago, gera uma fatura
  avulsa com o proporcional dos dias que faltam e as próximas já vêm com o
  valor novo. Sem mês pago (no teste ou com a primeira fatura em aberto), só
  troca o plano e o valor da fatura em aberto, sem proporcional.
- **Descer, tirar adicional e cancelar** valem no próximo ciclo, e até lá a rede
  segue com o que tinha (o Heitor: "passa a valer no proximo ciclo e até lá ela
  continua com o plano que tava"). O valor menor vai ao Asaas na hora, para a
  próxima fatura sair certa, mas o retrato (`recursos`, `adicionais`) só muda na
  data. Contratar ou aumentar adicional é subir; descontratar ou diminuir é
  descer (decisão do Claude, pela mesma lógica). Sem mês pago, descer vale na
  hora, porque nada foi pago.
- **O proporcional** é (total novo menos total atual) × dias que faltam no ciclo
  pago ÷ dias do ciclo, em centavos, arredondado para baixo; o dia da troca
  conta como dia que falta, em dia de Brasília. Abaixo de R$ 5,00 (o mínimo do
  Asaas) não é cobrado e a tela diz "Hoje: R$ 0,00" (decisão do Claude: somar
  na próxima fatura brigaria com o `updatePendingPayments`). A fatura avulsa é
  uma só por troca (a chave fica gravada antes de chamar o Asaas) e, sem
  assinatura no Asaas, a assinatura nova começa no fim do mês pago, então cada
  dia é cobrado uma vez.
- **Em atraso depois de ter pago**: cancelar pode, trocar de plano ou mexer em
  adicional não, até pagar a vencida (o Heitor: "Pode ficar com a 1"). Ao
  cancelar em atraso o acesso acaba na hora, e a fatura vencida segue cobrada
  no Asaas: o sistema põe `endDate` = hoje na assinatura e apaga só as faturas
  em aberto ainda no prazo (`encerrarMantendoVencidas`). O `PAYMENT_DELETED` só
  tira a rede do atraso se a cobrança apagada era a vencida. A recusa por
  fatura vencida vale para qualquer rede com vencida em aberto, inclusive quem
  nunca pagou (decisão do Claude: pagar resolve).
- **Desfazer**: a descida ou o cancelamento agendado se desfaz até a data
  (decisão do Claude). Desfazer o cancelamento religa a cobrança com o
  vencimento no fim do mês pago. A escolha de plano feita no teste não tem
  Desfazer. O desfazer devolve também a condição (desconto) do plano de antes.
- **Rede com condição, preço especial ou plano fora do catálogo** troca e
  cancela como as outras: a tela diz o que ela perde antes de confirmar e
  compara os totais (princípios 2 e 3). Trocar para um plano que não comporta o
  que a rede usa (unidades, membros ou números de WhatsApp ativos) pede a
  escolha do que fica (R120 e R122, o Heitor, 17/12; acima, "O plano com menos
  do que a rede usa"). Era recusado, com a frase de qual desativar.
- **A equipe do sistema vence o pedido da rede**: definir assinatura, ativar
  cobrança, cancelar e estender o teste no sistema limpam o agendado e o
  proporcional ainda sem fatura (decisão do Claude: o que a equipe faz por
  último vale). O proporcional já no Asaas fica, porque os dias usados são
  cobrança real. Se a equipe redefine o plano de uma rede com cancelamento
  agendado cujo Asaas já foi cancelado, a cobrança religa no fim do mês pago
  (`religarSeOCancelamentoSaiu`). A cortesia que acaba dentro do mês pago religa
  no fim dele, não em 3 dias.
- **Rede suspensa sem cobrança assina em `/conta-suspensa`** (decisão do
  Claude): o portão (`buildContext`) a manda para lá, e abrir exceção nele
  mexeria no código mais sensível do app. As actions `simularNaContaSuspensa` e
  `assinarNaContaSuspensa` conferem a sessão e o cargo gravado sem passar pelo
  portão. A rede em atraso (`past_due`) usa a aba Assinatura normalmente.
- **A decisão está num lugar só**: `private.assinatura_rede_decidir` devolve o
  estado novo, o tipo (`escolha`, `sobe`, `desce`, `cancela`, `desfaz`, `igual`), o
  `vale_em`, o que a rede perde, a recusa e o proporcional.
  `assinatura_rede_simular` (o que a tela mostra) e `assinatura_rede_pedir` (o
  que grava, numa transação, com as travas) chamam a mesma função, então a conta
  da tela e a da gravação são a mesma. O que fica agendado mora em
  `tenant_subscriptions.agendado` (`plan_id`, `valor_centavos`, `recursos`,
  `adicionais`, `cancelar`, `motivo`, `origem`, `de_escolha`; chave ausente =
  fica como está).
- **O app da rede pede, o sistema fala com o Asaas**: `POST
  /api/interno/assinatura` (`INTERNO_SECRET`; corpo `{ tenantId, pedido, ator }`,
  nunca um valor) em `apps/sistema`, que também está na lista pública do proxy
  do sistema (sem isso o POST ia para `/login`). Se o Asaas falha depois de
  gravado, o pedido vale e a tela diz "A cobrança é atualizada em até uma
  hora"; o cron leva depois. Se o Asaas recusa a criação da assinatura (CPF), o
  pedido é desfeito por `assinatura_rede_desfazer_pedido`.
- **O cron `assinaturas`** roda, nesta ordem: aplicar os agendados vencidos
  (`assinaturas_aplicar_agendadas`, com a linha reivindicada na condição do
  update), `assinaturas_aplicar_regras`, eventos parados, reconciliação,
  condições vencidas, levar os valores pendentes, encerrar a cobrança das redes
  canceladas (só as com `cancelada_em`) e levar os proporcionais pendentes
  (e reconciliar os já no Asaas). Ao aplicar, avisa no sino da Admin da rede
  ("Plano alterado", "Assinatura alterada", "Assinatura cancelada"); a descida
  que o banco não aplica volta com erro e avisa uma vez. Toda ação da rede vai
  à auditoria da plataforma com a origem `clinica` e quem fez, e a ficha da rede
  no sistema mostra a mudança agendada e "pela rede".
- **Estender o teste** mexe no Asaas só com `plan_status = 'trial'`: move o
  `nextDueDate` da assinatura e a fatura em aberto do fim antigo
  (`PUT /payments/{id}`); com fatura em aberto movida, o `nextDueDate` fica um
  mês depois do novo fim, para a mensalidade seguinte não sair no mesmo dia.
- Prova: `e2e/assinatura-pela-rede-conta.spec.ts` (a conta e as funções do
  banco), `e2e/assinatura-pela-rede.spec.ts` (a rota interna, o cron, o
  webhook, contra o build com o Asaas falso), `e2e/assinatura-pela-rede-tela.spec.ts`
  (a aba e a `/conta-suspensa`) e `e2e/permissoes-acoes.spec.ts` (as seis
  actions chamadas direto, como membro sem o cargo e como Admin).
- **Pendente, só o Heitor**: conferir no sandbox real do Asaas se aceita
  `endDate` = hoje (cancelar em atraso; a alternativa é `status: 'INACTIVE'`) e
  se mover a data de uma fatura já gerada funciona como na documentação.

**O acompanhamento das redes em teste grátis** (o Heitor, 02/12/2026: "uma
espécie de CRM pra saber exatamente quem entrou em periodo de testes, quanto
tempo está no periodo de testes, quando foi o ultimo login, se criou uma
unidade, em fim, dados para que eu possa acompanhar esse periodo de testes e
fazer um followup nesse cliente se necessário"). A aba "Em teste" do sistema
(`/em-teste`). O que segue, fora a fala dele, é decisão do Claude.
- **Em teste** = `plan_status = 'trial'` e a rede ligada. Os fatos vêm de
  `plataforma_redes_em_teste()` (banco, só service role): quando a rede nasceu
  (o cadastro do site e o "Nova rede" já a criam no teste), o fim do teste,
  quem a criou (o primeiro membro no cargo de SISTEMA Admin da rede, com o
  telefone e se o e-mail foi confirmado: o cadastro do site cria a rede antes
  da confirmação), o último acesso e o uso (unidades ativas, membros ativos,
  clientes ativos e agendamentos de qualquer situação).
- **O último acesso não conta o suporte**: é a atividade das sessões do Auth
  de qualquer membro e o último login, menos a sessão do "entrar como"
  (`support_sessions.auth_session_id`) e o login dentro da janela de uma
  sessão de suporte (a entrada dela muda o `last_sign_in_at` do membro). A
  sessão some no "Sair" e o último login fica.
- **Todo número e texto da tela sai de `acompanharTestes`**
  (`apps/sistema/lib/redes/em-teste.ts`), em dias de CALENDÁRIO em Brasília,
  o relógio do fim do teste (`diasDoTeste`, que passou ao núcleo): "Dia 2 de
  15" (o dia da entrada é o 1; dia + o que falta = o total), o fim ("termina
  em 13 dias", "termina hoje", "terminou", "sem prazo"), o último acesso
  ("hoje", "ontem", "há 7 dias", "Nunca") e o resumo do topo (contato para
  hoje, preenchido; em teste; terminam em 7 dias; nunca acessaram).
- **O funil do cadastro** (o Heitor, 24/12: "faz o funil na aba Em teste"; o
  desenho é decisão do Claude), em Em teste → Funil desde 28/12: dos últimos 30 dias, quantos abriram o
  cadastro, se cadastraram, preencheram os dados da rede, criaram a unidade,
  cadastraram um cliente, fizeram um agendamento e assinaram. A etapa da rede é
  a mais adiantada que ela cumpriu, e a lista diz qual e há quanto tempo. Em
  rosé, a etapa em que mais gente parou; quem já agenda está usando o teste e
  aparece como "ainda não assinou". Ficam de fora as `[sim]`, as `[e2e]` e a
  criada pelo "Nova rede" (`platform_audit_log`, `rede.criada`). A hora dos
  dados da rede é a da primeira gravação de um membro, na `auditoria`. As contas
  moram em `apps/sistema/lib/redes/funil-do-cadastro.ts`.
  - **Quem abriu o cadastro** é `private.cadastro_visitas`: um número sorteado
    na aba (`sessionStorage`, sem cookie), a hora e a campanha do link. Não
    guarda quem é, o endereço de internet nem o código do clique. Robô não
    conta; quem não se cadastrou some em 90 dias. Só existe a partir desta
    entrega.
  - **De qual anúncio veio**: o site leva ao `/register` as marcas do link
    (`utm_*`, `gclid`, `fbclid`, `ttclid`) ou o site de onde a pessoa veio
    (`buscaParaOCadastro`, `packages/nucleo/src/lib/cadastro/origem.ts`), e a
    linha da rede diz "Veio de: Google Ads · campanha". Sem `utm_campaign` no
    link do anúncio, aparece só "Google Ads".
  - Prova: `apps/sistema/tests/funil-do-cadastro.test.ts`,
    `tests/origem-do-cadastro.test.ts`, `e2e/sistema-funil-do-cadastro.spec.ts`.
- **Quem saiu do teste** (o Heitor, 02/12: "4 - sim", a acompanhar também as
  redes que acabaram de sair): a aba "Saíram do teste" (`?ver=saiu`) mostra a
  rede que não está mais em teste ligada (assinou, em atraso, suspensa,
  cancelada, desligada) com o fim do teste há no máximo 30 dias, ou ainda por
  vir (quem assinou ou saiu antes do fim). A janela de 30 dias é decisão do
  Claude. Cada linha diz a situação (o selo de Redes), quando pagou pela
  primeira vez e o fim do teste, e segue anotável. A lista põe primeiro o
  contato para hoje, depois quem saiu mais recentemente. O "Contato para hoje"
  do topo conta as duas abas; os outros três números são das redes em teste.
  As duas listas vêm na mesma leitura e a troca é só no navegador
  (`AbasDoTeste`): trocar de aba não repete a consulta.
  Enquanto a página lê, aparece o esqueleto (`em-teste/loading.tsx`), e o "Mostrar
  simulações" gira. Consulta que liga `users.auth_id` (texto) a `auth.users` ou
  `auth.sessions` converte o `auth_id` para uuid, nunca o `id` para texto: o
  contrário varre a tabela inteira por rede (`tests/login-pelo-indice.test.ts`).
- **As anotações** (`platform_trial_notes`, RLS ligada e zero políticas, como
  toda tabela da plataforma): a nota (até 2000 caracteres) e a data opcional
  do próximo contato, uma linha por contato. Editam-se (o texto e o próximo
  contato; `updated_at` marca "editada") e apagam-se de vez, com a confirmação
  na própria anotação (o Heitor, 02/12: "Anotações devem poder ser editadas e
  apagadas"). O próximo contato da rede é o da anotação MAIS NOVA pela data em
  que foi criada (sem data nela, nenhum; apagada, vale a anterior); "Atrasado"
  antes de hoje, "Hoje" no dia. A lista põe primeiro quem é para contatar hoje
  (o mais atrasado antes), depois o teste que termina antes.
- Anota, edita e apaga só o ADMIN (`anotarAcompanhamento`, `editarAnotacao`,
  `apagarAnotacao`, `getPlatformContext({ papel: 'ADMIN' })`); o GERENTE abre
  as anotações com o formulário travado e sem editar nem apagar. Cada ação vai
  a `platform_audit_log` (`teste.anotado`, `teste.anotacao_editada`,
  `teste.anotacao_apagada`, sem o texto da nota); o registro que falha depois
  do efeito gravado vai para o log, sem erro na tela.
- **A rede não vê o acompanhamento** (o Heitor, 02/12: "esconde da rede, fica
  só no sistema"): esses três registros ficam fora de Configurações → Suporte
  (`REGISTROS_SO_DA_PLATAFORMA`, no núcleo; o filtro vai na consulta de
  `dadosDaAbaSuporte`, antes do limite de 50). O sistema os mostra no painel da
  rede.
- As redes `[e2e]` só com `?teste=1`, como em Redes. As `[sim]`, só com
  "Mostrar simulações", e sempre fora dos cartões do topo e do "N redes no
  teste grátis".
- Prova: `apps/sistema/tests/redes-em-teste.test.ts` e
  `e2e/sistema-em-teste.spec.ts` (contra o build).

**Os e-mails do teste grátis** (o Heitor, 27/12/2026: "uma sequencia de emails
para ser enviada, um por dia, para quem tiver no periodo de teste. Cada dia
explicando e mostrando em detalhes uma das principais funcionalidades"; "mesma
sequencia, com o final conforme a rede"). O desenho aprovado está em
`docs/superpowers/specs/2026-12-27-emails-do-teste-design.md`.
- São sete, em ordem, e o texto original mora em `packages/nucleo/src/lib/emails-do-teste/conteudo.ts`.
  Ali se fala "clínica". Mudou o nome de um botão ou de uma tela citada, muda o
  e-mail; as imagens são de `public/emails/`, da clínica de demonstração.
- **Editam-se em HTML na aba E-mails do Sistema** (o Heitor, 27/12: "quero uma tela la
  no admin do sistema onde eu possa editar esses templates de email"; 28/12, sobre os
  campos: "ele ta muito engessado, quero que ele seja um editor html"): o assunto e o
  HTML inteiro, com a prévia ao lado. O ADMIN edita, o GERENTE vê, e tudo vai à
  Auditoria. O banco guarda só o que foi editado (`platform_emails_textos`, com
  `assunto` e `html`); "Voltar ao original" apaga a linha, e o gravado que não serve cai
  no original (`modelosEmVigor`).
- **O que muda de uma clínica para outra é marcação** (`marcacoes.ts`): `{{saudacao}}`,
  `{{nome}}`, `{{fim_do_teste}}`, `{{link_do_botao}}`, `{{link_sair}}`,
  `{{assunto_de_amanha}}` e os trechos `{{#com_unidade}}` e `{{#sem_unidade}}`. O valor
  entra escapado no HTML, e o nome só entra se for de gente (só letras). O Salvar recusa
  (`validarModelo`) marcação que não existe ou sem fechar, e e-mail sem o link de sair
  nos dois grupos. A versão em texto sai do HTML (`emTexto`).
- "Inserir imagem" sobe ao bucket PÚBLICO `emails-do-teste` com nome novo, e a antiga
  fica: o e-mail já entregue aponta para ela. O HTML pode citar imagem de qualquer
  endereço `https`, e por isso o CSP do Sistema as libera (só imagem).
- **A sequência só sai ligada** (`platform_settings.emails_do_teste_ligados`, a chave
  da mesma aba, que nasce desligada). "Enviar um teste para mim" funciona com ela
  desligada, com o que está na tela: o Sistema pede ao app da rede, que tem a chave
  do Resend (`/api/interno/email-do-teste`).
- Sem unidade, o botão é "Criar minha unidade" nos sete: nenhuma tela do `/admin`
  abre antes dela, nem a do plano.
- O primeiro sai no cadastro (`after()`, a falha não aparece nele). Os outros, pelo
  cron de hora em hora a partir das 9h de Brasília (e nunca antes de dez minutos do
  cadastro), um por dia de calendário
  (`vez.ts`). O que falhou repete o número na hora seguinte.
- Recebe só quem criou a conta, em rede em teste, ligada, com o teste correndo e
  nascida no cadastro do site (a do "Nova rede", não: decisão do Claude). Quem já
  assinou para, mesmo com a rede ainda em teste até a primeira fatura. Quem diz é
  `emails_do_teste_fila()`, e `emails_do_teste_reservar()` confere de novo e grava a
  linha ANTES do envio. A `Idempotency-Key` é a mesma nas tentativas.
- O endereço `.invalid` (as redes `[sim]` e as do E2E) nunca vai ao Resend de
  verdade, e o falso só recebe a eles (`podeReceber`). Em 27/12 eram 218 na fila
  da produção, contra 5 clínicas.
- No máximo 60 por dia (decisão do Claude): o plano grátis do Resend dá 100, na
  mesma conta dos e-mails de acesso.
- São do tipo "não responda" (o Heitor, 27/12: "esses emails sao do tipo nao
  responda"): saem de `nao-responda@bellarisos.com`, sem endereço de resposta.
- Só o endereço recusado pelo Resend para a sequência; chave ou cota, tenta de novo.
- Sair da lista é da PESSOA (`platform_emails_saidas`), pelo link assinado, e só
  o POST tira: antivírus abre link. Quem sai segue recebendo os e-mails de acesso.
- O botão vai a `/login?para=<tela>`: `destinoPedido` só aceita `/admin/…` e
  `/setup`, e só para quem cairia no portal da rede.
- A janela da rede em "Em teste" mostra "3 de 7, o último hoje às 9h".
- Prova: `apps/web/tests/emails-do-teste-*.test.ts`, `e2e/emails-do-teste.spec.ts` (também a aba) e
  `e2e/rls-emails-do-teste.spec.ts`. O Resend dos testes é sempre o falso.

**Os relatórios comerciais** (o Heitor, 02/12/2026: "quero saber MMR, LTV e
todas as informações de controle comercial do sistema em relação a assinantes
e tudo mais"). Financeiro → Receita (`/relatorios`; era a aba "Relatórios"), ADMIN e GERENTE
veem; ninguém grava nada ali.
- **O MRR de uma rede** é `private.mrr_da_rede`: rede ligada, em dia ou em
  atraso, cobrança ligada no Asaas, `valor_total_centavos` (a regra do MRR do
  Painel). Cortesia e "sem cobrança" valem zero.
- **O histórico** é `platform_mrr_historico`: uma linha a cada vez que o MRR da
  rede muda, gravada pelos gatilhos `trg_mrr_historico` de `tenants`
  (`plan_status`, `is_active`) e `tenant_subscriptions` (qualquer mudança).
  O MRR num instante é a última linha até ele. Só o servidor lê (RLS sem
  política). A história começa em 02/12/2026: quem pagava antes entrou com o
  MRR daquele dia, datado do primeiro pagamento.
- **`plataforma_relatorio_comercial(p_somente_teste)`** agrega no banco: os
  números de agora, os 12 últimos meses (de Brasília, o corrente incluído) e o
  MRR por plano. As contas derivadas moram em
  `apps/sistema/lib/relatorios/comercial.ts`.
- **As definições** (decisão do Claude, 02/12, as de mercado para assinatura;
  o Heitor pode mudar):
  - ARR = MRR × 12; ticket médio = MRR ÷ redes pagantes.
  - No mês, por rede: **novo** (de zero para um valor, sem ter pago antes),
    **reativado** (de zero, já tendo pago; a tela soma ao novo), **expansão**
    e **contração** (entre dois valores acima de zero), **perdido** (de um valor
    para zero: cancelou, foi suspensa, virou cortesia, foi desligada).
  - **Churn mensal** = redes perdidas ÷ redes pagantes no começo do mês,
    somados os 6 meses fechados (o corrente é parcial e fica fora).
  - **LTV** = ticket médio ÷ churn mensal. Sem perda nenhuma não há LTV
    (seria infinito): a tela mostra "—".
  - **Conversão do teste** = das redes que saíram do teste nos últimos 12
    meses (o fim passou, ou assinaram antes, ou foram desligadas), quantas já
    pagaram uma fatura. **Converteram** no mês = o primeiro pagamento caiu nele;
    **entraram no teste** = redes criadas no mês.
  - **Recebido** = faturas pagas no mês (a regra do "Recebido no mês" do
    Painel). **MRR em atraso** = o MRR das redes em atraso; **vencido** = as
    faturas `OVERDUE`.
  - **Gasto com tokens** (o Heitor, 02/12: "inclui nos relatorios, gasto e custo
    médio de tokens por rede") = o MESMO número dos Custos no mês
    (`gastoDoCopilotPorMes`, desde 28/12/2026): o real da OpenAI, de todas as
    redes; sem a leitura dela, o estimado, e a tela diz "estimado". Em reais pela
    `COTACAO_DOLAR`. **Custo médio por rede** = o das redes que contam ÷ as que
    usaram no mês; com o real, na proporção do estimado de cada uma (como o
    rateio da aba Copilot). Com `?teste=1`, só o estimado do cenário. Sem custo registrado, "—" (nunca zero). O topo mostra o mês
    corrente; o mês a mês, cada mês.
- **Quais redes contam** (o Heitor, 02/12: "não tira as redes de teste em
  nada, só não conta para as metricas") é `private.rede_do_relatorio`, a mesma
  nos números do Relatórios e do Painel: as reais, nem `[e2e]` nem `[sim]`.
  Com `?teste=1`, só as `[e2e]`; com `&grupo=…`, só as `[e2e]` que têm esse
  texto no nome. A lista "Precisam de atenção" também não mostra as `[sim]`.
- **A rede `[sim]` fica fora de todo número do Sistema**, menos o custo real da
  OpenAI e o estimado de "todas as redes": são a fatura, e ela também gastou
  (decisão do Claude, 02/12). Nas listas, vale "O menu do Sistema".
- **Os números batem** com um cenário fechado de dez redes, cada número
  calculado à mão no spec: `e2e/sistema-relatorios-numeros.spec.ts` (o grupo
  isola o cenário das redes dos outros specs, e uma rede `[sim]` ligada e
  pagando não mexe em número nenhum).
- Prova: `apps/sistema/tests/relatorio-comercial.test.ts`,
  `e2e/sistema-relatorios.spec.ts` e `e2e/sistema-relatorios-numeros.spec.ts`
  (contra o build).

**Entrar como (impersonificação autorizada):**
- **Só com AUTORIZAÇÃO vigente da rede** (`support_grants`: 24 h, 72 h
  ou 7 dias; uma por pessoa). **Quem autoriza é a Admin da rede** (o cargo de
  sistema gravado, `ctx.isNetworkAdmin`), para qualquer membro, ela mesma e
  outra Admin — em Configurações → Suporte ou no chamado (decisão do Claude
  pelas regras do Heitor na auditoria das regras, 2026-11-18: "autorizar o
  suporte é da Admin da rede, como a configuração da rede toda", que ele
  respondeu "só pela conta admin"). Até ali o próprio membro se autorizava, e
  quem era da rede com `settings: MANAGE` autorizava os outros. **Revogar**: a
  própria pessoa (a conta é dela) e a Admin da rede (`podeAutorizar`,
  `podeRevogar`, `lib/suporte/regras.ts`). A própria pessoa vê e revoga a
  autorização da CONTA DELA na Ajuda da topbar, no topo da lista dos chamados
  ("O suporte está autorizado a entrar na sua conta até …" + "Revogar";
  `meusChamados` devolve `minhaAutorizacao`, só a dela) — também a dada em
  Configurações → Suporte, que não tem chamado e cuja aba é só da Admin da
  rede (decisão do Claude na varredura de 18/11, PLAT-05: sem isto a pessoa
  não a via nem revogava em lugar nenhum). "Incluir dados clínicos" pede
  prontuário MANAGE de quem autoriza. Prova: `tests/suporte-regras.test.ts`,
  `e2e/suporte-revogar-a-propria-autorizacao.spec.ts`.
- **É uma sessão REAL do Auth do membro**: parte do app e todo o Realtime
  falam com o banco pelo token, então trocar só o contexto do servidor não
  funcionaria. Prazo: 60 min, nunca além da autorização.
- **Entre ORIGENS, por um código de uso único** (2026-10-06;
  `lib/suporte/entrar.ts` no núcleo, migration `20261006000001`):
  1. no PAINEL (`apps/suporte`, `POST /api/entrar`, o form abre em aba nova),
     só com o `Origin` do próprio painel (os hosts são o mesmo SITE: o cookie
     lax do atendente iria junto num POST que partisse do app da rede):
     `abrirSessaoDeSuporte` abre a sessão (`suporte_sessao_abrir`: autorização,
     motivo, uma por atendente e por conta) e cria o código (32 bytes, 60 s; só o
     SHA-256 vai a `support_entry_codes`, RLS sem política). A resposta é uma
     página com CSP própria que POSTA o código ao app da rede — no corpo, fora da URL;
  2. no APP DA REDE (`POST /auth/suporte-entrada`, rota de auth no proxy): só com
     `Origin` do host do suporte; `ativarSessaoDeSuporte` consome o código
     (`suporte_entrada_consumir`, uma vez, atômico) e só então gera a sessão do
     membro (`generateLink` + `verifyOtp`, ligada por `suporte_sessao_ativar`
     com `not_after`), grava os cookies httpOnly DELE neste host e avisa a
     rede no sino.
  - A sessão do atendente NUNCA vai para o app da rede: não existe mais o cookie
    de volta. Código não usado deixa a sessão "abrindo", que fecha em 2 min.
- **Quem é o suporte se acha pelo `session_id` do JWT**
  (`lib/suporte/sessao.ts`, cache de 15 s com tag) — não por cookie. O
  `getTenantContext` monta `ctx.suporte`, troca o nome para "Ana (via suporte:
  Heitor)" (é o que fica em TODO registro), rebaixa o prontuário para NONE sem
  autorização clínica e registra cada requisição em `support_access_log`
  (caminho e action, pelo cabeçalho `x-bellaris-caminho` que o proxy escreve).
  Encerrada, revogada ou vencida → `/auth/suporte-fim`.
- **A RLS também sabe:** `jwt_claim` devolve nulo para token de sessão de
  suporte que acabou (o access token restante não alcança mais a rede), e as
  tabelas clínicas (e os anexos clínicos de `client_documents`) têm política
  RESTRICTIVE `suporte_sem_clinico`. Senha, e-mail, telefone (inclusive a
  troca pendente) e fatores do membro não mudam durante a sessão — gatilhos em
  `auth.users`, `auth.mfa_factors` e `auth.identities` (o GoTrue troca senha
  só com o token). `push_tokens` recusa sessão de suporte e
  `user_notifications` recusa a encerrada (políticas restritivas: as
  originais conferem `auth.uid()`, não `jwt_claim`).
  - ⚠️ **O estado da sessão de suporte é lido UMA vez por transação**
    (`private.suporte_estado`, guardado no GUC local `bellaris.suporte`), e
    `jwt_claim` é uma função plpgsql só, que lê esse cache. A primeira versão
    consultava `support_sessions` a cada chamada, por linha, em toda política
    (20 mil linhas: 2,8 s; agora 120 ms; o `auth.jwt()` puro dá 35 ms).
    Mexeu em `jwt_claim`? Meça de novo.
  - `jwt_claim` NÃO é security definer e só toca o schema `private` quando o
    token tem `session_id`: o `anon` (sem acesso a `private`) recebia 42501
    em vez de nada.
- **Autorização revogada ou SUBSTITUÍDA derruba a sessão que corria nela**
  (gatilho `trg_autorizacao_revogada_encerra`): re-autorizar sem dado clínico
  não pode deixar a sessão seguir com o retrato antigo. Quem mexe na
  autorização lê as sessões em curso ANTES (`sessoesEmCurso`) para expirar o
  cache delas (`revalidateTag(tagDaSessao(…), { expire: 0 })`). Desativar o atendente também
  derruba a dele, e `sessaoVigente` confere que ele segue na equipe.
- **A sessão de suporte não GRAVA pelo PostgREST** (2026-10-08): o token
  dela está no navegador do atendente (httpOnly não esconde das ferramentas
  de desenvolvedor), e ele gravava direto o que a RLS deixa ao membro, fora do
  registro. Política RESTRICTIVE `suporte_sem_escrita_ins/_upd/_del` em toda
  tabela de `public` com RLS (o laço da migration `20261008000010`; tabela
  nova entra nele). O que o suporte muda, muda pelo app, que grava pelo
  cliente de serviço. Ler continua como o membro (menos o clínico).
- **No modo suporte nada sai para o paciente**: `bloqueioDoSuporte(ctx, …)`
  (`lib/suporte/travas.ts`) nas actions de envio do inbox (texto, template,
  mídia), campanha, pedido de assinatura e link de assinatura (gerar e pela
  conversa). O push ao cliente (`notifyClient`) não sai, e fato gravado na
  sessão não dispara automação (o evento fica, com `suporte_sessao_id`).
  Também o fato que o GATILHO SQL cria (pagamento, estoque, comissão…): toda
  escrita do cliente de serviço na requisição do suporte leva o cabeçalho
  `x-bellaris-suporte-sessao`, e o gatilho de `domain_events` grava a marca
  (F71; `automacoes.md`). O fato da equipe ou da cliente no mesmo período
  dispara normalmente — o que o suporte cala é o que ELE fez.
  Também não sai, não troca senha e não registra aparelho de push.
  - ⚠️ **A marca "esta requisição é do suporte" vem do TOKEN**
    (`sessaoDeSuporteAtual`, `lib/suporte/requisicao.ts`), não só do `cache`
    do React: o marcador não sobrevive numa server action, e o push do
    cancelamento feito no suporte saiu para o cliente até isso ser provado.
    Dentro de `after()`, comece a pergunta ANTES (`notificadorDoCliente()`).
- **O que fica como permanente, o suporte não faz**: cadastrar membro, mudar
  cargo, abrangência ou a matriz de um cargo (`createTeamMember`,
  `updateTeamMember`, `createRole`, `updateRole`, `saveRolePermissions`) —
  seria acesso fora do prazo da autorização. Nem tirar ou devolver o acesso
  de alguém, nem apagar cargo (`deactivateTeamMember`, `reactivateTeamMember`,
  `deleteRole` — F63, C7; o `deleteRole` dava a mensagem genérica do banco),
  nem ligar automação ou mudar os limites dela (D18; `automacoes.md`).
  ⚠️ Desde a F63 a matriz de cargos grava pelo cliente de SERVIÇO (a sessão
  só lê, migration `20261112006302`): a restritiva do suporte não a protege
  mais, e quem a protege é o `bloqueioDoSuporte` da action. Action nova que
  grava cargo, matriz ou membro nasce com ele. Prova (contra o build):
  `e2e/suporte-credenciais.spec.ts`. Nem colher assinatura, marcar
  papel ou dispensar documento: `document_signatures` é evidência imutável, e
  ali o atendente apareceria como o membro.
- **O fim** (`app/auth/suporte-fim/route.ts` do app da rede, o "Sair" do banner): encerra a
  sessão, apaga a sessão do Auth e os cookies do membro NESTE host, e leva ao
  painel no host do SUPORTE (`SUPORTE_URL` + o chamado ou a rede) — onde o
  atendente segue logado na sessão dele, que nunca saiu de lá. Revogar no
  app da rede derruba na próxima tela; o cron `suporte-sessoes` (no app da rede, onde
  mora o cache da sessão) fecha as vencidas. É GET (é um link): sem sessão de
  suporte, não faz nada — um link de outro site não desloga um membro.
  - ⚠️ **O pedido INTERNO do Next (RSC de um clique no menu, prefetch) não
    roda o fim** (`pedidoInternoDoNext`): responde 200 sem RSC, e o Next faz a
    navegação inteira até a rota — é ELA que encerra. Rodando no pedido RSC, o
    fim apagava os cookies, o Next refazia como navegação inteira já sem
    sessão, e o atendente caía no /login do app da rede (a completa de
    2026-10-08 pegou pelo trace; o `goto` do teste antigo não passava por aí).
    Vale para toda rota com efeito chamada por `redirect()` de uma página.
- **Transparência:** a rede é avisada no sino quando o suporte entra e
  sai, e vê em Configurações → Suporte cada sessão, o que foi aberto e feito
  (acessos + `domain_events.suporte_sessao_id`) e o que a plataforma fez.
- **Hook de token (opcional):** `public.suporte_hook_do_token` pronto e
  testado; ligado no painel do Supabase (Auth → Hooks → Custom Access Token),
  o token passa a carregar `suporte` e o Auth recusa renovar sessão encerrada.
  Nada depende dele.
- Prova: `e2e/suporte-impersonar.spec.ts`, `e2e/suporte-clinico.spec.ts` e
  `e2e/suporte-credenciais.spec.ts` — o token "capturado" dos cookies é usado
  direto no PostgREST e no Auth para provar o bloqueio (`e2e/apoio/suporte.ts`).

**Chamados (o botão "Ajuda" da topbar):**
- O membro da rede abre o chamado pela Ajuda (`components/shared/ajuda.tsx`,
  `actions/chamados.ts`); o suporte atende em Chamados, no app do suporte (a primeira
  aba, com o contador dos abertos; `actions/chamados-suporte.ts`).
- **O contexto vem da sessão**: quem, cargo, unidade e rede pelo servidor; do
  navegador só a tela, a janela e o navegador (`contextoDoNavegador`).
- **O print é PNG/JPEG até 5 MB pelo cabeçalho do arquivo**, no bucket privado
  `suporte-anexos` (o bucket também recusa outro tipo e tamanho), em
  `<rede>/<uuid>.<ext>`; gravação que falhou apaga o arquivo.
- **Autorizar pelo chamado** é da Admin da rede (2026-11-18): o "Autorizo o
  suporte…" ao abrir só aparece para ela (a outra pessoa lê "Se o suporte
  precisar entrar na sua conta, quem autoriza é a Admin da rede.", e
  `abrirChamado` recusa o `autorizar`), e o botão "Autorizar por 72 h" na
  conversa autoriza a conta de QUEM ABRIU o chamado — no dela ou no de outra
  pessoa da rede. A autorização fica ligada ao chamado (o chamado tem de ser
  de quem recebe o acesso). Revogar fica na mesma conversa, para quem abriu e
  para a Admin da rede (`verChamado` diz `podeAutorizar`/`podeRevogar`).
- **O suporte nunca se autoriza**: "Pedir autorização" é uma mensagem do
  sistema na conversa + sino; quem decide é a rede.
- **Nota interna** (`interna`) é filtrada NO BANCO para a rede. Só a
  resposta do suporte atribui o chamado e avisa no sino — com texto genérico
  (o push aparece na tela de bloqueio). O "Ver a resposta" do sino abre a Ajuda
  no chamado (evento `bellaris:ajuda`).
- **O chamado é de quem abriu e da Admin da rede** (`veARede` em
  `actions/chamados.ts` lê `ctx.isNetworkAdmin`, o cargo gravado; o
  `settings: MANAGE` não abre os chamados dos colegas — Q04 do catálogo de
  Plataforma, resolvida na revisão de 24/11); o colega recebe "não
  encontrado", também pela action. Cliente final e contexto sem membro nunca
  alcançam.
- **A fila se atualiza pelo SINAL** `support_signals` (uma linha sem dado, só
  a plataforma lê — o padrão de `crm_quadro_sinais`) e por um refresh a cada
  minuto. O Realtime do painel pega o access token no `/api/auth/token` DO
  SUPORTE (`rotaDoToken`, no núcleo, a mesma do app da rede). A rota `/api/suporte/contagem` do plano não existe: seria mais um
  endpoint a defender para dizer o que o refresh já diz.
- Um gatilho garante que o chamado de uma autorização ou sessão é da mesma rede.
- Tabelas: RLS ligada e ZERO políticas. Prova: `e2e/chamados.spec.ts`.

**A configuração da rede toda é só da Admin da rede** (o Heitor, 18/11, na
auditoria das regras, pergunta 8: "só pela conta admin"; antes, H7 de
2026-11-01, "gerente de uma unidade só mexe no que é da unidade", bastava ter
“A rede inteira”):
- Quem não tinha “A rede inteira”, com os módulos em Gerenciar, abria Configurações
  no portal da unidade e gravava o que vale para todas as unidades (A6 da 5ª
  simulação). Desde 18/11 nem quem tem “A rede inteira” grava sem ser a Admin
  da rede. A trava é o CARGO de sistema gravado (`ctx.isNetworkAdmin`: o
  membro em cache com `tenant_roles.key = 'NETWORK_ADMIN'` e `is_system`),
  nunca a claim `role` nem o rótulo (C58, F70): `mexeNaConfigDaRede` /
  `recusaDaConfigDaRede` (`lib/configuracao-da-rede.ts`), na action E na
  tela. A aba diz "Esta configuração é só da Admin da rede." Nas actions de
  Cargos, das Fichas e da ficha de saúde, a recusa vem ANTES do
  `assertPermission(…, 'MANAGE')` (D8 da 67ª; CLAUDE.md §14: a action devolve
  `{ error }` dentro do useActionState): os dois módulos só vão até Ver, e
  quem lê a aba e chama a action recebia a tela de erro. **Desde a D2 da 68ª,
  em TODA action da configuração da rede** (decisão do Claude, 03/12, pela
  CU-03 e pelo mesmo §14): a recusa da rede vem antes da trava do módulo
  (`assertPermission`/`assertAnyPermission`), depois só do plano
  (`assertRecurso`). Quem tinha Procedimentos em Gerenciar sem o Financeiro
  chamava a comissão do procedimento e lia "Você não tem acesso a esta ação.";
  `createBranch` lançava `semAcesso()` no formulário do useActionState. A trava
  do módulo continua depois, para a Admin. Prova:
  `tests/config-da-rede-recusa-antes-da-trava-da-68.test.ts` (varre
  `actions/`), `e2e/configuracoes-recusa-da-rede-antes-da-trava-da-68.spec.ts`,
  `tests/cargos-e-fichas-recusa-sem-lancar-da-67.test.ts`,
  `tests/config-da-rede-so-da-admin.test.ts`,
  `e2e/permissoes-config-de-quem-tem-uma-unidade.spec.ts` (a gerente de uma
  unidade e a sócia com “A rede inteira”, as duas com tudo em Gerenciar).
- **Quem é da rede chega, pelo portal da UNIDADE, ao que só a rede tem** (A1
  da 14ª simulação, F74, 2026-11-13; CLAUDE.md §1, a rede de uma unidade só: quem tem o cargo Admin da rede
  entra pelo endereço da unidade e não achava Comissões nem Automações). Uma
  lista só — o que o menu da rede tem e o da unidade não
  (`SO_NO_MENU_DA_REDE`, `lib/menu.ts`) — e três lugares que a leem: o MENU
  da unidade (`menuDaUnidadeFor`: as entradas de `BRANCH_MENU` na unidade, e
  as que só a rede tem levando a `/admin`), a BUSCA da topbar
  (`paginasDaBusca`, `opcoes.daRede`) e as CONFIGURAÇÕES da unidade (a aba
  pedida que só a rede tem vira link, `linkDaAbaNaRede`; e as abas da rede toda
  ficam numa linha "Nas Configurações da rede: …", `abasSoDaRede`, com a
  permissão e o plano de cada uma). Quem não tem “A rede inteira” não vê nada disso
  (não entra em `/admin`). Quem tem "A rede inteira" sem ser a Admin da rede vê
  a linha também (CU-09; até 16/12 ela só aparecia à Admin da rede). Prova:
  `e2e/configuracoes-abas-da-rede-a-quem-e-da-rede.spec.ts`. Trava:
  `tests/configuracoes-e-menu-da-14.test.ts`
  (toda entrada de `ADMIN_MENU` chega ao menu da unidade de quem é da rede).
- **A aba da rede toda diz QUEM muda** (A5 da 14ª, princípio 3): depois de
  "Esta configuração é só da Admin da rede.", "Quem muda: …" com os nomes das
  Admins da rede ativas (`adminsAtivasDaRede`, `lib/equipe/quem-desfaz.ts`).
  O aviso é um só (`AvisoDaConfigDaRede`, `components/shared/aviso-da-config-da-rede.tsx`),
  nas abas de Configurações, nas Automações e nas Notificações (campanhas), a
  todo mundo que abre a tela e não é a Admin da rede (D5 da 55ª; decisão do
  Claude, 01/12, pela CU-01 e CU-03: o aviso das duas telas pedia o módulo em
  Gerenciar, que elas não têm desde 24/11, e não aparecia a ninguém). Quem não
  cria campanha não lê o convite "Crie sua primeira campanha". Prova:
  `tests/automacoes-e-notificacoes-dizem-quem-muda.test.ts`.
- **A frase da recusa é uma só, também na rede de uma unidade** (A3 da 40ª;
  decisão do Claude, 27/11): o texto que passa pela fala da rede de uma
  unidade deixa `CONFIG_DA_REDE` inteira
  (`falaQueGuardaARecusa`, `lib/configuracao-da-rede.ts`) — o aviso da aba
  fechada dizia "só da Admin" e o cartão da mesma tela "só da Admin da rede".
  Prova: `tests/config-da-rede-a-recusa-numa-frase-so.test.ts`.
- **Fica com a Admin da rede** (a action recusa, a aba diz "Esta configuração é
  só da Admin da rede." sem o editor, `ABAS_DA_REDE_TODA`; Cargos e Fichas
  abrem só para ler, D1 da 66ª): tags
  (`actions/tags.ts`), funis, etapas, motivos e origens (`crm-funnels`,
  `crm-stages`, `crm-motivos`, `crm-origens`; o "Configurar funis" some do
  quadro, nos dois portais, e o quadro diz "Esta configuração é só da Admin da
  rede." e quem muda, R91), cargos, a matriz e quem vê o inbox (`roles`,
  `permissions`, `rede.atualizarVisibilidadeDoInbox`), os dados da rede e o
  setup (`rede.atualizarDadosDaRede`, `setup`; a aba Geral fica só para ler),
  as fichas (`fichas`) e a ficha de saúde, os modelos de documento
  (`modelos-de-documento`; desde 2026-11-16 do módulo `documents`, os
  "Dispensar documentos" — `docs/regras/documentos.md`), as integrações e as caixas de WhatsApp
  (`integrations`, `uazapi-connection`, o OAuth da Meta em `/api/oauth/meta`;
  o inbox vazio manda pedir a quem administra), as ações em lote
  (`acoes-em-lote`), as Importações (`importacao`), as automações, as
  campanhas e os templates, a configuração de comissões, o máximo de parcelas
  do crediário e a comissão do procedimento (`actions/comissoes.ts`,
  `podeMudarComissaoDoProcedimento`), e criar/desativar unidade
  (`createBranch`, `toggleBranchStatus` — o detalhe da unidade só mostra
  Desativar/Reativar à Admin da rede, e a action devolve a recusa como
  `{ error }`, PLAT-04 da varredura de 18/11), a fidelidade (o programa e o
  catálogo, `actions/fidelidade.ts`), as maquininhas e a taxa do Pix
  (`actions/maquininhas.ts`; o aviso da venda no cartão diz o nome das Admins,
  `adminsAtivasDaRede`) e o adicional da assinatura (`contratarAdicional`,
  `actions/assinatura.ts`) — os três conferiam a abrangência (“A rede
  inteira”) até a leva seguinte à auditoria de 18/11. Prova:
  `tests/config-da-rede-so-da-admin.test.ts`, `e2e/fidelidade-ajuste.spec.ts`,
  `e2e/comissoes-configuracao.spec.ts`, `e2e/planos-adicionais.spec.ts`.
- **O catálogo de procedimentos, as categorias e os pacotes são de quem tem
  Procedimentos em Gerenciar, e só isso** (PR1/PR6 e PC6 do plano de
  adaptação, 2026-11-13): saíram da lista do que é da rede. Ver
  `docs/regras/atendimento.md` §9.3.
- **Fica com a unidade** (o alcance de sempre, `alcancaUnidade`): a aba
  **Unidade** do portal da unidade (nova): os dados, o horário e as salas da
  unidade do endereço (`updateBranch`, `actions/salas.ts`); o estoque dela
  (entrada, ajuste, perda, mínimo, transferência que sai dela); a equipe dela
  (e a comissão de quem é dela); os cadastros e a operação do dia.
- **O catálogo, as categorias do estoque (revista em 2026-11-14, abaixo), as
  respostas rápidas e as Importações** (H8 do levantamento das regras, respondida pelo Heitor em
  2026-11-11, na 2ª volta: "catalogo de produtos pode ser da rede ou da unidade, decisão da rede. Categorias de estoque é da rede, normalmente a rede usa o mesmo produto/fornecedor em todas unidades. Respostas rápidas, na verdade, o mais certo seria ser de cada usuário, cada usuário poder configurar as suas. Importações é da rede, ela que vai importar os seus clientes ou o que for, e na importação poder escolher se aquilo pertence a uma unidade."
  Era a decisão da F4 "para revisar", que deixava as quatro com a unidade;
  substitui a 1ª resposta, "Catalogo da unidade, o resto da clinica"):
  - **Saiu em 2026-11-15 (E13 do Bloco Estoque, o Heitor, 13/11: "Quem
    cadastra é só quem tem permissão de gerenciar"):** quem cria e edita
    produto é quem tem o Estoque em Gerenciar, na rede ou numa unidade; a
    configuração abaixo e a coluna `tenants.catalogo_de_produtos` saíram
    (`atendimento.md` §9.5). Para a história:
  - **O catálogo de produtos é decisão da REDE** (princípio 1): uma
    configuração da rede, "Quem cadastra e edita os produtos", com "A unidade"
    (quem não tem “A rede inteira” cria e edita, `createProduct`/`updateProduct`;
    o produto aparece em todas as unidades) ou "Só a rede" (quem não tem “A rede inteira” usa os produtos e lança o estoque deles, mas não cria, edita nem desativa; a
    action recusa com `recusaDoCatalogo` e a tela diz por quê). O padrão é "A
    unidade", que é o comportamento de hoje (princípio 6: nada muda sozinho).
    **Feito na F66 (C63, 2026-11-12):** `tenants.catalogo_de_produtos`
    (`UNIDADE`/`REDE`, `lib/estoque/catalogo.ts`), escolhido numa linha do
    cabeçalho do Estoque da rede ("Produtos: … · Mudar",
    `[data-catalogo-de-produtos]`; `salvarCatalogoDeProdutos`, de quem é da
    rede). Com "Só a rede", o Estoque da unidade não mostra "Novo produto" nem
    o lápis e diz `CATALOGO_DA_REDE` (`[data-catalogo-da-rede]`). Prova:
    `e2e/estoque-cadastro-f66.spec.ts` ("C63").
  - **As categorias, as marcas e os fornecedores do estoque são de quem tem o
    Estoque em Gerenciar, e só isso** (Bloco Estoque do plano de adaptação,
    2026-11-14, o Heitor, 13/11: "é só quem tem permissão de gerenciar, mesma
    regra para categoria, marca e fornecedor"). Substitui a C71 (as categorias
    eram da rede toda e recusavam quem não tem “A rede inteira” com
    `recusaDaConfigDaRede`) e a mesma regra dos Fornecedores (D4, C76): ser
    da rede deixou de contar. As três listas são da rede (todas as unidades
    usam as mesmas), e quem não tem “A rede inteira”, com o Estoque em Gerenciar,
    cria, renomeia e exclui (`criarItemDoEstoque`, `renomearItemDoEstoque`,
    `excluirItemDoEstoque`). Regra em `atendimento.md` §9.5; prova:
    `e2e/estoque-marcas-e-fornecedores.spec.ts`.
  - **As respostas rápidas são de cada pessoa** (`quick_replies`): cada membro
    cria, edita, apaga e vê só as suas, no inbox (`created_by` em toda leitura
    e gravação de `actions/quick-replies.ts`; o nome é único por pessoa,
    `uq_quick_replies_titulo_da_pessoa`; a sessão não lê nem grava a tabela).
    Quem guarda é cada pessoa com o CRM (em Ver já basta): a resposta é DELA
    (H8: "cada usuário poder configurar as suas"; era o CRM em Gerenciar, "como
    o envio", e quem só via o inbox não tinha as suas — saiu na auditoria das
    regras, 2026-11-18).
    Deixaram de ser uma biblioteca da rede (C72, F69; a única linha da
    produção tinha autor). **Têm um lugar fixo** (A8 da 14ª, F71): o botão
    "Minhas respostas rápidas" no topo da lista do Inbox, nos dois portais,
    lista, cria, edita e apaga as suas — sem conversa aberta e sem canal
    ligado (era só o ⚡/"/" de uma conversa, e a rede sem WhatsApp não
    tinha onde criá-las). É o mesmo editor; fora da conversa, o clique no
    atalho o edita. Prova: `e2e/inbox-respostas-de-cada-pessoa.spec.ts`,
    `e2e/inbox-minhas-respostas-rapidas.spec.ts`.
  - **As Importações são da rede** (desde 18/11, só da Admin da rede), e a
    importação escolhe a que unidade os registros pertencem (a ficha da
    cliente, os produtos). Quem não é a Admin não importa: a aba diz "Esta
    configuração é só da Admin da rede.", e a action recusa (`importarContatos`,
    `retomarImportacao`; a aba está em `ABAS_DA_REDE_TODA`). Prova:
    `e2e/permissoes-f70.spec.ts` ("C73").
- Sem aba pedida, quem não é a Admin da rede abre Configurações na primeira aba que
  é DELA (a Unidade, no portal da unidade). "Primeira" é na ordem da TELA, a
  dos grupos (`abaInicial`, `lib/configuracoes/abas.ts`): a Admin da rede abre
  em Geral, não em Unidades (A10 da 34ª simulação; decisão do Claude, 26/11).
- **Configurações → Geral são três cartões e um Salvar** (A1 da 34ª
  simulação; decisão do Claude, 26/11, princípio 7): "Dados da rede" (nome,
  documento, contato, o plano), "App da cliente" (o endereço, o prazo do
  portal, o que a cliente avalia, a validade do plano proposto) e "Pacotes"
  (o pacote em aberto e o vencido). O "Dados da rede" guardava os três.
- **Sem Configurações em Gerenciar, a tela NÃO explica por que só aquelas
  abas** (A1 da 36ª; o Heitor, 26/11: "isso não é ser intuitivo, é ser
  explicativo e não isso que eu quero. Ser intuitivo é justamente o contrario,
  ser facil de usar mesmo sem muitas explicações."; princípio 7). A nota da 27ª
  ("Você vê a aba LGPD (vem de Prontuário em Gerenciar). As outras pedem…",
  `porQueSoEstasAbas`, `[data-abas-do-acesso]`) saiu: o topo diz as abas dela
  (`abasDoTopo`), a aba da rede toda diz lá dentro que é só da Admin da rede, e
  a aba pedida que não abre diz por quê (abaixo). Prova:
  `tests/configuracoes-abas-do-acesso.test.ts`.
- **A aba pedida que não abre diz por quê** (A11 da 12ª simulação, 2026-11-11;
  princípio 3: quem tinha só a Acácia abria `?tab=commissions` e
  `?tab=permissions` e caía nas Tags calada). A tela abre a primeira aba que
  a pessoa alcança e diz "A aba Cargos pede Cargos e permissões em Gerenciar
  no cargo, e o seu não tem. Abrimos Tags." — ou "é da rede toda", "fica
  nas Configurações da rede", "não está no plano", "não existe"
  (`[data-aba-fora-do-acesso]`, `motivoDaAbaFechada`; os nomes em inglês de
  link antigo valem pela aba: `chaveDaAbaPedida`, `lib/configuracoes/abas.ts`).
  A aba Unidade pedida no portal da rede diz "A aba Unidade fica nas
  Configurações de cada unidade." e leva à aba de cada unidade ativa ao
  alcance da pessoa, se ela a abre (`linksDaAbaNaUnidade`; D3 da 55ª, decisão
  do Claude, 01/12, pela CU-08: dizia "fica nas Configurações da rede", onde
  ela já estava). Prova: `tests/configuracoes-aba-unidade-no-portal-da-rede.test.ts`.
  **E a Equipe só para ver diz** "Você vê a equipe. Cadastrar e editar é de
  quem tem a Equipe em Gerenciar no cargo." (`[data-equipe-so-leitura]`, nos
  dois portais). O `/admin/settings` de quem não tem “A rede inteira” já levava à
  unidade com o aviso do portal da rede (J-29) — o aviso some da URL depois de
  mostrado. Prova: `e2e/configuracoes-atritos-da-12.spec.ts` ("A11").
- **Saiu: quem ATENDIA na outra unidade era levado à própria agenda** (A20
  da 14ª, F73, até 23/11). O "Atende" só vale nas unidades da pessoa (o
  Heitor, 2026-11-23: "uma pessoa só pode atender nas unidades que faz parte,
  isso é obvio"): a Equipe recusa marcar a Pampulha no "Atende" da Bianca, que
  é só da Savassi, e `/pampulha/agenda` é para ela o aviso de sempre ("Essa
  unidade não está entre as suas."). A chave `atende-em-outra-unidade` saiu.
  Prova: `e2e/abrangencia-atende-em-outra-unidade-f73.spec.ts`.
- **O resumo do cargo diz QUAIS abas de Configurações** (A7 da 7ª simulação,
  2026-11-05; princípio 3): sem Configurações em Gerenciar, a pessoa chega à
  tela só pelas abas dos outros módulos, e "O que essa pessoa vai ver" diz
  "Configurações (só Comissões e taxas)" para o Financeiro
  (`rotuloDasAbasAlcancadas`, `lib/configuracoes/abas.ts`, pela mesma
  `abaLiberada`). Desde a configuração da rede ser só da Admin (18/11; A-CONF1
  da 25ª), o resumo conta só as abas que a pessoa USA — as da rede toda
  (`ABAS_DA_REDE_TODA`) saem dele —, e o menu das duas barras e a busca não
  oferecem Configurações a quem só leria abas da rede toda
  (`soLeriaAsConfiguracoes`, `lib/menu.ts`); a aba da rede toda aberta pela
  URL diz "Esta configuração é só da Admin da rede." e quem muda (A-CONF2).
  **Os Cargos e as Fichas em Ver contam** (A2 da 67ª; R90, o Heitor, 03/12:
  "O menu e a busca oferecem Configurações com essas abas (a proposta)"):
  as duas abrem em Ver para ler, e contam como abas que a pessoa usa
  (`ABAS_DA_REDE_TODA_QUE_CONTAM`, `abaQueConta`). O menu das duas barras, a
  busca e o resumo do cargo oferecem Configurações com elas ("Configurações
  (só Cargos e Fichas)"), e a tela abre nelas, só para ler. A aba fora do
  plano da rede (as Fichas) não conta. As outras da rede toda (Documentos,
  Tags, Importações, Comissões e taxas…) seguem fora. Prova:
  `tests/configuracoes-cargos-e-fichas-em-ver-no-menu-da-67.test.ts`,
  `e2e/configuracoes-cargos-e-fichas-em-ver-da-66.spec.ts`.
  **Cada portal conta as abas DELE** (D3 da 51ª, decisão do Claude, 30/11;
  CG-13): a aba Unidade só existe no portal da unidade, e quem não é a Admin
  da rede e tem só Configurações em Gerenciar não vê Configurações no menu da
  rede (`soLeriaAsConfiguracoes(p, souAdmin, ABAS_DA_REDE)`); o resumo diz
  "Configurações (só Unidade)" na unidade e não lista Configurações na rede.
  A busca da rede segue achando as abas dela (`tests/busca-universal.test.ts`).
  **O aviso "Estas configurações valem para a rede inteira…"** (portal da
  unidade, a quem é da rede) só aparece na aba da rede toda e para a Admin da
  rede (`avisoDaRedeNaAba`; A1 da 51ª, decisão do Claude, 30/11, princípio 3):
  a aba Unidade vale só para a unidade.
  **As Fichas e os Cargos vão até o Ver** (o Heitor, 25/11, "8 - a": "o nível
  passa a se chamar 'Ver': a pessoa abre a aba e lê, como já acontece"):
  `MODULE_LEVELS` oferece Sem acesso e Ver; o Ver abre a aba e lê, e mudar
  segue só da Admin da rede. A aba abre pelo nível do módulo
  (`nivelQueAbreAAba`, `lib/configuracoes/abas.ts`: o Gerenciar se o módulo o
  oferece, senão o Ver), na tela, na busca e na página; o Gerenciar gravado
  vale Ver (`nivelAceito`), e a migration `20261208500002` o regrava como Ver.
  O resumo do cargo diz "Fichas e Cargos em Ver: abre as duas abas e lê"
  (`configDaRedeNoResumo`). Prova: `tests/fichas-e-cargos-em-ver.test.ts`.
  **Quem lê vê o conteúdo** (D1 da 66ª, pela mesma fala): a aba Cargos mostra a
  lista dos cargos e a matriz do escolhido, e a aba Fichas as fichas de
  atendimento e a ficha de saúde, sem comando de mudar (sem Novo, Renomear,
  Duplicar, Excluir nem Salvar; os níveis e o envio travados; cada ficha com
  "Ver", a prévia). O aviso "Esta configuração é só da Admin da rede." e quem
  muda continuam em cima. As outras abas da rede toda seguem sem o editor
  (`oQueAAbaMostra`, `ABAS_DA_REDE_TODA_QUE_SE_LEEM`, `lib/configuracoes/abas.ts`).
  A leitura é a do servidor, depois da trava da aba. A ficha de saúde se lê a
  qualquer abrangência, como as de atendimento (a sobra da D1: era só de quem
  tinha "A rede inteira", `ctx.branchId === null`, a H7 que o "só pela conta
  admin" de 18/11 trocou; quem tinha as Fichas em Ver de uma unidade abria a
  aba sem ela). Prova:
  `tests/cargos-e-fichas-quem-so-le-da-66.test.ts`,
  `tests/fichas-em-ver-de-uma-unidade-le-a-ficha-de-saude.test.ts`,
  `e2e/configuracoes-cargos-e-fichas-em-ver-da-66.spec.ts`.
  O menu lateral segue "Configurações" (o rótulo longo
  cortava, J-16). **O cartão do cargo diz quantas áreas ele abre** ("3
  áreas", `resumoDoCargo`, `lib/cargos/acessos-salvos.ts`; o "· 1 só os
  próprios · Relatórios só da unidade" da A8 saiu com a SM1 e a SM4,
  2026-11-23). **A Admin
  vem primeiro no seletor de cargo** da Equipe (A9), como na tela de Cargos.
  Prova: `e2e/configuracoes-atritos-da-7.spec.ts` ("A7/A8", "A9"),
  `tests/resumo-do-cargo.test.ts`. **A linha de Configurações na matriz diz o
  que vem junto e o que as unidades da pessoa alcançam** (A10 da 10ª, 2026-11-10;
  princípio 3): o Gerenciar diz o que dá (a aba Unidade e os pedidos de LGPD)
  e que criar unidade, as integrações (o WhatsApp e as contas de anúncio), os
  funis e o resto da rede toda são só da Admin da rede (IG-02 do catálogo de
  24/11: dizer que "conecta o WhatsApp" prometia o que a H7 de 18/11 tirou;
  o "testar conexão" também é só da Admin, `recusaDaConfigDaRede` — usa a
  credencial guardada e diz qual conta respondeu; decisão do Claude, catálogo
  de 24/11, princípio 3), e a nota deixou de dizer "Só funciona para
  quem tem abrangência de rede" — falso desde a H7: "Quem não tem “A rede
  inteira” mexe só na aba Unidade (os dados, o horário e as salas das
  unidades dela): as integrações, os funis, as fichas, os documentos e o
  resto são da rede toda…"
  (`notaDeAbrangencia`, `lib/permissions-copy.ts`). O que a linha diz ao lado do
  nome (`MODULE_HINTS.settings`) é o mesmo: "Dados, horário e salas das unidades, e
  os pedidos de LGPD" (A1 da 46ª: dizia "Dados da rede, unidades e integrações", o
  que é só da Admin; prova: `tests/cargos-linha-das-configuracoes.test.ts`). **E a lista de cargos não
  muda de ordem ao salvar** (A9): os modelos nascem na mesma transação (o
  mesmo `created_at`), e o nome desempata. Prova:
  `tests/permissoes-copia-configuracoes.test.ts`,
  `e2e/configuracoes-atritos-da-10.spec.ts` ("A9").
  **E o resumo diz o que o módulo abre, só a quem cabe** (A15 e A16 da 11ª,
  2026-11-10; princípio 3): a linha do PDV em Gerenciar diz que vê
  o "Fechamento do dia" (a Comercial ganhou o item no menu sem a tela dizer).
  O "Não vê as próprias comissões…" (A48 da 7ª, `avisaSemMinhasComissoes`)
  saiu com a vista pessoal (SM2, 2026-11-23): a linha do Financeiro em "Sem
  acesso" diz que quem atende ou tem comissão de venda vê as Minhas comissões
  (`comissoes.md`). Prova: `tests/resumo-do-cargo-da-11.test.ts`.
  **E a baixa que vem do PDV** (A6 da 43ª; CG-16, FN-06, princípio 3): com o PDV
  em Gerenciar e o Financeiro em Ver, "No Financeiro, dá baixa (o “Receber” e o
  “Pagar” da lista): vem do PDV." (`baixaNoResumo`, `[data-resumo-baixa]`; a
  régua é a de `podeDarBaixa`). Prova: `tests/cargos-resumo-diz-a-baixa-pelo-pdv.test.ts`.
  **E o resumo diz as vistas pessoais, como condição** (A19 da 27ª, decisão do
  Claude pelo §11 e o princípio 3): sem a Agenda, "Se a pessoa atende, vê também a
  Minha agenda…" (o Heitor, 13/11: "não quero mais tu falando nomes de cargos
  como se fossem cargos fixos" — era "Se ela atende"; 37ª); sem o Financeiro, "…as Minhas comissões" a quem atende ou
  tem comissão no nome dela; fora do plano, nada (`vistasPessoaisNoResumo`,
  `lib/permissions-copy.ts`; `[data-resumo-vistas-pessoais]`). O resumo é do
  cargo, e a vista depende da pessoa. **E diz o "Dispensar documentos" e os
  injetáveis** (A21 da 37ª, decisão do Claude, 27/11, princípio 3): "Dispensa um
  documento obrigatório da cliente, com o motivo." (`documents` em Gerenciar;
  `documentos.md`) e "Planeja os injetáveis e registra a aplicação." (o
  Atendimento em Gerenciar com o Prontuário em Ver; sem o Prontuário, "Os
  injetáveis pedem também o Prontuário em “Ver”."; só o Prontuário, "Vê os
  injetáveis, sem planejar nem registrar."; `atendimento.md`) —
  `dispensaNoResumo`, `injetaveisNoResumo`, `[data-resumo-dispensa]`,
  `[data-resumo-injetaveis]`; fora do plano, nada. Prova:
  `tests/resumo-do-cargo-dispensa-e-injetaveis.test.ts`. **E as Minhas comissões voltam ao
  Dashboard** (27ª, princípio 7): o "← Financeiro" levava quem não tem o
  Financeiro a uma tela que ela não abre. Prova:
  `tests/resumo-do-cargo-vistas-pessoais.test.ts`,
  `tests/comissoes-vista-pessoal-volta.test.ts`.
  **O cargo recém-criado abre no editor, e o que se clica grava nele** (D5 da
  27ª, princípio 3; no banco, o "Financeiro" do Instituto Helicônia levou os
  níveis pensados para o "Comercial", que ficou vazio): o id do cargo novo
  nasce na tela (`createRole` e `duplicarCargo` o aceitam, se for um uuid) e
  vai ao `?cargo=` ANTES do pedido — a tela que o servidor devolve já abre
  nele —, e o cargo que a action devolveu vale na lista sem esperar o servidor
  (`comOsCriados`, `lib/cargos/cargo-escolhido.ts`). Prova:
  `tests/cargos-editor-cargo-novo.test.ts`, o caso "D5 da 27ª" de
  `e2e/permissoes-f70.spec.ts`. **O endereço manda** (A10 da 31ª, princípio 7;
  decisão do Claude, 26/11 — no banco, em 25/11, o duplicado e renomeado
  "Comercial" teve os níveis gravados de novo no "Financeiro", o primeiro
  editável): o cargo que o `?cargo=` pede e a lista ainda não tem fica
  esperando, e a tela abre nele quando a lista o traz
  (`cargoPedidoPeloEndereco`) — menos com alteração por salvar (o "Descartar
  alterações?" decide) ou se a pessoa já escolheu outro. Prova:
  `tests/cargos-o-endereco-escolhe-o-cargo-novo.test.ts`, o caso "A10 da 31ª"
  de `e2e/permissoes-f70.spec.ts` (escrito, não rodado).
  **O endereço que volta sozinho não tira a tela do cargo novo** (D2 da 48ª,
  regressão das duas de cima; decisão do Claude, 29/11 — no banco, o
  "Comercial com agenda" do Estúdio Bergamota foi criado e, 58 s depois, a
  agenda, os clientes e o CRM em Gerenciar foram para o "Financeiro"): depois
  que a tela escreveu um cargo no `?cargo=`, ela só segue o que ELA escreveu
  (o roteador pode devolver o endereço de antes do pedido); e o cargo criado e
  o último escrito ficam lembrados enquanto a página está aberta, para a tela
  que remonta abrir neles (`lembrarCargoCriado`, `cargoLembrado`; o excluído
  sai, `esquecerCargoCriado`). Prova:
  `tests/cargos-o-cargo-novo-fica-escolhido.test.ts`, o caso "D2 da 48ª" de
  `e2e/permissoes-f70.spec.ts` (escrito, não rodado).
  **A 21ª simulação** (A16, A17, A24; `tests/cargos-atritos-da-21.test.ts`):
  o que falta escolher (as abas de Relatórios: "Falta escolher ao menos um
  relatório em Relatórios…", `textoDoQueFaltaNoCargo`; conta só as abas que
  valem — "O eixo das abas", abaixo) fica
  junto do "Salvar acessos" enquanto falta, não só depois do clique
  (`[data-falta-escolher]`; com o clique, vira alerta e a tela rola ao
  módulo); o cartão do cargo recém-salvo diz o que ele abre sem recarregar
  (`acessosDoSalvo`, `resumoDoCargo`, `lib/cargos/acessos-salvos.ts`), e
  voltar ao cargo mostra o salvo; e o resumo com Documentos diz, na dica,
  que vem de Clientes em “Ver” (`documentosNoResumo`).
  **A 29ª simulação** (A1, A2; `tests/cargos-e-equipe-o-que-o-resumo-diz.test.ts`;
  princípio 3): o Copilot fora do plano da rede não entra no resumo, como os
  outros módulos fora do plano (`[data-resumo-copilot]` lê o `foraDoPlano`);
  e o cargo com o Prontuário sem Clientes diz por onde ela chega à cliente —
  "Sem Clientes, ela acha a cliente pela busca (só pelo nome), e na ficha abre
  só a aba Prontuário." (`prontuarioSemClientesNoResumo`,
  `[data-resumo-prontuario-sem-clientes]`).
- **O resumo do cargo diz QUAIS abas dos Relatórios** (A9 da 35ª, decisão do
  Claude, 27/11; princípio 3): "Relatórios (só Oportunidades)", "Relatórios
  (sem Financeiro)"; com todas, só "Relatórios" (`rotuloDosRelatorios`,
  `lib/cargos/relatorios-no-resumo.ts`). Prova:
  `tests/cargos-resumo-diz-as-abas-dos-relatorios.test.ts`.
- **O eixo das abas de Relatórios: a Financeiro pede o Financeiro** (o
  Heitor, 2026-11-23: "financeiro é uma coisa, vendas é outra. financeiro ve
  entrada/saida/lucro, tudo. vendas é sobre performance de vendas."). A aba
  marcada vale pela marca, menos a Financeiro, que só vale com o módulo
  Financeiro pelo menos em Ver (`MODULO_DA_ABA`, `abaDeRelatorioVale`,
  `lib/permissions.ts`; lida por `podeVerRelatorio`). A aba Vendas é
  independente. Na tela de Cargos, sem o Financeiro em Ver a pílula
  "Financeiro" de "Relatórios liberados" fica desligada, com o cadeado e
  "· pede o Financeiro" à vista (`[data-aba-fechada]`); o que se grava, o
  "falta escolher" e a prévia contam só as abas que valem (`abasQueValem`).
  Cargo já gravado com só a aba Financeiro e sem o Financeiro: o
  `buildContext` conta só as abas que valem (`abasQueValem`, depois do corte
  do plano) e, sem nenhuma, põe `reports` em Sem acesso — o menu não mostra
  Relatórios. Prova: `tests/relatorios-financeiro-pede-o-financeiro.test.ts`
  ("(e) a aba que não vale não segura os Relatórios abertos").
- **Automações, Marketing e o Copilot têm só "Sem acesso" e "Ver"** (Q02 do
  catálogo de 24/11; o Heitor, 18/11: "Configuração da rede toda só pela conta
  admin", e 23/11, "nenhuma ação pede dois": "concordo"). Mexer em automação,
  campanha e template é só da Admin da rede, e o Copilot em Ver já pede
  gravações — cada uma pede só a permissão dela. O Gerenciar não dava nada
  além do Ver; o que está gravado assim vale como Ver (`nivelAceito`,
  `lib/permissions.ts`: a tela mostra, o salvar grava e o "cargo acima"
  compara "Ver"). Prova: `tests/cargos-automacoes-e-marketing-so-ver.test.ts`.
  **E o que se grava é o que a tela mostra** (D8 da 34ª, princípio 3): os
  modelos nascem num nível que o módulo oferece (o Gerente nascia com o
  Copilot em Gerenciar), e o Gerenciar gravado nesses módulos passou a Ver
  (migration `20261213500001`: 91 linhas do Copilot, 2 das Automações e 3 do
  Marketing, em 26/11). Prova: `tests/cargos-modelo-nos-niveis-do-modulo.test.ts`.
- **O Gerente modelo nasce com Configurações em Gerenciar** (D15 da 6ª
  simulação, 2026-11-04; princípio 1, o padrão sensato é o que a H7
  descreve): sem o módulo, quem tinha o Gerente numa unidade só não chegava à aba
  Unidade até a Admin da rede liberar. `private.cargos_modelo_semear` (migration `20261104002101`); as
  redes que já existiam não mudam sozinhas (princípio 6), só as `[e2e]`.
  Prova: `e2e/permissoes-gerente-modelo.spec.ts`.
- **Sem o "só os meus", a Recepcionista e o Profissional modelo nascem sem o Financeiro, e o Profissional sem a Agenda**
  (o Heitor, 2026-11-23, à pergunta do Claude: o Financeiro e a Agenda "só os meus" viram
  "Sem acesso"). O que a Recepcionista e o Profissional modelo viam do Financeiro eram as
  próprias comissões — hoje a vista pessoal (SM2), a quem atende ou tem comissão de venda;
  e a Agenda "só os meus" do Profissional é a Minha agenda. O Profissional nasce com o
  Atendimento e o Prontuário em Gerenciar de todos (cada passo, um módulo). Valeu também
  para os cargos que já existiam: o Financeiro e a Agenda "só os meus" foram a "Sem acesso",
  o resto ficou com o nível, e todo escopo virou "todos" (migration
  `20261129000001`). Era a A3 da 12ª (a Recepcionista nascia com o Financeiro em "Ver, só as
  próprias", `20261111006001`), que saiu com o SM1. Prova: `tests/cargos-sem-so-os-meus.test.ts`.
- Prova: `e2e/permissoes-config-de-quem-tem-uma-unidade.spec.ts` (a action direta de cada
  área recusada para quem não tem “A rede inteira”, com a Admin da rede como controle; a aba Unidade; as
  telas).

**Decididas no levantamento das regras** (o Heitor, 2026-11-11; as três
abaixo entraram na F70, 2026-11-12):
- **Ninguém dá um cargo com mais acesso que o próprio** (H7, opção b; o
  espírito da regra de 29/10, "somente admin promove a admin", aplicado aos
  módulos). Quem tem a Equipe em Gerenciar só dá (ao criar ou editar um
  membro) um cargo cujos módulos e níveis não passem dos do próprio
  cargo; o que passa aparece desabilitado na lista, "Financeiro (tem módulos
  que você não tem)", com a nota "Só quem tem esses módulos pode dar este
  cargo." A Admin da rede continua dando qualquer cargo. A action recusa
  também. Vale nas DUAS Equipes, a da rede e a da unidade (`/[slug]/team`
  ganhou a trava na varredura de 18/11, PLAT-02). "Acima" é, em algum módulo: um nível acima, ou uma aba de Relatórios que
  ela não vê (o "todos onde quem dá tem 'só os meus'" saiu com a SM1, 2026-11-23); manter o cargo
  que o membro já tem não é dar. Mora em `lib/equipe/cargo-acima.ts`
  (`cargosAcimaDoMeu`, `assertRoleInTenant`). Prova:
  `e2e/permissoes-f70.spec.ts` ("C62").
  **A matriz diz a regra de agora** (A26/A27 da 26ª; `tests/permissions.test.ts`,
  `e2e/permissoes-f70.spec.ts`): a linha da Equipe em
  Gerenciar diz que ela só dá um cargo que não passe do próprio; a de Cargos,
  que criar e mudar cargo é só da Admin da rede (os avisos de auto-elevação,
  `SENSITIVE_NOTE`, saíram — o módulo Cargos segue na matriz, e a quem não é a
  Admin da rede ele não abre gravação nenhuma). O resumo "O que essa pessoa vai
  ver" diz, quando a rede mostra mais que a unidade, que "Na rede" é de quem
  tem “A rede inteira” e que em Notificações, Templates e Automações ela só vê
  (`notaDoResumoDaRede`, `[data-resumo-da-rede]`).
  **"Duplicar" o cargo** (A15 da 15ª, 2026-11-17) passa pela mesma trava:
  "Cópia de X" (`nomeDaCopia`, `lib/cargos/duplicar.ts`; "(2)" se o nome já
  existe) com a matriz, as abas de Relatórios e as caixas do inbox do
  original, numa transação (`salvar_matriz_do_cargo`); só a Admin da rede
  (`recusaDaConfigDaRede`), o suporte não; quem não é a Admin da
  rede não duplica um cargo com módulo que ela não tem (`duplicarCargo`,
  `actions/roles.ts`). O cargo de sistema não se duplica. Prova:
  `tests/pendencias-area-3.test.ts`. No cartão do cargo, o "Excluir" pesa
  menos que o "Renomear" e o "Duplicar" — apagado e afastado (A14 da 45ª,
  decisão do Claude, 28/11, princípio 7; a confirmação "Excluir cargo" fica).
  Prova: `tests/cargos-excluir-com-peso-menor.test.ts`.
  **A chave do cargo nasce livre** (`tenant_roles.key`, única na rede; D1 da
  32ª e a mesma colisão no "Novo cargo", decisão do Claude, 26/11, princípio
  3): o cargo renomeado guarda a chave do nome de nascença, então a cópia
  (`copiaDoCargo`) e o cargo novo (`chaveDoCargoNovo`, `createRole`) escolhem
  uma chave livre (o sufixo _2, _3…). "Já existe um cargo com esse nome." só
  quando o RÓTULO já existe na rede (sem diferença de acento e maiúscula).
  Prova: `tests/cargos-duplicar-chave-livre.test.ts`,
  `tests/cargos-criar-chave-livre.test.ts`.
  **Salvar sem mudar as abas não as recria** (A26 da 34ª, princípio 3):
  `salvar_matriz_do_cargo` tira só a aba desmarcada e põe só a nova — cada
  "Salvar acessos" saía na Auditoria como "Mudou os acessos (N abas de
  relatório…)" (migration `20261213500003`). Prova:
  `tests/cargos-salvar-sem-mudar-as-abas.test.ts`. **Com o "Novo" aberto, o
  selecionado é o novo** (A13 da 34ª): nenhum cartão da lista fica realçado
  enquanto se dá o nome. Prova: `tests/cargos-novo-e-o-salvo-da-equipe.test.ts`.
- **O "Não definido" se dá pela Equipe, e não abre nada** (item 20 dos itens
  de escopo, o Heitor, 18/11: "pode criar, e quem tem cargo não definido não
  tem permissão de nada"). O cargo de sistema `NAO_DEFINIDO` aparece por
  último no seletor de cargo das duas Equipes, ao criar e ao editar
  (`cargosQueSeDaoPelaEquipe`, `lib/cargos/sem-acesso.ts`); está abaixo de
  todos, então quem tem a Equipe em Gerenciar o dá (não passa pela trava do
  "acima"). Valem as regras de sempre: o Admin da rede só outra Admin dá e
  altera, e a última Admin ativa não é rebaixada. O contexto zera tudo para
  quem o tem (`buildContext`: `NO_PERMISSIONS`, venha a matriz que vier;
  `ctx.semCargo`), o inbox não abre caixa nenhuma (`caixasDoAlcance`), e o
  painel diz "Você está sem cargo e ainda não tem acesso a nenhum módulo.
  Quem tem a Equipe em Gerenciar define o seu cargo." Mantido o cargo, só o
  da Admin da rede deixa as unidades como estão. **Quem atende segue
  atendendo** (decisão do Claude, 26ª, pelo princípio 3 e o §11 — o "Atende"
  não é permissão): ela continua na agenda para receber horários (e na
  comissão, e no aviso de quem é envolvida direta), sem abrir a agenda nem os
  atendimentos, e a Equipe diz isso junto do aviso abaixo.
- **O cargo que não abre módulo nenhum se avisa, não se recusa** (item 21,
  o Heitor, 18/11: "ok"; princípio 2). "Nenhum" é o que o CONTEXTO deixa
  (princípio 3): o "Não definido", ou o cargo da rede em que, com o plano,
  nada sobra — Relatórios sem aba (ou só com abas fora do plano) vale nada, a
  Auditoria é só da Admin da rede, e o Copilot sem plano não vale
  (`cargoSemAcesso`; no servidor, `cargosSemAcesso`,
  `lib/equipe/cargos-sem-acesso.ts`). A linha da Equipe e a janela de criar e
  de editar dizem "Sem acesso a nenhum módulo: ela entra e não vê nada."
  (`[data-sem-acesso]`, `[data-cargo-sem-acesso]`; a opção do seletor leva
  "(sem acesso)"), e salvar confirma com o mesmo aviso. A tela de Cargos diz
  uma vez, em cima da matriz, "Sem acesso a nenhum módulo: quem tem este
  cargo entra e não vê nada."; o cartão do cargo fica com o resumo de sempre
  (R41, o Heitor, 27/11: "Só em cima da matriz (a proposta)"; A13 da 40ª).
  Prova: `tests/permissions.test.ts`, `tests/cargo-sem-acesso-so-na-matriz.test.ts`,
  `e2e/equipe-cargo-nao-definido.spec.ts`.
- **Desativar uma unidade mostra o que fica e oferece resolver, sem impedir**
  (H6, opção a; a mesma regra da H6 de 01/11 para o membro, e os princípios 2
  e 3). "A unidade Jardins tem 2 pessoas da equipe só nela e 14 agendamentos
  marcados. [Mudar a equipe de unidade] [Ver os agendamentos] [Desativar
  mesmo assim]" — nas duas portas (a lista e o detalhe da unidade), com
  confirmação. A janela é `DesativarUnidade`
  (`components/admin/desativar-unidade.tsx`, com `lib/unidades/desativar.ts`):
  "Mudar a equipe de unidade" é `moverEquipeDaUnidade` — leva quem é fixo nela
  para outra unidade ATIVA (a abrangência e os claims; nunca "para a rede", que
  daria mais acesso). **"Só desta unidade" é quem tem só ela** (o Heitor,
  28/11, à R51: "Só quem tem só ela vai junto; quem tem outra fica, e a
  próxima vira a principal (a proposta)"): a janela conta e o botão leva só
  quem não tem outra unidade ATIVA (`soDestaUnidade`, `lib/unidades/o-que-fica.ts`;
  a outra só desativada não conta, e a que fecha como uma das outras também
  entra — decisão do Claude, 28/11: sem ela, a pessoa fica sem onde entrar,
  UN-15). Quem vai perde a que fecha e fica com as outras desativadas que
  tinha. Quem tem outra ativa fica onde está; se a que fecha era a principal,
  ao DESATIVAR a próxima vira a principal — a primeira ativa das outras, na
  ordem gravada, a mesma do login — e a desativada continua entre as dela
  (`principalAoDesativar`; os claims se reemitem e o cache do membro expira na
  hora; as unidades dela são as mesmas, então o "Atende" não muda; decisão do
  Claude, 28/11: ao desativar, porque "Desativar mesmo assim" não passa pelo
  botão). Pede só a Equipe em Gerenciar ("nenhuma ação pede dois",
  23/11; UN-11 do catálogo de 24/11), e quem atendia na unidade que sai passa
  a atender na de destino — o "Atende" só vale nas unidades da pessoa (o
  Heitor, 23/11: "uma pessoa só pode atender nas unidades que faz parte"), e o
  resto da lista dela não muda (`atendeAoMudarDeUnidade`,
  `lib/equipe/atende.ts`; decisão do Claude, catálogo de 24/11, princípio 3:
  ficar "atendendo" numa unidade fora da abrangência é o que a tela não diz); "Ver os
  agendamentos" abre a agenda dela, onde se remarca ou cancela. Prova:
  `e2e/permissoes-f70.spec.ts` ("C67"), `e2e/unidade-desativada-f72.spec.ts`
  ("quem tem outra fica onde está"), `tests/equipe-unidades-atende-e-comissao.test.ts`.
  - **A janela diz TUDO o que fica** (D2 e A32 da 14ª, F72): a equipe fixa,
    os agendamentos futuros, o estoque com saldo (valor e itens), o a receber
    (o crediário e o a receber), as comandas abertas ("1 comanda aberta no
    PDV (R$ 150,00)", com "Receber no PDV" no PDV dela, que recebe mesmo
    desativada; o Heitor, 25/11: "ok" — era "atendimento concluído sem
    pagamento", com o caminho do a receber, que não a recebe), o a receber da
    OPERADORA (os cartões a cair, o "em aberto" do Financeiro,
    `getAReceberDaOperadora`; decisão do Claude, 25/11, A15 da 30ª: a regra
    fala do a receber sem distinguir) e a comissão a
    pagar — cada número da MESMA conta da tela que o mostra
    (`oQueFicaNaUnidade`). E leva a resolver cada um na tela que já existe
    (`caminhosDoQueFica`, `components/admin/o-que-ficou.tsx`): "Ver os
    agendamentos" (a agenda dela, no dia do primeiro), "Transferir o estoque"
    (o estoque dela; a transferência abre com ela de origem), "Ver o a
    receber" (`?aberto=todos` dela), "Receber no PDV" (o PDV dela, as
    comandas abertas), "Fechar as comissões" (as dela). Sem
    repasse em lote novo. Depois do clique, o cartão e o detalhe da
    desativada continuam dizendo o que ficou, com os mesmos caminhos
    (`[data-o-que-ficou]`).
- **A unidade desativada continua CONTADA e ALCANÇÁVEL enquanto tiver o que
  ficou** (decisão do Claude pelo princípio 3, F72 — D1, D2 e A32 da 14ª; C45
  em `indicadores.md`. A H6 do Heitor fala só da janela — "mostra o que fica e
  oferece resolver, sem impedir" —, não da contagem nem das recusas abaixo). A regra é uma, em `lib/unidades/da-tela.ts`:
  - **para LER** — `unidadesParaLer(tenantId, { periodo?, colunas? })`: as
    ativas e as desativadas com o que ficou (`temOQueFicou`: agenda futura,
    estoque com saldo, a receber, comissão a pagar) ou com movimento no
    período da tela (`periodoDaTela`). É o que usam o dashboard, os
    Relatórios (e o CSV de vendas), a agenda, o estoque, o Financeiro, as
    Comissões, o Fechamento e os Documentos da rede: o total a conta, o
    `?unidade=` a alcança, e ela leva o selo "Unidade desativada"
    (`nomeNaTela`, `SeloUnidadeDesativada`). "Uma unidade só" (D-19) é uma
    nos NÚMEROS: com dado da desativada, o cabeçalho diz "Rede". O "Por
    unidade" do Financeiro da rede lista as mesmas (a desativada com a agenda
    futura entra, com zero; era só a com dinheiro no período — o arremate da
    33ª, decisão do Claude, 26/11; `tests/financeiro-por-unidade-conta-a-desativada.test.ts`).
  - **para CRIAR** — `unidadesParaCriar` / `quantasUnidadesAtivas`: só as
    ativas. É o seletor de agendar, de dar entrada e transferir PARA, de
    vender, de lançar, de cadastrar, de campanha, de equipe e o trocador de
    unidade do portal. O servidor confere também: `conferirPecasDoAgendamento`
    recusa agendamento novo ou horário novo na desativada, e o estoque recusa
    entrada, estoque inicial e transferência PARA ela
    (`unidadeDesativada`, `lib/estoque/movimentos.ts`) — tirar DELA
    (transferir, ajustar, perda) continua, é resolver. Na comanda aberta do
    PDV dela, acrescentar produto é vender: a tela esconde o "Acrescentar
    produto" e o "+", e `acrescentarProdutoNaComanda` recusa com a frase das
    outras vendas (`recusaDaVendaNaUnidade`); tirar, diminuir e receber
    continuam (D8 da 44ª, decisão do Claude, 28/11, pela UN-14 e a UN-10).
  - Em Configurações → Unidades, o cartão e o detalhe da desativada levam o
    mesmo selo "Unidade desativada" (`SeloUnidadeDesativada`; era "Inativa"),
    e a contagem diz "Desativadas" (A4 da 44ª, princípio 7: o nome certo).
  - **No app da cliente**, o cartão do agendamento numa unidade desativada
    diz que ela foi desativada (`AvisoUnidadeDesativada`), e remarcar leva às
    ativas ("Em qual unidade?"; o servidor não remarca mantendo a fechada).
  - **O endereço da desativada não é 404** (decisão do Claude, 25/11; D5 da
    30ª; princípio 7 e "redirecionar por abrangência leva o motivo", CLAUDE.md
    §6): quem tem outras unidades vai à principal ATIVA com o aviso "A unidade
    X foi desativada" (`?desativada=<slug>`: o nome sai das unidades da rede,
    nunca da URL); quem tem "A rede inteira", ao portal da rede, com o aviso;
    quem só tinha desativadas, à tela "A unidade X foi desativada. Fale com
    quem administra a rede.", com "Sair" (`/auth/unidade-desativada`). O
    login entra na primeira ATIVA das dela. Endereço que não existe segue
    404. Regra em `lib/unidades/desativada-no-endereco.ts`.
  - Nenhuma tela filtra `is_active` das unidades por conta própria:
    `tests/unidades-da-tela.test.ts` trava. Prova:
    `e2e/unidade-desativada-f72.spec.ts`.
- **Só a Admin da rede autoriza o suporte** (desde 2026-11-18; acima, "Entrar
  como"). A D19 (F70: a conta de uma Admin só outra Admin autoriza; "somente
  admin pode alterar admin") ficou contida nela. Quem não é a Admin não vê a
  aba Suporte para editar (é configuração da rede toda), e a action recusa
  ("Autorizar o suporte a entrar numa conta é só da Admin da rede."). Prova:
  `tests/suporte-regras.test.ts`, `e2e/permissoes-f70.spec.ts` ("C59").

**A pessoa de VÁRIAS unidades (EQ1a, EQ1b, EQ1c e PO1 — Bloco Equipe e
Portais, 2026-11-14; o Heitor, 2026-11-13: "permitir linkar a pessoa em mais
de uma unidade"):**
- O cadastro da Equipe tem **"Acesso às unidades"** (era "Unidades": o nome diz
  que é acesso, ao lado do "Atende clientes" — o Heitor, 17/12, fora da lista,
  AG-61): "A rede inteira" (todas, inclusive
  as que vierem) ou as unidades marcadas, uma ou mais
  (`components/shared/unidades-do-membro.tsx`). No banco, `users.branch_id`
  nulo = a rede inteira; preenchido = a principal, e `users.outras_unidades`
  as outras (gatilho `trg_a_unidades_do_membro`: sem repetição, sem a
  principal, só unidades da rede, vazia para a rede inteira). Sem tabela de
  junção (PGRST201) e sem backfill: o membro de antes segue igual.
  **A unidade desativada que a pessoa TEM aparece no campo, marcada e com o
  selo "Unidade desativada"** (A5 da 44ª, decisão do Claude, 28/11, pelo
  princípio 3: quem edita vê onde ela está; `desativadasDoMembro`). Desmarcada,
  ela sai; marcada, fica — salvar com só ela marcada não é recusado (quem tira
  a pessoa da desativada é "Mudar a equipe de unidade", UN-11; quem tem outra
  ativa fica com ela, e a outra vira a principal — R51, 28/11). A principal é
  sempre uma ativa quando há uma marcada. A desativada que ela não tem não se
  oferece (UN-14), e o servidor não a aceita (`unidadesQueGrava`,
  `desativadasNaTela`: só as de antes).
- **Ela vê e opera só as DELA**: `ctx.unidades` (null = a rede inteira) e
  `alcancaUnidade`; `ctx.branchId` é a unidade em que ela ESTÁ (a do endereço,
  se é dela; senão a principal). A RLS a acompanha:
  `private.can_access_branch` e as políticas de leitura de `branches` e
  `users` aceitam as outras (`private.minhas_outras_unidades()`).
- **"Da rede" é só "A rede inteira"** (EQ1b): duas unidades marcadas não
  abrem o `/admin`, não gravam a configuração da rede toda (H7) e não veem a
  lista de quem abriu o prontuário.
- **Quem dá as unidades**: "A rede inteira" só quem a tem; quem tem unidades
  marca só as DELA, e a unidade que o membro já tinha fora do alcance dela fica
  como estava (`unidadesQueGrava`, `lib/unidades/do-membro.ts`). Editar exige
  alcançar ALGUMA unidade do membro; trocar o cargo, desativar e reativar, TODAS
  (o login e o cargo são um só). Na Equipe da unidade, a pessoa com outra
  unidade fora do alcance aparece sem o Desativar/Reativar e com o cargo
  travado (a dica diz por quê), e a action diz o motivo — "Essa pessoa também
  está numa unidade fora do seu alcance: …" (era "Membro não encontrado.";
  `alcancaTodasAsDoMembro`, `lib/unidades/do-membro.ts`; PLAT-03 da varredura
  de 18/11). A Admin da rede é sempre da rede.
  Quem tem "A rede inteira" está em todas as unidades: na Equipe da unidade,
  quem tem a Equipe em Gerenciar (e unidades) o EDITA — o "Atende", o horário,
  o registro —, com o cargo travado e sem o campo "Unidades"; trocar o cargo,
  a abrangência, desativar e reativar seguem de quem tem "A rede inteira"
  (`alcancaOMembro`/`mantemAAbrangencia`, `lib/equipe/alcance-do-membro.ts`).
  A Admin da rede segue sem o lápis (EQ-10). Decisão do Claude, 27/11 (D14 da
  40ª: a linha de quem tem a rede inteira ficava sem ação nenhuma).
- **A Equipe abre para quem tem o Financeiro em Gerenciar** (com as comissões
  no plano), mesmo sem a Equipe: é onde mora o chip da comissão de cada
  pessoa (CM-04). Sem a Equipe, a tela não mostra o lápis, o cadastro nem o
  desativar (`abreAEquipe`, `lib/equipe/quem-abre-a-equipe.ts`; a entrada
  "Equipe" do menu, `lib/menu.ts`). Decisão do Claude, 27/11 (D5 da 40ª).
- **A Admin da rede, no cadastro e na edição, tem o campo "Unidades" com "A
  rede inteira", travado** (EQ-11; A8 da 40ª, decisão do Claude, 27/11: o
  campo sumia). Na edição de si mesma, a única Admin ativa lê que ninguém muda
  o cargo dela (A11 da 40ª; EQ-13).
- **O portal (PO1)**: a pessoa de várias unidades entra no portal da unidade —
  a ÚLTIMA usada (o cookie `bellaris-unidade`, que o seletor grava; o servidor
  confere que ainda é dela e está ativa, `lib/unidades/de-entrada.ts`), senão a
  principal. No topo, "Unidade: X ▾" (`components/shared/seletor-de-unidade.tsx`)
  com só as dela; trocar leva à MESMA tela na outra (`rotaNaOutraUnidade`,
  `lib/rotas.ts`; o registro de uma unidade volta à lista). O layout de
  `[slug]` aceita qualquer unidade dela; a que não é dela leva à dela com o
  aviso. Quem tem a rede inteira segue no portal da rede.
- Prova: `e2e/equipe-varias-unidades.spec.ts`, `tests/unidades-do-membro.test.ts`.
- **A tela diz a principal** (A20 da 17ª): com mais de uma unidade marcada,
  "Principal: X — o login abre na última unidade que ela usou; sem uma, nesta."
  (o login entra na última usada, PO1 — EQ-06 do catálogo de 24/11; `principalDasMarcadas`, a mesma escolha
  de `unidadesQueGrava`: a de antes, se segue marcada). Prova: `tests/atritos-da-17-cadastros.test.ts`.
  A linha da Equipe também: "Derby (principal) e Casa Forte"
  (`unidadesDaLinhaDaEquipe`, A28 da 18ª); com uma só, só o nome. A Equipe da
  unidade, pela mesma conta, debaixo do e-mail (`[data-unidades-do-membro]`), só
  para quem tem mais de uma (D2 da 46ª; com uma só, o endereço já diz a unidade —
  decisão do Claude, 29/11; prova: `tests/equipe-da-unidade-diz-a-principal.test.ts`,
  o caso "EQ-06" de `e2e/equipe-varias-unidades.spec.ts`, escrito, não rodado). Na tabela,
  a coluna Unidade guarda 200 px e vai até duas linhas, com a lista inteira no
  `title` (A26 da 21ª: quebrava em seis), e o membro inativo tem o botão
  "Reativar" com o texto à vista (era só o ícone). Prova: `tests/telas-atritos-da-21.test.ts`.
  **E a 22ª** (`tests/cargos-equipe-atritos-da-22.test.ts`): as ações da linha
  quebram em vez de cortar a 1440 px (A5); o Reativar confirma o que volta e o
  que não volta — "X voltou: entra no sistema e atende como antes. O que foi
  repassado ao desativar continua com quem recebeu." (A6, `textoDoReativado`);
  a "Comissão padrão (%)" do Novo membro fica à vista, desligada até o
  "Atende clientes" (A4). Na matriz de Cargos, o PDV é só o PDV: o
  "Aberto pelo Financeiro em Gerenciar" (A1, PDV1) saiu com o PV-04 (receber é
  só do PDV — o Heitor, 23/11, "nenhuma ação pede dois … PDV: receber":
  "concordo"); o resumo tem a dica "De onde vem Tratamentos"
  (A2, `tratamentosNoResumo`); e o aviso do que falta escolher, junto do
  Salvar, tem o "Ir até lá", que rola até a primeira linha pendente (A3).
  **E a 23ª** (`tests/atritos-da-23-cargos-atendimento-app.test.ts`): o
  seletor do PDV travado em "Gerenciar" pelo Financeiro (A1) saiu com o PV-04
  — o seletor do PDV é só o do PDV; o menu e o resumo mostram Tratamentos a
  quem tem a Agenda (desde 2026-11-18, o Atendimento) — a régua da página —, não mais a quem tem o Prontuário ou
  recebe (D1; "quem recebe cobra o plano ali" caiu com o PDV4/PT1c/PDV7), e a
  dica diz "Tratamentos vem da Agenda em “Ver”"; o "Conclui só os próprios
  atendimentos…" do resumo (A2) saiu com a SM1 (2026-11-23); e o
  Desativar com o "Repassar todos … para" quem não pegou todos diz "Desativar
  e repassar 1 de 5" (A3, `rotuloDoDesativar`).
  **E a 24ª** (`tests/atritos-da-24-cargos-atendimento-app.test.ts`): o
  resumo diz quem conclui (A1/A51, `conclusaoNoResumo`) — desde 18/11 é o
  Atendimento em Gerenciar, e as frases da 24ª ("Não conclui atendimentos:
  concluir pede o Prontuário em Gerenciar.", "Concluir também pede o
  Prontuário em Gerenciar", A2) saíram: valem as do módulo Atendimento, logo
  abaixo; o seletor travado mostra só o nível que vale, com o cadeado (A3); "Dê o nome
  na lista de cargos e clique em Criar" (A4 — o cartão do "Novo", com o "Cargo
  novo: começa sem acesso nenhum.", saiu na A2 da 36ª: explicava a tela — o
  Heitor, 26/11: "isso não é ser intuitivo, é ser explicativo" —; o "Novo" abre
  o campo do nome com o "Criar" ali mesmo, e o painel ao lado fica vazio até o
  cargo nascer); o resumo diz de onde vêm a venda
  e o Fechamento do dia: a venda, só do PDV (PV-04, 24/11); o Fechamento, do
  PDV ou do Financeiro em Ver (A5, `quemVendeNoResumo`).
  **O módulo Atendimento** (o Heitor, 2026-11-18: "Agenda é agenda e
  atendimento é atendimento. Só inicia e conclui atendimento quem tem
  gerenciar no atendimento."): o 20º módulo, no grupo Atendimento logo depois
  da Agenda (`MODULE_GROUPS`), com Ver e Gerenciar (o escopo "só os meus" ×
  "todos" saiu com a SM1, 2026-11-23). Cada passo, um módulo (UM1–UM5,
  2026-11-23): o Atendimento em Ver abre a tela do atendimento e os planos;
  em Gerenciar, iniciar, concluir, a desistência no meio e montar o plano (na
  avaliação aberta, na concluída ou pelo "Novo plano", com a unidade do plano
  ao alcance — `montaPlano`) são dele; Tratamentos vem dele ("Tratamentos vem
  do Atendimento em “Ver”…", `tratamentosNoResumo`); o clínico (ficha de
  saúde, evolução, fotos) é do Prontuário em Gerenciar, sem precisar atender;
  os injetáveis (planejar, registrar a aplicação) são do Atendimento em
  Gerenciar com o Prontuário em Ver (o Heitor, 2026-11-23: "o mapa de
  injetaveis é pra quem realiza atendimento"), e vê-los, do Prontuário em Ver; o "Atende" não dá permissão nenhuma. O resumo do cargo
  diz "Vê os atendimentos, sem iniciar nem concluir: iniciar e concluir pedem
  o Atendimento em Gerenciar." e, sem o Prontuário em Gerenciar,
  "Inicia e conclui os atendimentos. A evolução, as fotos e a ficha de saúde
  pedem o Prontuário em Gerenciar." (`conclusaoNoResumo`). Saíram o "Não
  conclui atendimentos: concluir pede o Prontuário em Gerenciar." (A1 da 24ª)
  e o "Concluir também pede o Prontuário" da Agenda em Ver (A2 da 24ª): a
  Agenda voltou a ser só agenda. Os cargos que existiam e os modelos ganharam
  o módulo pela migration `20261123900001` (regra em `atendimento.md` §9.1,
  "Quem faz o quê na agenda e no atendimento").
- **A hora do repasse é a da unidade do agendamento** (D1 da 56ª; FU-02,
  FU-04, princípio 3): na janela do Desativar e no repasse do "Atende"
  desmarcado, cada linha sai no relógio da unidade dela e, fora de Brasília, diz
  qual ("qua., 02/12, 10:00 (horário de Rio Branco)", `quandoDoRepasse`,
  `lib/equipe/textos-do-cadastro.ts`; o fuso vem em `AgendamentoParaRepassar`).
  Antes ia no fuso da tela: no portal da rede, os 10:00 de Rio Branco saíam
  12:00. Prova: `tests/equipe-e-agenda-dizem-o-relogio-da-unidade.test.ts`,
  `e2e/fuso-da-unidade-sobras.spec.ts` ("D1 (56ª)…").
- **O Desativar marca a unidade no "Atende" ali mesmo** (18ª A29, 2026-11-17):
  quando ninguém mais atende o agendamento na unidade dele, mas alguém da
  equipe atende em outra, a linha oferece "Marcar <unidade> no Atende de X"
  (`[data-marcar-no-atende]`, a quem tem a Equipe em Gerenciar) — antes só
  abria a Equipe em outra aba. Ela passa pelo núcleo da Equipe
  (`marcarUnidadeNoAtende` → `updateTeamMember`, sem repetir as regras: a
  Admin da rede, o cargo acima, a abrangência); depois, a lista se atualiza
  e a pessoa aparece no repasse. Prova: `tests/pendencias-area-1.test.ts`.
  A Admin da rede só entra nessa lista ("Atende em outra unidade", com o botão)
  para quem pode alterá-la — outra Admin, ou ela mesma (EQ-10; D1 da 46ª: o
  botão aparecia a quem tem a Equipe em Gerenciar, e a action recusava). A regra é
  a de `recusaDeMexerNaAdmin`, sobre a lista já lida (`mexeNoAtendeDe`,
  `lib/equipe/admin-da-rede.ts`; decisão do Claude, 29/11, de tirá-la da lista em
  vez de mostrá-la sem o botão: a lista é a de quem a pessoa pode incluir). Prova:
  `tests/equipe-marcar-no-atende-da-admin.test.ts`, o caso "não sugere marcar a
  Admin" de `e2e/equipe-atende-por-unidade.spec.ts` (escrito, não rodado).
- **Sem ninguém livre, a linha do repasse diz quem atende ali e não está
  livre, e por quê** (A9 da 43ª; decisão do Claude, 28/11, princípio 7): "Ninguém
  livre que atenda nesta unidade: Glória tem atendimento nesse horário." — a
  ocupada (em qualquer unidade), a bloqueada e a fora do horário (`quemNaoEstaLivre`,
  `lib/equipe/textos-do-cadastro.ts`; `[data-quem-nao-esta-livre]`). A lista de
  quem recebe segue só com quem está livre (o Heitor, 26/11, R14: "Horarios,
  salas e pessoas não disponíveis não devem aparecer nas listas"). Prova:
  `tests/repasse-diz-quem-nao-esta-livre.test.ts`, o caso "sem ninguém livre" de
  `e2e/equipe-desativar-repassa.spec.ts` (escrito, não rodado).
- **Os textos da Equipe dizem o que vale para ESTA pessoa** (A17, A18, A21 da
  17ª; princípio 3): salvar o cargo confirma ("Cargo “X” salvo."), e "O que
  essa pessoa vai ver" diz o Copilot pelo nível (`copilotNoResumo`); o aviso
  ao cadastrar quem atende com um cargo que não via as próprias comissões
  (`SEM_MINHAS_COMISSOES_NO_CADASTRO`) saiu com a vista pessoal (SM2,
  2026-11-23: quem atende vê as Minhas comissões sem o Financeiro); desativar
  quem não atende não diz "e sai da agenda". **E o desativar diz a comissão** (A11
  da 29ª, princípio 3): "A comissão em aberto continua no nome de X, a pagar:
  aparece em Financeiro → Comissões. A que aguarda o pagamento integral sai
  quando a cliente quitar e entra no fechamento seguinte."
  (`[data-comissao-em-aberto]`; a 2ª frase é da CF-20 de Comissões, 15/12) — a
  comissão não se repassa (o repasse dela é a sugestão 46).
  Na aba Unidades, a unidade sem cidade diz "Sem cidade: complete o endereço."
  (A19). Prova: `tests/atritos-da-17-cadastros.test.ts`. **A 34ª** (A15, A11;
  `tests/cargos-novo-e-o-salvo-da-equipe.test.ts`,
  `tests/equipe-chip-da-venda-cabe.test.ts`): o seletor de cargo travado da
  própria Admin da rede diz à vista "Você não muda o próprio cargo de Admin da
  rede: outra Admin da rede muda." (`[data-cargo-fixo]`; estava só na dica), e
  salvar a edição do membro confirma "Salvo." (a janela fechava sem retorno); o
  chip da comissão de venda leva o texto inteiro em duas linhas (300 px).
- **A 20ª simulação** (`tests/atritos-da-20-configuracoes.test.ts`): o cargo
  escolhido fica no endereço (`?cargo=`), e o recém-criado continua escolhido
  ao recarregar (`cargoEscolhido`, A18); o resumo da comissão aparece uma vez,
  só com a janela aberta, e a quem não atende diz "Comissão: nenhuma." ou só
  a de venda (A22); o selo "Atende em …" sai da linha de quem está
  desativado (`seloDoAtende`, A24); a unidade com cidade e sem UF avisa
  "Falta a UF: os documentos da unidade saem sem ela." no cadastro, na
  edição e no `/setup` — avisa, não recusa (`avisoDaUfQueFalta`, A21;
  princípio 2).

**O "Atende" é por unidade — e não é abrangência (§11 do CLAUDE.md; decisão 2
do Heitor sobre a 8ª simulação, 2026-11-06: "Inves de atende também em, o
atende vira um checklist com todas as unidades, as que estiverem marcadas ficam
disponiveis"):**
- `provides_services` passou a querer dizer "atende em ALGUMA unidade"; ONDE
  atende é `users.atende_em` (o checklist do "Atende" na Equipe), e o gatilho
  `private.atende_em_sincronizar` mantém os dois juntos. Continua não sendo
  permissão (UM5, 2026-11-23): diz onde a pessoa aparece como profissional
  (agenda, agendar, repasse, comissão, relatórios da unidade) e abre as vistas
  pessoais (SM2) — §9.1 de `atendimento.md`.
- **Uma caixa (EQ1c)**: "Atende clientes" marcada vale em todas as unidades
  DELA (a rede inteira: as ativas na hora de salvar, e as que vierem). A
  intenção fica gravada em `users.atende_em_todas` (a caixa e o "Atender em
  todas as unidades dela" ligam; o "Escolher em quais unidades atende" e a
  caixa desmarcada desligam). A unidade aberta depois entra no "Atende" de
  quem tem "A rede inteira" e está em "todas" (EQ1, Q10 e AG-62, o Heitor,
  2026-11-14, "Concord." à "A rede inteira (todas, inclusive as que
  vierem)"; era "nasce sem ninguém marcado, princípio 6" — saiu na auditoria
  das regras, 2026-11-18). A REATIVADA volta ao "Atende" de quem está em
  "todas" e a tem entre as dela, e de quem já a tinha marcada (desativar não
  tira a marca); quem escolheu à mão sem ela não a ganha (UN-16, AG-72). O
  gatilho `trg_atende_na_unidade_nova` lê a coluna, nunca as unidades ativas
  na hora (D1 da 64ª; a coluna e a separação dos dois casos são decisão do
  Claude, 02/12, migration `20270113100001`). Com mais de uma unidade ativa,
  "Escolher em quais unidades atende" abre a lista, só com as unidades DELA:
  quem está em "todas" abre a ficha na caixa, e quem escolheu à mão abre na
  lista (o modo à vista; só as unidades ativas contam). Com "todas", o servidor
  monta a lista (2ª revisão da 64ª, decisão do Claude, 02/12).
- **O "Atende" só vale nas unidades da pessoa** (o Heitor, 2026-11-23: "não
  faz o menor sentido a ana ter marcado atende na sul e se a sul nao esta entre
  as unidades dela. uma pessoa só pode atender nas unidades que faz parte, isso
  é obvio"). A ABRANGÊNCIA (`users.branch_id`/`outras_unidades`) não muda com
  o "Atende" — é o "Atende" que cabe nela: "A rede inteira" = qualquer unidade
  da rede; senão, só as dela. A Equipe só oferece essas, e
  `createTeamMember`/`updateTeamMember` recusam o resto ("O “Atende” só vale
  nas unidades da pessoa.", `atendeForaDasUnidades`), inclusive a troca de
  abrangência que deixaria o "Atende" de fora. Para a Talita (da Água Verde)
  cobrir o Batel, o Batel entra nas unidades dela (EQ1a) — e aí ela o alcança
  inteiro, como qualquer unidade dela. Saiu o alcance só dos agendamentos DELA
  numa unidade fora da abrangência (AG-30, de 06/11 a 23/11):
  `alcancaOAgendamento` (`lib/auth.ts`) é a abrangência, e só.
- Marca e desmarca quem gere a equipe; quem não tem a rede inteira, só as
  unidades DELA (H7) — as outras aparecem travadas e o servidor as mantém
  (`atendeQueGrava`, `lib/equipe/atende.ts`).
- Prova: `e2e/equipe-atende-por-unidade.spec.ts`.

**A sessão aberta quando a unidade ou o cargo mudam (D9 da 9ª simulação,
2026-11-07):** o app lê a unidade e o cargo do BANCO (`buildContext`), mas a
RLS lê o TOKEN, e `set_user_claims` não renova o token que já está aberto. A
Priscila, mudada da Moinhos para a Menino Deus com a sessão aberta, via 500 em
toda tela até relogar: o layout de `[slug]` lia a unidade nova pela sessão, a
RLS (claim velha) a escondia, e o `.single()` lançava.
- O layout lê a unidade do membro pelo servidor (com a rede), como o `/admin`.
- Com o token diferente do banco (`claimsVelhas`, `lib/sessao/claims-velhas.ts`:
  a unidade, ou o cargo quando o token o tem), a PÁGINA (GET, fora de `/api` e
  `/auth`) passa por `/auth/renovar` (`getTenantContext`, só fora da sessão de
  suporte): grava as claims do banco do membro DESTA sessão (`set_user_claims`)
  e renova o token (`refreshSession`), e volta ao mesmo caminho (só interno).
  O pedido RSC/prefetch responde 200 sem RSC (o Next refaz como navegação
  inteira). Um cookie de 60 s (`bellaris-renovou`) evita o laço se a renovação
  não pegar. A action segue pelo banco, como antes.
- Prova: `e2e/equipe-unidade-da-9.spec.ts` ("D9"), `tests/claims-velhas.test.ts`.
- **A próxima navegação desenha o menu novo** (LO-06; A7 da 43ª, decisão do
  Claude, 28/11: a navegação do Next mantém o layout, e com a MATRIZ do cargo
  mudada — o cargo é o mesmo, o token não fica velho — o menu seguia o de antes
  até recarregar). O layout dos dois portais dá ao `MenuEmDia`
  (`components/shared/menu-em-dia.tsx`) a assinatura do que o menu mostra
  (`assinaturaDoMenu`, `lib/sessao/assinatura-do-menu.ts`: os níveis, as abas de
  Relatórios, o plano, o "Atende", a comissão de venda, "A rede inteira", as
  unidades, a Admin da rede, o cargo — nunca a unidade do endereço); a cada
  navegação ele pergunta a de agora (`GET /api/menu`, pela sessão) e, se mudou,
  redesenha (`router.refresh()`). A tela aberta não se redesenha sozinha. Prova:
  `tests/menu-novo-na-proxima-navegacao.test.ts`, o caso "LO-06" de
  `e2e/permissoes-f70.spec.ts` e o de `e2e/api-sem-credencial.spec.ts` (escritos,
  não rodados).
- **O item do menu da tela aberta relê a tela** (A2 da 46ª; decisão do Claude,
  29/11, princípio 3): o clique no item da própria tela faz `router.refresh()`
  (a troca feita em outra aba aparece, o que está na URL fica, a página não
  recarrega); numa tela de dentro do item (o detalhe), leva ao item. Era
  engolido (`NavItem`, `components/shared/nav-item.tsx`). Prova:
  `tests/menu-item-da-tela-aberta-recarrega.test.ts`, o caso "A2 da 46ª" de
  `e2e/menu-lateral.spec.ts` (escrito, não rodado).

### Auditoria (CF3a–CF3c, docs/revisao.md — 2026-11-16)

"Queria um lugar para auditoria [...] onde o admin pudesse ver tudo o que
aconteceu" (o Heitor, 2026-11-13). A tela (menu → Gestão, ao lado de
Relatórios; `/admin/auditoria` e `/[slug]/auditoria`, corpo em
`app/_shared/auditoria.tsx`) é só de leitura: quando, quem, o quê em
português, o link e a unidade; filtros de período (`resolvePeriod`, até o
`fullTo`), pessoa, ação, unidade e cliente; CSV em `/api/auditoria/csv`.

- **O registro é `public.auditoria`** (migration `20261116000001`): uma linha
  por registro que um comando mudou (`criou`, `editou`, `apagou`), mais a
  abertura do prontuário (`abriu`, o insert em `prontuario_acessos`) e a
  entrada no sistema (`entrou`, `auditoria_registrar_entrada` no
  `loginAction` e no `/api/auth/session`). A da cliente no portal e no app
  também (AD-04: o CF3 aprovado diz "entradas no sistema (login)", sem
  recorte; era só a do membro): na rede em que ela
  entra — a ficha do destino do login, ou a que ela escolhe no seletor
  (`auditoria_registrar_entrada_da_cliente`, `lib/clientes/entrada-na-auditoria.ts`;
  decisão do Claude, catálogo de 24/11: cada rede só vê a sua).
- **Quem grava é o gatilho** `private.auditar`, por COMANDO (`for each
  statement`, com as tabelas de transição): um insert por comando, por mais
  linhas que o comando mude. A lista das tabelas (e as que ficam de fora, com
  o porquê) está na migration. Tabela nova que guarda o que alguém FAZ entra
  na lista; a que só registra andamento (fila, sinal, cache, log) não.
  As colunas de andamento de uma tabela auditada (o placar da importação, a
  reserva do envio de campanha em `whatsapp_numbers`) o gatilho ignora.
  A função roda com `plan_cache_mode = force_generic_plan` (migration
  `20261116300002`). Com o plano personalizado, cada gravação custava 1,7 ms,
  contra 0,54 ms agora, e o banco cedeu sob a completa. Um `create or replace`
  da função tem de repor o ajuste: `tests/auditoria-plano-generico.test.ts`
  trava.
- **Quem agiu sai da requisição, nunca do corpo.** Pela sessão (role
  `authenticated`), o dono do token. Pelo servidor (`service_role`), o
  cabeçalho `x-bellaris-ator` — o login da requisição, que o
  `createAdminClient` põe em toda ESCRITA (`comAtor`,
  `packages/nucleo/src/lib/supabase/ator-da-escrita.ts`, com o mesmo memo por
  token da marca do suporte) — e o `x-bellaris-suporte-sessao`. O banco só lê
  os cabeçalhos com a chave de serviço: pela sessão, o forjado não vale. Sem
  ninguém (cron, webhook, script, SQL): "O sistema". **O que a automação
  grava também é "O sistema"** (D3 da 63ª, decisão do Claude, 02/12, pela
  AD-05 e AX-08): o motor roda no `after()` de quem causou o fato, e o card
  que a automação moveu saía na conta de quem agendou. `despacharEvento` e
  `executarRun` rodam dentro de `comoOSistema` (`ator-da-escrita.ts`, por
  contexto assíncrono, como a via do Copilot), e toda escrita ali dentro, de
  qualquer ação, vai sem o `x-bellaris-ator`. Prova:
  `tests/auditoria-a-gravacao-da-automacao-e-do-sistema.test.ts`,
  `e2e/crm-agendar-liga-oportunidade.spec.ts` ("D3 da 63ª"). O nome é o do `ctx`: o
  membro, e na sessão de suporte "Fulana (via suporte: Atendente)" — a conta
  de `nomeComSuporte`, refeita no banco. **A gravação do Copilot** (CP1,
  2026-11-16) é de quem pediu, com a marca: o Confirmar põe
  `x-bellaris-via: copilot` (`comViaDoCopilot`), e o banco — só com a chave
  de serviço, só o valor `copilot` — grava `via = 'copilot'` e "Fulana (pelo
  Copilot)" (migration `20261116300001`; `docs/regras/copilot.md`).
- **Nunca o conteúdo.** Das tabelas clínicas (`medical_records`,
  `medical_record_entries`, `prontuario_anotacoes`, injetáveis,
  a ficha de saúde, documentos da cliente, termos) e das de credencial
  (`integration_configs`, `whatsapp_numbers`, links de assinatura) vão só os
  NOMES das colunas mudadas (o anexo da cliente guarda também a data do envio
  ao app, `enviado_em`, para dizer se enviou ou tirou — 41ª simulação). Das outras, os nomes e uma lista curta de valores
  sem dado pessoal (situação, datas, valores, o nome da sala ou da tag). O nome
  da cliente e do membro se lê na hora de mostrar (`lib/auditoria/frase.ts`):
  anonimizada pela LGPD, sai anonimizada aqui também.
  A tag posta ou tirada de uma pessoa (ficha ou contato) não guarda QUAL tag: a frase é "Editou a ficha
  de X (tags)". Guardar as tags da pessoa num registro que não se apaga contraria esta regra (a tag
  é texto livre e pode dizer algo de saúde). O Heitor, 03/12, R83: "Fica como está: “Editou a ficha de
  X (tags)”".
- **Não se altera nem se apaga — nem pelo servidor** (`auditoria_imutavel`,
  e o `truncate` recusado). Sai só com a rede (a cascata de `tenants`) e na
  limpeza da rede de teste (`bellaris.apagando_rede`, que também cala o
  gatilho). Nenhuma linha antiga entrou: a auditoria começa na migration.
- **A sessão não lê**: nenhuma política permissiva e nenhum privilégio para
  `anon`/`authenticated` (as restritivas `suporte_sem_escrita_*` estão lá
  mesmo assim). A tela e o CSV leem pelo servidor (`lib/auditoria/leitura.ts`),
  paginado no banco (`.range`, 50 na tela, 1000 por vez no CSV com teto dito).
  Se há a próxima página se pergunta à parte (uma linha depois da última
  lida): pedir uma a mais que a página não serve com 1.000, que é o corte do
  PostgREST — o CSV parava na primeira página, sem a nota "Parou em…" (D2 da
  63ª, decisão do Claude, 02/12; AD-29). Prova:
  `tests/auditoria-o-csv-passa-de-mil-linhas.test.ts`.
  Toda lista de ids (ou de instantes) que a leitura leva a um `.in(…)` vai em
  lotes de 150 (`lerEmLotes`, `lib/auditoria/em-lotes.ts`): a lista vai na URL
  do PostgREST, e com ~1.000 ids (as clientes de uma página do CSV) ela passava
  do limite e o "Baixar CSV" respondia 500 (D1 da 62ª, decisão do Claude,
  02/12; AD-02, AD-29). O "Filtrar" leva o período do seletor, também as
  datas escritas no Personalizado e ainda não aplicadas (atrito da 82ª, AD-02:
  voltava ao "Mês"): o `PeriodSelector` põe o período e as datas no formulário
  pelo `formulario`. O filtro "Cliente" se faz no banco, com todas as
  fichas da rede cujo nome casa (`auditoria_das_clientes_do_nome`, migration
  `20270111100003`, só o service_role executa): ler as fichas com um teto e
  levar os ids a um `.in` cortava as outras em silêncio. A gravação do fim da
  página na tela vem inteira (`lerTodas`; uma importação grande passa de 1.000
  linhas). Prova: `tests/auditoria-o-csv-le-os-nomes-em-lotes.test.ts`.
- **A Auditoria é SÓ da Admin da rede** (o Heitor, 2026-11-16: "Auditoria é
  só admin"). O módulo `audit` segue existindo (o menu, o plano — nenhuma
  funcionalidade do plano o cobre), mas NÃO se dá a cargo nenhum: saiu da
  matriz da tela de Cargos e de `MODULE_GROUPS`, só aceita Sem acesso
  (`MODULE_LEVELS`), e `saveRolePermissions` não o grava
  (`MODULOS_SO_DA_ADMIN` / `MODULOS_DO_CARGO`, `lib/permissions.ts`). A linha
  `audit` que um cargo tenha gravada não vale (`resolvePermissions`), e o
  `buildContext` a zera para quem não é a Admin; as linhas que existiam
  (27, quatro em Ver) saíram (migration `20261121500002`). A tela (rede e
  unidade), a leitura (`lerAuditoria`, `pessoasDaAuditoria`) e o CSV passam
  por `assertAuditoria` / `podeVerAuditoria` (`lib/auth.ts`):
  `ctx.isNetworkAdmin`, que vem do cargo de SISTEMA no banco — a exceção do
  CLAUDE.md §11, como `lib/equipe/admin-da-rede.ts`, nunca o rótulo nem
  `ctx.role`. Prova: `tests/decisoes-de-16-11.test.ts`, `e2e/auditoria.spec.ts`
  ("CF3c").
- **A abrangência fica como segunda parede**: a Admin da rede tem "A rede
  inteira" (o cargo de sistema não se dá com unidades) e lê tudo — também no
  portal de uma unidade. O recorte por unidade da leitura (`unidadesDoContexto`,
  `filtroDoAlcanceDaAuditoria`, `auditoria_pessoas_das_unidades`) segue no
  código: a unidade pedida na URL não vence a abrangência.
- **O filtro "Quem"** (D7 da 15ª simulação, 2026-11-15): a Admin lê todos os
  membros, em qualquer portal. Prova: `e2e/auditoria-pessoas-do-filtro.spec.ts`.
- **A tela lê a GRAVAÇÃO, não a linha** (A27/A28 da 15ª simulação, 2026-11-15;
  princípios 7 e 3). Nada deixa de ser gravado: muda a leitura
  (`gruposDaAuditoria`, `lib/auditoria/frase.ts`).
  - As linhas de uma mesma gravação (o mesmo `criado_em`, que é o `now()` da
    transação, e a mesma pessoa) viram UMA linha, com as outras guardadas nela
    ("Ver as N mudanças desta gravação", `[data-detalhe-da-auditoria]`; a frase
    da linha é `[data-frase-da-auditoria]`). A tabela-filha se lê sob a do pai
    ("Criou o cargo X (19 permissões)"; as filhas contam o que o pai tem
    depois da gravação, cada registro uma vez: salvar o plano apaga e regrava
    as sessões, e o plano de 3 é "3 sessões", não 6; só apagadas, "apagou N".
    A4 da 67ª, decisão do Claude, 03/12); sem o pai, cada parte com o seu plural
    ("Criou 3 insumos e apagou 3 insumos do procedimento"; R40, o Heitor,
    27/11: "Cada parte com o seu plural (a proposta)"); a semente da rede nova é "Montou a rede
    nova X (N registros: …)".
  - A frase lê o fato: "Estornou a venda de produto (R$ 139,00), e 1 Sérum
    voltou ao estoque" (o motivo é texto livre e não entra na auditoria),
    "Desativou/Reativou Fulana", "Transferiu 2 Protetor de Batel para Água
    Verde", "Deu entrada em 5 …", "Registrou a perda de 1 …". O produto e o
    cargo das permissões se leem na hora, como os nomes ("Criou a permissão de
    Agenda do cargo X"). A matriz salva de um cargo que já existe, só as
    permissões ou com as abas, é "Mudou os acessos do cargo X (19 permissões)"
    (R39, o Heitor, 27/11: "'Mudou os acessos do cargo X (N permissões)' (a
    proposta)").
  - **A gravação se lê pelo FATO, e leva a unidade e o link dele** (D6/D7 da
    16ª simulação, `fatoDaGravacao`): a venda do pacote, do pré-pago e do
    crédito ("Vendeu o pacote 5 radiofrequências (R$ 1.650,00) — Bárbara"); o
    início e a conclusão do atendimento ("Concluiu o atendimento — Bárbara",
    na unidade do agendamento, não na do pacote cuja sessão foi usada); a
    venda de produto avulsa ("Vendeu 1 Hidratante e recebeu R$ 39,00 (Pix)");
    o recebimento ("Recebeu R$ 1.600,00 (Pix) — Rita", "Recebeu a parcela
    1/4 (R$ 200,00, Pix)", sozinha ou com os pontos). Recebido é o lançamento
    que ficou pago NA gravação (criado pago, ou o `paid_at` saiu do nulo),
    no estado do fim dela; o que a baixa não grava (o valor, a parcela) e o
    nome do pacote se leem agora (`nomesDaAuditoria`). A comissão, os pontos,
    o contrato e as sessões gravados junto ficam guardados na linha.
    Prova: `tests/auditoria-defeitos-da-16.test.ts`, `e2e/auditoria-defeitos-da-16.spec.ts`.
  - O campo se nomeia (a lista `CAMPO`); a coluna fora dela sai pelo próprio
    nome, sem "um campo"/"outros campos". Toda coisa da auditoria tem o plural
    (`COISA_DA_AUDITORIA` × `PLURAL_DA_AUDITORIA`: "Criou 2 links de
    assinatura"); o lançamento criado diz o que é e quanto ("Criou a despesa
    Material de limpeza (R$ 120,00)"), e a sala, a unidade ("Criou a sala
    Cabine 1 em Moinhos") (A35 da 16ª).
  - **O que a cliente fez pelo link é dela** (A36 da 16ª): o link público não
    tem sessão e o banco grava "O sistema"; a leitura diz "Dona Cida, pelo
    link" (tipo cliente) na edição da ficha de saúde, do link dela, do link
    de assinatura e do documento, na assinatura e na ficha de saúde do
    prontuário (`feitoPeloLink`). O link CRIADO segue de quem o criou. A
    resposta da ficha é o fato da gravação: "Respondeu a ficha de saúde" (pela
    equipe, "Preencheu a ficha de saúde de X").
  - **Abrir o documento sem mudar nada não grava** (A35 da 16ª):
    `garantirRenderizado` só chama `documento_registrar_texto` quando a
    montagem muda a situação, o hash ou os campos que faltam, ou leva um
    pagamento (`montagemMudou`, `lib/documentos/montagem-mudou.ts`) — eram 14
    "Editou o documento (geração…)" de quem só abriu a tela.
  - **A frase diz o fato também no dinheiro, nos pontos e no comercial**
    (A26/A27 da 17ª simulação, `tests/auditoria-atritos-da-17.test.ts`):
    "Pagou a comissão de Dr. Fábio (R$ 497,00, Pix)" (quem recebe, lido do
    pagamento da comissão); "Recebeu R$ 1.160,00 (Crédito), com o Voucher R$ 40
    — Lívia" (o voucher usado, pelo nome que a auditoria guarda); "Creditou
    200 pontos a Lívia" / "Debitou 320 pontos de Lívia" (a cliente lida pela
    conta de pontos); "Pôs 1 Sérum na comanda"; "Fechou o dia 15/11/2026" e
    "Fechou de novo o dia …" (outro fechamento do mesmo dia e unidade antes
    dele); "Estornou o atendimento (R$ 320,00)" (o lançamento estornado tem
    agendamento). "quem pagou" e "pagamento" no lugar de `paid_by` e
    `payout_id`; a coluna derivada `aconteceu_em` sai da frase quando outra
    mudou junto ("Editou o agendamento (horário)").
  - **O dinheiro da comanda inteiro na frase** (A7 da 28ª; princípio 3 — o
    texto é decisão do Claude, 25/11; `tests/auditoria-o-dinheiro-da-comanda.test.ts`):
    o crediário diz a entrada e as parcelas ("Recebeu a entrada de R$ 100,00
    (Pix) e lançou 3 parcelas no crediário (R$ 300,00) — Graça"); a despesa
    diz a descrição e a categoria ("Criou a despesa Conta de energia, em
    Energia (R$ 480,00)"), e a parcelada é UMA frase ("… em 3 parcelas
    (R$ 900,00)"), como a recorrente ("Criou a despesa recorrente Aluguel da
    sala, em Aluguel, em 12 vencimentos (R$ 1.200,00 cada)"; A8 da 55ª, AD-20,
    decisão do Claude, 01/12; era "Criou 12 lançamentos"); o recebimento diz o desconto, o voucher e os pontos ("com
    desconto de R$ 45,00, o Voucher R$ 30 e R$ 5,00 em pontos"; sem o valor
    gravado, "e 100 pontos", pelo débito da conta de pontos). Para isso a
    auditoria passa a guardar `sale_discount` e `loyalty_discount` do
    lançamento e o `discount_value` do voucher (migration
    `20261204400001_auditoria_o_dinheiro_da_comanda`); a gravação antiga não
    tem o desconto e segue sem ele (a auditoria não se altera).
  - **A 30ª simulação** (decisão do Claude, 25/11; princípio 3 e AD-13, AD-16,
    AD-25; `tests/auditoria-voucher-de-percentual.test.ts`,
    `tests/auditoria-unidade-do-registro-clinico.test.ts`,
    `tests/auditoria-o-fato-da-tag-da-situacao-e-do-caixa.test.ts`):
    - os pontos só aparecem quando a gravação debitou pontos; o voucher só
      tem valor em reais quando é de valor fixo (o de percentual guarda o
      percentual — a auditoria passa a guardar o `type` do voucher, migration
      `20261206500001_auditoria_o_tipo_do_voucher`);
    - o registro clínico gravado SOZINHO (a anotação, a aplicação) leva a
      unidade do atendimento dele (ou do mapa, ou do plano), lida agora — só
      os ids, nunca o conteúdo; o prontuário em si segue "Da rede";
    - juntar a tag (`renomear_tag`, TG-08) é "Juntou a tag X em Y (2 fichas
      e 1 contato)", não "Apagou": `renomear_tag` diz o destino ao gatilho
      (`depois.juntada_em`, migration `20261206600001`); a gravação de antes
      dela, sem o destino, diz "à que já existia com o mesmo nome";
    - desativar e reativar (a unidade, o procedimento, a sala, a origem…),
      arquivar e reativar a ficha e a tag, ligar e desligar a automação e a
      fidelidade são o fato ("Desativou a unidade X", "Ligou a automação Y");
    - o fundo de troco é "Informou o fundo de troco de R$ 300,00 (era
      R$ 200,00)"; a despesa paga diz qual ("Pagou a despesa Conta de luz
      (R$ 380,00, Pix)", a descrição lida agora).
  - **A oportunidade e o contato pelo nome lido agora** (A27 da 17ª): a
    auditoria grava `{}` em `leads` e `contacts` (minimização, e a gravação
    não muda); a leitura busca o nome, como o da cliente e o do membro —
    "Criou o contato e a oportunidade Camila Duarte", "Criou o contato Júlia",
    "Mudou a etapa da oportunidade Camila" e, quando a etapa estiver no
    registro, "de Novo para Em andamento" (`nomesDa17`, `lib/auditoria/leitura.ts`).
  - **O filtro por unidade é pela unidade da GRAVAÇÃO** (A28 da 17ª): as
    gravações lidas pela unidade se completam (as linhas da mesma transação,
    na abrangência de quem lê) e ficam só aquelas cuja linha leva a unidade
    pedida (`gravacoesDaUnidade`) — a sessão do pacote da Savassi, usada na
    conclusão da Pampulha, não aparece na Savassi. A página pode trazer menos
    gravações; o cursor segue o da leitura pela unidade, e o CSV não repete
    o id de uma gravação que caiu em duas páginas.
  - **A ficha da cliente é da REDE** (auditoria das regras, 2026-11-18; o
    Heitor: "o cliente não é da unidade, o cliente é da rede", H16; "Nada se
    prende a clients.branch_id", CLAUDE.md §5): a linha de `clients` não leva
    unidade (era a de `clients.branch_id`, onde a ficha nasceu) — diz "Da
    rede" —, e o filtro de unidade não a esconde (a leitura traz
    `branch_id` nulo de `clients`; `gravacoesDaUnidade` guarda a gravação
    cuja principal é a ficha). Migration `20261124200002` (o trecho da
    unidade do `private.auditar`, com o plano genérico). Prova:
    `tests/auditoria-cliente-da-rede.test.ts`, `e2e/auditoria-atritos-da-18.spec.ts`.
  - O filtro "Quem" tem "Só o que foi pelo Copilot" (`pessoa=copilot` →
    `via = 'copilot'`, A37 da 16ª).
  - **O lançamento editado diz de quanto para quanto, e o estorno diz qual
    pagamento** (A33 da 24ª): "Editou o lançamento (valor: R$ 150,00 → R$
    100,00; data de referência: 10/11/2026 → 12/11/2026; pago: não → sim)" —
    o valor, as datas (no fuso da unidade), o pago, a forma, a descrição, a
    parcela, o fornecedor e a nota guardam o antes e o depois (os `valores`
    do gatilho de `financial_transactions`, migration `20261123600001`); o
    texto livre (`notes`) sai só pelo nome. Só nomes, "a, b e c" como antes.
    O estorno: "Estornou o atendimento (R$ 320,00 · Débito)", e no crediário
    "(R$ 100,00 · Pix · parcela 2/4)" — a forma e a parcela do lançamento
    estornado (lido agora; senão a forma do estorno). Vale no CSV (a mesma
    frase). **O custo corrigido do lote** (A10 da 24ª): "Corrigiu o custo do
    lote de Preenchedor: de R$ 40.000,00 para R$ 400,00 por seringa" (o
    `product_id` é o rótulo do movimento, migration `20261123600002`; a
    embalagem e o rendimento lidos agora, `embalagensDosProdutos`); o ajuste
    da correção, "Ajustou o estoque (correção de cadastro): …".
  - A página segue por gravação (`?antes=<id>`): a gravação que começa numa
    página termina nela. Numa página antiga, "Voltar às mais recentes" fica no
    topo e no fim (A34 da 24ª, `[data-auditoria-voltar]`; era "Mais recentes"
    só no fim, depois de 50 linhas). O CSV segue uma linha por registro, e cada uma leva a
    frase da gravação dela na coluna "Gravação" (`linhasDoCsvDaAuditoria`,
    A38 da 16ª: quem procura "Estornou" no arquivo acha; vazia quando a linha
    já diz a mesma frase, A7 da 21ª); o CSV lê todas as
    páginas antes de agrupar, para a gravação não se partir.
  - O filtro "Abriu o prontuário" está sempre na lista (`OPERACOES`). Saía
    da de quem tinha unidades (`operacoesDoFiltro`, e a leitura tirava
    `abriu` delas); com a Auditoria só da Admin da rede (2026-11-16), o
    recorte ficou sem razão e saiu.
  - **A 18ª simulação** (A30–A33, `tests/auditoria-atritos-da-18.test.ts`,
    `e2e/auditoria-atritos-da-18.spec.ts`):
    - toda coluna de users, commissions, commission_payouts e appointments
      tem nome no `CAMPO` ("percentual da comissão de venda", não
      "comissao venda pct") — a trava lê `CAMPO_DA_AUDITORIA`; coluna nova
      nessas tabelas entra na lista do teste e no `CAMPO`;
    - o cancelamento é o fato: "Cancelou o agendamento de Sônia Prado
      (motivo: …)" — o motivo se lê agora do agendamento, como os nomes
      (a auditoria não guarda texto livre);
    - a comissão diz de qual é: "Marcou como paga a comissão do atendimento
      de X (procedimento)" / "da venda a X" — no CSV, as linhas do pagamento
      eram iguais; a linha negativa que o estorno do pagamento cria diz
      "Estornou R$ 54,00 da comissão do atendimento de X (procedimento)"
      (A4 da 60ª, decisão do Claude, 02/12, pela AD-16; era "Criou a comissão");
    - o recorte de quem tem unidades leva também o que ELA gravou sem
      unidade (a oportunidade, o contato: são da rede) —
      `filtroDoAlcanceDaAuditoria`; hoje é só a segunda parede (a Auditoria
      é da Admin da rede, 2026-11-16);
    - **o acesso ao prontuário leva a unidade do endereço** em que foi aberto
      (`prontuario_acessos.branch_id`, `unidadeDoAcessoAoProntuario`,
      migration `20261118500001`; no /admin, nula): entra no filtro pela
      unidade.
  - **A 19ª simulação** (A32–A36, `tests/auditoria-atritos-da-19.test.ts`):
    - toda coluna de `financial_transactions` também tem nome no `CAMPO`
      ("maquininha", não "maquininha id");
    - o voucher devolvido diz que voltou: "Devolveu o Voucher R$ 30 (voltou a
      ativo)", e o estorno "…, e o Voucher R$ 30 voltou a ativo"; o
      fechamento traz o conferido, lido agora ("Fechou de novo o dia 16/11/2026
      (conferido: Dinheiro R$ 300,00 e Pix R$ 1.200,00)", `conferidoDoFechamento`);
    - o horário mudado é "Remarcou o agendamento de X para 17/11/2026 11:00"
      (", com Fulano", se quem atende mudou junto) e quem atende mudado é
      "Repassou o agendamento de X a Fulano" — também numa gravação com
      outros registros;
    - a unidade mudada é "Mudou de unidade o agendamento de X: de Chapecó
      para Passo Fundo, com Fulano" (A30 da 32ª, decisão do Claude, 26/11: o
      gatilho de `appointments` guarda a unidade desde `20261210500002`; o
      registro de antes só tem a de destino, "para Passo Fundo");
    - abrir a unidade é "Criou a unidade X (Fulana passou a atender nela)", e
      a gravação é da unidade criada — o "Atende" de quem atende em todas,
      gravado junto, não a esconde nem a põe "Da rede" (D12 da 32ª, decisão do
      Claude, 26/11);
    - a parcela da operadora (A21 da 32ª, decisão do Claude, 26/11; o gatilho
      de UPDATE de `recebiveis_do_cartao`, `20261210400002`) é "Marcou como
      recebida a parcela 2/3 da operadora (R$ 100,00) — X" e "Voltou para a
      receber a parcela 2/3 da operadora"; no estorno, as parcelas canceladas
      entram na frase do estorno, que diz "(motivo: …)", lido na hora de
      mostrar (AD-08);
    - a geração do documento é "Gerou o documento X"; a do contrato que a
      MESMA pessoa criou há até 5 min entra na gravação que o criou (a venda
      do pacote: `comAGeracaoNaVenda`; só a venda e a gravação de documentos,
      D8 da 54ª, abaixo); a ficha é "Criou a ficha de X";
    - a linha sem unidade diz "Da rede" na coluna Unidade (a entrada no
      sistema, não).
  - **A 20ª simulação** (A34–A37, `tests/auditoria-atritos-da-20.test.ts`):
    - o documento fechado é o fato: "Cancelou o documento X (motivo: Pacote
      cancelado)", "Dispensou …", "Substituiu …" — o motivo se lê agora;
      "fechamento", "motivo do fechamento", "desfeita"… no `CAMPO`;
    - a sessão do pacote diz qual: "Cancelou a sessão 2 do pacote 5
      peelings" (Usou, Devolveu); a gravação do cancelamento do pacote é
      "Cancelou o pacote X" (", e estornou R$ …" com o estorno junto);
    - a importação: "Criou a importação clientes.csv (40 linhas, para
      clientes)", "Concluiu a importação … (30 novas, 8 completadas, 2 com
      erro)", "A importação … falhou"; o resto pelo arquivo ("prazo da lista
      de erros", não "validade dos erros"). O placar gravado a cada pedaço de
      linhas (processadas, novas, completadas, os erros e os avisos) é
      andamento e não entra (AD-04): o gatilho o ignora na tabela importacoes
      (migration `20270109400001`), e a linha gravada antes diz "Importou mais
      linhas de X" (D4 da 60ª, decisão do Claude, 02/12; era "Editou a
      importação X (andamento)"). A limpeza das listas de erros e avisos
      depois de 7 dias (`manterImportacoes`) também sai: é a retenção do
      registro, feita pelo sistema, não um fato de alguém (decisão do Claude,
      02/12, revisão da 60ª);
    - a entrada diz o custo, lido agora ("Deu entrada em 2 X (R$ 240,00)":
      a quantidade × o custo do movimento); a entrada ao contrário é "Desfez
      a entrada de 2 X", também com o lote gravado primeiro;
    - o agendamento criado: "Agendou Sofia para 18/11/2026 10:00 — Peeling,
      com Dra. Paula" (o procedimento lido agora), também numa gravação com
      outros registros;
    - no CSV, o registro clínico sem unidade (a evolução, o termo, o mapa)
      leva a unidade da gravação; o resto sem unidade segue "Da rede".
  - **A 21ª simulação** (A7, A33, A34, `tests/auditoria-atritos-da-21.test.ts`):
    - o estorno do fechamento de comissão é "Estornou o fechamento da
      comissão de Dra. Sara (R$ 630,00)", não "um pagamento";
    - no CSV, a gravação de um registro só leva a frase da tela no "O quê" e
      a "Gravação" vazia; na de vários, a linha que já é a frase da gravação
      não a repete;
    - a aba de relatório diz qual e de qual cargo ("Criou a aba de relatório
      Financeiro do cargo X", o cargo lido agora); o "Salvar acessos" sem o
      cargo na gravação é "Mudou os acessos do cargo X (2 abas de relatório e
      1 permissão)" (sem as abas, "(19 permissões)": R39, o Heitor, 27/11);
    - o movimento de estoque diz a medida em que se grava (a de consumo,
      quando há; `unidadeDoInsumo`): "Transferiu 2 frascos de Toxina 1 frasco
      de … para …" — o número colado no nome confundia;
    - no detalhe da gravação, o registro clínico sem unidade também leva a
      unidade dela (era "Da rede" no detalhe com a linha em "Pajuçara").
  - **A 22ª simulação** (A38, `tests/atritos-da-22-caixa.test.ts`): a venda
    diz o crediário ("Vendeu o pacote X (R$ 650,00), no crediário: entrada
    de R$ 150,00 (Pix) e 3 parcelas (R$ 500,00)") e o recebimento as vezes
    ("Crédito 8x"); a parcela e as vezes vêm do lançamento lido agora
    (`nomes.lancamentos`, também do criado). Venda paga à vista: diz a forma
    ("Vendeu o pacote X (R$ 420,00), pago no Crédito 3x"; com duas, "pago em
    Dinheiro R$ 120,00 e Pix R$ 300,00"), no pacote, no pré-pago e no crédito
    interno (R95, o Heitor, 10/12: "A venda diz a forma (a proposta)");
    `tests/auditoria-forma-da-venda-a-vista.test.ts`.
  - **A 23ª simulação** (D2, A31; `tests/fuso-da-auditoria-e-comissoes.test.ts`,
    `tests/atritos-da-23-financeiro.test.ts`):
    - **a hora é a do fuso** (D2, F62b): a coluna "Quando" da tela e do CSV
      ia no fuso do recorte da leitura, com a `NotaDoFuso` — trocado pelo D6
      da 26ª, logo abaixo (cada linha no fuso da unidade dela) —, e a hora que a frase cita ("Agendou … para", "Remarcou …
      para") no fuso da unidade do registro (`nomes.fusos`). Ninguém chama
      `quandoDaAuditoria` sem o fuso (o teste trava);
    - **26ª simulação, D6 (decisão do Claude, 26ª, para cumprir a regra F62 de
      `indicadores.md`: "Todo dia e toda hora da unidade saem nele")**: o "Quando" de CADA linha vai no fuso
      da unidade DELA (`nomes.fusos`); a linha sem unidade (a da rede), no fuso
      da rede (`nomes.fusoDaRede`, `fusoDaRede`); o da leitura só sobra para
      quem não tem o mapa. O relógio vai na linha, fora do de Brasília
      ("horário de Cuiabá", `LinhaDaAuditoria.relogio`) — a nota única do
      cabeçalho saiu —, e o CSV ganhou a coluna "Relógio", sempre preenchida
      (o arquivo não tem nota). Tela e CSV dizem a mesma hora. Prova:
      `tests/fuso-da-auditoria-e-comissoes.test.ts`, `e2e/fuso-da-unidade.spec.ts`;
    - o recebimento em duas formas diz quanto foi em cada ("Recebeu a parcela
      1/3 (R$ 150,00: Dinheiro R$ 50,00 e Pix R$ 100,00)"); a parcela vale
      quando todos os lançamentos da gravação são da mesma parcela;
    - o "−/+" do produto na comanda é "Pôs mais 1 Sérum na comanda (agora 2)"
      / "Tirou 1 Sérum da comanda (agora 2)"; tirar a linha, "Tirou Sérum da
      comanda".
  - **A 26ª simulação** (A22–A25; `tests/auditoria-e-grupos.test.ts`,
    `e2e/auditoria.spec.ts`, migration `20261130100007`):
    - **toda coluna auditada tem nome** (A22): `CAMPO` ou, quando o nome muda
      com a tabela, `CAMPO_DA_TABELA` (o `notes` da evolução é "texto da
      evolução"). A trava lista as colunas de todas as tabelas com o gatilho:
      coluna nova numa tabela auditada entra nela e no `CAMPO`;
    - **as colunas de controle não geram linha** (A23, decisão do Claude,
      26ª): `last_app_login_at`, `portal_ultima_entrada_em` e
      `portal_ultima_unidade` entram na lista que o gatilho ignora (com o
      `updated_at`) — a entrada da cliente no app e a troca de unidade no
      portal não são "Editou a ficha";
    - **o fato, não a tabela** (A24): o anexo da cliente é "Anexou uma foto
      clínica" / "um anexo clínico (exame)" / "um arquivo" (a categoria lida
      agora, `nomes.categoriasDosAnexos`); a decisão do prontuário na LGPD é
      "Liberou" / "Recusou o prontuário no pedido da LGPD de X" (o gatilho
      guarda `medical_status`); a devolução de parte da venda é "Devolveu 1
      de 2 Protetor solar (R$ 95,00 · Dinheiro)…" (o retrato lido agora,
      `nomes.devolucoes`) — "Estornou a venda de produto" fica para a venda
      estornada inteira;
    - **a permissão diz o módulo e o antes e depois** (A25): o módulo vai em
      toda linha (o rótulo do gatilho de `role_permissions`), e a frase é
      "Editou a permissão de Copilot do cargo X (nível: Ver → Gerenciar)".
  - **O recebimento de uma linha só, o bloqueio e o membro** (D10, A16, A17 da
    29ª; `tests/auditoria-o-fato-do-recebimento-do-bloqueio-e-do-membro.test.ts`,
    migration `20261205400001`):
    - a receita CRIADA já paga, sozinha na gravação (o recebimento de quem
      atende sem comissão), é "Recebeu R$ 280,00 (Dinheiro) — Georgina", como a
      de várias linhas (decisão do Claude, 25/11); a criada em aberto (a
      receber) é "Lançou R$ 150,00 a receber (Serviços) — cliente" (R80, o
      Heitor, 02/12: "\"Lançou R$ 150,00 a receber (Serviços)\" (a proposta)";
      `tests/auditoria-a-receita-a-receber.test.ts`). A gravação sem `is_paid`
      segue "Criou a receita";
    - o bloqueio da agenda diz de quem (ou a sala), o horário e o motivo:
      "Bloqueou a agenda de Dra. Paula em 26/11/2026, das 14:00 às 16:00
      (motivo: Curso)", "Tirou o bloqueio …"; o gatilho passa a guardar
      `professional_id` e `room_id` (o nome se lê agora);
    - o cargo e as unidades do membro dizem o de → para ("cargo: Recepção →
      Financeiro; unidade principal: Moinhos → a rede inteira; outras
      unidades: nenhuma → Batel"), e a promoção é o fato: "Promoveu Fulana a
      Admin da rede (…)" — o cargo de sistema pela chave no banco, lido agora.
      O gatilho de `users` passa a guardar `outras_unidades`; o registro de
      antes diz só o nome do campo.
  - **A regra de comissão** (A9 da 31ª, decisão do Claude, 26/11, pelo
    princípio 3; `tests/auditoria-a-regra-de-comissao.test.ts`, migration
    `20261209500001`): diz de quê, de quem e quanto — "Criou a comissão de
    Limpeza de pele, a mesma para todos (30%)", "… para Marcela (R$ 50,00)",
    "Criou a comissão padrão de Tamires (35%)"; salvar o procedimento ou as
    regras da pessoa é "Criou 2 regras e apagou 1 regra de comissão de
    Limpeza de pele (Marcela: R$ 50,00; Tamires: 40%)" (cada parte com o seu
    plural: R40, o Heitor, 27/11). O gatilho passa a guardar
    `procedure_id` e `professional_id`; a gravação de antes diz o valor.
  - **O pedido de assinatura no portal** (D21 da 31ª, decisão do Claude,
    26/11; migration `20261209100001`, `issued_documents.pedido_no_portal_em`):
    "Pediu a assinatura do documento X no portal — Cliente", não "Editou o
    documento". Prova: `tests/auditoria-pedido-no-portal.test.ts`.
  - **O estoque diz o que aconteceu** (D9 da 31ª, decisão do Claude, 26/11;
    migrations `20261209600001`/`20261209600002`): a transferência, a perda e o
    inventário gravam o lote junto e não são "Editou o lote" — "Transferiu 1.000
    g de Alginato de Blumenau para Itajaí", "Registrou a perda de 2 Sérum C
    (Vencido)", "Ajustou o estoque de Alginato (inventário): de 970 para 950 g";
    o custo que o gatilho do lote acerta no movimento recém-criado não é
    "Corrigiu o custo"; o produto novo com estoque inicial é "Cadastrou o
    produto X com o estoque inicial de N em <unidade>", na unidade do
    movimento (era "Da rede"). Prova:
    `tests/auditoria-o-estoque-diz-o-que-aconteceu.test.ts`.
  - **A 33ª simulação** (decisão do Claude, 26/11; AD-08, AD-13, AD-21, AD-25):
    - a desistência no meio do atendimento (`desistir_do_atendimento`: a
      comanda, o agendamento, o prontuário e a evolução, o lote e o insumo) sai
      na unidade do agendamento, não "Da rede": o registro clínico sem unidade
      não dá a unidade da gravação (`principalDaGravacao`; D15). Prova:
      `tests/auditoria-desistencia-na-unidade-do-agendamento.test.ts`;
    - a autorização do suporte diz o fato e de quem é a conta: "Autorizou o
      suporte na conta de Luana, com os dados clínicos", "Revogou a autorização
      do suporte na conta de Luana" e, na troca (a nova substitui a vigente),
      "Trocou a autorização do suporte na conta de Luana (agora sem os dados
      clínicos)" — era "Criou 1 e editou 1 liberações do suporte". A conta se lê
      agora pelo id da autorização (`contasDasAutorizacoes`,
      `lib/auditoria/contas-das-autorizacoes.ts`); sem ela, "numa conta da
      equipe" (A9). Prova: `tests/auditoria-autorizacao-do-suporte.test.ts`.
  - **A sessão do pacote agendada** (A21 da 34ª, decisão do Claude, 26/11;
    princípio 3): ligar o agendamento à sessão fecha o termo do agendamento
    (`documentos_da_sessao_de_pacote`: os documentos são os do pacote), e a
    gravação dizia "Cancelou o documento Termo… — Cliente". O fato é "Agendou
    a sessão 1 do pacote X — Cliente"; o documento fechado fica no detalhe.
    Quem agiu é o dono da gravação (no caso da 34ª, a própria cliente, pelo
    app). O gatilho de `package_sessions` passa a guardar o `appointment_id`
    (só o id), e a sessão desligada é "Desmarcou a sessão…" (migration
    `20261213500002`). Prova: `tests/auditoria-a-sessao-do-pacote-agendada.test.ts`.
  - **A 35ª simulação** (decisão do Claude, 27/11; AD-08, princípio 3):
    a sessão do pacote agendada leva a unidade do AGENDAMENTO, não a da venda
    (`unidadesDosAgendamentos`, D12); o cancelamento do plano, do pacote e da
    sessão do pré-pago é o fato — "Cancelou o plano X (motivo: …) e devolveu
    R$ 860,00 em crédito interno", "… e estornou R$ 400,00, e lançou o usado
    de novo (…)" — com o motivo lido agora (`motivosDaVendaCancelada`,
    `sessoesDoPrePago`; A5, A10); o anexo clínico apagado é "Apagou um anexo
    clínico (laudo)"; e a página vai pela HORA que cada linha mostra (a
    geração do documento juntada à gravação que o criou não lhe dá a hora; A20).
    Prova: `tests/auditoria-a-sessao-do-pacote-na-unidade-do-agendamento.test.ts`,
    `tests/auditoria-o-fato-do-cancelamento-e-do-anexo-apagado.test.ts`.
    A sessão do pré-pago se reconhece pela situação que o banco grava,
    `CANCELADA` (A4 da 61ª, decisão do Claude, 02/12, pela AD-13; a frase
    esperava `CANCELLED`, e o cancelamento saía "Estornou um pagamento" e
    "Editou a sessão pré-paga (…)"). Prova:
    `tests/auditoria-cancelamento-da-sessao-pre-paga.test.ts`.
  - **A 36ª simulação** (decisão do Claude, 27/11; AD-13, AD-15, AD-16):
    o crediário SEM entrada é o fato — "Lançou 3 parcelas no crediário
    (R$ 300,00) — Cliente" (também a parcela única sozinha na gravação) e, com
    a conclusão junto, "Concluiu o atendimento e lançou 3 parcelas…"; era
    "Criou 3 lançamentos" (D7; `tests/auditoria-o-crediario-sem-entrada.test.ts`).
    O responsável trocado da oportunidade (o repasse ao desativar, a troca no
    CRM) diz para quem: "Repassou a oportunidade de X a Fulano" / "Deixou a
    oportunidade de X sem responsável" — o gatilho de `leads` passa a guardar o
    `owner_id` (só o id; migration `20261215400001`), e a gravação de antes
    segue "Editou a oportunidade X (responsável)". A unidade da linha é a da
    oportunidade: "Da rede" na criada pelo CRM (`branch_id` nulo,
    `lib/crm/oportunidade.ts`, H16) (A5;
    `tests/auditoria-o-repasse-da-oportunidade.test.ts`).
  - **A 37ª simulação** (decisão do Claude, 27/11; AD-08, AD-13, AD-19, AD-20,
    PA-24): o pacote TRAZIDO é "Registrou o pacote de antes Massagem — Cliente"
    (o gatilho de `client_packages` não guarda o `de_fora`: ele se lê agora,
    `pacotesDeFora`, e o nome sai sem o "(pacote de antes)"; D10). O "Abater do
    pacote" da comanda é "Usou a sessão 2 do pacote X — Cliente", na unidade do
    atendimento (era "Editou a comanda (cancelamento…)"; D11). A entrega do
    brinde é "Entregou o brinde X (baixou 1 frasco de X do estoque) — Cliente",
    na unidade do movimento (era "Editou o lote (quantidade)"); sem produto,
    "Entregou o brinde X — Cliente"; e o motivo do movimento diz a cliente,
    "Entrega de recompensa: X — Cliente", como a venda (migration
    `20261216400001`; D12). O ajuste de pontos diz o motivo, lido agora:
    "Creditou 500 pontos a X (motivo: …)" (`motivosDosPontos`; P4). O `horario`
    da unidade é "horário de funcionamento" (A20). Prova:
    `tests/auditoria-o-trazido-o-abatimento-o-brinde-e-o-ajuste.test.ts`.
  - **A 38ª simulação** (decisão do Claude, 27/11; AD-13, AD-16, princípio 3):
    a venda de produto A RECEBER cancelada é o fato — "Cancelou a venda de
    produto (R$ 90,00 a receber), e 1 frasco de X voltou ao estoque (motivo: …)
    — Cliente" (ou "e o produto não voltou ao estoque"); o valor e o motivo se
    leem agora (o lançamento a receber; sem ele, a venda). A paga segue
    "Estornou a venda de produto". A filha de uma só vai no singular ("1 item").
    E o que não mudou não se grava: salvar o procedimento troca só a diferença
    das ligações (quem realiza, salas, insumos, unidades, preços por unidade;
    `diferencaDasLigacoes`, `lib/procedimentos/ligacoes.ts`) — era apagar e
    recriar tudo, e saía "Apagou 3" / "Criou 3 profissionais do procedimento" —, e
    a comissão pedida igual à gravada não se apaga e recria (migration
    `20261217600001`). Prova: `tests/auditoria-o-cancelamento-da-venda-e-o-que-nao-mudou.test.ts`,
    `e2e/procedimento-quem-realiza.spec.ts`.
  - **A 39ª simulação** (decisão do Claude, 27/11; AD-13): quem realiza o
    procedimento diz quem e de qual — "Tirou Damião de quem realiza Limpeza de
    pele" / "Marcou Damião em quem realiza Limpeza de pele" (várias de uma vez,
    "Damião e Leontina"). O gatilho de `procedure_professionals` passa a
    guardar `user_id` e `procedure_id` (a chave da tabela pareia o UPDATE;
    migration `20261218500001`); a gravação de antes, sem os ids, diz "Tirou
    uma pessoa de quem realiza o procedimento". A conta tem nome: "Remarcou o
    vencimento da despesa Aluguel da sala: 10/12/2026 → 20/12/2026" (sem a
    descrição lida, "do lançamento") e "Estornou a despesa Aluguel da sala
    (R$ 2.000,00 · Boleto)". Prova:
    `tests/auditoria-quem-realiza-e-o-nome-da-conta.test.ts`.
  - **A 40ª simulação** (decisão do Claude, 27/11; AD-13, AD-14, AD-15, AD-22):
    a `data_de_referencia` do lançamento (gerada) é derivada como o
    `aconteceu_em` — não conta como o que a pessoa mudou, e a remarcação do
    vencimento volta a dizer a conta (no lançamento editado ela segue com o
    antes e o depois); a permissão diz o módulo pelo nome da tela de Cargos
    (`MODULE_LABELS`, todos os módulos); a ficha de saúde que a equipe grava no
    prontuário é "Preencheu a ficha de saúde de X" (pelo link, "Respondeu a
    ficha de saúde") — o gatilho diz, no INSERT de `medical_records`, que a
    ficha veio junto, só o nome da coluna (migration `20261219100001`; a
    gravação de antes segue "Criou o prontuário"); "Confirmou o agendamento de
    X", "Fez o check-in de X", e o início e a conclusão gravados sozinhos são
    "Iniciou / Concluiu o atendimento — X"; cada parte com o seu plural
    ("Criou 2 regras e apagou 1 regra de comissão"; R40, o Heitor, 27/11:
    "Cada parte com o seu plural (a proposta)"); o "Salvar acessos" de um cargo
    que já existe é "Mudou os acessos do cargo X (N permissões)" (R39, o
    Heitor, 27/11: "'Mudou os acessos do cargo X (N permissões)' (a
    proposta)"); o `max_vezes` da
    maquininha é "parcelar no crédito até"; o início ou a conclusão que fecha a
    ficha pendente é "Concluiu o atendimento — X" (a resposta fica no detalhe;
    sem eles, a resposta segue o fato). Prova:
    `tests/auditoria-o-fato-da-agenda-da-ficha-de-saude-e-do-cargo.test.ts`.
  - **A 41ª simulação** (decisão do Claude, 28/11; AD-05, AD-12, AD-13, AD-20,
    AD-22; DA-11):
    - o que a cliente fez pelo app é dela, com o nome: o gatilho grava "A
      cliente, pelo portal" e a ficha dela naquela rede (`ator_cliente_id`); a
      leitura diz "Alzira Souza, pelo app" (o nome dessa ficha, lido agora — vale
      para as linhas antigas também); a entrada no sistema, só o nome;
    - o que repete o MESMO ato em outra ida ao banco (a resposta da ficha grava
      o prontuário, o pendente e o link à parte; o documento gerado de novo; o
      PDF assinado), da mesma pessoa, até 2 min depois, entra na gravação
      anterior (`comAsRepeticoesJuntas`) — era a mesma frase duas vezes;
    - enviar e tirar do app são o fato: "Enviou ao app uma foto clínica" /
      "Tirou do app uma foto clínica". O gatilho de `client_documents` passa a
      guardar só o `enviado_em` (a data do envio, sem conteúdo do anexo;
      migration `20261220200001`); a gravação de antes diz "Mudou o envio ao
      app de …";
    - a assinatura é o fato: "Assinou o documento X — Cliente" (pela cliente)
      e "Colheu a assinatura de Y no documento X" (pela equipe, que é quem
      agiu); o PDF assinado sozinho, "Gerou o PDF assinado do documento X". Na
      menor, quem assinou é o da evidência: "Marta Lima, responsável legal de
      Beatriz Lima, pelo link" (`assinaturasDosDocumentos`, só o nome).
    Prova: `tests/auditoria-a-cliente-pelo-app-a-gravacao-repetida-o-envio-e-a-assinatura.test.ts`.
  - **A 44ª simulação** (decisão do Claude, 28/11; AD-12, AD-13, AD-14):
    - a preparação do pacote da LGPD ("em preparo" e "pronto", que
      `processExportRequest` grava noutra ida ao banco) do MESMO pedido, da
      mesma pessoa, até 2 min depois, entra na gravação que criou o pedido ou
      decidiu o prontuário (`comAsRepeticoesJuntas`): a liberação e a recusa
      eram três linhas, duas "Editou o pedido de LGPD (situação…)". A frase é a
      do pedido ("Liberou o prontuário no pedido da LGPD de X"); a preparação
      fica no detalhe. A do cron (o sistema) fica à parte;
    - o pedido que um membro cria é a exportação pela ficha (LG-10: a cliente
      pede pelo app): "Exportou os dados da cliente, com o prontuário — X" /
      "sem o prontuário" (o `medical_status` que o gatilho guarda); era "Criou
      o pedido de LGPD".
    Prova: `tests/auditoria-a-lgpd-numa-linha-pelo-fato.test.ts`.
  - **A 54ª simulação** (decisão do Claude, 01/12; AD-20, DF-02):
    - a geração do documento só entra na gravação que o criou quando essa
      gravação diz o documento: a venda do pacote (cria ou adota o contrato e
      os puxados) ou a gravação só de documentos (o contrato colhido antes da
      venda, o do plano no PDV, a troca de versão). Os documentos que nascem
      no agendamento ("Agendou X para …") têm cada um a sua linha, "Gerou o
      documento X" (D8; `levaAGeracao`). A geração repetida junta-se à
      geração ou à assinatura de antes, nunca à gravação que criou o
      documento (`comAsRepeticoesJuntas`);
    - a assinatura no papel é "Registrou a assinatura no papel de Y no
      documento X" (A11; na menor, a responsável legal da evidência), como o
      /verificar e o PDF dizem (`frasesDaAssinatura`). O canal se lê agora,
      da evidência (`document_signatures.channel`, `canaisDasAssinaturas`, com
      o nome em `assinaturasDosDocumentos`); sem ele, segue "Colheu a
      assinatura".
    Prova: `tests/auditoria-a-geracao-do-agendamento-e-a-assinatura-no-papel.test.ts`.
  - **A 62ª simulação** (decisão do Claude, 02/12; AD-12, AD-13):
    - agendar a sessão do pré-pago cria o agendamento e liga a sessão a ele
      noutra ida ao banco, na mesma requisição (`ligarCredito`); a ligação (só
      o `appointment_id`), da mesma pessoa, até 10 s depois, entra na gravação
      que CRIOU aquele agendamento (o `appointment_id` guardado é o registro do
      "criou"; `comAsRepeticoesJuntas`): uma linha, "Agendou X para …", e a
      ligação no detalhe (era também "Editou a sessão pré-paga (agendamento)";
      A5). O "Usar o pré-pago" num agendamento que já existia fica na linha
      dele. O gatilho de `procedure_sale_units` passa a guardar o
      `appointment_id` (migration `20270111100002`); a gravação de antes, sem
      ele, não se junta. Prova: `tests/auditoria-a-sessao-pre-paga-agendada.test.ts`;
    - a sala do procedimento diz qual e de qual: "Marcou a sala Sala 2 em
      Marabá para Peeling" / "Tirou a sala … de Peeling" (a unidade da sala
      lida agora, `unidadesDasSalas`). O gatilho de `procedure_rooms` passa a
      guardar `room_id` e `procedure_id` (só os ids; migration
      `20270111100001`); a gravação de antes diz "Marcou uma sala para o
      procedimento" (era "Criou a sala do procedimento"; A6). Prova:
      `tests/auditoria-a-sala-do-procedimento.test.ts`.
  - **A 63ª simulação** (decisão do Claude, 02/12; AD-13, AD-14):
    - a situação da campanha é o fato: "Ativou / Pausou / Arquivou a
      campanha X" e, quando ela sai (a imediata no "Ativar", a agendada pela
      rotina), "Enviou a campanha X" — era "Editou a campanha X (situação)".
      A situação vem do que o banco grava (`ACTIVE`, `PAUSED`, `ARCHIVED`,
      `COMPLETED`; A4). A de todo ano segue ativa, e a rotina grava só a
      última execução e as enviadas: também "Enviou a campanha X" (era
      "Editou a campanha X (última execução e enviadas)");
    - o insumo do procedimento diz qual e de qual: "Pôs o insumo Ácido
      hialurônico (1 ml) em Preenchimento labial", "Tirou o insumo … de …",
      "Mudou a quantidade do insumo … em …: 1 ml → 2 ml" (a medida lida agora).
      O gatilho de `procedure_products` passa a guardar `procedure_id` e
      `product_id` (só os ids; migration `20270112200001`); a gravação de antes
      diz "Pôs um insumo no procedimento" (era "Criou o insumo do
      procedimento"; A5). Pôr e tirar juntos segue "Criou 3 insumos e apagou 3
      insumos do procedimento" (R40). Prova:
      `tests/auditoria-a-situacao-da-campanha-e-o-insumo-do-procedimento.test.ts`.
  - **A 68ª simulação** (decisão do Claude, 03/12; AD-04, AD-08, AD-13, AD-19):
    - a exclusão da própria conta: "Excluiu a própria conta" (D5; o como
      está em "Excluir a própria conta, a equipe");
    - salvar o plano que só regrava as sessões (sem mudar o plano) diz o
      saldo: "Tirou 1 sessão do plano de tratamento (agora 2 sessões) —
      Cliente", "Pôs 1 sessão no plano de tratamento (agora 3 sessões)" ou
      "Editou as sessões do plano de tratamento (2 sessões)" (era "Criou 2
      sessões do plano e apagou 3"; D6). Com o plano na gravação, segue a
      frase do pai (A4 da 67ª);
    - o "Desfazer perda" é "Desfez a perda de N X" (a perda ao contrário,
      quantidade positiva; era "Registrou a perda"; A7);
    - o estoque mínimo mudado na unidade entra: "Mudou o estoque mínimo de X
      em Y: de 2 para 5 frascos" (A7). `branch_product_stock` segue sem o
      gatilho da Auditoria (o saldo é derivado e muda a cada movimento; um
      gatilho de comando ali montaria as tabelas de transição em todo
      movimento). O mínimo passa por dois gatilhos de LINHA: a edição, só com
      `min_stock` no SET e mudado; a linha criada (o "Salvar mínimo" na
      unidade sem a linha do produto), só quando o mínimo não é o herdado do
      cadastro, com o "de" = o mínimo do cadastro. Eles gravam o fato em
      `private.minimos_do_estoque`, e a Auditoria é dessa tabela (migration
      `20270117100002`). Prova:
      `tests/auditoria-a-exclusao-o-plano-e-o-estoque-da-68.test.ts`.
  - Prova: `tests/atritos-da-15.test.ts`, `e2e/auditoria-atritos-da-15.spec.ts`.
- **A falha do registro não derruba a gravação.** O gatilho segura o erro,
  grava uma linha `incompleto` (quando acha a rede) e deixa um WARNING no log:
  trancar a venda porque o registro dela falhou seria pior; calar esconderia o
  buraco — a linha incompleta aparece na tela como "(registro incompleto)".
- Prova: `e2e/auditoria.spec.ts` (o registro, o ator pela sessão e pelo
  servidor, o suporte, o texto clínico ausente, a imutabilidade, a sessão que
  não lê, a permissão, a tela, os filtros, as unidades, o CSV, a paginação).

### A Equipe da rede com ?unidade= (D3 da 53ª; decisão do Claude, 30/11)

- O `/admin/team` aceita o drill-down da rede `?unidade=<id|slug>` (CLAUDE.md §6):
  a unidade da URL, entre as da rede (`unidadesParaLer`) e ao alcance, vira o
  filtro de unidade (`unidadeDoFiltroDaEquipe`, `lib/equipe/unidade-do-filtro.ts`);
  a de outra rede ou fora do alcance não recorta nada. O `?branch=` do filtro
  da tela segue valendo e vence, e escolher a unidade no filtro tira o
  `?unidade=`. Era a única tela da rede com a versão da unidade que lia só
  `?branch=` (os Relatórios aceitam os dois). Prova:
  `tests/equipe-da-rede-filtra-pela-unidade-da-url.test.ts`, `e2e/equipe-varias-unidades.spec.ts` ("D3 da 53ª").

### Excluir a própria conta, a equipe (R86, 2026-12-03)

- O Heitor, 2026-12-03: "precisamos adicionar a exclusão de conta" (a Google
  Play exige excluir de dentro do app e por uma página pública); R86: "Exclui
  pelo app, com essas travas (a proposta)". A cliente está em
  `docs/regras/crm-inbox.md` (R85).
- Em "Trocar senha" (`/update-password`), o membro ativo vê "Excluir minha
  conta" (fora da troca inicial `primeiro=1` e da sessão de suporte;
  `exclusaoDaEquipe`, `lib/conta/quem-exclui.ts`). Pede a senha de novo e
  apaga o login (`excluirMinhaConta`, `actions/conta.ts`: a action não recebe
  id, apaga o login da SESSÃO).
- Depois disso a pessoa fica desativada na rede (`is_active` falso e
  `users.conta_excluida_em`), e o nome dela continua no que ela fez (agenda,
  atendimentos, comissões, Auditoria). A autorização de suporte que ela deu cai
  junto; os aparelhos dela saem (`push_tokens`).
- O aviso `equipe.conta_excluida`, que abre a Equipe, vai às Admins ativas
  e a quem tem a Equipe em Gerenciar e ALCANÇA a pessoa, pela mesma regra da
  Equipe (`alcancaOMembro`): de quem é de uma unidade, a quem tem essa
  unidade (ou a rede inteira); de quem é da rede inteira, só a quem também é
  (`quemRecebeOAvisoDaExclusao`, `lib/conta/quem-recebe-o-aviso.ts`; decisão
  do Claude na revisão de 03/12, a mesma regra que a Equipe já aplica). Ali a linha dela diz "Conta
  excluída" e, no lugar do "Reativar", tem o "Repassar": a mesma janela do
  Desativar, que repassa os agendamentos futuros e as oportunidades abertas
  (`repassarDoMembroExcluido`, `aplicarRepasse`). O "Reativar" recusa quem
  excluiu a conta (o login não existe mais).
- **A última Admin ativa da rede não exclui** (a rede ficaria sem ninguém com
  acesso total): a tela troca o botão pela linha "fale com o BellarisOS pela
  Ajuda", e o banco recusa (`ultima_admin`). Para encerrar a rede, é pela
  Ajuda. A trava da última Admin é UMA para excluir, trocar o cargo e
  desativar: o gatilho `users_ultima_admin` (antes de mudar `is_active`,
  `role_id` ou `tenant_id` de uma Admin ativa) pega o advisory lock
  `admins_da_rede:<rede>` e confere, na mesma transação da gravação. Sem ele,
  com duas Admins, uma excluía a própria conta enquanto rebaixava a outra em
  outra aba, e a rede ficava sem Admin. `updateTeamMember` e
  `deactivateTeamMember` seguem conferindo antes (a frase e a pergunta do
  rebaixar) e traduzem o `ultima_admin` do banco na mesma frase.
- As travas: a senha com limite por conta (5 em 15 minutos,
  `conta_exclusao_tentar`, tabela `private.exclusao_de_conta_tentativas`;
  J-68), a sessão de suporte não exclui conta de ninguém (a action e o banco,
  `suporte_ativo`), e tudo é UMA transação no banco (`conta_excluir`, só o
  service_role executa; migration `20270116500001`). Nada clínico nem
  financeiro se apaga, nem por cascata. As chaves para `auth.users` nas
  migrations são `notification_campaigns.created_by` (`on delete set null`) e
  `procedure_price_history.changed_by` (de 20260620000003, sem `on delete`; no
  banco de produção a coluna é `text` sem a chave). A migration passa toda
  chave de `public` para `auth.users` a `on delete set null` quando a coluna
  aceita nulo, e avisa na aplicação quando não aceita.
- **O e-mail sai junto** (a R86 aprovada: excluir "apaga o login (o e-mail e a
  senha)"; o nome fica no que a pessoa fez, o e-mail é dado do login). Como
  `users.email` é NOT NULL, `conta_excluir` grava no lugar o marcador
  `conta-excluida-<id do membro>@excluida.invalid`, sem dado pessoal e único
  (`emailDeContaExcluida`, `lib/conta/email-do-membro.ts`). A Equipe não o
  mostra nem o busca (`emailParaMostrar`). Com isso o
  `users_tenant_id_email_key` fica livre, e a rede pode cadastrar a pessoa de
  novo com o mesmo e-mail, como membro novo (outra linha, outro login).
- Prova: `tests/exclusao-de-conta.test.ts`, `e2e/conta-exclusao.spec.ts`
  (escrito, não rodado).
- **A sessão aberta em outro aparelho cai na hora** (D1 da 68ª, pela R85 e
  pela R86: "o acesso ao app acaba"; o meio é decisão do Claude, 03/12). O
  token que já estava no navegador é um JWT e vale até vencer (até 1 h); por
  isso o login apagado se barra em três pontos, sem perguntar ao Auth a cada
  requisição:
  - o contexto (`buildContext`): o membro em cache traz a marca
    `conta_excluida_em` (`contaExcluida`), e a cliente (com a marca
    `client_id` no token) fica sem ficha nenhuma ligada ao login; o login sem
    `role` nem `client_id` (o cadastro novo, antes das claims) não cai aqui.
    A exclusão expira os dois caches, e página, action e
    `/api` levam a `/excluir-conta?feito=1` (`DEPOIS_DE_EXCLUIR`,
    `lib/conta/depois-de-excluir.ts`);
  - a rota do token (`/api/auth/token`, `rota-do-token.ts` no núcleo)
    pergunta ao Auth se o login do token existe (`admin.getUserById`, pelo
    cliente de serviço): é pedida pouco (o navegador renova um minuto antes de
    vencer). Sem login (`user_not_found`), 401; só o Auth fora do ar dá 503,
    sem o token. A pergunta nunca vai pelo cliente dos cookies: o `getUser`
    do auth-js, quando o Auth não acha a sessão (a senha trocada pelo admin
    derruba as sessões do login), apaga os cookies na resposta, e quem tinha o
    login vivo perdia a sessão (o E2E da 68ª contra o build);
  - o Realtime e o PostgREST com o token velho: toda tabela da publicação
    `supabase_realtime` (só sinais) tem a política RESTRITIVA `login_vivo`
    (`private.login_existe()`, migration `20270117100001`), e o login apagado
    não lê nem recebe sinal nenhum. A migration percorre a publicação só ao
    ser aplicada: tabela que entrar no Realtime depois precisa da política na
    migration dela. A trava é `e2e_realtime_sem_login_vivo()` (migration
    `20270117100003`), que lista a tabela da publicação sem ela, e o E2E exige
    a lista vazia.
  Prova: `tests/conta-excluida-a-sessao-aberta-cai.test.ts`,
  `tests/conta-excluida-o-token-recusa.test.ts`,
  `tests/conta-excluida-o-realtime-recusa.test.ts`,
  `e2e/conta-exclusao-sessao-aberta.spec.ts` (escrito, não rodado).
- **A Auditoria diz o fato** (D5 da 68ª, AD-13; decisão do Claude, 03/12):
  "Excluiu a própria conta", na linha do membro (a marca
  `conta_excluida_em`) e na da ficha da cliente (o login tirado pela própria
  cliente), com quem agiu = a própria pessoa. O gatilho acha a ficha de quem
  agiu também pelo login de ANTES da gravação, na ficha que a gravação muda
  (`conta_excluir` tira o login da ficha, e a linha saía "O sistema";
  migration `20270117100002`). A gravação de antes não se altera (AD-09).
  Prova: `tests/auditoria-a-exclusao-o-plano-e-o-estoque-da-68.test.ts`.

### Webhooks do sistema (2026-12-09)

Desenho em `docs/superpowers/specs/2026-12-09-webhooks-do-sistema-design.md`. A plataforma avisa uma URL de fora quando
uma rede assina. O primeiro uso é a Escala SaaS (marketing do BellarisOS). A URL e o token dela moram só na aba, nunca no
repositório.

- **O evento "a rede assinou"** é a primeira fatura paga da rede (`CONFIRMED`, `RECEIVED` ou `RECEIVED_IN_CASH` em
  `subscription_invoices`, fora as removidas), uma vez por rede, para sempre. Nasce no gatilho
  `private.webhooks_rede_assinou`, na mesma transação que grava a fatura (só `assinatura_aplicar_cobranca` grava a
  situação: webhook do Asaas, reprocesso do cron e reconciliação passam pelo gatilho). Não dispara na segunda fatura em
  diante, na rede que cancelou e voltou, na cortesia (não tem fatura), na rede `[sim]`, nem para o webhook desligado ou
  criado depois do pagamento. Quem paga e depois cancela conta; estorno não manda nada (decisões do Claude, pela fala do
  Heitor "quem realmente contratou").
- **Rede `[e2e]`** só casa com webhook de nome `[e2e]…`, e webhook real nunca recebe rede `[e2e]` (decisão do Claude,
  09/12, a partir de "quem realmente contratou": o E2E roda no banco da produção).
- **A carga** (`name`, `email`, `phone`, `custom_fields`) é montada no gatilho e guardada: o reenvio manda o mesmo que a
  primeira tentativa. `name` e `email` vêm do primeiro membro com o cargo de sistema Admin da rede (`created_at, id`; sem
  ele, o nome da rede); `phone` é o `users.phone` dele ou o `tenants.phone`, só dígitos, sem o 55 (vazio se não houver);
  `custom_fields."Plano escolhido"` é o nome do plano do `agendado` da assinatura ou, sem ele, do `plan_id` (quem assina no
  teste tem o plano no `agendado` até o cron aplicar). Um `plan_id` do `agendado` que não seja uuid é ignorado, e o
  pagamento nunca falha por isso.
- **A fila** é `platform_webhook_envios` (uma linha por webhook, rede e evento; `webhook_id` vira nulo se o webhook é
  apagado, e o nome fica em `webhook_nome`). RLS sem política, mais as restritivas do suporte. O envio pega a linha por
  `webhooks_reivindicar(p_limite, p_http_local)` (`skip locked`; reivindicação com mais de 5 min vale como abandonada).
  ⚠️ A escolha das linhas mora num `with ... as materialized`, nunca num `in (select ... limit ... for update skip
  locked)` do próprio update: o Postgres refaz a subconsulta a cada linha, leva mais que o limite e trava linha que não
  entrega (28/12, migration `20270218100001`).
  Só o build do E2E (`WEBHOOKS_HTTP_LOCAL_TESTE=1`) reivindica `http://127.0.0.1`; em produção só `https://`.
- **O POST** (`apps/sistema/lib/webhooks/enviar.ts`) espera até 10 s. 2xx é `enviado`. Qualquer outra coisa soma uma
  tentativa e espera 5 min, 30 min, 2 h, 6 h, 24 h; na sexta falha a linha vira `falhou`. A entrega é "pelo menos uma
  vez": uma gravação de resultado perdida, ou um tempo esgotado em que o receptor chegou a gravar, pode repetir o lead
  (decisão do Claude, aceitável para lead).
- **`urlPermitida`:** só `https`. Recusa `localhost`, `*.localhost`, `*.internal`, `*.local` e IP literal de loopback,
  privado ou link-local, sem resolver DNS. Endereço recusado na hora de enviar vai direto a `falhou`, sem POST.
- **Quando roda:** no `after()` da rota do webhook do Asaas (a Escala recebe em segundos) e no job `webhooks`
  (`/api/cron/webhooks`) de `scripts/cron.mjs`, de hora em hora no `PADRAO`, e de 5 em 5 minutos no
  Automations Cron (`CRON_JOBS=automacoes,webhooks`, com o `SISTEMA_URL` como referência ao do Notification Cron; o
  Heitor, 17/12: "pode mudar a variável no Railway"). Sem o `SISTEMA_URL`, o job é pulado com aviso.
- **A aba** `/webhooks` do sistema: o ADMIN cadastra, edita, liga, desliga, envia teste e apaga; o GERENTE só vê. O
  "Enviar teste" posta uma carga de exemplo (`name` "Teste do BellarisOS"), fora da fila. Os 50 envios mais recentes
  mostram "Webhook apagado" (envio de webhook que não existe mais) e "Webhook desligado" (pendente de webhook desligado,
  que não sai). O Reenviar só aparece no `falhou` de webhook que existe e está ligado, e a action recusa os outros
  ("apagado", "desligado"); o reenvio volta à fila com as tentativas zeradas. Tudo grava na Auditoria da plataforma
  (`webhook.criado`, `.editado`, `.apagado`, `.teste` e `.reenviado`, este só da plataforma).
- **A URL fica como foi digitada e aparece inteira** (o Heitor, 09/12: "o token é só pra eles identificarem que nós que
  enviamos, não tem necessidade de guardar coisa em variavel de ambiente").
- **Limpeza do E2E:** `varrerSobras` apaga os webhooks `[e2e]` com mais de 1 h e os envios deles.
- **A fila é global:** o spec que a lê filtra pelo que é do próprio caso (webhook e rede), senão pega linha de outro spec.
- **Provas:** `e2e/sistema-webhooks-banco.spec.ts` (gatilho, carga, `[sim]`, `[e2e]`, reivindicação, varredura),
  `e2e/sistema-webhooks-envio.spec.ts` (o POST, as novas tentativas, `falhou`, rota do Asaas e cron contra o build),
  `e2e/sistema-webhooks.spec.ts` (a aba, as permissões, o Reenviar) e `apps/sistema/tests/webhooks-envio.test.ts`
  (esperas, `urlPermitida`, `enviarPendentes`).

### Custos (2026-12-26)

O Heitor, 26/12: "la no admin do sistema, alem dos custos com o copilot, temos como ter os custos da infra toda? com
railway e supabase?". Desenho em `docs/superpowers/specs/2026-12-26-custos-da-infra-design.md` ("aprovado"). A aba
`/custos` do sistema mostra o mês por fornecedor, o total, o custo por rede pagante e o histórico. O ADMIN lança; o
GERENTE vê.

- **O mês do custo é o do dia em que a fatura fecha**, em Brasília. O total em reais usa a `COTACAO_DOLAR`. O custo por
  rede é o total ÷ as redes pagantes no fim do mês (`pagantes_fim` do `plataforma_relatorio_comercial`).
- **O que falta é "—" com o motivo**, e o total diz "falta a Railway". Nunca zero, nunca o valor de outro mês.
- **O digitado vale sobre o lido** (`platform_custos`, um por serviço e mês, sem diferença de maiúscula). Apagar devolve
  o lido. Lançar, editar e apagar ficam na Auditoria da plataforma (`custo.*`).
- **Railway:** o serviço Custos Cron (`scripts/custos-railway.mjs`, `infra.md`) lê uma vez por dia e entrega só os
  números em `POST /api/cron/custos-railway` (`platform_custos_railway`, uma linha por ciclo). A chave da Railway também
  altera e apaga serviços: só aquele serviço a tem. Ciclo aberto = o consumo do projeto pela tabela de preços; fechado =
  a fatura da conta rateada pela parte do BellarisOS no consumo (decisão do Claude, 26/12: a conta tem outro projeto).
  Fatura a mais de 25% do consumo calculado não serve para ratear, e vale o "calculado". Corpo que não fecha é recusado
  inteiro, também o que traz o projeto sem consumo, e o último valor bom continua; a fatura que some da resposta não
  desfaz a que entrou. A Railway não responde ciclo que começou há mais de 90 dias. Ciclo aberto lido há mais de dois dias ganha o selo "Lido em".
- **Supabase:** lido pelo sistema na API v2 de cobrança (experimental), cache de 1 h, com uma chave só de leitura da
  cobrança. Da fatura sai o servidor dos outros projetos da organização; a mensalidade, o crédito e o consumo com
  franquia ficam com o BellarisOS (decisão do Claude, 26/12). A fatura avulsa (longe do aniversário do ciclo) soma no
  mês dela, sem esconder o ciclo aberto. Campo, preço ou desconto que a conta não reconhece dá "—".
- **Supabase calculado** (26/12; o Heitor: "quero leitura automatica", e "pode fazer" à conta): em 26/12 a API de
  cobrança respondia "This endpoint is not available yet" com a chave certa. Enquanto a fatura não vem, vale US$ 25 do
  plano + as horas do nosso servidor − US$ 10 de crédito (`lib/custos/servidor-do-supabase.ts`), com a origem
  "calculado". O tamanho é o limite de conexões do próprio banco, anotado uma vez por dia pela entrega do Custos Cron
  (`custos_anotar_servidor()` → `platform_custos_servidor`); o dia sem leitura vale o anterior. Ciclo que começou antes
  da primeira leitura, ou tamanho desconhecido, dá "—". A fatura vale sobre o calculado assim que a API abrir. Plano,
  preço e dia do ciclo são constantes do arquivo: mudou no Supabase, muda lá.
- **OpenAI:** a mesma leitura da aba Copilot (`custoRealDaOpenai`); sem a chave, o estimado, com a rede `[sim]` junto,
  porque é a fatura.
- Prova: `apps/sistema/tests/custos-*.test.ts` e `e2e/sistema-custos.spec.ts`.

### O monitoramento da infra (2026-12-31)

O Heitor: "eu quero um monitoramento de infra, com status dos serviços, conferidos a cada 5
minutos"; à proposta de usar o cron que já existe, com aviso por e-mail, "pode". Os limites
abaixo (duas falhas, 3 s, 15 min, os prazos das tarefas) são do Claude.

- **Quem mede** é o Automations Cron (`scripts/infra.mjs`, dentro do `cron.mjs`, job `infra`),
  a cada 5 minutos: os quatro apps, o banco (uma função pública que lê uma tabela), login,
  arquivos, tempo real, WhatsApp Web, Meta, Asaas, OpenAI e Resend. Os de fora são chamados sem
  chave, e qualquer resposta abaixo de 500 é estar no ar. Nada gasta, grava nem envia.
- **Quem grava e mostra** é o Sistema: `POST /api/cron/infra` e a página Infra, no menu principal. O
  GERENTE vê. Tabelas `platform_infra_rodadas` (31 dias), `_quedas` (ficam) e `_tarefas`.
- **Fora do ar é a segunda falha seguida** (`infra_registrar`); a primeira é "instável" e não
  avisa. A repetição de 30 segundos do script não conta como segunda. Lento (acima de 3 s)
  aparece na tela e não avisa.
- **O e-mail sai do script, nunca do Sistema**: assim existe aviso com o Sistema ou o banco
  fora. Um na queda, um na volta; só fica como avisado depois que o Resend aceita. Quando o
  Sistema não registra, o script espera 30 s, mede de novo e avisa direto, um por hora. O modelo
  (`htmlDoAviso`, no script, na moldura dos e-mails do teste) é o mesmo nos dois casos; o Sistema
  manda só as peças (`montarAviso`), e o texto puro vai junto.
- **Mais de 15 minutos sem conferência** aparece no topo da aba e no Início, e vira a queda
  "Conferência" na volta. O último resultado deixa de valer: os serviços ficam "sem conferir".
- **As tarefas agendadas**: o cron conta ao Sistema o que rodou. Atrasada é a que não dá certo
  há mais que o limite dela (`TAREFAS`, `apps/sistema/lib/infra/servicos.ts`). Job novo no cron
  entra ali: `apps/web/tests/infra-monitor.test.ts` trava.
- **O limite**: com a Railway inteira fora, o cron também para, e nada avisa. Isso só um
  monitor de fora cobre.
- Prova: `e2e/sistema-infra.spec.ts`, `apps/sistema/tests/infra.test.ts`,
  `apps/web/tests/infra-monitor.test.ts`.

### As Conversas do Sistema (2027-01-01)

O Heitor: "eu quero ter um chat whatsapp web no admin do sistema também, vou conectar um
numero só pra isso"; ao desenho (`docs/superpowers/specs/2027-01-01-conversas-no-sistema-design.md`),
"aprovado, pode escrever o plano e começar a construir". Os itens com (C) são do Claude,
aceitos com o desenho.

- **Um número só, da plataforma** (C), por QR code em Configurações → Geral. Não é caixa de rede
  nenhuma: mora em `platform_chat_numero` (o token cifrado), fora de `whatsapp_numbers` e do teto
  de conexões. Remover apaga a conexão no servidor do WhatsApp e mantém as conversas (C).
- **Quem pode**: o ADMIN lê, responde, liga à rede e conecta; o GERENTE só lê; o SUPORTE não
  entra. Conectar, desconectar, remover e trocar a rede vão à Auditoria, sem o texto; a rede não
  vê (`REGISTROS_SO_DA_PLATAFORMA`).
- **Toda mensagem entra por uma função do banco** (`chat_gravar`, `chat_escrever`), que segura uma
  trava, não repete a entrega (`externo_id` único) e junta numa conversa o contato que apareceu com
  e sem telefone. O eco do que se manda daqui vira a mesma mensagem, mesmo quando a resposta do envio
  se perdeu e ela consta como falha; o recibo só avança (`chat_situacao`).
- ⚠️ **Toda escrita nas três tabelas pega a mesma trava antes de tocar em qualquer linha**
  (`chat_travar`, gatilho BEFORE). Sem ela, receber e marcar como lida juntos dava deadlock, e a
  mensagem se perdia. Tabela nova do chat entra no mesmo laço da migration.
- **A conversa que se une a outra** deixa o endereço em `absorvidas`: ele abre a que ficou, e quem
  estava escrevendo não perde o texto. O recibo que chega antes da mensagem espera em
  `platform_chat_recibos` (um dia).
- **O 55 só se põe no telefone de cadastro** (`chat_formas(…, true)`). O do WhatsApp já vem com o
  país: o 51 9… do Peru viraria um número de Porto Alegre.
- **A resposta dada pelo celular entra** (`UazapiProvider.parseEnviada`), e zera as não lidas. O
  inbox da clínica continua descartando o que sai. Grupo, lista e canal ficam fora (C).
- **A rede se reconhece pelo telefone** dela ou de alguém ativo da equipe, com e sem o 9, só quando
  é uma. Com nenhuma ou várias, fica sem rede; as `[sim]` e `[e2e]` não se ligam sozinhas (C). A
  ligação feita à mão nunca é trocada (`ligada_a_mao`).
- **Não lidas são da equipe toda**: zeram quando um ADMIN abre ou quando alguém responde. Ler aqui
  não manda "lido" ao contato (C).
- **O envio que falha fica na conversa**, com o motivo e "Tentar de novo". Sem resposta em dois
  minutos, também.
- **O histórico** vem sozinho na primeira conexão e, depois, pelo botão: até 180 dias, 500 conversas e 300 mensagens por conversa, já lido e sem as
  mídias; trazer de novo não repete.
- **"Conversar"** (Em teste e página da rede) abre a conversa da rede, ou uma vazia com o telefone
  de quem a criou (senão, o da rede). Nada sai até alguém escrever.
- **A sessão só lê o sinal** (`platform_chat_sinais`, para ADMIN e GERENTE). Os arquivos ficam no
  bucket privado `platform-chat` e abrem por `/api/conversas/midia/[id]`, que leva a um link de uma
  hora; o documento sempre baixa.
- O webhook é `/api/webhooks/uazapi` do Sistema, autenticado pelo token da instância no corpo.
- Prova: `e2e/sistema-conversas.spec.ts`, `e2e/rls-conversas-do-sistema.spec.ts`,
  `apps/sistema/tests/conversas.test.ts`,
  `apps/web/tests/uazapi-enviada-ao-vivo.test.ts`.

### O aviso de versão nova (2026-12-23)

O Heitor, 23/12: "tambem seria bom avisar quando uma nova versao esta
disponivel com um botao para atualizar, que recarrega a pagina
automaticamente". `AvisoDeVersao` (`components/shared/`) está nos portais da
rede, da unidade e da cliente (e nos apps, que são os mesmos portais): compara
a versão que desenhou a página (o `BUILD_ID` do servidor, `lib/versao/`) com a
de `/api/versao`, a cada 5 minutos e ao voltar para a aba. **O aviso nunca
recarrega sozinho**: só o clique em "Atualizar", para não perder o que está
sendo digitado. Fechado, volta na próxima publicação. O sistema e o suporte
ficam de fora. ⚠️ O próprio Next recarrega a página na troca de tela (e no
`router.refresh()`) quando o build mudou; isso já era assim, e o aviso cobre
quem fica parado numa tela. Prova: `e2e/tour-novidades-e-versao.spec.ts`,
`tests/versao-nova.test.ts`.

### O tour do sistema (2026-12-14)

O Heitor, 14/12: "O assistente de configuração para na primeira unidade, o
resto é um tour pelo sistema, mostrando e explicando as funcionalides, mas sem
configurar nada." E a forma: "o guia leva para pagina e apresenta com
highlights e cartoes". Desenho em
`docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md`.

- **O fim do setup leva ao tour.** O "Tudo pronto!" oferece "Conhecer o
  sistema" (abre o painel com `?tour=1`) e "Acessar o painel" (pula: grava
  `pulado`). A lista de próximos passos saiu.
- **As paradas saem do menu que a pessoa vê** (`paradasDoTour`,
  `lib/tour/paradas.ts`, a partir de `menuDaRedeFor` / `menuDaUnidadeFor`):
  quem não tem o módulo não vê a parada. Ordem: as boas-vindas, as telas do
  menu, e o topo (busca, avisos, Ajuda e, com ele, o Copilot). O texto e as
  marcas de cada tela moram em `PARADAS`.
- **No portal da unidade, a tela que só existe na rede vira só cartão**
  ("Fica no portal da rede."): o tour não leva a pessoa a outro portal.
- **O destaque se prende a `data-tour`** no elemento real da tela (o botão de
  criar, as abas, os filtros), que existe com a tela vazia.
  `tests/tour-marcas.test.ts` trava cada marca de `PARADAS`.
- **O estado é por pessoa** (`users.tour_estado`: `nao_visto`,
  `em_andamento`, `concluido`, `pulado`; e `users.tour_parada`). Abre sozinho
  só para `nao_visto`; os membros que já existiam em rede fora do teste
  nasceram `concluido` (migration `20270130100001`). Fechar no meio, ou clicar
  no menu, guarda a parada; "Conhecer o sistema", na Ajuda, retoma dela.
  Concluído num portal, não abre no outro. **Abre sozinho só depois de o
  servidor reivindicar** o `nao_visto` (`reivindicarTour`: troca por
  `em_andamento` só se ainda estava `nao_visto`): o estado que o layout
  passou pode ser velho (outra aba, o outro portal por prefetch), e as
  boas-vindas não aparecem duas vezes.
- **O andamento do tour não entra na Auditoria** (AD-04): `tour_estado` e
  `tour_parada` estão na lista que `private.auditar()` ignora, posta na mesma
  migration, antes de marcar os membros (`tests/tour-fora-da-auditoria.test.ts`).
- **O tour é acessório, como o sino**: a falha de ler o estado vale
  `concluido` (o portal abre, o tour não), e a de gravar volta como `{ error }`.
- **O teclado não rouba tecla da tela**: Esc fecha e as setas passam, mas não
  num campo editável, com um diálogo aberto ou com a tecla já usada pela
  página (`teclaDoTour`). O cartão das boas-vindas fica no canto da área do
  conteúdo, fora do menu.
- **Na sessão de suporte o tour não abre nem grava** (`gravarTour` recusa
  `ctx.suporte`, a cliente e quem não é membro da rede). A gravação é do
  servidor, pelo cliente de serviço, só na linha da própria pessoa.
- **O tour não configura nada**: os cartões só mostram e explicam. É a
  exceção do princípio 7 ao "texto que explica como a tela funciona" (CLAUDE.md
  §1): o texto fica no cartão do tour, nunca na tela.
- **As novidades** (o Heitor, 23/12: "seria bom", à pergunta se o sistema
  avisa das novidades quem já concluiu ou pulou o tour). Uma janela
  (`components/shared/novidades.tsx`): as telas que mudaram de um lado, a foto
  da escolhida do outro, e o botão que a abre. Não é o balão do tour: o cartão
  de canto da primeira versão foi recusado ("totalmente deslocada e feia",
  23/12). A lista mora em `lib/tour/novidades.ts`: **a entrega que muda o que a
  pessoa faz acrescenta uma linha**, com a foto da novidade EM USO em
  `public/novidades/<tela>.png` (`capturar-tour.mjs --novidades`); correção
  pequena, não. Só entram as telas do menu da pessoa.
  Aparece uma vez (`users.novidades_vistas_ate`, trocada por
  `reivindicarNovidades` antes de abrir), só para `concluido` e `pulado`, e
  nunca para quem entrou no sistema depois delas. Concluir ou pular o tour
  marca as de hoje como vistas. Não mexe em `tour_estado`; fora da Auditoria e
  da sessão de suporte. Prova: `e2e/tour-novidades-e-versao.spec.ts`.
- **As imagens** (`public/tour/<chave>.png`, até 400 KB, `tests/tour-imagens.test.ts`)
  são da Clínica Aurora, a rede de demonstração, capturadas por
  `scripts/capturar-tour.mjs` contra a homologação local.
- **Provas:** `e2e/tour.spec.ts`, `e2e/setup-retoma.spec.ts`,
  `tests/tour-estado.test.ts`, `tests/tour-paradas.test.ts`,
  `tests/tour-maquina.test.ts`, `tests/tour-reivindicar.test.ts`,
  `tests/tour-ler-estado.test.ts`, `tests/tour-teclado-e-marcas.test.ts`.

### Os vistos fora da lista da Conferência 2, etapa 9 (o Heitor, 17/12, fora da lista: "Corrigir")

Eram os "vistos fora da lista" de `docs/para-o-heitor.md` §82, que não feriam regra
escrita. Passam a ser regra:

- **O GERENTE que digita o endereço de uma tela do ADMIN** (`/redes/nova`) lê "Você não
  tem acesso a esta área", em português, no lugar da página: `app/(painel)/error.tsx`
  do sistema reconhece o `semAcesso()` pelo `digest`.
- **A passagem automática para o atraso** grava `assinatura.em_atraso` ("A assinatura
  ficou em atraso (automático)", `tipoDaMudancaAutomatica`); o registro de antes
  (`assinatura.alterada`, sem ADMIN, para `past_due`) se lê igual (`rotuloDoRegistro`).
- **Todo tipo de registro tem rótulo** (o Heitor, 17/12: "pode ... corrigir os rótulos da
  assinatura"): `registrarAutomatico` recebe `TipoDeRegistroDaPlataforma` (tipo novo
  sem rótulo não compila), e `tests/plataforma-rotulo-de-todo-registro.test.ts` varre o
  código que grava. O `assinatura.pela_rede` se lê pelo `dados.tipo` da decisão
  ("Pediu para descer de plano"). Eram crus `assinatura.pela_rede`,
  `agendado_aplicado`, `agendado_com_erro`, `cobranca_religada`,
  `cobranca_encerrada_pelo_cron` e `proporcional_orfao_removido`.
- **Quem fez, no registro da plataforma** (`autorDoRegistro`, nas três telas: Configurações
  → Suporte, a página da rede e a auditoria do sistema): a pessoa da plataforma pelo
  nome; o que a rede pediu (`dados.origem = 'clinica'`), pelo nome de quem pediu
  (`dados.ator.nome`); o resto, "automático". Era "Suporte" na rede e "automático"
  no sistema.
- **A aba Cargos é do plano** (`recurso: 'cargos'`, "Cargos personalizados"): fora dele,
  pedida pelo endereço, diz "A aba Cargos não está no plano da rede.", não a permissão.
- **O resumo do cargo** ("O que essa pessoa vai ver") conta o módulo fora do plano da rede
  como "Sem acesso" (`permissoesDoResumo`, `lib/cargos/fora-do-plano.ts`).
- **O CPF ou CNPJ da rede com cobrança no Asaas** (a cobrança ligada, ou pausada pela
  cortesia, que religa sozinha) não fica em branco: `editarRede` recusa "A rede tem
  cobrança no Asaas: o CPF ou CNPJ não pode ficar em branco.".
- **"O que pode usar"**, no bloco da assinatura do sistema, é o EFETIVO
  (`recursosEfetivos`): o limite de números de WhatsApp soma as conexões contratadas.
- **"Mudar plano" com o valor em branco** diz "Diga o valor mensal."; o valor que não é
  número segue "Valor inválido." (`recusaDoValorMensal`).
- **A Equipe e o cadastro dizem "A rede inteira"**, o mesmo nome.
- **Na Auditoria da rede:** o verbo concorda com o que voltou ao estoque ("2 un de Creme
  voltaram", a partir de 2 ou com mais de um produto); a venda de produto a receber diz
  o valor ("Vendeu 1 X, a receber (R$ 89,00) — cliente"); preencher a "Maquininha"
  vazia de fábrica (o "+ Adicionar maquininha" da rede que só tem ela) é "Criou a
  maquininha X" (o gatilho guarda as taxas e o limite de vezes desde
  `20270207900001`; a gravação de antes segue "Editou"); cancelar o agendamento Em
  atendimento é "Desistiu do atendimento de … (motivo: …)".
- **O rótulo em maiúsculas pequenas** (`.overline`) não tem traço: `docs/regras/design.md`.
- Provas: `apps/web/tests/plataforma-fora-da-lista.test.ts`,
  `apps/sistema/tests/plataforma-fora-da-lista.test.ts`.

---

### O uso das funcionalidades (2026-12-29)

O Heitor, 29/12: "planejar uma feature pra gente saber quais funcionalidades do sistema são mais usadas pelos
usuarios, pra saber o que é bom e o que é ruim, onde investir em dev ou nao"; e, ao desenho, "aprovado". Desenho em
`docs/superpowers/specs/2026-12-29-uso-das-funcionalidades-design.md`. A aba Redes → Uso (`/redes/uso`) mostra, de cada
funcionalidade, quantas redes têm, abriram, usaram e voltaram, quantas pessoas, e a leitura; a linha abre as redes
(`/redes/uso/<chave>`). ADMIN e GERENTE veem. Os cortes da leitura são decisão do Claude, aprovada no desenho.

- **O catálogo** (`packages/nucleo/src/lib/uso/catalogo.ts`) diz as telas que abrem cada funcionalidade e o que conta
  como uso. Funcionalidade do plano ou entrada de menu nova entra ali: `tests/uso-catalogo.test.ts` recusa a que
  ficar de fora.
- **Abriram**: `RegistroDeUso`, nos layouts da rede e da unidade, manda só a chave a `POST /api/uso`, que grava uma linha
  por dia, pessoa e funcionalidade em `uso_do_sistema`. O endereço não sai do navegador. O portal da cliente grava no
  layout dele, só com a rede. A sessão de suporte não grava. O cron `uso-retencao` apaga depois de 12 meses.
- **Usaram**: a Auditoria, as mensagens escritas no Inbox, as perguntas ao Copilot e o caixa, somados por
  `plataforma_uso()` (só o servidor). Conta o gesto, não o efeito: ficam de fora a baixa do atendimento, a comanda do
  agendamento, a despesa da compra de estoque, o que nasce com a rede (1 minuto) ou com a unidade (20 segundos), e o
  link de documento ou de ficha mandado pela conversa. Quando a mesma gravação nasce dos dois jeitos (a linha da
  evolução ao concluir, o voucher da indicação, a entrega do voucher de produto), a regra tem um `quando`, e a função
  olha o registro. Iniciar e concluir o atendimento não contam em nenhuma funcionalidade. O que se faz pelo Copilot conta só para ele; o que vem numa
  importação, só para as Importações.
- **Ficam fora**: `[sim]`, `[e2e]` e as redes internas (`platform_redes_internas`), que o ADMIN marca em Dados da
  rede. Marcar fica no registro da plataforma.
- A conta fica guardada por uma hora, e a tela diz quando foi feita. `usou_desde` olha 180 dias para trás.

## O que nunca fazer aqui

```
❌ Contar como uso o que o sistema grava sozinho, ou mandar o endereço aberto (ou o nome de alguém) para o registro de uso — só a chave do catálogo
❌ Fila que escolhe as linhas num `in (select … limit … for update skip locked)` do próprio update — é `with … as materialized` (a escolha se refaz a cada linha)
❌ Excluir conta por um id que chega do navegador, ou fora da transação conta_excluir (o login apagado é o da sessão, depois da senha e do limite)
❌ Route handler com efeito (encerrar, deslogar, gravar) que roda no pedido RSC/prefetch do Next — responda 200 sem RSC e deixe a navegação inteira agir (pedidoInternoDoNext)
❌ Redirecionar no proxy um pedido que não é GET com 307 (repete o POST da action numa tela que não a tem: "Failed to find Server Action", D17) — é `redirecionar`, 303
❌ Tela ou action de funcionalidade que é PARTE de um módulo (pacotes, inbox, campanhas…) sem assertRecurso, ou rotina sem tela sem redeTemRecurso
❌ Acrescentar chave ao catálogo de lib/planos/recursos.ts sem migration nova decidindo os planos e retratos que já existem
❌ Funcionalidade do plano que cubra o cashier (PDV) ou o audit (Auditoria) — são de todo plano (PL1; tests/planos-pdv-e-auditoria.test.ts trava)
❌ Dar a Auditoria a um cargo (matriz, action, seed, modelo) ou abrir a tela/leitura/CSV dela por can(ctx, 'audit') sozinho — é só da Admin da rede: assertAuditoria / podeVerAuditoria (2026-11-16)
❌ Tratar todo cargo de sistema (is_system) como "vê tudo": o "Não definido" também é de sistema e não abre nada — o "tudo" é só o Admin da rede, pela chave (ehCargoNaoDefinido, cargoEhAdminDaRede; item 20 de 18/11)
❌ Gravar retrato (tenant_subscriptions.recursos) fora de definirAssinatura/criarRede/aplicarPlanoAtual
❌ Gravar tenant_subscriptions.adicionais fora de assinatura_adicional_definir — nem na troca de plano (quem tira o que não cabe é o gatilho trg_retrato_sem_plano)
❌ Deixar a rede (p_valor_centavos null) aumentar adicional com preço especial
❌ Tela ou action que contrata adicional ou muda o plano sem conferir o app (useNoApp/ForaDoApp na tela, pedidoVemDoApp na action — o Heitor, 03/12)
❌ Link que abre a fatura do Asaas (pagar, ver fatura) à vista no app, ou frase que mande pagar no computador (o Heitor, 03/12, R88)
❌ Ler valor_centavos como a mensalidade — é a base; o que se cobra é valor_total_centavos (plano + adicionais, com cortesia e desconto)
❌ Calcular desconto ou cortesia fora de lib/planos/condicoes.ts / private.valor_com_condicao (as duas contas têm de bater)
❌ Gravar tenant_subscriptions.condicoes fora de assinatura_condicao_definir (o vencimento é assinaturas_encerrar_condicoes_vencidas)
❌ Levar valor ao Asaas pelo app da rede (ele não tem a chave) — é o sistema, por /api/interno/levar-valor ou pelo cron
❌ Mudar plano, adicional ou cancelamento da rede fora de assinatura_rede_pedir
❌ Calcular o proporcional ou decidir subir/descer fora de private.assinatura_rede_decidir (a tela e a gravação têm de ler a mesma conta)
❌ Aceitar valor no pedido da rede ao sistema (/api/interno/assinatura recebe o pedido; o valor sai do banco)
❌ Decidir limite ou funcionalidade pelo retrato cru quando há adicional — é o efetivo (recursosEfetivos, getCachedRede)
❌ Decidir se a verificação em duas etapas é pedida fora de verificacaoPendente (ou cachear a opção: o outro host não a veria mudar)
❌ Mandar e-mail pelo Auth (convite, reenviar acesso) e descartar o { error } — a tela diria "enviado" com o e-mail parado no SMTP
❌ Deixar a marca da plataforma passar no app da rede (proxy, buildContext, login), ou página/action do sistema ou do suporte sem getPlatformContext
❌ Entrar na conta de um membro sem autorização vigente (suporte_sessao_abrir) ou entregar o token ao navegador antes de suporte_sessao_ativar
❌ Ação do suporte que fica PERMANENTE (membro, cargo, matriz, assinatura) sem bloqueioDoSuporte
❌ notifyClient dentro de after() sem notificadorDoCliente() (a pergunta "é suporte?" tem de começar na requisição)
❌ Confiar só no marcador de React cache para saber se é sessão de suporte numa action — é sessaoDeSuporteAtual (o token)
❌ Mexer numa autorização de suporte sem ler antes as sessões em curso (sessoesEmCurso) e expirar o cache delas
❌ Mostrar nota interna do chamado à rede, ou o suporte autorizar acesso por conta própria
❌ Deixar quem não é a Admin da rede autorizar o suporte (nem a si mesmo) — podeAutorizar lê ctx.isNetworkAdmin; revogar a própria conta continua livre (podeRevogar)
❌ Action do sistema sem getPlatformContext({ papel: 'ADMIN' }), ou página sem { verSistema: true } (o proxy é a primeira parede, não a única)
❌ Abrir uma action do sistema ao GERENTE (ele só vê) ou o suporte a ele — o alcance de cada papel é papelAlcanca
❌ Parte editável numa tela do sistema fora de um fieldset sistema-leitura (o Gerente veria o botão ativo)
❌ Pôr tela ou rota da plataforma no apps/web, ou código só da plataforma no núcleo (o app da rede não carrega a plataforma)
❌ Levar a sessão do atendente ao domínio do app da rede (o "entrar como" é o código de uso único; não há cookie de volta)
❌ /api/entrar sem conferir o Origin do PRÓPRIO painel (um script no app da rede abriria sessões pelo cookie do atendente)
❌ Montar URL de outro host a partir do pedido — é urlDoHost / urlDoAppDaRede (o ambiente)
❌ Mudar no sistema/suporte um cache que o app da rede guarda sem expirarNoAppDaRede (rede:, suporte-sessao:, user:)
❌ Abrir /api/interno/expirar a tag fora da lista fechada de lib/interno.ts
❌ Gravar evento da plataforma por emitirEvento (dispara automação da rede) — é gravarEvento
❌ Decidir "rede bloqueada" fora de lib/redes/situacao.ts (ou a cobrança religar uma rede DESLIGADA à mão — is_active é só do admin)
❌ Mudar plan_status ou is_active sem expirar a marca rede:<id> — aqui E no app da rede (o portão seguiria a situação velha)
❌ Mudar a situação da assinatura evento a evento no TS — é assinatura_aplicar_cobranca, por estado, no banco
❌ Criar rede fora de semearRede (o cadastro público e o sistema têm de nascer iguais)
❌ Dar à unidade nova o CNPJ da rede sem a pessoa escolher (cfg-01: vazio pergunta, com "Usar o CNPJ da rede" e "Criar sem CNPJ")
❌ Criar login do app da rede e gravar o vínculo (claims, users, rede) fora de comLoginNovo — o passo que falha deixa um login sem vínculo
❌ Criar cliente ou assinatura no Asaas sem procurar antes pelo externalReference (o Asaas aceita duplicado)
❌ Webhook do Asaas que responde diferente de 200 para o que já gravou (o Asaas repete e, com 15 falhas, pausa a fila)
❌ Mandar automação, campanha ou push ao paciente de uma rede bloqueada (redeEstaBloqueada)
❌ Action ou tela que grava configuração da rede toda sem recusaDaConfigDaRede / mexeNaConfigDaRede (é só da Admin da rede, 18/11 — "só pela conta admin"), ou decidir isso pela claim role, pelo rótulo do cargo ou pela abrangência (ctx.branchId)
❌ Chamar assinaturas_aplicar_regras em teste sem p_tenant (vale para as redes reais)
❌ Ler pela SESSÃO a unidade do membro que vem do banco (ctx.branchId) com .single(): com a claim velha a RLS a esconde e a tela dá 500 (D9 da 9ª) — é pelo servidor, com a rede
❌ Abrir a leitura da auditoria pela sessão, gravar nela fora do gatilho/da função, ou pôr nela o TEXTO de um registro clínico ou de credencial (só os nomes das colunas)
❌ Escrever pelo servidor com um cliente de serviço que não seja o createAdminClient (sem o x-bellaris-ator, a auditoria diz "O sistema" no lugar da pessoa)
❌ Dar RAILWAY_API_TOKEN ao Sistema, ao app da rede ou ao suporte (ela altera e apaga serviços): só o serviço Custos Cron, que não tem endereço na internet
❌ Mostrar zero, ou o valor de outro mês, no custo que não foi lido (é "—", com o motivo)
❌ Mandar o webhook de "a rede assinou" por fora da fila (`platform_webhook_envios`), ou gravar webhook com URL que `urlPermitida` recusa (só https, sem host interno; o `http://127.0.0.1` é só do build do E2E)
```
