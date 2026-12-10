# Webhooks do sistema: avisar quem assinou — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quando a primeira fatura de uma rede é paga, cada webhook ligado no sistema recebe um POST com os dados do lead, e a equipe da plataforma configura os webhooks e acompanha os envios numa aba nova.

**Architecture:** um gatilho em `subscription_invoices` põe o envio numa fila (`platform_webhook_envios`) na mesma transação da fatura paga. O sistema (`apps/sistema`) reivindica a fila por uma função do banco e faz o POST, logo depois do webhook do Asaas (`after()`) e num job de hora em hora. A aba `/webhooks` cadastra os destinos (`platform_webhooks`) e mostra os envios.

**Tech Stack:** Postgres (Supabase, migrations SQL), Next 16.3.4 (App Router, server actions) em `apps/sistema`, Playwright contra o build, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-webhooks-do-sistema-design.md`

## Global Constraints

- Leia antes: `CLAUDE.md`, `docs/regras/plataforma.md` inteiro, `docs/regras/convencoes.md`, `docs/regras/e2e.md`; Task 3 também `docs/regras/design.md` e a skill `/lumiere-design`.
- TDD: o teste nasce antes, roda e falha pelo motivo certo, e a falha vai na mensagem do commit. Teste existente só muda se a regra mudou.
- E2E contra o build dos três apps (portas 3100–3102, a do Asaas falso 3198). Antes de subir, anotar em `C:\Users\heito\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_89f4923a-00c1-4b16-ac14-09fc17edbe7e\assinatura-pela-rede.md`; ao terminar, anotar de novo.
- Banco: só o LOCAL (`apps/web/scripts/banco-local.mjs`). Nada na produção.
- Migration: tabelas com RLS ligada e ZERO políticas de acesso, mais as três restritivas `suporte_sem_escrita_ins/_upd/_del` com o mesmo corpo de `supabase/migrations/20261008000010*.sql`; função `security definer` em `public` com `revoke execute … from public, anon, authenticated` e `grant … to service_role`; `set search_path = ''`; termina com `notify pgrst, 'reload schema';`.
- Sistema: action abre com `getPlatformContext({ papel: 'ADMIN' })` e devolve `Resultado` (`{ ok: true } | { ok: false; error }`); página abre com `getPlatformContext({ verSistema: true })` e põe o que edita dentro de `<fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>`; tudo o que muda passa por `registrarNaPlataforma`.
- Rota de `/api/*` se defende sozinha: o job pelo `CRON_SECRET` (comparação em tempo constante, como `app/api/cron/assinaturas/route.ts`).
- Textos da tela em português do Brasil, curtos, sem explicar a tela (CLAUDE.md, princípio 7). Vocabulário: "rede", nunca "clínica".
- Commits só dos próprios arquivos, por nome (nunca `git add -A`), na `main`, sem push. Nunca `git stash`, reset ou troca de branch.
- Rede de simulação: o nome começa com `[sim]` (`apps/sistema/lib/redes/simulacao.ts`). Rede de E2E começa com `[e2e]` e conta como rede comum.

## Review Focus

1. Receptor lento: o POST espera até 10 s; passou disso, conta como falha e vai para a próxima tentativa (Task 2).
2. Webhook desligado ou apagado depois de o envio entrar na fila: o envio não sai (Task 2).
3. Responsável e rede sem telefone: `phone` vai `""`, e o envio sai assim mesmo (Task 1).
4. Endereço que não começa com `https://`, com espaço ou vazio: a action recusa com "O endereço precisa começar com https://." (Task 3).
5. Quem assinou no teste e ainda tem o plano no `agendado`: "Plano escolhido" é esse plano, não o de antes (Task 1).

---

### Task 1: O banco — webhooks, a fila e o gatilho da primeira fatura paga

**Files:**
- Create: `supabase/migrations/20270125100001_webhooks_do_sistema.sql`
- Test: `apps/web/e2e/sistema-webhooks-banco.spec.ts`

**Interfaces:**
- Produces:
  - `public.platform_webhooks (id uuid pk default gen_random_uuid(), nome text not null check (length(trim(nome)) between 2 and 60), evento text not null default 'rede.assinou' check (evento in ('rede.assinou')), url text not null, ativo boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`
  - `public.platform_webhook_envios (id uuid pk default gen_random_uuid(), webhook_id uuid references public.platform_webhooks(id) on delete set null, webhook_nome text not null, tenant_id uuid not null references public.tenants(id) on delete cascade, evento text not null, carga jsonb not null, situacao text not null default 'pendente' check (situacao in ('pendente','enviado','falhou')), tentativas int not null default 0, proxima_em timestamptz not null default now(), enviando_em timestamptz, ultimo_status int, ultimo_erro text, enviado_em timestamptz, created_at timestamptz not null default now())`, com `unique (webhook_id, tenant_id, evento)` e índice em `(situacao, proxima_em)`.
  - Gatilho `after insert or update of situacao on public.subscription_invoices for each row execute function private.webhooks_rede_assinou()`.
  - `public.webhooks_reivindicar(p_limite int default 20) returns table (id uuid, url text, carga jsonb, tentativas int, enviando_em timestamptz)`: marca `enviando_em = now()` e devolve as linhas `pendente` com `proxima_em <= now()`, `enviando_em is null or enviando_em < now() - interval '5 minutes'`, cujo webhook existe e está `ativo`; `for update of e skip locked`, `order by proxima_em`, `limit p_limite`. Só `service_role` executa.

O gatilho dispara quando a linha nova tem `situacao in ('CONFIRMED','RECEIVED','RECEIVED_IN_CASH')` e `not removida` (no update, só se a situação antiga não era paga) e NÃO existe outra fatura paga não removida da mesma rede (`id <> new.id`). A rede cujo `name` começa com `[sim]` não gera nada. Para cada `platform_webhooks` com `ativo` e `evento = 'rede.assinou'`, insere o envio com `on conflict do nothing`, `webhook_nome` copiado e a carga:

```json
{"name": "<responsável ou nome da rede>", "email": "<e-mail do responsável ou ''>", "phone": "<dígitos>", "custom_fields": {"Plano escolhido": "<nome do plano ou ''>"}}
```

- Responsável: o primeiro `users` da rede com o cargo `tenant_roles.key = 'NETWORK_ADMIN' and is_system`, `order by u.created_at, u.id` (a regra de `plataforma_redes_em_teste`, migration `20270111900001`). `email` = `coalesce(u.email, auth.users.email)`. Sem responsável: `name` = `tenants.name`, `email` = `''`.
- `phone`: `coalesce(nullif(u.phone,''), tenants.phone)`, só dígitos; com 12 ou 13 dígitos começando por `55`, sem os dois primeiros; sem nenhum, `''`.
- Plano: `platform_plans.nome` de `coalesce((tenant_subscriptions.agendado ->> 'plan_id')::uuid, tenant_subscriptions.plan_id)`; sem plano, `''`.

- [ ] **Step 1: Escrever o spec, que fala com o banco local pela service role (o padrão de `e2e/assinatura-pela-rede-conta.spec.ts`).** Cada caso cria a própria rede (`criarOutraRede`), um webhook ativo `[e2e] …` e faturas em `subscription_invoices`; o `afterAll` apaga envios, webhooks e faturas dele. Casos:
  - `a primeira fatura paga gera um envio por webhook ativo, com a carga exata`: responsável com telefone `+55 (11) 99999-8888` e plano `[e2e] Pro …` no `plan_id` → `carga` igual a `{ name, email, phone: '11999998888', custom_fields: { 'Plano escolhido': '[e2e] Pro …' } }`, `situacao 'pendente'`, `tentativas 0`, `webhook_nome` do webhook. O webhook desligado não recebe linha.
  - `a fatura que já nasce paga (insert) também gera`.
  - `a segunda fatura paga não gera outro envio`; `a fatura paga removida não conta como primeira`.
  - `o plano escolhido no teste vem do agendado`: `plan_id` = Essencial, `agendado = { plan_id: Pro }` → `'Plano escolhido'` = Pro.
  - `sem telefone em lugar nenhum, phone vai vazio`; `sem responsável, name é o nome da rede`.
  - `rede [sim] não gera envio`.
  - `reivindicar não entrega a mesma linha a duas chamadas`: dois `rpc('webhooks_reivindicar')` em `Promise.all` → ids disjuntos; a linha com `enviando_em` de 6 minutos atrás volta; a de `proxima_em` no futuro não; a de webhook desligado não.
  - `a sessão não lê nem executa`: com o token de um membro (`criarMembro`), `from('platform_webhooks').select()` volta vazio e `rpc('webhooks_reivindicar')` é recusado.
- [ ] **Step 2: Rodar e ver falhar.** Run: `cd apps/web && npx playwright test e2e/sistema-webhooks-banco.spec.ts -c playwright.build.config.ts` (o banco local preparado por `node scripts/banco-local.mjs preparar`). Expected: FAIL, a tabela `platform_webhooks` não existe.
- [ ] **Step 3: Escrever a migration** com as duas tabelas, as restritivas do suporte, `private.webhooks_rede_assinou()` (`security definer`, `set search_path = ''`, sem variável plpgsql com nome de coluna), o gatilho, `public.webhooks_reivindicar` e o `notify`. Aplicar no banco local.
- [ ] **Step 4: Rodar o spec e ver passar.** Rodar também `e2e/assinatura-pela-rede.spec.ts` (o caminho que grava a fatura paga). Expected: PASS nos dois.
- [ ] **Step 5: Commit** (`supabase/migrations/20270125100001_webhooks_do_sistema.sql`, `apps/web/e2e/sistema-webhooks-banco.spec.ts`), com a falha do Step 2 na mensagem.

### Task 2: O envio — reivindicar, mandar, tentar de novo

**Files:**
- Create: `apps/sistema/lib/webhooks/enviar.ts`, `apps/sistema/app/api/cron/webhooks/route.ts`, `apps/web/e2e/apoio/receptor-de-webhook.ts`, `apps/sistema/tests/webhooks-envio.test.ts`, `apps/web/e2e/sistema-webhooks-envio.spec.ts`
- Modify: `apps/sistema/app/api/webhooks/asaas/route.ts` (no fim do `after()`), `scripts/cron.mjs` (`PADRAO` e `DO_SISTEMA` ganham `'webhooks'`), `apps/web/playwright.build.config.ts` (`process.env.WEBHOOKS_HTTP_LOCAL_TESTE ??= '1'`), `apps/web/e2e/api-sem-credencial.spec.ts` (a rota nova), `apps/web/scripts/e2e-afetados.mjs` (os specs novos na área do sistema)

**Interfaces:**
- Consumes: `public.webhooks_reivindicar` e as colunas da fila (Task 1).
- Produces (em `apps/sistema/lib/webhooks/enviar.ts`):
  - `export const ESPERAS_EM_MINUTOS = [5, 30, 120, 360, 1440] as const`
  - `export const MAX_TENTATIVAS = 6`
  - `export const TEMPO_LIMITE_MS = 10_000`
  - `export function depoisDaFalha(tentativasAntes: number, agora: Date): { tentativas: number; situacao: 'pendente' | 'falhou'; proximaEm: string }`
  - `export function urlPermitida(url: string): boolean` — `https://` com host; `http://127.0.0.1:<porta>` só com `process.env.WEBHOOKS_HTTP_LOCAL_TESTE === '1'` (o build do E2E; produção nunca define).
  - `export async function postar(url: string, carga: unknown): Promise<{ ok: boolean; status: number | null; erro: string | null }>` — `POST`, `Content-Type: application/json`, corpo `JSON.stringify(carga)`, `AbortSignal.timeout(TEMPO_LIMITE_MS)`; 2xx é `ok`.
  - `export async function enviarPendentes(): Promise<{ enviados: number; falhas: number }>` — reivindica, posta, e grava o resultado com `.eq('id', l.id).eq('enviando_em', l.enviando_em)` (a reivindicação é a condição): sucesso → `situacao 'enviado'`, `enviado_em`, `ultimo_status`, `enviando_em null`; falha → `depoisDaFalha`, `ultimo_status`/`ultimo_erro` (500 caracteres), `enviando_em null`.

- [ ] **Step 1: Unitário** em `apps/sistema/tests/webhooks-envio.test.ts`:
  - `depoisDaFalha(0, t)` → `{ tentativas: 1, situacao: 'pendente', proximaEm: t + 5 min }`; `(1)` → +30 min; `(4)` → +1440 min; `(5, t)` → `{ tentativas: 6, situacao: 'falhou' }`.
  - `urlPermitida`: `https://marketing-api.esaas.io/api/v1/leads/webhook/932.x` → true; `http://exemplo.com` → false; `' https://a.b'` → false; `''` → false; `http://127.0.0.1:4000/x` → false sem a variável e true com ela.
- [ ] **Step 2: Receptor falso** `e2e/apoio/receptor-de-webhook.ts`: `subirReceptor(): Promise<{ url: string; recebidos: { corpo: unknown; tipo: string | null }[]; status: number; atrasoMs: number; fechar(): Promise<void> }>` em `127.0.0.1`, porta livre; responde `status` (padrão 200) depois de `atrasoMs`.
- [ ] **Step 3: E2E** `e2e/sistema-webhooks-envio.spec.ts` (webhook `[e2e]` apontando ao receptor, rede com assinatura ligada no Asaas falso, o pagamento pelo `POST /api/webhooks/asaas` como em `e2e/assinatura-pela-rede.spec.ts`):
  - `o pagamento da primeira fatura chega ao receptor em segundos, com a carga exata`: `expect.poll(recebidos, 20 s)` com um item, `tipo` `application/json`, corpo igual à `carga` da fila; a linha fica `enviado`, `ultimo_status 200`.
  - `receptor com 500: fica pendente, tentativas 1, próxima em ~5 min`; `receptor que demora 15 s: conta como falha`.
  - `na sexta falha vira falhou`: linha com `tentativas 5` e `proxima_em` no passado, receptor 500, `GET /api/cron/webhooks` → `falhou`.
  - `webhook desligado depois de entrar na fila: o cron não envia`.
  - `duas passagens do cron ao mesmo tempo enviam uma vez só`.
  - Em `api-sem-credencial.spec.ts`: `GET /api/cron/webhooks` sem o segredo → 401.
- [ ] **Step 4: Rodar e ver falhar** (unitário: o módulo não existe; E2E: nada chega ao receptor).
- [ ] **Step 5: Implementar** `enviar.ts`; a rota `GET /api/cron/webhooks` (`CRON_SECRET`, `maxDuration = 60`, devolve `{ ok: true, enviados, falhas }`); `await enviarPendentes()` no fim do `after()` do webhook do Asaas, dentro de um `try` próprio (falha no envio não marca o evento do Asaas com erro); `'webhooks'` nas duas listas de `scripts/cron.mjs`; a variável no `playwright.build.config.ts`.
- [ ] **Step 6: Rebuild do sistema e rodar** o unitário, os dois specs desta task, `sistema-webhooks-banco`, `assinatura-pela-rede`, `assinaturas-asaas` e `api-sem-credencial` contra o build; `pnpm --filter sistema typecheck` e o eslint. Expected: PASS.
- [ ] **Step 7: Commit**, com as falhas do Step 4.

### Task 3: A aba Webhooks

**Files:**
- Create: `apps/sistema/actions/webhooks.ts`, `apps/sistema/app/(painel)/webhooks/page.tsx`, `apps/sistema/components/sistema/webhooks-do-sistema.tsx`, `apps/web/e2e/sistema-webhooks.spec.ts`
- Modify: `apps/sistema/components/sistema/nav-do-sistema.tsx` (`{ href: '/webhooks', rotulo: 'Webhooks' }` antes de Configurações)

**Interfaces:**
- Consumes: `urlPermitida`, `postar` (Task 2); as tabelas (Task 1).
- Produces (em `apps/sistema/actions/webhooks.ts`, `'use server'`, todas com `getPlatformContext({ papel: 'ADMIN' })`):
  - `salvarWebhook(d: { id?: string | null; nome: string; url: string; ativo: boolean }): Promise<Resultado>` — nome com 2 a 60 caracteres ("Diga o nome do webhook."); `urlPermitida` falso → "O endereço precisa começar com https://."; registro `webhook.criado` ou `webhook.editado` (com `{ nome, url, ativo }`).
  - `apagarWebhook(id: string): Promise<Resultado>` — registro `webhook.apagado`. Os envios ficam (o `on delete set null`).
  - `reenviarEnvio(id: string): Promise<Resultado>` — só o `falhou`: volta a `pendente`, `tentativas 0`, `proxima_em now()`, `enviando_em null`; registro `webhook.reenviado`; depois `enviarPendentes()` em `after()`.
  - `enviarTesteDoWebhook(id: string): Promise<Resultado<{ status: number | null }>>` — `postar(url, { name: 'Teste do BellarisOS', email: 'teste@bellarisos.com', phone: '11999998888', custom_fields: { 'Plano escolhido': 'Teste' } })`; fora da fila; registro `webhook.teste` com o status. Resposta não 2xx: `{ ok: false, error: 'O endereço respondeu <status>.' }` (sem resposta: 'O endereço não respondeu.').
  - Todo id passa por `ehUuid` antes do banco.

A página lê os webhooks (`order by created_at`) e os 50 envios mais recentes (com o nome da rede) e mostra:
- a lista dos webhooks: nome, "Quando uma rede assina", o endereço inteiro, ligado/desligado, o último envio; "Novo webhook", editar, apagar (com confirmação), "Enviar teste" com o resultado na linha;
- "Envios recentes": rede, `webhook_nome`, quando, situação ("Enviado", "Na fila", "Falhou"), tentativas, último código ou erro, "Reenviar" no que falhou.

- [ ] **Step 1: Invocar `/lumiere-design` e ler `docs/regras/design.md`.** A aba segue o padrão das abas do sistema (`suporte-pilha-larga`, `suporte-cabecalho`, os componentes de `planos-do-catalogo.tsx`).
- [ ] **Step 2: E2E** `e2e/sistema-webhooks.spec.ts` (atendentes ADMIN e GERENTE por `criarAtendente`, receptor da Task 2):
  - `o ADMIN cria um webhook pela aba e ele aparece na lista com o endereço`.
  - `endereço sem https é recusado`: a tela mostra "O endereço precisa começar com https://." e nada é gravado.
  - `Enviar teste manda a carga de teste e mostra o código`: o receptor recebe `name: 'Teste do BellarisOS'`; a fila não ganha linha; o registro da plataforma ganha `webhook.teste`.
  - `Reenviar devolve o falhou à fila e ele chega`: um envio `falhou` (criado pela service role) → clicar "Reenviar" → o receptor recebe a carga e a linha fica `enviado`.
  - `o GERENTE vê a aba sem editar`: o `fieldset` desligado, e `salvarWebhook`, `apagarWebhook`, `reenviarEnvio` e `enviarTesteDoWebhook` por `chamarAcao` como GERENTE são recusados, sem mudar o banco (o ADMIN é o controle).
  - `apagar o webhook mantém os envios dele na lista`, com o `webhook_nome`.
- [ ] **Step 3: Rodar e ver falhar** (a rota `/webhooks` dá 404).
- [ ] **Step 4: Implementar** as actions, a página, o componente e a entrada no menu.
- [ ] **Step 5: Rebuild do sistema e rodar** este spec, `sistema-webhooks-envio`, `sistema-portal` e `plataforma-gerente` contra o build; typecheck e eslint. Expected: PASS.
- [ ] **Step 6: Commit**, com a falha do Step 3.

### Task 4: As regras, o registro e a memória

**Files:**
- Modify: `docs/regras/plataforma.md`, `DEVLOG.md`, `C:\Users\heito\.claude\projects\D--ARCH-Projetos-BellarisOS\memory\bellaris.md`

- [ ] **Step 1:** Em `docs/regras/plataforma.md`, um bloco "Webhooks do sistema" com: o evento "a rede assinou" e quando não dispara, a carga e de onde vem cada campo, a fila (gatilho, reivindicação, esperas 5 min / 30 min / 2 h / 6 h / 24 h, `falhou` na sexta), quando o envio roda, a aba e as permissões, a URL guardada como está (o Heitor, 09/12), e as provas (os três specs). No "O que nunca fazer aqui": "❌ Mandar o webhook de 'a rede assinou' por fora da fila (`platform_webhook_envios`)".
- [ ] **Step 2:** DEVLOG: entrada de 2026-12-09 (o que a plataforma faz agora, os commits, os testes, as decisões do Claude do desenho), e o que falta: a migration `20270125100001` na produção e cadastrar o webhook da Escala SaaS pela aba, os dois com o sim do Heitor.
- [ ] **Step 3:** Memória: o ponto onde parou.
- [ ] **Step 4: Commit** de `docs/regras/plataforma.md` e `DEVLOG.md`.
