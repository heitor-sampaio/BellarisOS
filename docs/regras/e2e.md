# E2E: a completa em duas metades e o apoio

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

## 15. E2E — a completa e o apoio

Os comandos e o "Qual E2E rodar" (só o que é novo em cada etapa; a completa,
só quando o Heitor pede) continuam no §15 do `CLAUDE.md`.

- **A completa roda em duas metades** (`e2e/grupos.ts`, 2026-09-30): os
  ISOLADOS em paralelo (2 workers; eram 3 até 2026-11-16, quando o Postgres da
  instância Small reiniciava sob o pico) e os COMPARTILHADOS, um por vez — no CI
  as duas JUNTAS, contra um servidor só (`E2E_SERVIDOR_PRONTO`); no
  `test:e2e:completa` local, em sequência (a máquina não aguenta quatro
  navegadores e o servidor). Isolado é o spec que cria a própria rede
  (`criarOutraRede`), não lê a rede real (`tenantId()`, `unidadesAtivas()`…),
  não usa a sessão padrão (o `page` do fixture é o admin da rede real) e não
  chama cron — `tests/e2e-grupos.test.ts` confere a lista. Juntas é seguro
  porque a varredura de sobras só leva `[e2e]` com mais de uma hora; e cada
  metade grava a sessão do admin no seu arquivo (`e2e/.auth/admin-<grupo>.json`).
  Spec que precisa da sessão do admin lê `test.info().project.use.storageState`,
  nunca um caminho fixo. ⚠️ As duas metades emitem o link do MESMO admin juntas:
  o link novo invalida o da outra, e o `global-setup` tenta de novo (era o que
  derrubava a metade inteira antes do primeiro teste).
  Spec novo com rede própria entra na lista; migrar um compartilhado
  para rede própria é o que encurta a suíte.
- **A rede de teste nasce de um script** (2026-11-13, com o banco zerado):
  `node apps/web/scripts/rede-de-teste.mjs` cria a "Rede de Teste" — a
  sessão do E2E (`admin@bellaris.com.br`, Admin da rede), duas unidades com
  salas, uma pessoa que atende e uma que não atende em cada, procedimentos,
  clientes e produtos com saldo. `tenantId()` a acha pelo ENDEREÇO
  (`rede-de-teste`, ou `E2E_REDE`), nunca por ordem de criação — as redes
  das simulações moram no mesmo banco. Os endereços das unidades levam o da
  rede e ela não tem CNPJ: os dois são únicos no sistema, e não podem tomar
  o de uma simulação. O script recusa rodar se ela já existe. O que o spec
  supõe além disso, ele cria (ou entra no script).
- ⚠️ **A rede de teste pode ter conexões REAIS no ar** — o Heitor liga nela o
  número da API oficial dele (assim era até o wipe, e volta a ser).
  Spec que grava numa caixa de WhatsApp da rede real, mesmo "restaurando" no
  `finally`, troca a credencial de um número no ar e o webhook perde o dono
  dele no meio da rodada: é numa rede própria (`criarOutraRede`), como o
  `whatsapp-modo-oficial` passou a ser. E nada de supor que a rede real tem
  um número padrão.
- Contra o build, `chamarAcao` lê os manifestos de `.next/server`
  (`E2E_BUILD`, ligado por `playwright.build.config.ts`).

**Os três apps no E2E (2026-10-06).** Contra o build sobem TRÊS servidores,
cada um no seu host — cookie não separa porta, só host, e a sessão do app da rede
e a da plataforma não podem se encostar:

| App | Endereço | Variável no teste |
|---|---|---|
| app da rede (`apps/web`) | `http://127.0.0.1:3100` | `E2E_BASE_URL` |
| sistema | `http://127.0.0.2:3101` | `E2E_SISTEMA_URL` |
| suporte | `http://127.0.0.3:3102` | `E2E_SUPORTE_URL` |

- `scripts/servir-build.mjs <porta> <app> <host>`; o `playwright.build.config.ts`
  sobe os três (e passa `CLINICA_URL`, `SISTEMA_URL`, `SUPORTE_URL`,
  `INTERNO_SECRET`); o workflow e o `test:e2e:completa` buildam os três.
