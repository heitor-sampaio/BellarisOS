# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## 1. O que é este projeto

### Vocabulário (o Heitor, 2026-11-13 — revisão do sistema)

- **Rede** é o conjunto de unidades. **Unidade** é uma unidade que pertence
  à rede. No código: `tenant` = rede, `branch` = unidade.
- **"Clínica" é a mesma coisa que rede e não deve existir no sistema.**
- **"Filial" sai de vez.**
- **Nada de nome de cargo como se fosse cargo fixo** (o Heitor, 2026-11-13:
  "não quero mais tu falando nomes de cargos como se fossem cargos fixos, o
  que define quem gerencia é permissão, ponto. Pq esse vocabulario pode te
  levar a concluir coisas que não deveria e acabar criando coisas que não
  deveria também. O sistema é baseado em permissões, e a aba cargos é apenas
  para definir um conjunto de permissões para aplicar a um usuário."). Regra,
  tela, teste e conversa falam em PERMISSÃO ("quem tem o Estoque em
  Gerenciar"), nunca em "a gerente", "a recepção", "a profissional", "a
  contadora".
- As telas, as regras (`docs/regras/`), este arquivo e os nomes internos do
  código (identificadores, arquivos, títulos de teste) já falam "rede" e
  "unidade" — feito em 16/11; `tests/vocabulario-no-texto.test.ts` trava.
  Ficam de propósito, por serem endereço, dado gravado ou ambiente: a rota
  `/auth/clinicas`, as chaves do banco (`'CLINICA'`, `aguardando_clinica`), a
  `CLINICA_URL`, os nomes SQL e de migration, e o adjetivo (`foto_clinica`).

### Tags (o Heitor, 2026-11-13 — vale para o sistema inteiro)

"Tag é uma coisa que serve para criar filtros personalizados. Isso em
qualquer lugar do sistema, tá? O sistema não coloca tag nenhuma
automaticamente em ninguém por nenhum motivo, tá? As tags são uma maneira
para a clínica criar filtros personalizados. Então ela cria uma tag com o que
ela quiser e depois, onde tiver for passível de filtro, um dos filtros que
ela pode usar são as tags. Tá? Com isso, a clínica tem flexibilidade para
filtrar o que ela quiser do jeito que ela quiser, além dos filtros que a
gente já apresenta ali fixos em cada página."

- Tag é **filtro personalizado da rede**: ela cria com o nome que quiser e usa
  como filtro onde houver filtro, ao lado dos filtros fixos de cada tela.
- **O sistema NUNCA põe tag sozinho**, em ninguém, por motivo nenhum.
- O que hoje contraria isto está em `docs/revisao.md` ("Tags").

**A revisão do sistema, módulo por módulo, está em `docs/revisao.md`**
(aberta pelo Heitor em 2026-11-13). Enquanto ela corre, nada se implementa.

BellarisOS é o **ERP + CRM** de clínicas de estética — a ferramenta em que a
rede opera o dia inteiro: agenda, prontuário, clientes, conversas, estoque,
comercial e financeiro. Não é um sistema financeiro com agenda em volta; o
financeiro é uma parte, não o centro.

**O tamanho real do cliente é uma rede de uma unidade só.** Multiunidade existe no modelo
(tudo carrega `tenantId` + `branchId`, e o portal da rede consolida), mas é a
exceção: rede grande costuma ser franquia, e franquia já chega com o sistema
dela. Na dúvida de projeto, otimize para a rede de uma unidade — sem tornar a segunda
unidade impossível.

É composto por três superfícies:

- **Portal da rede** (`/admin`) — visão consolidada da rede inteira
- **Portal da unidade** (`/[slug]`) — operação isolada de cada unidade
- **Portal do cliente final** (`/[slug]/cliente`) — agendamento self-service, histórico, financeiro, LGPD
- **Apps Android e iOS** (`apps/native`) — o MESMO portal web dentro de um Capacitor, com push nativo,
  abrindo só `app.bellarisos.com` (o Heitor, 2026-12-03: "Os apps android e ios acessam apenas o
  app.bellaris.com", e escolheu criar o iOS na mesma conversa). Não há app com código próprio: tela
  nova é tela web.

E a PLATAFORMA — a equipe do BellarisOS — em dois apps próprios, cada um no seu
host, fora do app da rede (2026-10-06): o **sistema** (`apps/sistema`,
admin.bellarisos.com: o ADMIN administra, o GERENTE só vê) e o **suporte** (`apps/suporte`,
suporte.bellarisos.com). Regras em `docs/regras/plataforma.md`.

E o **site** (`apps/site`, bellarisos.com — 2026-10-17): a página de quem
ainda não conhece o sistema, com os preços do sistema e o teste grátis.
Regras em `docs/regras/site.md`.

### Os princípios de produto — decida por eles (o Heitor, 2026-11-04)

"Tem que seguir as regras de negócio. Se tem uma regra de negócio não clara,
aí me pergunta; se não, segue a regra." Decisão pequena que um destes
princípios resolve, decida e anote no DEVLOG — não leve ao Heitor. Leve só a
regra de negócio que não está clara ou que contraria um deles.

1. **Flexibilidade: a rede decide.** Na dúvida entre dois comportamentos,
   é configuração da rede, com um padrão sensato.
2. **Não recusar o valor que a rede escolheu** (taxa, percentual, preço,
   prazo): no máximo, avisar. Só o que é impossível (negativo, a rede errada,
   sem permissão) é recusado.
   (O Heitor, 2026-11-25: "Se não for impossível, ainda que improvável, pode
   ser feito." O improvável avisa; só o impossível recusa.)
3. **O que a tela mostra é o que vale na conta.** Nada de regra escondida
   (herdar a taxa de outra faixa, número que a tela não diz).
4. **Não chutar número.** Faltou o dado (a taxa daquelas vezes), vale zero e
   a tela avisa — nunca o valor de outro caso parecido.
5. **Sem execução, sem valor**: o indicador de execução conta o dinheiro no
   dia em que o atendimento foi feito; o caixa e o faturamento, no dia em que
   o dinheiro entrou.
6. **Nada se move sozinho**: automação nasce como modelo desligado; a rede
   liga se quiser.
7. **Simples primeiro.** O caso comum aparece; o raro fica guardado até a
   rede precisar. Tela que uma pessoa nova não entende sozinha é defeito.
   (O Heitor, 2026-11-11, sobre a tela de Taxas: "o sistema precisa ser
   intuitivo, me parece que ta virando um monstro".) Simplificar NÃO é
   tirar recurso ("simplificar não é reduzir funcionalidade, é melhorar a
   experiencia do usuario, melhorar interface"): tudo o que a tela faz
   continua; muda a organização, os nomes, a ordem e o que fica à vista.
   Opções, botões e comandos fáceis de achar e de entender.
   **Intuitivo não é explicativo** (o Heitor, 2026-11-26: "isso não é ser
   intuitivo, é ser explicativo e não isso que eu quero. Ser intuitivo é
   justamente o contrario, ser facil de usar mesmo sem muitas explicações.").
   Atrito não se corrige com nota, frase ou parágrafo explicando a tela: o
   que resolve é a tela ficar óbvia (o nome certo, a ordem, o que aparece e
   o que não aparece). Rótulo curto e mensagem de recusa continuam; texto
   que explica como a tela funciona, não.
   A exceção é o tour do sistema (o Heitor, 14/12: "o resto é um tour pelo
   sistema, mostrando e explicando as funcionalides"): a explicação mora no
   cartão do tour, nunca na tela (`docs/regras/plataforma.md`).

**Escopo fechado** (o Heitor, 2026-11-18: "Estamos construindo um sistema, de
escopo fechado, com regras definidas, então NÃO EXISTE isso de não zerar
defeitos e esses tais atritos. O sistema é feito para fazer X e deve fazer X e
ponto final."). Defeito ou atrito é o sistema não cumprir uma regra (deste
arquivo, de `docs/regras/`, uma decisão do Heitor ou um princípio acima) — e
se corrige. O que não viola regra nenhuma ("seria bom ter", recurso novo) não
vira código: vai ao Heitor como "está no escopo?". Correção não acrescenta
escopo. Regra decidida pelo Claude diz que é dele; só se atribui ao Heitor o
que a fala dele diz, relida antes de citar.

---

## 2. Stack

| Camada | Tecnologia |
|---|---|
| Web Framework | Next.js 16.3.4 (App Router) — ver a nota abaixo da tabela |
| App | Capacitor (Android e iOS), casca do portal web |
| Linguagem | TypeScript (strict) em todos os packages |
| Estilo Web | Tailwind CSS + shadcn/ui |
| Banco | PostgreSQL via Supabase |
| Acesso ao banco | Cliente Supabase (PostgREST) + `lib/db.ts` |
| Auth | Supabase Auth (JWT + RLS) |
| Storage | Supabase Storage (fotos de prontuário) |
| Filas | Postgres (`automation_runs`) + `after()` + cron — sem broker |
| Pagamentos | Asaas (assinaturas das redes — §6, "Administração do sistema") |
| WhatsApp | uazapi (não oficial) + Cloud API da Meta (oficial) |
| Push Notifications | Web Push (VAPID) no navegador + FCM nos apps (no iOS, o APNs passa pelo FCM) |
| Deploy Web | Railway (Docker) |
| Deploy do app | `npx cap sync` + build do Android (Android Studio) e do iOS (Xcode, num Mac) |
| Monorepo | Turborepo |

---

⚠️ **Next fixado em 16.3.4, e não sobe sozinho.** Abaixo de 16.3.0 o router
travava a action que um `router.refresh()` atropelava (formulário eterno em
"Criando…", com o registro gravado — vercel/next.js#86151, corrigido no PR
#95391). A partir de 16.3.5 o `router.refresh()` deixa de buscar a página nova
em página com streaming (#99028). Subir de versão exige a suíte contra o BUILD
(`test:e2e:completa` ou o GitHub Actions): nenhum dos dois aparece no `next dev`.

## 3. Estrutura de pastas

```
estetica-os/                          (raiz do monorepo)
├── apps/
│   ├── web/                          o app da REDE (app.bellarisos.com): Next.js
│   │   ├── app/                      (auth)/, admin/ (rede), [slug]/ (unidade),
│   │   │                             [slug]/cliente/ (cliente final), api/, _shared/
│   │   ├── components/               shared/, admin/, branch/, client-portal/
│   │   ├── lib/                      auth.ts, permissions, metrics/, … (e os shims do núcleo)
│   │   └── actions/                  Server Actions
│   ├── sistema/                      a ADMINISTRAÇÃO da plataforma (admin.*, ADMIN; GERENTE vê)
│   ├── suporte/                      o ATENDIMENTO da plataforma (suporte.*)
│   ├── site/                         o SITE (bellarisos.com): a página de apresentação
│   └── native/                       Capacitor — casca Android e iOS do app da rede
├── packages/
│   ├── nucleo/                       o que os três apps dividem (§7)
│   ├── types/  validators/  utils/
├── supabase/migrations/              SQL (RLS, funções, gatilhos)
├── docs/regras/                      as regras de cada módulo (índice no §9)
├── Dockerfile                        UMA imagem; o app sai de BELLARIS_APP (docs/regras/infra.md)
├── DEVLOG.md
└── CLAUDE.md
```

---

## 4. Arquitetura multi-tenant

### Regra de ouro

> Todo dado operacional carrega `tenantId` + `branchId`.
> Nunca busque dados sem filtrar por pelo menos um dos dois.
> Clientes finais (`role: CLIENT`) só enxergam os próprios dados via `clientId`.

### Como o isolamento funciona

⚠️ **A sessão mora só no servidor** (2026-10-06): todo cookie do Supabase passa
por `opcoesDoCookieDeSessao` (`lib/supabase/cookie-de-sessao.ts`: httpOnly,
lax, sem domínio). O navegador não lê nem renova a sessão — o cliente de
`lib/supabase/client.ts` serve só ao Realtime e pega o ACCESS token em
`/api/auth/token` (nunca o refresh). Login, saída e "quem sou eu" são do
servidor. Prova: `e2e/sessao-httponly.spec.ts`.

1. Usuário autentica via Supabase Auth
2. JWT contém claims customizados: `tenant_id`, `branch_id`, `role`, `client_id`
3. Middleware do Next.js (web) ou contexto do app (mobile) lê esses claims
4. Toda query **sempre** filtra por `tenant_id` e/ou `branch_id`
5. RLS do Postgres é a segunda linha de defesa

⚠️ **A RLS só vale se conferir a REDE.** A anon key está no bundle do
navegador: qualquer funcionário logado fala direto com o PostgREST, sem passar
pelo app. Até 2026-09-27 o prontuário e a fidelidade só exigiam
`role <> 'CLIENT'` — funcionário de qualquer rede lia e escrevia os de todas.
- Tabela sem `tenant_id` confere a rede pela cadeia até o cliente, com os
  helpers `private.cliente_da_minha_rede`, `prontuario_da_minha_rede`,
  `entrada_da_minha_rede`, `conta_de_pontos_da_minha_rede`
  (migration `20260927000004`). Policy nova usa `USING` **e** `WITH CHECK` —
  sem o CHECK dá para plantar linha no cliente de outra rede.
- Função `security definer` em `public` que recebe a rede por parâmetro é
  endpoint aberto: `revoke execute … from public, anon, authenticated` e
  `grant … to service_role`.
- A prova é `e2e/rls-isolamento.spec.ts`, que fala com o banco **com o token de
  um membro**. Teste com `service_role` não prova RLS nenhuma.
- **Credencial não tem política nenhuma.** `integration_configs`,
  `whatsapp_numbers` e `whatsapp_number_users` têm RLS ligada e ZERO políticas
  (migration `20260928000005`): a sessão não lê nem escreve, só o servidor
  (service role). Até 2026-09-28 conferiam só a rede, e qualquer membro dela (sem
  integração nenhuma no cargo) lia o token da Meta pela chave pública. Tela que precise de algo dali pelo navegador não
  reabre a tabela: expõe só as colunas sem segredo, numa view ou função.
  Prova: `e2e/credenciais-fora-da-sessao.spec.ts`.
- **A sessão NUNCA grava** (o Heitor, 2026-11-19: "Qualquer gravação que não
  passa pela validação do backend ta errada e é uma brecha de segurança").
  Toda gravação passa pelo servidor, depois da trava (permissão e alcance), pelo
  cliente de serviço; nenhuma tabela tem política de INSERT/UPDATE/DELETE para
  a sessão (equipe ou cliente final). A regra abaixo (F63) era o começo disto.
  As 21 políticas de escrita que sobravam (17 tabelas) saíram em
  `20261128100001`. A trava é `e2e_gravacoes_pela_sessao()` (política de
  escrita, tabela sem RLS, view gravável, função volátil exposta), que
  `e2e/rls-sessao-nunca-grava.spec.ts` exige vazia.
- **A sessão só lê SINAIS** (o Heitor, 2026-11-19, "vai na 2", à proposta "a
  sessão não lê nem grava tabela nenhuma; só escuta os sinais do tempo real").
  Toda leitura é do servidor, pelo cliente de serviço, depois da trava
  (permissão, abrangência), com o filtro da rede explícito; o navegador
  só assina as tabelas `*_sinais` (sem conteúdo) e recarrega pelo servidor.
  Tabela nova nasce sem política nenhuma. Isto substitui, para a leitura, as
  regras por módulo abaixo (F63, "módulo com escopo não se lê pela sessão").
- **Configuração e dado sensível: a sessão só LÊ** (F63, 2026-11-12). Cargos,
  LGPD, comissões, taxas, campanhas, estoque: o servidor grava pelo cliente de
  serviço, depois da trava; as comissões nem se leem pela sessão (a tela
  assina o sinal `comissoes_sinais`), e os lançamentos também não (F75:
  `financeiro_so_pelo_servidor`; prova `e2e/rls-f75-financeiro-pela-sessao.spec.ts`). Regra em `docs/regras/convencoes.md`;
  prova: `e2e/rls-sessao-so-le.spec.ts`. **Módulo com escopo não se lê pela sessão** (a RLS não aplica o
  "só os meus"; varredura de 18/11): o prontuário e os injetáveis não têm política nenhuma, e a tela do
  atendimento assina `prontuario_sinais`; procedimentos e produtos a sessão só lê; automações e eventos só com
  as Automações e "A rede inteira" (`private.sessao_ve_o_modulo`, que lê o cargo gravado e o plano), e as telas
  assinam `automacoes_sinais`. Prova: `e2e/rls-sessao-so-le-prontuario-e-automacoes.spec.ts`.
- **Realtime de tela que mostra dado com escopo assina um SINAL, não a tabela.**
  O quadro de oportunidades assina `crm_quadro_sinais` (uma linha por rede,
  marcada por gatilho em leads, etapas e funis) e recarrega pelo servidor, que
  aplica o alcance. Assinar `leads` exigiria abrir a leitura pela sessão — e a
  linha inteira iria pelo websocket a quem as caixas do cargo escondem. Prova:
  `e2e/quadro-tempo-real.spec.ts` (membro da rede e de unidade).
- ⚠️ Política que compara `auth.jwt() ->> 'x'` está ERRADA: as claims moram em
  `app_metadata` — use `jwt_claim('x')`. A de `leads` era assim e nunca valeu.
  (As últimas cinco assim, mortas, saíram em `20261128100001`.)
- ⚠️ **No Realtime, o nulo da claim chega como o TEXTO `"null"`**
  (`realtime.subscription.claims`: `"branch_id": "null"`). `jwt_claim` trata o
  texto `'null'` como nulo (migration `20261005000001`). Sem isso,
  `can_access_branch` fazia `'null'::uuid` para todo membro da rede, e o
  Realtime DESCARTA o lote inteiro de mudanças em que uma política estoura —
  para todos os inscritos. Política ou função nova que leia claim sem passar
  por `jwt_claim` (ou que faça `::uuid` de uma) traz isso de volta.
- ⚠️ **Política de leitura de tabela do Realtime é `to authenticated`**
  (F26, migration `20261105000201`). A aba que perdeu a sessão segue inscrita
  como `anon`, e para o anônimo as políticas que chamam `private.*`
  (`clientes_do_login`, `prontuario_da_minha_rede`, `suporte_encerrada`)
  ESTOURAVAM ("permission denied") — e o lote ia embora para todos. Política
  nova `for select`/`for all` numa tabela da publicação `supabase_realtime`
  nasce `to authenticated`. Prova: `e2e/rls-realtime-sem-sessao.spec.ts`.

### Claims do JWT

```typescript
// packages/types/index.ts
interface JwtClaims {
  tenant_id: string | null    // null apenas para role CLIENT
  branch_id: string | null    // null para NETWORK_ADMIN e CLIENT
  role: UserRole
  client_id: string | null    // preenchido apenas para role CLIENT
}
```

### Contexto no servidor

`getTenantContext()` (`lib/auth.ts`) monta o contexto de toda página e action
a partir dos claims (`app_metadata`) e do membro no banco. O modelo de uma
action e das consultas com filtro está em `docs/regras/convencoes.md`.

---

## 5. Dois tipos de usuário — diferenças críticas

| Aspecto | Usuário Operacional | Cliente Final |
|---|---|---|
| Model no banco | `User` | `Client` |
| Role no JWT | NETWORK_ADMIN, BRANCH_ADMIN, RECEPTIONIST, PROFESSIONAL, FINANCIAL | CLIENT |
| `tenant_id` no JWT | Preenchido | `null` |
| `client_id` no JWT | `null` | Preenchido — só a MARCA "é cliente" (ver abaixo) |
| Login | E-mail + senha | E-mail + senha (a inicial é o CPF; a rede cria o acesso no cadastro) |
| Plataformas | Web + apps Android e iOS | Portal do cliente (web + apps Android e iOS) |
| Acesso ao banco | Filtra por `tenantId` / `branchId` | Filtra por `ctx.clientId` (a ficha da rede do endereço) |

A claim `role` da equipe (`NETWORK_ADMIN`, `BRANCH_ADMIN`…) é legada: são
identificadores do código, não cargos. Quem decide o que a pessoa faz é a
permissão do cargo dela (§11).

### O acesso da cliente — e a mesma pessoa em várias redes (2026-10-19)

Só a REDE cria o acesso (cadastro com acesso, ou o Copilot): não existe
cadastro da cliente pelo app. Login = e-mail, senha inicial = CPF — ou, sem
CPF, o número do passaporte ou do RNE da ficha (decisão 1 do Heitor,
2026-11-05: "concordo"; era "sem CPF, sem acesso por enquanto") —
(`lib/clients/acesso.ts`). Sem documento nenhum, sem acesso. Prova:
`e2e/ficha-acesso-sem-cpf.spec.ts`.

**Senha dada por outra pessoa é provisória** (2026-10-21, decisão do Heitor):
o membro criado pela Equipe e a cliente com o acesso criado pela rede
nascem com `app_metadata.senha_provisoria`, e o proxy leva a
`/update-password?primeiro=1` até a troca (a sessão de suporte passa).
`createUser` com senha sem a marca: `tests/senha-provisoria.test.ts` trava
(fora o cadastro da própria conta, em que a senha é da pessoa: o Heitor, 14/12).
Prova: `e2e/autenticacao-senha-inicial.spec.ts`.

**Um login por pessoa, uma ficha em cada rede** (decisão do Heitor). A
conta é dela; as fichas são de cada rede, e cada rede só vê a sua.
- **No banco**: no máximo uma ficha por login EM CADA REDE
  (`clients_um_login_por_rede`); o lado CLIENT das políticas usa
  `private.clientes_do_login()` — as fichas deste login, todas e só as dela.
  Política nova do lado da cliente passa por ela, nunca pela claim nem por
  `auth_id = auth.uid() … limit 1`.
- **No app, a ficha é a da rede do ENDEREÇO** (`fichaDaRequisicao`, no
  `buildContext`, pelo `x-bellaris-caminho`): `ctx.clientId` muda com a
  rede. A claim `client_id` é só a marca "é cliente" — nunca escolha dado
  por ela. Rota sem unidade no endereço (`/api/*`) confere as fichas do login
  (`getCachedFichasDoLogin`), não `ctx.clientId`.
- **Dar acesso a quem já tem conta** (`login_de_cliente_para_ligar_doc`):
  e-mail de CLIENTE com uma ficha de mesmo CPF — ou, sem CPF, do mesmo
  passaporte/RNE (tipo e número) — → a ficha nova entra nessa conta, sem
  mexer na senha nem no token. Documento diferente, e-mail de equipe ou da
  plataforma → recusado. Rollback só apaga login NOVO.
- **A entrada**: uma rede → direto; várias → o seletor `/auth/clinicas`
  no primeiro login (e uma vez de novo quando entra uma rede nova), depois
  a última usada (`destinoDaCliente`, o único caminho dos quatro pontos de
  login). Rede fechada (bloqueada, sem portal no plano) não tranca as
  outras.
- Avisos no celular vão aos aparelhos de todas as fichas do login
  (`aparelhos_da_cliente`); o bônus de primeiro acesso é por rede.
- Fica de fora: a mesma pessoa como EQUIPE de uma rede e cliente de outra
  com o mesmo e-mail (usa outro e-mail).
- Prova: `e2e/portal-cliente-varias-redes.spec.ts`.
- **A ficha é da REDE, não da unidade de cadastro** (H5, 2026-11-01: "A
  cliente é da clínica, pode agendar em qualquer unidade da clínica"). O portal
  de QUALQUER unidade ativa da rede da ficha abre a mesma ficha
  (`slugsDaRede` em `fichaDaRequisicao`; o layout de `[slug]` confere a
  rede); o agendar do app usa a unidade do ENDEREÇO, pergunta "Em qual
  unidade?" quando há mais de uma e grava pelo `createAppointmentCore`. Na
  equipe, quem tem Clientes em Gerenciar edita, arquiva e reativa a cliente de
  qualquer unidade. Nada se prende a `clients.branch_id` — é só "onde a ficha nasceu", e o cadastro
  não pergunta unidade (18/11): a RLS de `clients` e dos injetáveis confere a REDE (`20261124200001`), e o
  portal abre na última unidade usada (`clients.portal_ultima_unidade`; sem ela, a primeira ativa —
  `lib/clientes/unidade-do-portal.ts`). Prova:
  `e2e/portal-cliente-outra-unidade.spec.ts`, `e2e/ficha-de-outra-unidade.spec.ts`.
- **O endereço (slug) da unidade é único no sistema inteiro**
  (`branches_slug_unico`, 2026-10-19) — é o que deixa o endereço decidir a
  ficha. `createBranch` escolhe um livre sozinho (`lib/unidades/endereco.ts`):
  o nome; ocupado por outra rede ou por uma rota do sistema
  (`ENDERECOS_RESERVADOS`), o nome com o da rede no fim; depois, numerado.
  Pasta nova no topo de `app/` entra na reserva
  (`tests/endereco-da-unidade.test.ts` trava). Prova:
  `e2e/estrutura-endereco-da-unidade.spec.ts`.

---

## 6. Roteamento e portais

### Web

| Rota | Portal | Acesso |
|---|---|---|
| `/admin/*` | Rede | NETWORK_ADMIN |
| `/[slug]/*` | Unidade | BRANCH_ADMIN, RECEPTIONIST, PROFESSIONAL, FINANCIAL |
| `/[slug]/cliente/*` | Cliente final | CLIENT (autenticado) |

A coluna "Acesso" e o redirect abaixo citam a claim `role` (legada, §5): não
são cargos. O que a pessoa abre em cada portal é a abrangência e a permissão
do cargo (§11).

**Não existe agendamento público sem login.** Só há dois caminhos para criar um
agendamento: a equipe autenticada, ou o próprio cliente pelo portal/app — e
neste caso apenas para procedimentos marcados como `visible_on_client_app`
(self-service). Decisão de produto de 2026-09-09.

Redirect pós-login:
```
NETWORK_ADMIN  → /admin/dashboard
outros         → /[branch.slug]/dashboard
```

Com a sessão aberta, `/login` leva ao destino (`destinoPelosClaims`,
`lib/destino-da-sessao.ts` — o mesmo do login; com `?acesso=` não, que é a
volta de um portão), `/admin` vai ao painel pelo layout e a cliente em
`/setup` vai ao portal (J-67). Prova: `e2e/rotas-com-sessao-levam-ao-destino.spec.ts`.

### Portal não é a unidade do registro

O `slug` que um componente recebe é a **unidade do registro**; o portal é **onde a
pessoa está**. Confundir os dois foi o que fazia o `/admin` jogar quem clicava em
"+ Agendar" para dentro de uma unidade.

- Navegação em componente que roda nos dois portais vem de
  `apps/web/lib/rotas.ts` (`ehPortalDaRede`, `rotaNoPortal` e os atalhos
  `rotaCliente`, `rotaAgenda`, `rotaAtendimento`, `rotaInbox`, `rotaCheckout`…),
  que decide pelo `usePathname()`. Nunca monte `/${slug}/…` à mão nesses
  componentes — em componente exclusivo de um portal, à vontade.
- **Telas iguais têm o mesmo sufixo nos dois portais** (`/admin/estoque` e
  `/[slug]/estoque`), senão cada helper precisaria de um `if`. Caminho antigo
  vira `redirect()` de uma linha, como em `app/[slug]/stock/page.tsx`.
- Tela que existe na unidade e é útil à rede ganha a versão em `/admin`, com o
  corpo em `app/_shared/` (pasta privada: o `_` a mantém fora do roteamento) e
  as duas páginas finas — a da unidade resolve a unidade pelo slug, a da rede
  pelo próprio registro. Ver `sessao-de-atendimento.tsx`, `checkout-de-plano.tsx`.
- Drill-down da rede (“ver esta unidade”) é `?unidade=<id|slug>` na tela da
  rede, não link para o portal da unidade. A única saída de portal que sobra é o
  card “Abrir unidade” no dashboard, onde entrar nela é a intenção.
- **Toda `page.tsx` chama `assertPermission` por si**, mesmo com o layout já
  conferindo: o layout protege a navegação, não a URL. E mais: **layout e
  página renderizam em PARALELO** — o `redirect` do layout decide a resposta,
  mas o código da página roda mesmo assim, com as consultas dela. Página sem
  módulo (os dashboards) repete a trava do layout. Por isso, antes do
  `assertPermission`, toda tela de equipe (page.tsx e layout de dentro) abre
  por `portalDaRede()` ou `portalDaUnidade(slug)`
  (`lib/abrangencia-do-portal.ts`, D1 da 63ª): até 02/12 o corpo do 307 da
  abrangência levava o que a página leu, e quem só alcança a unidade A lia as
  comissões da B na resposta crua. Trava: `tests/paginas-conferem-a-abrangencia.test.ts`.
- O layout de `[slug]` deixa o CLIENTE passar (é por ele que se chega a
  `/[slug]/cliente`): tela de equipe em `[slug]` sem `assertPermission` é tela
  aberta ao cliente final. Prova em `e2e/portais-isolamento.spec.ts`.
  Desde 2026-10-21 o layout também LEVA a cliente que abre uma tela da equipe
  ao portal dela (`/[slug]/cliente`) — a trava da página continua valendo.
- Redirecionamento por abrangência (outra unidade pela URL, `/admin` de quem
  não tem “A rede inteira”) leva o motivo: `comAviso(…)` → `?aviso=`, que o
  `<AvisoDaUrl>` dos layouts mostra e tira da URL (`lib/aviso-da-url.ts`,
  J-29). Prova: `e2e/abrangencia-aviso-ao-redirecionar.spec.ts`.
- **Rota PÚBLICA se declara em `lib/supabase/middleware.ts`**, não só deixando
  de chamar `getTenantContext`. O proxy manda para `/login` tudo que
  não estiver na lista — a página pode não pedir sessão e mesmo assim nunca ser
  vista. Hoje são: `/`, `/privacidade`, `/verificar*` (conferir documento
  assinado), `/assinar/*` (o link de assinatura), `/pre-atendimento/*` (o
  link da ficha de saúde), `/schedule` e `/schedule/…` (o caminho exato, não o
  prefixo: a unidade `schedule-studio` não é pública) e
  `/api/*`, mais as telas de autenticação.
  - Quem precisa disso: o que é lido por quem **ainda não entrou** ou **nunca
    vai entrar**. A política de privacidade é o caso típico — e loja de
    aplicativo exige uma URL pública para publicar o app.
  - `/auth/confirm` também é pública: é a volta do link de e-mail do
    Supabase, e é ela que ABRE a sessão (troca `?code=` ou `?token_hash=`,
    e segue para `next`, só caminho interno). A recuperação de senha passa
    por ela até `/update-password`. Prova: `e2e/autenticacao.spec.ts`.
  - **Login só nasce pelo servidor** (o Heitor, 2026-12-14: "tudo que envolve
    registro no banco tem que ser feito pelo servidor"). O cadastro
    (`registerAction`) cria o login pela administração do Auth e manda a
    confirmação pelo reenvio; o cadastro aberto do Supabase fica DESLIGADO
    (na produção, "Allow new users to sign up"; no banco de teste,
    `enable_signup = false`). Com ele ligado, qualquer um criava login direto
    pela chave pública. `auth.signUp` não volta ao código
    (`tests/cadastro-pelo-servidor.test.ts`). Prova:
    `e2e/autenticacao-cadastro-pelo-servidor.spec.ts`.
  - `e2e/privacidade-publica.spec.ts` confere sem sessão
    (`storageState` vazio), que é o único jeito de a regressão aparecer:
    logado, a página abre de qualquer forma.
- ⚠️ **Endereço público nunca sai de `req.url` / `req.nextUrl.origin`.** O
  servidor standalone (o do Docker) monta os dois a partir do `HOSTNAME` em
  que escuta (`0.0.0.0`), não do domínio acessado: até 2026-09-28
  `/auth/confirm` mandava para `https://0.0.0.0:8080/login` em produção — todo
  link de e-mail e o retorno do OAuth da Meta quebrados. Redirect absoluto e
  `redirect_uri` usam `origemPublica` / `urlPublica` (`lib/origem.ts`). No
  `next dev` não aparece: só a suíte contra o build pega.
- ⚠️ **Por isso toda rota de `/api/*` se defende sozinha** — o proxy não barra
  nenhuma. Cron pelo `CRON_SECRET`, webhook pela assinatura ou token do
  provedor, e o resto por
  sessão **e permissão** (`getTenantContext` + `can`). Foi o que faltou no
  `/api/geocode` (proxy aberto) e no OAuth da Meta (qualquer membro trocava a
  conta ligada à rede). Rota nova entra em `e2e/api-sem-credencial.spec.ts`.

### Busca universal (topbar, 2026-10-03)

Em `docs/regras/busca.md`.

### Plataforma e suporte (apps próprios desde 2026-10-06)

Em `docs/regras/plataforma.md`: os apps `sistema` e `suporte` (outros hosts),
as assinaturas pelo Asaas, a rede bloqueada, o "entrar como" entre origens, o
cache entre processos e os chamados. ⚠️ O app da rede RECUSA a marca da
plataforma. Mexeu em `buildContext`, `jwt_claim`, no proxy ou nos destinos de
login, leia antes: o portão da rede bloqueada e a sessão de suporte moram ali.

### Apps (Android e iOS)

O app é o portal web num Capacitor: as rotas são as mesmas, e o login decide o
portal pelo contexto (rede, unidade ou cliente final). A casca abre só
`app.bellarisos.com` (`capacitor.config.ts`); o sistema e o suporte não têm app.
A casca põe `BellarisOSApp` no fim do user-agent (`appendUserAgent`): é por
ela que o servidor sabe que o pedido veio do app. Pelo app não se contrata
adicional nem se muda de plano (o Heitor, 2026-12-03: "apenas pela versão
desktop"); a versão antiga da Play não manda a marca, e a tela confere também
`Capacitor.isNativePlatform()`. O que é nativo é pouco: push (FCM), barra de status, o `CookieManager.flush()`
ao pausar (`MainActivity`, Android) e, no iOS, o `AppDelegate` que troca o
token do APNs pelo do FCM (o servidor só fala FCM v1). A sessão é o cookie
httpOnly do WebView, não um espelho nas Preferences (saiu em 2026-10-06, com o
refresh token legível pelo JS), e fica fora do backup nos dois sistemas
(`allowBackup="false"` e `data_extraction_rules.xml`; no iOS, as pastas do
WebKit com `isExcludedFromBackup`). As chaves do Firebase
(`google-services.json`, `GoogleService-Info.plist`) não entram no
repositório. Os plugins do iOS vão pelo Swift Package Manager (sem CocoaPods):
no Mac, `npx cap sync ios` antes de abrir o Xcode reescreve o `Package.swift`.
Só HTTPS (`cleartext: false`); para desenvolver contra `http` local, liberar
só na cópia local. Prova: `tests/app-nativo-casca.test.ts`.

---

## 7. Packages compartilhados

- `packages/types` — os tipos do domínio (`JwtClaims`, `AppointmentWithClient`,
  o catálogo de eventos…).
- `packages/validators` — só os schemas de autenticação; schema novo entra
  quando tiver quem o importe.
- `packages/utils` — `formatBRL`, `formatDate`, `maskCPF`.
- **`packages/nucleo`** (2026-10-06) — o código que o app da rede, o sistema e o
  suporte DIVIDEM, na mesma árvore do `apps/web` (`src/lib/…`,
  `src/components/…`): `db`, os clientes do Supabase e o cookie da sessão,
  `origem`, `notify`/`push`, `redes/*` (situação, cache, leitura da
  assinatura), `suporte/*`, `plataforma/{contexto,destino,auditoria}` e os
  componentes comuns (`seg-select`, `realtime-refresher`, `busca-na-url`).
  - O `apps/web` mantém shims no caminho antigo (`lib/db.ts` =
    `export * from '@estetica-os/nucleo/lib/db'`): importar de `@/lib/db`
    continua certo. Arquivo NOVO compartilhado nasce direto no núcleo.
  - O núcleo não importa de app nenhum (`@/` ali dentro resolveria para o
    app que compila): `tests/nucleo-sem-app.test.ts` trava.
  - O que fala com o Asaas NÃO é núcleo (`lib/redes/cobranca.ts`): o app da
    rede não carrega a cobrança.

---

## 8. Convenções de código

### Nomenclatura

```
Arquivos:          kebab-case         (appointment-card.tsx)
Componentes:       PascalCase         (AppointmentCard)
Hooks:             camelCase + use    (useAppointments)
Server Actions:    camelCase + verbo  (createAppointment)
Tipos/Interfaces:  PascalCase         (AppointmentWithClient)
Constantes:        SCREAMING_SNAKE    (MAX_BRANCH_COUNT)
Variáveis/funções: camelCase
```

### Server Action e consulta

O modelo (contexto → `assertPermission` → zod → `gravar`/`ler`, `branch_id`
do contexto e nunca do input) e os filtros obrigatórios por quem consulta
(unidade, rede, cliente final) estão em `docs/regras/convencoes.md` — leia
antes da primeira action ou consulta numa sessão.

---

## 9. Módulos do sistema

**As regras de cada módulo moram em `docs/regras/`, um arquivo por área.** O
CLAUDE.md passou de 160 mil caracteres e é carregado inteiro em toda sessão;
em 2026-10-06 ficou aqui só o que vale para o sistema inteiro. O texto das
regras não mudou, só de lugar, e os números de seção se mantiveram: quem no
código ou no DEVLOG cita "CLAUDE.md §9.7" acha a seção pela tabela.

> **OBRIGATÓRIO:** antes de mexer numa área, leia o arquivo dela INTEIRO —
> inclusive o "O que nunca fazer aqui" do fim. A mudança tocou duas áreas,
> leia as duas. O gatilho é o que você vai abrir: arquivo, tabela, função ou
> tela da coluna da direita.

| Arquivo (`docs/regras/`) | Seções | Ler antes de mexer em |
|---|---|---|
| `atendimento.md` | §9.1 Agenda, §9.3 Procedimentos, §9.4 Prontuário, §9.5 Estoque, §10 Conclusão do atendimento | `appointments`, `lib/appointments/`, `createAppointmentCore`, `procedures`, `medical_records*`, `forms`, `pre_atendimento*`, `lib/pre-atendimento/`, `lib/anamnese-geral.ts`, `stock_*`, `product_batches`, `lib/estoque/`, `finishSession`, `concluir_atendimento`, agenda, sessão de atendimento |
| `crm-inbox.md` | §9.2 Clientes / CRM (com LGPD), §9.2.1 Contato, conversa, oportunidade e cliente | `clients`, `contacts`, `conversations`, `leads`, `lead_events`, `lib/inbox/`, `lib/crm/`, `lib/contatos/`, `inbox_pagina`, `actions/inbox.ts`, `actions/lgpd.ts`, inbox, quadro de oportunidades, ficha do cliente |
| `fidelidade.md` | §9.2.2 Fidelidade | `loyalty_*`, `lib/fidelidade/`, `confirmar_pagamento_do_atendimento`, pontos, vouchers, recompensas |
| `vendas-financeiro.md` | §9.3.1 Pacotes, §9.3.2 Pré-pago, §9.3.4 Crédito interno vendido, §9.6 Financeiro | `service_packages*`, `client_packages`, `package_sessions`, `procedure_sales*`, `financial_transactions`, `internal_credits`, `creditos_vendidos`, `actions/credito-interno.ts`, `estornar_transacao`, `lib/checkout/`, `lib/vendas/`, `lib/pacotes/`, `lib/creditos/`, `actions/pre-pago.ts`, `actions/financial.ts`, checkout do plano, "Vender", desconto, parcelas |
| `comissoes.md` | §9.7 Comissões | `commission_*`, `commissions`, `payment_fees`, `lib/comissoes/`, `comissao_*`, Financeiro → Comissões |
| `documentos.md` | §9.4.1 Documentos (termos e contratos) | `issued_documents`, `document_*`, `consent_terms`, `lib/documentos/`, `components/admin/editor-rico/`, `/verificar`, `/assinar`, PDF assinado, tela de Documentos |
| `whatsapp-push.md` | §9.8 Push, §9.8.0 Números de WhatsApp, §9.8.1 Coexistência × Cloud API | `whatsapp_numbers*`, `integration_configs`, `lib/whatsapp/`, `lib/channels/`, `lib/templates/`, `lib/notifications/`, `lib/integracoes/`, `actions/uazapi-connection.ts`, `/api/webhooks/whatsapp` e `/meta`, templates, push |
| `automacoes.md` | §9.9 Eventos de domínio e automações | `domain_events`, `automation_*`, `lib/events/`, `lib/automacoes/`, `packages/types/src/eventos.ts`, campanhas, `lib/campanhas/`, `campanha_*`, `publicos`, `lib/publicos/` |
| `plataforma.md` | §6 Plataforma e suporte (os apps sistema e suporte, Asaas, "entrar como", chamados) | `apps/sistema`, `apps/suporte`, `lib/plataforma/`, `lib/suporte/`, `lib/redes/`, `lib/asaas/`, `/auth/suporte-*`, `/api/interno/`, `support_*`, `platform_*`, `tenant_subscriptions`, `subscription_invoices`, `buildContext`, `jwt_claim`, `/conta-suspensa`, Ajuda da topbar |
| `copilot.md` | O Copilot (a secretária virtual, 2026-10-08) | `lib/copilot/`, `components/copilot/`, `/api/copilot`, `actions/copilot.ts`, `copilot_*`, ferramenta nova do Copilot, `lib/appointments/alteracoes.ts`, `lib/financeiro/lancamento.ts`, `lib/estoque/movimentos.ts`, `lib/crm/oportunidade.ts` |
| `site.md` | O site (bellarisos.com, 2026-10-17) | `apps/site`, `planos_do_site`, `e2e-site/`, `e2e-capturas/`, `apps/site/public/telas/` |
| `busca.md` | §6 Busca universal | `busca_universal`, `lib/busca/`, `actions/busca.ts`, `busca-universal.tsx` |
| `design.md` | §13 Design System ("Rosé Vivo") | qualquer componente visual, `globals.css`, seletor, modal, popover, menu |
| `indicadores.md` | §13.1 Indicadores | `lib/metrics/`, `metrics_*`, `lib/datetime.ts`, `resolvePeriod`, dashboard, relatórios (inclusive o de vendas), qualquer número na tela |
| `infra.md` | §12 Variáveis de ambiente, §14.1 Cron, o CSP do app da rede | env, `scripts/cron.mjs`, `app/api/cron/`, Railway, Dockerfile, `lib/seguranca/csp.ts` |
| `e2e.md` | §15 A completa em duas metades e o apoio do E2E | `apps/web/e2e/`, `playwright*.config.ts`, `.github/workflows/e2e.yml` |
| `convencoes.md` | §4/§8 os modelos de action e de consulta | a primeira action ou consulta nova da sessão |

Regra nova de módulo vai para o arquivo da área; regra que vale para o
sistema inteiro fica aqui. Área nova ganha arquivo e linha nesta tabela.

---

## 10. Fluxo de conclusão de atendimento

Em `docs/regras/atendimento.md`. É UMA transação (`concluir_atendimento`):
nenhuma parte da conclusão se grava fora dela.

---

## 11. Permissões por módulo

Não existem mais cargos fixos. Cada rede cria seus próprios cargos (`tenant_roles`)
e monta a matriz em Configurações → Cargos. A rede nasce com quatro MODELOS
editáveis (Gerente, Recepcionista, Profissional, Financeiro — matriz inicial em
`private.cargos_modelo_semear`, 2026-10-21); de sistema só o "Admin da rede" e
o "Não definido". A autorização tem **dois eixos**:

| Eixo | Onde mora | O que decide |
|---|---|---|
| **Módulo × nível** | `role_permissions.level` (`NONE`/`VIEW`/`MANAGE`) | até onde o cargo mexe |
| **Abrangência** | `users.branch_id` (`null` = "A rede inteira") + `users.outras_unidades` | em quais unidades |

O nível é do **cargo**, a abrangência é do **membro**. Um mesmo cargo serve para
alguém de uma unidade e para alguém da rede.

**Não existe "só os meus"** (o Heitor, 2026-11-23: "pode tirar, as vistas
pessoais resolvem, no crm acho que não se aplica diretamente e talvez o melhor
caminho seja pelo filtro de dono da oportunidade"). Quem tem o módulo em Ver vê
tudo, em Gerenciar mexe em tudo — sempre dentro da abrangência. A coluna
`role_permissions.scope` ficou no banco e guarda sempre `ALL`: nada a lê
(`tests/sem-so-os-meus.test.ts` trava a volta de `ownerFilter`, `ctx.scopes`
e do refino do inbox). Quem quer ver só as suas oportunidades usa o filtro de
responsável da tela.

**As vistas pessoais** (SM2): quem ATENDE e não tem a Agenda vê a **Minha
agenda** (só os horários dela); quem atende ou tem comissão no nome dela (o
percentual próprio ou uma comissão gravada, 23/11) e não tem o Financeiro vê as
**Minhas comissões** (só as dela). `vistaPessoal(ctx,
'agenda' | 'financial')` (`lib/auth.ts`) devolve o id dela nesses casos (e
`null` quando ela tem o módulo, que já mostra tudo) — é o filtro da consulta e
a trava da página (`can(ctx, M, 'VIEW') || vistaPessoal(ctx, M) !== null`). A
vista só MOSTRA: nenhuma ação passa a valer por ela.

**A abrangência é "A rede inteira" OU as unidades marcadas, uma ou mais**
(EQ1a/EQ1b, Bloco Equipe, 2026-11-14). No banco: `users.branch_id` nulo = a
rede inteira (todas, inclusive as que vierem); preenchido = a PRIMEIRA (a
principal: a claim `branch_id`, o destino do login) e `users.outras_unidades`
as outras (sem tabela de junção: PGRST201). No contexto: `ctx.unidades`
(null = a rede inteira; senão a principal primeiro) e `ctx.branchId` = a
unidade em que ela ESTÁ — a do endereço (`x-bellaris-caminho`), se é uma das
dela; senão a principal. `ctx.branchId === null` continua querendo dizer "é
da rede" (H7, o `/admin`, quem abriu o prontuário): duas unidades NÃO são a
rede. Registro de outra unidade se confere com `alcancaUnidade` (que lê
`ctx.unidades`), nunca com `=== ctx.branchId`. Na RLS,
`private.can_access_branch` aceita as outras pela
`private.minhas_outras_unidades()` (lida pelo `auth.uid()`, uma vez por
transação). Prova: `e2e/equipe-varias-unidades.spec.ts`.

**Cada passo do atendimento, um módulo** (o Heitor, 2026-11-18: "Só inicia e
conclui atendimento quem tem gerenciar no atendimento"; 2026-11-23, UM1–UM5:
"concordo"): a Agenda agenda, confirma, marca a chegada, remarca, cancela e
marca a falta; o `atendimento` em Ver abre a tela do atendimento, em
Gerenciar inicia, conclui, desiste no meio e monta o plano (na avaliação ou
depois, com a unidade do plano ao alcance); o clínico (ficha de saúde,
evolução, fotos) é do Prontuário em Gerenciar, sem precisar atender; os
injetáveis (planejar, registrar a aplicação) são do Atendimento em Gerenciar
com o Prontuário em Ver, e vê-los, do Prontuário em Ver (o Heitor, 2026-11-23:
"o mapa de injetaveis é pra quem realiza atendimento"; e "ok" a gravar pedir as
duas); receber é do PDV (`podeReceber`). O "Atende" não dá permissão nenhuma. Regra
em `docs/regras/atendimento.md`.

Os 20 módulos: `agenda`, `atendimento`, `clients`, `loyalty`, `medical_records`, `documents`,
`procedures`, `stock`, `financial`, `cashier`, `crm`, `marketing`, `reports`, `team`,
`forms`, `roles`, `settings`, `automations`, `copilot` e `audit` (a Auditoria: SÓ da
Admin da rede — o Heitor, 2026-11-16: "Auditoria é só admin". Fora da matriz de Cargos, não se dá a cargo
nenhum: `MODULOS_SO_DA_ADMIN` e `assertAuditoria`; regra em `docs/regras/plataforma.md`). Módulo novo (menos os só
da Admin da rede) entra num grupo
de `MODULE_GROUPS` (`lib/permissions-copy.ts`) — fora de grupo ele não aparece na
tela de Cargos (`tests/permissions.test.ts` trava). Nem todo módulo distingue os três níveis — `MODULE_LEVELS`
(`lib/permissions.ts`) declara o que cada um aceita, e a tela de cargos só
oferece esses.

**Relatórios tem um eixo a mais**: `reports: VIEW` abre a tela, e
`role_report_tabs` diz QUAIS abas o cargo enxerga — o time comercial vê o funil
sem ver o faturamento. Sem nenhuma aba marcada, o módulo vale NONE
(`buildContext`): a entrada some do menu em vez de abrir uma tela vazia, e o
resumo do cargo ("O que essa pessoa vai ver") diz por quê (A5). Ler com
`podeVerRelatorio(ctx, aba)` — é o que a seção de relatórios usa. A aba
Financeiro só vale com o Financeiro em Ver; a Vendas, não (o Heitor,
2026-11-23: "financeiro é uma coisa, vendas é outra"; `docs/regras/indicadores.md`).

```typescript
// A trava lança semAcesso() (lib/sem-acesso.ts), nunca new Error('Forbidden'):
// em produção o Next troca a mensagem de todo erro do servidor, e só o digest
// fixo dela deixa a tela dizer "sem acesso" em vez de "algo deu errado".
// lib/auth.ts — os quatro helpers de autorização
assertPermission(ctx, 'agenda', 'MANAGE')                    // barra (throw)
assertAnyPermission(ctx, ['settings', 'roles', 'forms'], 'MANAGE')  // tela multi-módulo
can(ctx, 'medical_records', 'VIEW')                          // esconde UI
vistaPessoal(ctx, 'agenda')                                  // internalUserId | null → só a vista pessoal
```

Regras:
- **Nunca** decida acesso por nome de cargo (`ctx.role === 'NETWORK_ADMIN'`).
  Para "só quem é da rede", use a abrangência: `ctx.branchId === null`.
  O "tudo" da Admin da rede (`ctx.isNetworkAdmin`) vem do CARGO no banco
  (`tenant_roles.key = 'NETWORK_ADMIN'` com `is_system`, no membro em cache),
  nunca da claim `role` do token (C58, F70: a claim valia mais que o cargo
  gravado, e a Admin rebaixada seguia com tudo até o token renovar).
- **Ninguém dá um cargo com mais acesso que o próprio** (H7, F70): a Equipe
  mostra o cargo acima desligado e a action recusa (`lib/equipe/cargo-acima.ts`);
  a Admin da rede dá qualquer um. Regra em `docs/regras/plataforma.md`.
- A vista pessoal passa `vistaPessoal` para dentro da query. Filtrar só na
  renderização deixa o registro acessível pelo id.
- **O "Atende" é por unidade** (`users.atende_em`; decisão 2 do Heitor, 8ª
  simulação: "o atende vira um checklist com todas as unidades, as que
  estiverem marcadas ficam disponiveis"): nas unidades marcadas a pessoa
  aparece como profissional (agenda, agendar, repasse, comissão, relatórios).
  `provides_services` = "atende em alguma unidade", mantido junto da lista pelo
  gatilho `atende_em_sincronizar`. Não é permissão e não deriva nível nem
  abrangência (abre só as vistas pessoais). **E só vale nas unidades da
  pessoa** (o Heitor, 2026-11-23: "uma pessoa só pode atender nas unidades que
  faz parte, isso é obvio"): "A rede inteira" = qualquer unidade da rede; senão,
  só a principal e as outras dela. A Equipe só oferece essas, e
  `createTeamMember`/`updateTeamMember` recusam o resto
  (`atendeForaDasUnidades`, `lib/equipe/atende.ts`). Não existe alcançar o
  agendamento de uma unidade fora da abrangência (saiu o AG-30):
  `alcancaOAgendamento` é a abrangência, e só. Regra em
  `docs/regras/atendimento.md` §9.1 e `plataforma.md`.
- **Quais números de WhatsApp o cargo vê no inbox é do CARGO**
  (`tenant_roles.inbox_caixas`, na linha do CRM da matriz): `todas` (padrão)
  ou `minhas` — só as caixas a que a pessoa está ligada em
  `whatsapp_number_users`. Sem número ligado, nenhum WhatsApp; conversa sem
  caixa (Instagram, Messenger) passa sempre. Soma-se ao CRM em Ver. Ligar a
  pessoa ao número decide por onde ela ENVIA; isto decide o que ela VÊ. A regra
  mora em `caixasDoAlcance` (`lib/inbox/alcance.ts`), usada pela lista, pelas
  outras threads e pela abertura por id.
- **Membro desativado não opera.** `buildContext` confere `users.is_active`
  (via `getCachedMember`) e manda para `/login?acesso=desativado`; desativar
  também bloqueia a conta no Auth (`ban_duration`) e expira o cache do membro
  com `revalidateTag(tag, { expire: 0 })` — o `'max'` serviria o valor velho em
  mais uma requisição, e o `updateTag` se mostrou instável no `unstable_cache`
  (2026-10-21). Até 2026-09-27 desativar era uma coluna que nada lia. Ninguém
  desativa a si mesmo. O login diz "Seu acesso foi desativado. Fale com quem administra a rede."
  SEMPRE que o Auth responde `user_banned`, com qualquer senha (2026-11-01):
  conferir a senha antes (`senha_da_conta_confere`, J-68) era um oráculo de
  senha sem limite — a função perdeu a execução em `20261101000501`.
  **Desativar oferece repassar** os agendamentos futuros e as oportunidades
  abertas, caso a caso ou todos de uma vez (H6, `lib/equipe/repasse.ts`).
  Prova: `e2e/membro-desativado.spec.ts`, `e2e/equipe-desativar-repassa.spec.ts`.
- **Nenhum login do app da rede sem vínculo** (o Heitor, 2026-11-01: "ou é rede ou
  é unidade"): todo login é membro de uma rede ou cliente com ficha (a
  plataforma à parte). Login novo grava o vínculo por `comLoginNovo`, que
  apaga o login se o vínculo falha; o que sobrar não entra ("Esta conta não
  tem acesso a nenhuma rede."). Ver `docs/regras/plataforma.md`.
- **Só a Admin da rede dá e altera o cargo de Admin da rede** (revisão do
  Heitor, 2026-10-29: "somente um admin pode promover alguém a admin" e
  "somente admin pode alterar admin"). Quem tem o cargo de SISTEMA Admin da
  rede promove outro membro (uma sócia: a abrangência vira a rede) e altera
  outra Admin — cargo, "atende", horário, comissão, desativar, reativar. Mais
  ninguém, nem quem tem a Equipe em Gerenciar: a tela não mostra o lápis, a
  comissão nem o desativar na linha de uma Admin, e as actions
  (`updateTeamMember`, `createTeamMember`, `deactivateTeamMember`,
  `reactivateTeamMember`, `salvarRegrasDoProfissional` e o valor dela na
  comissão do procedimento, `recusaDaComissaoDaAdmin`) recusam. A própria
  Admin edita em si o "atende" e o horário com o cargo travado (é assim que a
  Admin da rede que atende se marca profissional, D2), e não muda o próprio cargo; a
  última Admin ativa não é rebaixada nem desativada.
  ⚠️ É a EXCEÇÃO à regra de não decidir por cargo, porque a regra do Heitor é
  sobre ESTE cargo: ela confere o cargo de sistema pela chave no banco
  (`tenant_roles.key = 'NETWORK_ADMIN'` com `is_system`, nunca o rótulo nem
  `ctx.role`), num lugar só — `lib/equipe/admin-da-rede.ts`
  (`cargoEhAdminDaRede`, `souAdminDaRede`, `recusaDeMexerNaAdmin`). Seletor
  de cargo com valor fora das opções fica em "Selecione…", nunca no primeiro
  da lista (era o que rebaixava a Admin da rede). Prova:
  `e2e/equipe-dona-que-atende.spec.ts`.
- **A configuração da rede toda é só da Admin da rede** (o Heitor, 2026-11-18:
  "Configuração da rede toda só pela conta admin"; era a H7 de 01/11, quem
  tinha "A rede inteira"). Tags, funis, cargos, fichas, modelos de documento,
  integrações, automações, campanhas, templates, as Importações, a comissão do
  procedimento, a fidelidade, as maquininhas e o Pix, os adicionais do plano e os dados da rede: `mexeNaConfigDaRede`/`recusaDaConfigDaRede`
  (`lib/configuracao-da-rede.ts`) leem `ctx.isNetworkAdmin` (o cargo de sistema
  gravado, nunca a claim), e a aba diz "Esta configuração é só da Admin da
  rede." e quem a muda. Autorizar o suporte a entrar na conta também é só da
  Admin da rede (`podeAutorizar`, `lib/suporte/regras.ts`). Fica com quem tem
  a permissão: a aba Unidade (dados, horário, salas), o estoque e a equipe. As
  respostas rápidas são de cada pessoa (H8 do levantamento das regras,
  2026-11-11; a C73 entrou na F70). O cadastro de produtos, as categorias, as marcas e os
  fornecedores do estoque são de quem tem o Estoque em Gerenciar, e só isso
  (Bloco Estoque, 2026-11-14/15: "é só quem tem permissão de gerenciar"; a
  C63 e a C71 saíram), com a unidade do estoque inicial entre as da pessoa
  (E13). A
  lista dos dois lados está em `docs/regras/plataforma.md`. Prova:
  `e2e/permissoes-config-de-quem-tem-uma-unidade.spec.ts`.
- **A abrangência se confere na ACTION, não só no layout.** Registro de
  unidade que chega por id (agendamento, lançamento, plano, mapa, membro,
  unidade) passa por `alcancaUnidade` / `assertUnidade` (`lib/auth.ts`)
  depois de conferida a rede: quem é da rede alcança todas, quem tem unidades
  só as DELA (`ctx.unidades`), e registro sem unidade é da rede. Leitura que recebe
  `branchId` usa `ctx.branchId ?? branchId` — o pedido não vence a
  abrangência. Até 2026-09-28 quem tinha só a unidade A cancelava, recebia e
  estornava na B pelo id. Prova: `e2e/abrangencia-unidade.spec.ts`.
- **Todo caminho que cria ou move agendamento passa por
  `conferirPecasDoAgendamento`** (`lib/appointments/core.ts`): unidade,
  profissional, cliente e sala da rede, e a unidade ao alcance. O checkout,
  a sessão de pacote e a de plano gravavam o que o navegador mandasse.
- **A unidade do membro é da rede** (`assertBranchInTenant` em
  `actions/team.ts`), e **o agendamento só nasce com peças da rede**:
  `createAppointmentCore` confere unidade, profissional, cliente e sala, e quem
  não tem “A rede inteira” só agenda nas unidades dela. É o núcleo da agenda E do comercial — a
  conferência mora nele, não em cada chamador.
- Teste de regra de permissão ou de alcance precisa de um membro de verdade com
  o cargo do caso (`criarMembro`, `e2e/apoio/sessao.ts`): como admin a tela
  abre de qualquer jeito, e o teste não prova nada.
- **A trava da action é a única**: a RLS recorta por rede, não por módulo — sem
  o `assertPermission`, um membro sem o módulo grava pela action (provado em
  2026-09-27). `e2e/permissoes-acoes.spec.ts` chama uma action por módulo
  direto pelo id (`e2e/apoio/acao-direta.ts`) como membro sem nada e como
  membro que só vê, e confere o banco; cada caso tem o admin como controle.

---

## 12. Variáveis de ambiente

Em `docs/regras/infra.md`.

---

## 13. Design System — BellarisOS ("Rosé Vivo")

> **OBRIGATÓRIO:** Antes de construir qualquer componente visual, invoque a skill `/lumiere-design`
> e leia `docs/regras/design.md` (os princípios do projeto: hierarquia por
> preenchimento, tokens, seletores, modais, celular).

---

## 13.1 Indicadores — fonte única

> **OBRIGATÓRIO:** todo número exibido (KPI, gráfico, ranking, taxa, média) vem
> de `apps/web/lib/metrics/`. Nenhuma tela soma, conta ou divide por conta própria.

As definições canônicas, o fuso, o período e a regra única de receita estão
em `docs/regras/indicadores.md`.

---

## 14. O que nunca fazer

Aqui ficam as que valem para o sistema inteiro. As de um módulo estão no fim
do arquivo dele em `docs/regras/` ("O que nunca fazer aqui").

```
❌ Query sem filtro de tenant_id, branch_id ou client_id
❌ Expor SUPABASE_SERVICE_ROLE_KEY no client-side ou no mobile
❌ Usar branchId ou tenantId hardcoded — sempre vir do contexto de autenticação
❌ Deixar cliente (role CLIENT) acessar prontuário, financeiro ou dados de outros clientes
❌ Deletar registros financeiros ou de prontuário — usar soft delete ou flags
❌ Criar lógica de negócio duplicada no web e no mobile — extrair para packages/
❌ Construir componente visual sem invocar /lumiere-design primeiro
❌ Usar o slug do registro para decidir portal (é lib/rotas quem decide)
❌ page.tsx sem assertPermission próprio, confiando no layout
❌ page.tsx ou layout de dentro do portal que lê antes de portalDaRede/portalDaUnidade (o corpo do 307 leva o que ela leu)
❌ Rota de /api/* sem defesa própria (segredo, assinatura ou sessão + permissão) — o proxy não barra
❌ Somar/contar indicador na tela em vez de usar lib/metrics (trunca em 1000 linhas)
❌ Tela que lê as unidades com o próprio .eq('is_active', true) — é unidadesParaLer (a desativada com o que ficou conta e se alcança) ou unidadesParaCriar (lib/unidades/da-tela; tests/unidades-da-tela trava)
❌ Ler uma LISTA que cresce sem paginar (lerTodas) — o PostgREST corta em 1000 em silêncio, e .limit(2000) também vira 1000; filtrar no app DEPOIS de ler um lote (aniversário, "sem retorno") é o mesmo corte — o filtro vai para o banco
❌ Somar dinheiro por uma regra própria em vez de partir de metrics_receitas_pagas
❌ Migration que cria função sem notify pgrst, 'reload schema' no fim
❌ Tabela nova com chave estrangeira para DUAS tabelas na chave primária (ex.: appointments e procedures): o PostgREST a lê como junção e o embed entre as duas quebra no sistema inteiro com PGRST201 — derrubou agenda, atendimento e ficha por ~15 min em 2026-11-04 (docs/regras/atendimento.md)
❌ Montar janela de período com new Date(y, m, d) ou startOfMonth() do date-fns
❌ Exibir data SEM hora (nascimento) com formatDate/new Date — é meia-noite UTC e vira a véspera em Brasília; use formatDia/idadeEm (@estetica-os/utils)
❌ Comparar período parcial com período anterior inteiro
❌ Descartar o error de uma query (vira R$ 0,00 silencioso) — use gravar/ler/tentar
❌ Declarar variável plpgsql com nome de coluna (42702 dentro do gatilho, insert descartado)
❌ Pegar trabalho de uma fila sem reivindicar a linha (duas passagens executam duas vezes)
❌ Montar redirect ou redirect_uri com req.url / req.nextUrl.origin (é 0.0.0.0 no standalone) — use origemPublica
❌ Lançar new Error('Forbidden') à mão — use semAcesso() (em produção só o digest chega à tela)
❌ Contar com a MENSAGEM de um erro lançado no servidor na tela — em produção ela chega trocada; devolva { error } ou use erroParaTela
❌ loading.tsx no topo de um portal (app/admin, app/[slug]): envolve o [...rota] num Suspense e o 404 sai com HTTP 200 — cada seção tem o seu (tests/loading-fora-do-catch-all trava)
❌ Dar ao navegador config de runtime SÓ por <script> no layout raiz — o 404 dos portais vem na casca de erro do Next, desenhado pelo navegador, e o script não roda; vai também em <meta> (configDoSupabaseNoNavegador, docs/regras/infra.md)
❌ Subir o Next sem rodar a suíte contra o build (16.3.5+ quebra o refresh; abaixo de 16.3.0 trava a action)
❌ Update pela sessão sem conferir a linha devolvida (sem policy de UPDATE, atinge zero linhas sem erro)
❌ Action que recebe id de conversa/mensagem sem conversaAoAlcance (esconder da lista não tranca o id)
❌ Action que recebe id de oportunidade sem leadAoAlcance (vale também fora do CRM: agenda, clientes)
❌ Policy RLS que confere só o cargo (role <> 'CLIENT') sem conferir a REDE
❌ Política de leitura pela sessão em tabela de módulo (prontuário, comissões, lançamentos): a RLS não aplica o módulo nem a vista pessoal — o servidor lê, a tela assina um sinal
❌ Recortar por "os registros dela" a partir do cargo (ownerFilter, ctx.scopes, "só os meus") — saiu em 23/11; o que é da pessoa é vista pessoal (vistaPessoal)
❌ Decidir qualquer coisa por clients.branch_id (é só onde a ficha nasceu; a cliente é da rede)
❌ Política de INSERT/UPDATE/DELETE para a sessão em QUALQUER tabela — toda gravação passa pelo servidor (o Heitor, 19/11)
❌ Política de ESCRITA em tabela de configuração que confere só eh_da_rede() (sem o módulo, qualquer membro da rede grava) — a sessão lê, o servidor grava
❌ Policy de leitura numa tabela do Realtime sem `to authenticated` (o inscrito anônimo a estoura e o lote some para todos)
❌ Escolher a ficha da cliente pela claim client_id ou por auth_id … limit 1 (ela tem uma ficha por rede: é ctx.clientId no app, clientes_do_login() no banco)
❌ Gravar o slug de uma unidade sem escolherEndereco (lib/unidades/endereco.ts) — é único no sistema inteiro, e nunca o nome de uma rota
❌ Criar política de RLS em tabela de credencial (integration_configs, whatsapp_numbers) — só o servidor lê
❌ Função security definer em public que recebe tenant por parâmetro e fica aberta a anon/authenticated
❌ Receber um id em export 'use server' sem confirmar que ele é da rede da sessão
❌ Limpar um estado da rede ANTES de conferir o id que vai recebê-lo (setDefaultFunnel zerava o padrão)
❌ Action que recebe id de registro de UNIDADE e confere só a rede (use alcancaUnidade depois da rede)
❌ Action que grava configuração da rede toda sem recusaDaConfigDaRede (é só da Admin da rede, pelo cargo gravado — o Heitor, 18/11)
❌ Atribuir ao Heitor uma regra sem reler a fala dele, ou decidir regra de negócio sobre premissa que contraria uma regra dele (a "nova cliente da unidade" citava a H16, que diz o contrário — auditoria de 18/11)
❌ Botão que a pessoa não pode usar (o módulo em Ver, sem o módulo): a tela esconde, e a action devolve { error } em vez de lançar dentro do useActionState
❌ Criar agendamento fora de createAppointmentCore sem conferirPecasDoAgendamento
❌ Deixar o branchId do chamador vencer o do contexto numa leitura (ctx.branchId ?? branchId)
❌ Expirar cache com revalidateTag 'max' (serve o velho mais uma vez) ou com updateTag (instável no unstable_cache — 2026-10-21) — é revalidateTag(tag, { expire: 0 }) (tests/cache-expira-na-hora.test.ts trava)
❌ Fechar LISTA de período em "agora" (resolvePeriod.to) — use fullTo, o fim do período
❌ Tirar inicial de nome com nome[0] ou charAt(0) — use iniciaisDoNome (quebra em emoji)
❌ map() que devolve <> sem chave (a key no filho de dentro não conta)
❌ Chamar action que grava e ignorar o { error } que ela devolve
❌ Escrever no banco fora de transação quando duas gravações precisam valer juntas (padrão: o app calcula, uma função grava)
❌ Introduzir cores, fontes ou sombras fora dos tokens da skill /lumiere-design
❌ Escrever cor/sombra/raio/tamanho de fonte à mão em vez de var(--token)
❌ Escolher o tamanho de um seletor na tela (a altura é --altura-controle, e só)
❌ Pôr aparência de seletor no style inline — ele vence a classe e desfaz o padrão
❌ Abrir folha/overlay no celular em inset: 0 (fica atrás da topbar, sem fechar)
❌ Deixar barra de rolagem à mostra em área de conteúdo (só o modal a tem)
❌ Usar a paleta do Tailwind (red-600, green-600…) — o sistema tem a sua
❌ Encerrar uma entrega sem atualizar o DEVLOG e a memória (§16)
❌ Implementar feature sem o teste escrito antes e visto falhando (§15, TDD)
❌ Gravar cookie de sessão sem opcoesDoCookieDeSessao, ou ler/guardar a sessão no JS (o refresh token iria junto)
❌ Usar o primeiro do x-forwarded-for como IP de limite (o cliente o forja) — é o X-Real-IP
❌ Script, imagem, iframe, mídia ou conexão de fora nova no app da rede sem liberar no CSP (lib/seguranca/csp.ts) — ele BLOQUEIA desde 2026-10-22, e só no build
❌ Route handler que AGE pela sessão (POST) sem conferir o Origin — os hosts *.bellarisos.com são o mesmo SITE, e o cookie lax vai junto
❌ Rota [id] que leva o id da URL ao banco sem idOu404 (lib/id-da-rota) — o que não é uuid dá 22P02 e a tela de erro no lugar do 404
❌ Validar o destino `next` de um link com startsWith('/') — é caminhoInterno (lib/origem; `/\x.com` e tab viram `//x.com`)
❌ Mandar à tela dado clínico (evolução, anexo clínico, anotação do plano, ficha de saúde) sem podeVerClinico
❌ Tela nova que mostra dado clínico sem registrarAcessoAoProntuario (lib/prontuario/acessos.ts) — quem viu tem de ficar registrado
❌ Mandar config de integração ao navegador sem mascararSegredos (ou criar chave de credencial fora da lista)
❌ Gravar config de integração sem cifrarSegredos (lib/integracoes/cofre.ts) — o token iria em texto ao banco
❌ Action que manda algo ao PACIENTE (mensagem, campanha, link, pedido de assinatura) sem bloqueioDoSuporte
❌ Tabela clínica nova sem a política RESTRICTIVE suporte_sem_clinico
❌ Tabela nova sem as políticas RESTRICTIVE suporte_sem_escrita_ins/_upd/_del (a sessão de suporte gravaria pelo PostgREST; o laço está em 20261008000010)
❌ Gravação que o suporte faz pela tela usando o cliente da SESSÃO (é recusada no banco): o servidor grava pelo cliente de serviço, depois de conferir permissão e alcance
❌ Ler o nome de quem agiu fora do ctx (users.name pelo auth id) — perde a marca "via suporte"
❌ jwt_claim que consulta tabela a cada chamada (é por linha, em toda política) ou que vira security definer
❌ Política que confere auth.uid() em tabela que a sessão de suporte alcança, sem a restritiva do suporte
❌ Exportar de um arquivo 'use server' função que recebe a rede por parâmetro sem conferir quem chama (era o dispatchCampaignInline; trava: tests/actions-sem-rede-por-parametro.test.ts)
```

---

## 14.1 Jobs agendados (cron)

Em `docs/regras/infra.md`.

---

## 15. Comandos úteis

```bash
# Dev
pnpm dev                            # inicia todos os apps
pnpm dev --filter=web               # só o web

# Supabase
supabase start                      # inicia Supabase local
supabase db push                    # aplica migrations SQL
supabase gen types typescript       # gera tipos do schema

# Apps (apps/native)
npx cap sync android                # copia a config e os plugins para o projeto Android
npx cap open android                # abre no Android Studio para gerar o build
npx cap sync ios                    # no Mac: config e plugins (SPM) do projeto iOS
npx cap open ios                    # no Mac: abre no Xcode para gerar o build

# Qualidade
pnpm lint                           # ESLint em todos os packages
pnpm typecheck                      # tsc --noEmit em todos os packages
pnpm test                           # Vitest
pnpm --filter web test:e2e          # Playwright (sobe o dev sozinho)
pnpm --filter web test:e2e:afetados # só os testes da área alterada (--listar, --desde <ref>)
pnpm --filter web test:e2e:completa # a suíte inteira contra o build dos TRÊS apps, em duas metades
```

**TDD** (decisão do Heitor, 2026-10-06): o teste nasce ANTES da feature, roda e
FALHA pelo motivo certo (o comportamento que falta, não um erro do teste) — a
falha vai na mensagem do commit —, e só então se implementa até passar. Mudança
que só move código, sem comportamento novo, se apoia nos testes que já existem.

**Teste só muda se a regra mudou** (o Heitor, 2026-11-19: "o teste só pode ser
alterado se a regra foi alterada"; "a gente só sabe o que tá errado por causa
dos testes"). Teste que falha se corrige no CÓDIGO, até passar no teste que já
existe — nunca criando outro ao lado nem afrouxando o que estava. Alterar ou
apagar um teste exige a regra que mudou (a fala do Heitor, com a data), e toda
entrega lista ao Heitor cada teste alterado ou apagado, com essa regra.

**Qual E2E rodar** (decisão do Heitor, 2026-09-28 — a suíte inteira passa de
15 minutos, e esperar por ela a cada etapa tornava o desenvolvimento inviável):
- **Em cada etapa: só o que é NOVO** — o teste novo e, quando mexer em algo que
  já existia, os vizinhos diretos. `test:e2e:afetados --listar` ajuda a
  achá-los: escolhe os specs pela área dos arquivos alterados (`AREAS` em
  `scripts/e2e-afetados.mjs`); spec novo precisa cair numa área.
- Mexeu em arquivo **compartilhado** (auth, db, supabase, layouts, proxy,
  permissões, rotas, dependências)? Roda os vizinhos mais óbvios e AVISA o
  Heitor que vale uma completa — não roda por conta própria.
- **A completa roda SÓ QUANDO O HEITOR PEDE**: no GitHub Actions, à mão
  (`.github/workflows/e2e.yml`, `gh workflow run e2e.yml`), contra o build — ou
  local, `test:e2e:completa`. Não dispara a cada push, e ninguém espera por ela
  para seguir. Os secrets (só as três chaves do
  Supabase) moram no environment `e2e`, restrito à main; o workflow NUNCA
  roda em `pull_request`. CRON, Meta e VAPID são gerados a cada execução.
- **A completa em duas metades** (isolados × compartilhados) e o **apoio do
  E2E** (`apps/web/e2e/apoio/`: sessões, limpeza, outra rede, provedores
  falsos, ação direta) estão em `docs/regras/e2e.md`. Leia antes de escrever
  ou mexer num spec.

---

## 16. Registrar o que foi feito

> **Toda entrega termina em três lugares: o código, o `DEVLOG.md` e a memória.**
> Vale para feature nova e para edição do que já existe — decisão do Heitor em
> 2026-09-18.

Uma entrega só está pronta quando:

1. **O commit está na `main`**, com o raciocínio na mensagem (por que, não só o
   quê). É o registro mais detalhado e o único que nunca se perde.
   **Mas nunca direto nela** (o Heitor, 2026-12-14, com o Asaas em produção e a
   campanha no ar: "merge liberado quando todos os testes passam"). A `main` é
   o que está no ar: cada push nela publica os serviços no Railway. A entrega
   nasce num branch `entrega/<assunto>`, com os commits e os testes ali (Vitest
   inteiro, typecheck, lint, build e os E2E afetados, §15); passando tudo, o
   merge na `main` e o push são livres, sem pull request. A migration vai à
   produção só na hora do merge, logo antes do push: antes disso o banco
   ficaria à frente do código no ar.
2. **O `DEVLOG.md` reflete o estado atual.** Ele é o panorama: se a mudança
   alterou o que o sistema faz, o que uma decisão de produto passou a ser, ou o
   que está em aberto, o texto correspondente muda junto. Frente grande ganha
   entrada na linha do tempo; ajuste pequeno normalmente só corrige a seção de
   estado ou risca uma pendência. **Não deixar acumular para o fim** — foi assim
   que ele ficou três meses parado.
3. **A memória do Claude foi atualizada** (`memory/bellaris.md`, arquivo único).
   Lá vai o que não cabe no repositório: preferências de trabalho do Heitor,
   armadilhas de ambiente, o que é falso de propósito no banco de teste, e onde
   o trabalho parou.

O que vai em cada lugar, quando há dúvida: **o repositório documenta o sistema**
(CLAUDE.md o que é regra permanente, DEVLOG o que aconteceu e o que falta); **a
memória documenta o contexto de trabalhar neste projeto com esta pessoa nesta
máquina**. Regra de negócio nova é CLAUDE.md — a de um módulo, no arquivo
dele em `docs/regras/` (§9); aqui só a que vale para o sistema inteiro, e com
parcimônia: este arquivo é carregado em toda sessão. Entrega é DEVLOG. "O dev
server morre por memória nesta máquina" é memória.

---

*BellarisOS — CLAUDE.md v1.9 | 6 de outubro de 2026*