- **Specs da plataforma só rodam contra o build** (`plataformaNoAr()`, em
  `e2e/apoio/plataforma.ts`); no `next dev` se pulam.
- `criarAtendente` grava a sessão no host da CASA (ADMIN → sistema,
  SUPORTE → suporte), montando os cookies com o próprio `@supabase/ssr`
  (`gravarSessaoNoHost`, sem endpoint). `estadoNo(host)` abre uma SEGUNDA
  sessão para o outro host — a mesma nos dois giraria o refresh token num e
  derrubaria o outro.
- O código TOTP do atendente passa por `passarOCodigo` (`apoio/totp.ts`, F47):
  o desafio primeiro, o código calculado DEPOIS dele, e o recusado tenta de
  novo na janela seguinte. Com `challengeAndVerify({ code: totp(…) })` o
  código saía antes do desafio, e o desafio de 34 s do Auth lento o fez
  chegar duas janelas atrasado ("Invalid TOTP code entered").
- `chamarAcao` aceita rota absoluta: no host do sistema ou do suporte, lê os
  manifestos de `apps/<app>/.next`.
- O "entrar como" abre a conta numa ABA NOVA (`entrarComo` devolve `page`, o
  app da rede, e `painel`, o suporte); `sessaoDoNavegador` lê só os cookies do
  app da rede. `pedirEntrada` faz o POST do painel sem a tela e devolve o código.

**Sessão no E2E (2026-10-06)** — os cookies são httpOnly e, no build, Secure.
- O arquivo de sessão de cada pessoa nasce de um `request.newContext` VAZIO
  (`storageState: { cookies: [], origins: [] }`). Herdando a sessão padrão do
  config, levava os cookies do admin junto, e o servidor lia o do admin.
- Contra o build (http em 127.0.0.1) o servidor sobe com
  `COOKIE_DE_SESSAO_SEM_SECURE=1`: o Playwright não manda cookie Secure por
  http nos pedidos fora do navegador (`page.request`, `chamarAcao`), que
  chegavam como anônimos (401, ou `{}` numa action).

**Apoio do E2E** (`apps/web/e2e/apoio/`). O E2E roda contra o banco da
produção (decisão do Heitor, 2026-09-27), isolado pelo prefixo `[e2e]`:
- `sessao.ts` — `criarMembro` (cargo com a matriz que o teste descrever, de
  rede ou de unidade), `membroDoCrm` (um membro com o CRM em Gerenciar, de rede; era o `membroComEscopoProprio`, que saiu com a SM1) e `clienteComSessao`
  (cliente final no portal). Todos devolvem `estado` (cookies), `accessToken`
  (para falar com o PostgREST como a pessoa) e `destino` do login.
- `limpeza.ts` — `apagarClientes` / `apagarAgendamentos` na ordem das FKs, e
  `varrerSobras`, que o `global-setup` roda antes de cada rodada e que imprime o
  que não conseguiu apagar. Nunca toca `automations`. Só leva o que tem mais
  de UMA HORA (`E2E_IDADE_DA_SOBRA_MIN`): o mais novo pode ser de uma rodada
  em curso ao lado. Por isso uma rodada local durante o CI não derruba mais o
  CI (derrubava até 2026-09-30).
  ⚠️ Lista de ids vai no `.in()`, que viaja na URL: a limpeza manda no máximo
  150 de cada vez (`LOTE`, `emLotes`), e a varredura volta até esvaziar. Com
  mil ids o PostgREST responde "Bad Request" a cada passo — de 2026-10-23 a
  10-27 a varredura falhou em toda rodada com 2.883 clientes de três redes
  do `listas-sem-corte`. Prova: `e2e/listas-sem-corte-limpeza.spec.ts`.
- **A limpeza da rede de teste** (`limpeza-adiada.ts`, F25, 2026-11-05 — o
  Heitor: "pode fazer o caminho 1", deixar a limpeza mais leve em vez de
  subir a instância). As completas de 2026-11-04/05 travaram o Supabase da
  produção com a própria limpeza: cada `afterAll` apagava a rede dele em ~45
  DELETEs pelo PostgREST (~17 mil na rodada, 400 a 700 por minuto, cada um uma
  transação), ENQUANTO os outros testes rodavam — consultas de 6 a 35 s,
  `auth.admin.createUser` em 504, actions "sem resposta". E a lista à mão
  deixava rede para trás (30 presas por um pacote ou uma segunda unidade).
  - **Uma passada no servidor**: `apagarRedeDeTeste(id)` chama
    `e2e_apagar_rede` (migrations `20261105000101`…`103`): a rede inteira numa
    transação, achada pelas chaves estrangeiras do catálogo (tabela nova entra
    sozinha), e os logins que ficaram sem dono e os arquivos do Storage depois,
    pela API. Leva ~50–200 ms por rede. Para em ~5 s e diz `incompleto` (o
    PostgREST corta em 8 s), e o apoio chama de novo.
  - **A trava**: a função só apaga rede de TESTE (`e2e_eh_rede_de_teste`):
    `[e2e]` no começo do nome, ou o endereço `e2e-…` E o e-mail
    `e2e-…@bellaris.invalid` que o `criarOutraRede` dá. `[sim]` nunca, as reais
    nunca — recusa com "não é uma rede de teste". Só o `service_role` executa.
  - **Na completa, adiada**: com `E2E_LIMPEZA_ADIADA=1` (o workflow e o
    `e2e-completa.mjs` ligam), o `criarOutraRede` ANOTA a rede ao nascer
    (`e2e/.limpeza/redes-<pid>.txt`, fora do git), e o `limpar()` dela — e o
    do `criarMembro` e do `clienteComSessao` DENTRO dela — não escreve nada. O
    fim da rodada apaga as anotadas, uma de cada vez e com pausa: o passo
    "Limpeza do fim" do workflow (`if: always()`) e o fim do
    `e2e-completa.mjs`, pelo `playwright.limpeza.config.ts -g adiadas`. O
    teste segue isolado: a rede é dele, ninguém mais a lê.
  - **Antes da completa, a varredura UMA vez** (`-g varredura`, com
    `E2E_VARREDURA_FEITA=1` as duas metades pulam a do global-setup). Ela leva
    também a rede anotada de uma rodada que morreu (o registro fica; e a rede
    `[e2e]` com mais de uma hora sai pela varredura).
  - **No spec avulso** (`pnpm test:e2e`, sem a variável) nada muda de lugar: o
    `limpar()` apaga na hora — numa chamada, não em quarenta e cinco.
  - O que NÃO é adiado: o que o spec apaga por conta própria no `afterAll` (e
    `apagarClientes`, `apagarAgendamentos`), os membros e clientes da rede
    REAL, e a limpeza das redes criadas pelo /sistema (`apagarRedeCriada`).
    Por isso o `afterAll` não apaga a unidade nem a rede depois do `limpar()`
    (na completa ela ainda está lá, e o delete falharia): ela sai com ele.
  - Na completa, as redes de teste da rodada (~400, com ~800 logins) ficam no
    banco até o fim. Conta que lista "todos os logins" ou "todas as redes" não
    pode parar na primeira página (`ficha-cadastro-validacao` pagina o
    `listUsers`).
  - Prova: `e2e/limpeza-rede-de-teste.spec.ts` (a trava, a recusa, a rede
    inteira, o adiado) e `tests/e2e-limpeza-adiada.test.ts`.
- `acao.ts` — `capturarAcao` / `reenviarAcao`: pega uma server action feita
  pela tela e a reenvia trocando o id. É o teste de "o endpoint recusa", que a
  tela sozinha não prova.
- `outra-rede.ts` — `criarOutraRede`: uma SEGUNDA rede `[e2e]` inteira (unidade,
  profissional, procedimento, e sob pedido cliente e produto), alvo dos
  testes de "uma rede não grava na outra". Com ela no banco, `tenantId()` e
  `unidadesAtivas()` filtram a rede de verdade — antes pegavam "a primeira".
  O `limpar()` dela apaga a rede INTEIRA (ver "A limpeza da rede de teste",
  abaixo): a segunda unidade, a sala, o pacote que o teste criou nela vão
  junto — o spec não apaga mais a unidade e a rede "de novo" depois dele.
- `uazapi-falsa.ts` — `subirUazapiFalsa`: uma uazapi em `127.0.0.1` que
  registra cada chamada e responde como a de verdade (ou 500, com
  `modo = 'erro'`). Caixa `[e2e]` com `config.baseUrl` apontando para ela faz o
  envio rodar INTEIRO — sucesso incluído — sem mensagem chegar a ninguém.
  `https://e2e.invalido` só serve para quando o teste não envia nada.
- `graph-falsa.ts` — `subirGraphFalsa`: a Graph API da Meta em
  `127.0.0.1` (envio oficial, API de Conversões, e com `responder` os GET de
  contas, pixels e campanhas), pela costura `config.graphBase` gravada direto
  no banco.
- Teste que mexe em configuração da REDE (integração, perfil) roda numa rede
  `[e2e]`: `criarOutraRede` + `criarMembro(…, { tenant })`. Assim a rede
  real nem é lida (`e2e/anuncios-integracao.spec.ts`).
- `acao-direta.ts` — `chamarAcao`: chama uma server action pelo id do
  manifesto do `next dev`, como a pessoa logada, sem montar a tela. Só
  argumentos JSON (FormData, por `acao.ts`). Toda recusa testada assim tem o
  admin como CONTROLE: argumento errado também "não muda nada".
  A action de `useActionState` (`(anterior, formData)`) vai por
  `chamarAcaoComFormulario` (2026-10-28): a codificação do `encodeReply` —
  os campos com o prefixo `_1_` e a raiz (`0`, com `$K1`) POR ÚLTIMO, num
  `FormData` (num objeto, a chave `0` sai primeiro e o formulário chega
  vazio). Só texto; arquivo continua por `acao.ts`.
  A action só existe nas rotas cujas PÁGINAS a usam; em outra, o Next responde
  200 com "Server action not found" — e `chamarAcao` lança, para a recusa não
  "passar" sem ter chegado à action.
- Limpeza que apaga no teste **olha o erro** (`expect(falhas).toEqual([])`):
  foi um `delete` calado que acumulou 78 clientes `[e2e]` na produção.
- Upload com arquivo não se reenvia (o Playwright não expõe o corpo
  multipart): o ataque se faz NA PÁGINA — `FormData.append` ou o input
  escondido adulterados antes de enviar (`e2e/prontuario.spec.ts`).
  ⚠️ Em tela que se renderiza sozinha (o relógio do atendimento em andamento,
  a cada segundo), trocar o `value` do input escondido NÃO vale: o React
  reescreve o `value` a cada render, e o tique entre a troca e o clique a
  desfaz — o envio sai com o id original e a recusa "não aparece" (F27, a
  completa de 2026-11-05). Troque no ENVIO, pelo evento `formdata` do
  formulário (`e.formData.set(…)`), como `e2e/atendimento-foto-clinica.spec.ts`.
- `describe` que depende do que outro `describe` do arquivo gravou não se
  sustenta sozinho: o teste que falha leva o worker, e o novo refaz o
  `beforeAll` do arquivo (rede e registros NOVOS). O `beforeAll` dele confere
  e, faltando, cria o que usa — senão toda falha de cima vem com um `null.id`
  de brinde.
- **O site e a câmera ficam FORA da suíte** (2026-10-17, `docs/regras/site.md`):
  - `playwright.site.config.ts` + `e2e-site/`: o site (apps/site) contra o
    build DELE (`pnpm --filter=site build`), em 127.0.0.4:3103, sem sessão nem
    global-setup. Mexeu em `apps/site/`, roda este.
  - `playwright.capturas.config.ts` + `e2e-capturas/`: não é teste, é a
    câmera das telas reais do site. Herda o build do app da rede (com a OpenAI
    falsa), monta a "Clínica Aurora" fictícia numa rede `[e2e]` e grava em
    `apps/site/public/telas/`. Roda à mão quando uma tela mostrada no site
    mudou — e as fotos novas entram no commit.
  - As duas pastas estão fora do `testDir` da suíte de propósito: a completa
    não sobe o site, e a câmera não prova nada.
- **Lendo o log da completa** (2026-10-22):
  - `Minified React error #441` e `#419` no console são o SERVIDOR lançando
    ao renderizar. O #441 vem do Server Component; o #419, de uma área com
    `loading.tsx` que o servidor não terminou. Aparecem exatamente nos testes
    que abrem página PROIBIDA de propósito (`semAcesso()`: isolamento dos
    portais, "sem o módulo, a tela é fechada", a tela de sem acesso). É o
    previsto, não um defeito: confira o horário do erro com o teste que
    rodava antes de caçar.
  - Teste que agenda por horário LIVRE escolhe o dia com
    `diaEmQueAUnidadeAbre` (`apoio/datas.ts`). "Hoje + N" cai num domingo
    conforme o dia em que roda, e domingo não tem horário livre.
  - **A completa pode cruzar a meia-noite de Brasília** (a de 2026-11-05
    rodou das 23:50 à 01:00). Teste que grava "agora menos N minutos" e lê o que é
    de HOJE (a agenda do dia, a chegada, `period=today`) usa
    `haMinutosHoje(n)` (`apoio/datas.ts`): às 00:04, "8 minutos atrás" era
    ontem, e cinco specs falharam (a janela nunca abria, "A chegada só se
    marca no dia do agendamento", o relatório de hoje contava metade).
    O inverso também (F47, a completa de 09–10/11): o "23:55 de ontem" que
    deve ter PASSADO (o vencido do Desativar) conta o FIM — às 00:00, o de
    meia hora de 24 h atrás ainda está em andamento; "ontem" é o dia de 25 h
    atrás. E o "ainda há livre hoje" pula com `cabeHoje(60)`: depois das
    23:30 não sobra horário de 30 min.
  - `page.goto` com `net::ERR_ABORTED` numa tela que a sessão acabou de
    perder: a própria tela (o refresh dela) navegou primeiro para o mesmo
    destino. É `irComASessaoCaindo` (`apoio/suporte.ts`): tolera só o
    ERR_ABORTED, e o destino se prova pela URL.
  - `banco()` repete sozinho a LEITURA (GET/HEAD) que cai na rede do runner
    — até 3 vezes, 20 s cada; gravação nunca (poderia gravar duas vezes).
    Leitura com `.single()` que o teste usa a seguir confere o `error`: sem
    isso, a queda vira um `null.id` mudo.
  - **A exceção é a gravação cancelada pelo `statement_timeout`** (57014, F45 —
    a completa de 06–07/11, com o Postgres parado de 9 a 45 s às 01:29, 01:38 e
    01:50): o Postgres desfez a transação, nada ficou gravado, e `banco()`
    repete até 3 vezes. Era o INSERT da rede (`criarOutraRede`), da
    oportunidade e do agendamento do próprio teste. Outro erro de gravação volta
    na hora. E o login de teste sai de `criarLoginDeTeste` (`apoio/banco.ts`):
    o Auth com o banco parado responde erro VAZIO ("criar o login: {}") — repete,
    e se a repetição diz "já existe", vale o login que a primeira criou. A
    SENHA do login de teste (`sessaoDeTeste`) sai de `porSenhaDeTeste` (F46 —
    a completa de 07/11, o PUT do Auth em 504 depois de 36 s: "pôr a senha de
    teste: {}"): pôr a mesma senha de novo não muda nada, e o Auth caído
    repete; o erro com mensagem volta na hora. Prova:
    `tests/e2e-banco-insiste.test.ts`.
  - Clique num cartão da grade do DIA da agenda da unidade é por
    `cartaoNaGradeDoDia` (`apoio/agenda.ts`, F45): ele espera a grade rolar
    sozinha (`data-rolagem="pronta"`). Clicado antes, o cartão saía de baixo do
    ponteiro, o clique caía na coluna e abria o "Novo agendamento" às 01:45 — e
    o `click()` sem tempo esperava 5 minutos por um botão que não vinha (A27 da
    7ª e A20 da 8ª).
  - **O log inteiro dos servidores está no artefato `playwright-falhas`**
    (`servidor.log`, `servidor-sistema.log`, `servidor-suporte.log`, desde
    2026-10-27). O passo "Log dos servidores" mostra só as últimas 300 linhas
    — o erro de um teste do meio da rodada fica fora dele.
  - Tela que quebra ("Algo deu errado") sem erro no Supabase: o
    `query_logs` (`source = 'edge_logs'`, na janela do teste) mostra até onde
    as consultas chegaram. Se pararam antes das da página, a leitura nem saiu
    do runner.
  - **Várias falhas sem relação, juntas no fim da rodada, é o banco.** Antes de
    caçar spec por spec, tire o horário de cada falha do `trace.zip` (o
    `wallTime` do `context-options`) e compare com o `query_logs`:
    `edge_logs` por minuto (contagem, 5xx e o maior `response.origin_time`) e
    `postgres_logs` com "starting PostgreSQL". Na completa de 2026-11-04 o
    banco engasgou (respostas de 10 a 49 s, `/auth/v1/token` em 504) e
    reiniciou às 05:24:56: 13 das 15 falhas caíam nessas janelas. Sinais no
    log do teste: "Não achei o tenant" com o JSON do Cloudflare (521), action
    em "Salvando…" para sempre, "abrir a sessão" com HTTP 504.
    ⚠️ O erro que o banco registra DEPOIS do fim do teste pode ser efeito do
    `afterAll`, não a causa (F48): na completa de 10/11 o RPC da condição
    esperou 8 s por conexão, chegou ao Postgres às 04:31:58 — depois de o
    `afterAll` apagar a assinatura (04:31:56) — e disse "A rede está sem
    plano". Confira o `parsed.timestamp` do erro contra o horário da limpeza.
  - **O que a action grava DEPOIS do que o teste espera se lê com
    `expect.poll`** (a completa de 06/11, F39, com o banco engasgado): o
    evento do agendamento sai no `after()` do `createAppointmentCore` (depois
    do "Feito"), e a ficha de saúde fecha o pendente (`pre_atendimentos`) numa segunda gravação,
    depois do prontuário. Lidos logo em seguida, com um `.single()`, davam
    `null` ou o pendente ainda aberto — só quando o banco estava lento.
    Provas: `copilot-gravacoes` ("agendar"), `ficha-pre-atendimento` ("salvar
    fecha o pendente"). O mesmo vale para o checkout do plano (F48): o
    `ACCEPTED` sai antes de `plano_comissao_de_venda`, e quem espera a
    comissão espera o que a MESMA gravação marca (o `vendido_por`), não o
    status (`comissoes-venda-do-plano`, o crediário).
  - **Dois relógios não se comparam por milissegundos** (F48, a completa de
    10/11): o `created_at` que o banco põe (`now()`) e o instante que o teste
    grava (`new Date()` no runner) saíram com ~30 ms entre um e outro, e a
    diferença dos relógios bastou para a compra "vir antes" da oportunidade
    (A18 do `crm-atritos-da-7`: a sugestão de Ganho não apareceu). Teste que
    depende de "A depois de B" grava a folga explícita (B um minuto antes).
  - Teste que cria pela TELA e cai antes de ler o id do que gravou (a janela
    não fechou a tempo) limpa no `afterAll` pelo que só ele tem (o nome
    `[e2e]` da ficha): o agendamento que ficava para trás travava a rodada
    seguinte do mesmo dia por choque de horário até a varredura (uma hora) —
    `fase2-agenda`.
  - Mensagem de sucesso que mora num componente que o `router.refresh()`
    desmonta (o bloco de alterar some quando o agendamento é cancelado) pisca
    e some: o teste confere o estado que FICA na tela, não ela.
  - **Com uma só opção, o agendar do app pula o passo da profissional** (A2
    da 10ª, F50): ela vem escolhida e a data diz "Com X"
    (`[data-profissional-unica]`). Spec com rede própria sabe quantas há e
    confere o que vale para ele; spec na unidade da rede REAL não sabe (a
    rede e os outros specs mudam a conta) e aceita os dois — o botão dela ou
    o "Com X" com o nome dela (`portal-cliente`, F53: a completa de 10/11
    esperava o botão de um passo que tinha sumido).
  - No `next dev`, o painel do Next (`data-nextjs-dev-overlay`) é um
    `<script>` sem nonce. Ele não existe no build.

## O banco de testes local (2026-11-16)

O Heitor: "vamos subir um banco separado pra testes usando supabase self
hosted… local aqui na maquina". A suíte e as simulações usavam o MESMO banco
da produção, e a instância Small reiniciava sob a carga (as completas de
14–16/11). O banco local é um Supabase no Docker da máquina, com a ESTRUTURA
da nuvem e NENHUM dado dela (LGPD: nem as redes reais, nem as `[sim]`).

- **A base é o dump só de esquema da nuvem**, não as migrations: elas não
  reconstroem o banco (ele nasceu de clones em 08/07 e houve SQL aplicado
  direto). `infra/banco-de-teste/` tem o projeto do Supabase CLI
  (`supabase/config.toml`, Postgres 17; analytics, edge runtime e vetores
  desligados), a `previa.sql`/`fim.sql` (desligam e religam as permissões
  padrão em `public` enquanto a base nasce — sem isso a função que a nuvem
  fechou para a anon key nascia aberta: o `rls-isolamento` pegou), a
  `extras.sql` (o que o dump não leva: os gatilhos do suporte em `auth` e os
  7 buckets), a semente (`supabase/seed.sql`: os planos e a configuração da
  plataforma, sem rede nem pessoa) e a `base-inclui.txt` (as migrations do
  repositório que a base já tem). O dump e a base montada ficam fora do git.
- Conferido em 16/11: tabelas, funções, políticas, gatilhos, índices,
  publicação do Realtime, buckets, colunas e as permissões (GRANTs) de cada
  função e tabela iguais às da nuvem, pela impressão digital
  (`infra/banco-de-teste/inventario.sql` e `acl.sql`, rodados nos dois bancos).
- **Por cima da base, as migrations novas**: `banco-local.mjs preparar` copia
  as do repositório que não estão na `base-inclui.txt`, refaz o banco do zero
  (`supabase db reset`), grava `apps/web/.env.banco-local` (as chaves LOCAIS)
  e cria a rede de teste (`scripts/rede-de-teste.mjs`).
- **Rodar contra ele**: `node scripts/com-banco-local.mjs <comando>` carrega o
  `.env.banco-local` por cima do ambiente (o `.env.local` não sobrescreve o que
  já está no processo) e recusa rodar se a URL não for local. Ele usa a porta
  3010 (`E2E_BASE_URL`): um `next dev` aberto na 3000 contra a nuvem seria
  reaproveitado (`reuseExistingServer`) e a suíte falaria com os dois bancos.
- **"Passou aqui, funciona lá"** (o Heitor, 16/11: "Eu só quero garantia que se a
  local passar aqui e fizer o commit, o sistema em produção vai estar com tudo
  funcionando também"). Toda entrega, além da suíte local:
  - **antes do commit**, `node scripts/banco-local.mjs conferir`: a estrutura do
    banco local (que nasce dos ARQUIVOS) contra a da produção (que nasce do que
    foi aplicado), objeto por objeto (`infra/banco-de-teste/estrutura.sql`:
    funções com corpo e GRANTs, políticas, colunas, tabelas, gatilhos, índices,
    restrições, tipos, Realtime, buckets). Diferença = o arquivo e a produção
    divergiram: acertar antes do commit (em 16/11 ele pegou a semente dos cargos
    aplicada com um texto diferente do arquivo);
  - **depois do push**, o deploy no Railway de cada serviço em SUCCESS (os crons
    ficam SKIPPED quando o commit não os toca).
  - Fica de fora o que a suíte não alcança: os provedores de fora (WhatsApp,
    Meta, Asaas, OpenAI) são falsos nela.
  - O que o `conferir` NÃO compara, e foi acertado à mão na 1ª completa local
    (16/11):
    - **a configuração do Auth** (`infra/banco-de-teste/supabase/config.toml`):
      o TOTP (MFA) é LIGADO, como na nuvem — a plataforma exige o segundo fator,
      e com ele desligado 19 specs do sistema e do suporte caíam. Mudou uma
      opção do Auth na nuvem? Muda aqui também;
    - **as linhas de sistema** que uma migration insere e o dump só de esquema
      não leva: estão na semente (`supabase/seed.sql`), e o `conferir` conta a
      do `support_signals`. Migration nova que insere linha de sistema entra
      nas duas;
    - **o gateway local recusa endereço longo** ("URI too long" passando de uns
      8 kB), e o da nuvem aceita: um `.in()` de 300 uuids passa lá e cai aqui.
      Lote de 150, como a limpeza (`LOTE` em `e2e/apoio/limpeza.ts`).
  - O banco local é mais RÁPIDO que a nuvem: corrida que lá não aparece aparece
    aqui (a 1ª completa achou a confirmação "Documentos assinados" desmontada
    pela revalidação). É defeito do produto, não do ambiente.
- Refazer a base (quando a nuvem ganhar SQL fora das migrations):
  `node scripts/banco-local.mjs base`, com a URI do Session pooler em
  `apps/web/.env.banco-cloud` (fora do git; a nuvem tem restrição de rede: o IP
  da máquina tem de estar liberado no painel).

```
cd apps/web
node scripts/banco-local.mjs preparar
node scripts/com-banco-local.mjs pnpm exec playwright test e2e/x.spec.ts --workers=1
node scripts/com-banco-local.mjs pnpm test:e2e:completa
```

## A homologação local (2026-12-14)

O Heitor, 14/12: "pode ser a 1 local" (no lugar de um ambiente no Railway, que
não alcança o banco da máquina). É onde a entrega se olha antes do merge na
`main` (CLAUDE.md §16): o build dos três apps, servido como a produção serve
(`servir-build.mjs`), contra o banco local.

- `node scripts/homologacao.mjs` faz o build e sobe; `--sem-build` sobe o último
  build. App em http://127.0.0.1:3200, sistema em http://127.0.0.2:3201, suporte
  em http://127.0.0.3:3202 (cada app no seu host: cookie não separa porta).
- O ambiente sai de `homologacao-ambiente.mjs`, que o teste
  `tests/homologacao-ambiente.test.ts` trava: o Supabase é o do
  `.env.banco-local` e tem de ser da máquina; o Asaas fica no sandbox (a chave
  `$aact_prod_` não passa); a uazapi de verdade sai; o `DIRECT_URL` da nuvem sai.
- Dados para clicar: `node scripts/homologacao.mjs --demonstracao <arquivo.md>`
  cria a Clínica Aurora no banco local (`rede-de-demonstracao.mjs --local`) e
  grava os logins no arquivo, fora do repositório.
- O banco é o MESMO da suíte: `banco-local.mjs preparar` apaga a Aurora. O cron
  não roda: automação e aviso agendado não saem sozinhos.

---

## O que nunca fazer aqui

```
❌ Apagar a rede de teste inteira no afterAll durante a completa (ou à mão, tabela por tabela, pelo PostgREST): é o limpar() do criarOutraRede — na completa ele só anota a rede, e ela sai no fim da rodada (F25)
❌ Apagar a unidade ou a rede DEPOIS do limpar() da rede de teste: ela já leva tudo, e na completa ela ainda está lá (o delete falha)
❌ Abrir e2e_apagar_rede a quem não é service_role, ou afrouxar a trava (e2e_eh_rede_de_teste) — [sim] e as redes reais nunca
❌ Contar ou procurar em "todos os logins" ou "todas as redes" só na primeira página: na completa as da rodada ficam até o fim
❌ Gravar "Date.now() - N minutos" num teste que lê o que é de HOJE (agenda do dia, chegada, period=today): à meia-noite vira ontem — é haMinutosHoje(n)
❌ Adulterar o value de um input escondido numa tela que se renderiza sozinha (o relógio do atendimento): o React o desfaz antes do envio — troque no evento formdata (F27)
❌ Ler com um .single() logo depois da tela o que a action grava em seguida (o evento do after(), a segunda gravação): é expect.poll (F39)
❌ Comando com espaço no -g de um spawnSync com shell no Windows (o argumento se parte): use uma palavra só
❌ Repetir uma gravação que falhou por outro motivo que não o 57014 (só o cancelamento por tempo garante que nada foi gravado)
❌ Clicar num cartão da grade do dia logo depois do goto sem cartaoNaGradeDoDia (a rolagem da grade o tira de baixo do ponteiro — F45)
❌ Gravar "A depois de B" com B pelo now() do banco e A pelo new Date() do runner, colados: a diferença dos relógios inverte a ordem — dê a folga (F48)
```
