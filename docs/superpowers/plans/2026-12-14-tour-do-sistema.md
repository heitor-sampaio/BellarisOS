# O tour do sistema: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toda pessoa da equipe, na primeira entrada, faz um tour que leva a cada página do menu dela, destaca de um a três elementos reais e mostra um cartão com o que a funcionalidade faz e a imagem da tela em uso.

**Architecture:** As paradas saem do menu que a pessoa já vê (`menuDaRedeFor` / `menuDaUnidadeFor`), num módulo puro (`lib/tour/`). O layout de cada portal monta as paradas no servidor, lê o estado do tour da pessoa (duas colunas novas em `users`) e entrega ao componente cliente `<Tour>`, que navega, espera as marcas `data-tour` e grava o progresso por uma action. O fim do setup e a Ajuda abrem o tour.

**Tech Stack:** Next.js 16.3.4 (App Router), React, TypeScript strict, Supabase (Postgres), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md`

## Global Constraints

- Branch `entrega/tour-do-sistema`; nada direto na `main` (CLAUDE.md §16). Merge só com Vitest inteiro, typecheck, lint, build e os E2E afetados passando.
- TDD: o teste nasce antes e é visto falhando; a falha vai na mensagem do commit.
- Teste existente só muda pela regra nova. A regra é a fala do Heitor de 14/12: o assistente "para na primeira unidade, o resto é um tour". Testes que mudam por ela: `tests/setup-proximos-passos.test.ts` (sai), o `describe('A10…')` de `tests/catalogo-plano-e-equipe-o-que-a-tela-mostra.test.ts`, o `it('o próximo passo do setup diz o nome da aba a que leva')` de `tests/configuracoes-e-menu-da-14.test.ts` e o `test('A3/A1…')` de `e2e/setup-retoma.spec.ts`. Nenhum outro.
- A sessão nunca grava: o estado do tour se grava por action, pelo cliente de serviço (`createAdminClient`), depois de conferir a pessoa (CLAUDE.md §4).
- Nunca na sessão de suporte (`ctx.suporte`) nem para a cliente final (`ctx.isClient`).
- Texto em pt-BR; "rede" e "unidade"; nunca "clínica", "filial" nem nome de cargo (`tests/vocabulario-no-texto.test.ts`).
- Visual: invocar `/lumiere-design` e ler `docs/regras/design.md` antes do componente. Só tokens (`var(--…)`); folha do celular nunca em `inset: 0` nem atrás da topbar.
- Nada de script ou imagem de fora (CSP, `lib/seguranca/csp.ts`): as imagens ficam em `apps/web/public/tour/`.
- `"Acessar o painel →"` mantém o texto (pula o tour); o primeiro cartão do tour não bloqueia a tela.

## Review Focus

1. **Um spec antigo que entra como membro novo** (criado pela tela da Equipe, ou pelo cadastro) dá de cara com o cartão de boas-vindas. Esperado: o cartão não cobre nada que o teste clica, e a suíte afetada passa. Tarefa 4 (cartão fora do caminho) e Tarefa 7 (rodar os vizinhos).
2. **A marca do destaque some ou fica escondida pela permissão** (o "+ Agendar" de quem só vê a Agenda). Esperado: a parada mostra só o cartão, centrado, e o tour segue. Tarefa 4, teste `sem a marca na tela, o cartão aparece sozinho`.
3. **A página demora a carregar** (a Agenda com streaming). Esperado: o destaque espera a marca até 3 s antes de desistir dela. Tarefa 4, mesmo teste, com a espera.
4. **A pessoa clica num item do menu no meio do tour.** Esperado: o tour fecha e não volta sozinho; a Ajuda retoma da parada guardada. Tarefa 7, teste `clicar no menu no meio fecha o tour`.
5. **A mesma pessoa nos dois portais** (quem tem "A rede inteira" entra em `/admin` e depois numa unidade). Esperado: concluído num, não abre sozinho no outro; o estado é um só. Tarefa 7, teste `concluído na rede, não abre na unidade`.

---

### Tarefa 1: O estado do tour (banco, regra e action)

**Files:**
- Create: `supabase/migrations/20270130100001_tour_do_sistema.sql`
- Create: `apps/web/lib/tour/estado.ts`
- Create: `apps/web/actions/tour.ts`
- Modify: `apps/web/e2e/global-setup.ts`, `apps/web/e2e/apoio/sessao.ts` (`criarMembro`)
- Test: `apps/web/tests/tour-estado.test.ts`

**Interfaces:**
- Produces:
  - `type EstadoDoTour = 'nao_visto' | 'em_andamento' | 'concluido' | 'pulado'`
  - `abreSozinho(estado: EstadoDoTour, o: { suporte: boolean; cliente: boolean }): boolean`
  - `indiceParaRetomar(estado: EstadoDoTour, parada: string | null, chaves: readonly string[]): number`
  - `lerEstadoDoTour(internalUserId: string): Promise<{ estado: EstadoDoTour; parada: string | null }>` (em `lib/tour/estado.ts`, `server-only`, pelo `ler` de `lib/db`)
  - `gravarTour(estado: Exclude<EstadoDoTour, 'nao_visto'>, parada: string | null): Promise<{ error?: string }>` em `actions/tour.ts` (`'use server'`)
  - Opção `tour?: EstadoDoTour` em `criarMembro` (padrão `'concluido'`).

- [ ] **Passo 1: o teste que falha** (`tests/tour-estado.test.ts`)

```ts
it('abre sozinho só para quem não viu, e nunca no suporte nem para a cliente', () => {
  expect(abreSozinho('nao_visto', { suporte: false, cliente: false })).toBe(true)
  for (const e of ['em_andamento', 'concluido', 'pulado'] as const)
    expect(abreSozinho(e, { suporte: false, cliente: false })).toBe(false)
  expect(abreSozinho('nao_visto', { suporte: true, cliente: false })).toBe(false)
  expect(abreSozinho('nao_visto', { suporte: false, cliente: true })).toBe(false)
})
it('a Ajuda retoma de onde parou; concluído e pulado recomeçam', () => {
  const chaves = ['boas-vindas', 'dashboard', 'agenda', 'topo']
  expect(indiceParaRetomar('em_andamento', 'agenda', chaves)).toBe(2)
  expect(indiceParaRetomar('em_andamento', 'financial', chaves)).toBe(0) // parada que ela não tem mais
  expect(indiceParaRetomar('concluido', 'topo', chaves)).toBe(0)
  expect(indiceParaRetomar('pulado', null, chaves)).toBe(0)
})
it('a action recusa a sessão de suporte e a cliente', async () => { /* mock de getTenantContext: ctx.suporte = {…} → { error }; ctx.isClient → { error }; e o update não é chamado */ })
```

- [ ] **Passo 2:** `pnpm --filter web exec vitest run tests/tour-estado.test.ts` → FAIL, "Cannot find module '@/lib/tour/estado'".

- [ ] **Passo 3: a migration.** Em `users`: `tour_estado text not null default 'nao_visto'` com `check (tour_estado in ('nao_visto','em_andamento','concluido','pulado'))` e `tour_parada text`. Marca `concluido` os membros das redes com `tenants.plan_status <> 'trial'` (a decisão do spec: quem já usa o sistema de verdade não vê sozinho). Sem política nova (a sessão não lê `users` para isto; o servidor lê). Termina com `notify pgrst, 'reload schema';`. Aplicar SÓ no banco local agora (`supabase db push` contra o local, ou o `psql` do `.env.banco-local`); a produção recebe na hora do merge.

- [ ] **Passo 4: o código.** `estado.ts` com as duas funções puras e `lerEstadoDoTour`. `gravarTour`: `getTenantContext()`; recusa `ctx.isClient`, `!ctx.internalUserId` e `ctx.suporte` com `{ error }`; zod (`estado` no enum, `parada` até 40 caracteres, `null` aceito); update de `tour_estado`/`tour_parada` em `users` pelo `createAdminClient`, `.eq('id', ctx.internalUserId).eq('tenant_id', ctx.tenantId!)`, por `gravar` de `lib/db` (confere a linha). Não mexe em cache (o estado não passa pelo `getCachedMember`).

- [ ] **Passo 5: o apoio do E2E.** `global-setup.ts` grava `tour_estado = 'concluido'` no admin da rede de teste; `criarMembro` grava `opcoes.tour ?? 'concluido'` no insert do membro. Sem isto, todo spec que entra como membro veria o cartão de boas-vindas.

- [ ] **Passo 6:** o teste do passo 1 passa; `pnpm --filter web typecheck` passa.

- [ ] **Passo 7: commit** (`feat: o estado do tour por pessoa`), com a falha do passo 2 na mensagem.

---

### Tarefa 2: As paradas (do menu ao tour)

**Files:**
- Create: `apps/web/lib/tour/paradas.ts`
- Test: `apps/web/tests/tour-paradas.test.ts`

**Interfaces:**
- Consumes: `MenuSection`, `ADMIN_MENU`, `BRANCH_MENU`, `SO_NO_MENU_DA_REDE` de `lib/menu.ts` (exportar `SO_NO_MENU_DA_REDE` se ainda não for exportado).
- Produces:
  - `type DefinicaoDaParada = { texto: string; marcas: readonly string[] }`
  - `PARADAS: Record<string, DefinicaoDaParada>`: uma por `key` do menu (`dashboard`, `agenda`, `clients`, `documentos`, `planejamentos`, `injetaveis`, `pdv`, `inbox`, `oportunidades`, `procedures`, `pacotes`, `notificacoes`, `marketing`, `templates`, `financial`, `minhas-comissoes`, `fechamento`, `stock`, `reports`, `auditoria`, `team`, `automations`, `settings`), mais `boas-vindas` e `topo`.
  - `type ParadaDoTour = { chave: string; titulo: string; texto: string; caminho: string | null; href: string | null; marcas: readonly string[]; imagem: string }`
  - `paradasDoTour(secoes: readonly MenuSection[], o: { dashboard: string; portal: 'rede' | 'unidade'; copilot: boolean }): ParadaDoTour[]`

- [ ] **Passo 1: o teste que falha**

```ts
it('toda entrada do menu tem a sua parada', () => {
  for (const e of [...ADMIN_MENU, ...BRANCH_MENU, ...SO_NO_MENU_DA_REDE]) expect(PARADAS[e.key], e.key).toBeDefined()
})
it('começa nas boas-vindas, segue o menu na ordem e fecha no topo', () => {
  const p = paradasDoTour(secoesDeExemplo /* Dashboard, Atendimento: Agenda, Clientes */, { dashboard: '/admin/dashboard', portal: 'rede', copilot: false })
  expect(p.map(x => x.chave)).toEqual(['boas-vindas', 'dashboard', 'agenda', 'clients', 'topo'])
  expect(p[0]!.href).toBe('/admin/dashboard'); expect(p.at(-1)!.href).toBe('/admin/dashboard')
  expect(p[2]).toMatchObject({ titulo: 'Agenda', caminho: 'Atendimento → Agenda', href: '/admin/agenda', imagem: '/tour/agenda.png' })
})
it('no portal da unidade, o que leva ao /admin vira só cartão', () => {
  const p = paradasDoTour(secoesDaUnidadeComAutomacoes, { dashboard: '/aurora/dashboard', portal: 'unidade', copilot: false })
  expect(p.find(x => x.chave === 'automations')).toMatchObject({ href: null, marcas: [] })
})
it('o Fechamento entra no PDV; sem o PDV, ganha a parada', () => { /* com pdv e fechamento → só 'pdv'; só fechamento → 'fechamento' */ })
it('a Equipe aparece uma vez', () => { /* as duas entradas 'team' → uma parada */ })
it('o topo cita o Copilot só quando a pessoa o tem', () => { /* copilot: true → marcas inclui 'topo-copilot'; false → não */ })
it('o texto não usa "clínica", "filial" nem nome de cargo', () => {
  for (const [k, d] of Object.entries(PARADAS)) expect(d.texto, k).not.toMatch(/cl[ií]nica|filial|gerente|recepcionista|recep[cç][aã]o|contador/i)
})
```

- [ ] **Passo 2:** roda → FAIL, "Cannot find module '@/lib/tour/paradas'".

- [ ] **Passo 3: o código.** `titulo` = o rótulo da entrada (o que o menu mostra: "Minha agenda", "Tags e importações"); `caminho` = `"<rótulo do grupo> → <rótulo>"`, `null` para as soltas (Dashboard); `imagem` = `/tour/<chave>.png`; `href` = o da entrada, ou `null` quando `portal === 'unidade'` e o href começa com `/admin` (e aí `marcas: []`, e o `texto` ganha a frase "Fica no portal da rede."). Boas-vindas: título "Conheça o BellarisOS", texto que diz o que o tour faz e que leva uns cinco minutos. Topo: busca (Ctrl K), avisos, Ajuda ("o tour reabre por aqui") e, com `copilot`, o Copilot. Os textos de cada parada: uma ou duas frases do que a funcionalidade FAZ; o cartão da Agenda diz que o atendimento abre pelo agendamento, o de Clientes que o prontuário abre pela ficha. As `marcas` de cada parada: de 1 a 3, nomeadas `<chave>-<elemento>` (ex.: `agenda-agendar`, `agenda-vista`), só de elemento que existe com a tela VAZIA; a Tarefa 3 as põe nas telas.

- [ ] **Passo 4:** o teste passa.

- [ ] **Passo 5: commit** (`feat: as paradas do tour saem do menu`).

---

### Tarefa 3: As marcas nas telas

**Files:**
- Modify: os componentes de cada tela que recebem `data-tour` (o "+ Agendar" e a troca de vista da Agenda, a busca e o "+ Novo" de Clientes, as abas do Financeiro…), a topbar (`components/shared/topbar.tsx`: busca, sino, Ajuda, Copilot) e a barra lateral só se uma parada destacar o menu.
- Test: `apps/web/tests/tour-marcas.test.ts`

**Interfaces:**
- Consumes: `PARADAS` (Tarefa 2).

- [ ] **Passo 1: o teste que falha.** Para cada marca de cada parada, a string `data-tour="<marca>"` aparece em pelo menos um `.tsx` de `apps/web/app` ou `apps/web/components` (leitura recursiva, pulando `.next` e `node_modules`). Mensagem: `a marca <marca> da parada <chave> não está em tela nenhuma`.

- [ ] **Passo 2:** roda → FAIL, listando as marcas que faltam.

- [ ] **Passo 3:** pôr cada `data-tour` no elemento real, sem mudar mais nada da tela.

- [ ] **Passo 4:** o teste passa; os testes de componente das telas tocadas (`test:e2e:afetados --listar` dá os E2E) seguem verdes no Vitest.

- [ ] **Passo 5: commit** (`feat: as marcas do tour nas telas`).

---

### Tarefa 4: O componente do tour, nos dois portais e na Ajuda

**Files:**
- Create: `apps/web/components/shared/tour/tour.tsx` (cliente), `apps/web/components/shared/tour/destaque.tsx`, `apps/web/components/shared/tour/cartao.tsx`
- Modify: `apps/web/app/admin/layout.tsx`, `apps/web/app/[slug]/layout.tsx`, `apps/web/components/shared/ajuda.tsx`
- Test: `apps/web/tests/tour-componente.test.tsx` (Vitest + Testing Library, como os testes de componente que já existem)

**Interfaces:**
- Consumes: `ParadaDoTour`, `paradasDoTour` (Tarefa 2); `EstadoDoTour`, `abreSozinho`, `indiceParaRetomar`, `lerEstadoDoTour`, `gravarTour` (Tarefa 1).
- Produces:
  - `<Tour paradas={ParadaDoTour[]} estado={EstadoDoTour} parada={string | null} />`
  - O evento `bellaris:tour` (`window.dispatchEvent(new CustomEvent('bellaris:tour'))`) abre o tour em `indiceParaRetomar`.
  - `?tour=1` na URL abre o tour na parada 1 (o Dashboard), já no modo que escurece; o componente tira o parâmetro da URL.

- [ ] **Passo 0:** invocar `/lumiere-design`; ler `docs/regras/design.md` inteiro (folha, modal, celular).

- [ ] **Passo 1: os testes que falham**
  - `abre sozinho no cartão de boas-vindas, sem escurecer a tela` (estado `nao_visto`: o cartão "Conheça o BellarisOS" com "Começar" e "Agora não", sem o fundo escuro; `gravarTour` chamado com `('em_andamento', 'boas-vindas')`).
  - `não abre sozinho para quem já viu` (`em_andamento`, `concluido`, `pulado`: nada na tela).
  - `"Agora não" grava pulado e fecha`.
  - `"Começar" navega à próxima parada e destaca a marca` (mock de `useRouter`/`usePathname`; com a marca no DOM, o destaque cobre o retângulo dela; contador "2 de N").
  - `sem a marca na tela, o cartão aparece sozinho` (a marca não aparece em 3 s: cartão centrado, sem destaque, "Próximo" segue).
  - `parada sem href mostra o cartão sem navegar`.
  - `"Pronto" grava concluido e leva ao Dashboard`.
  - `Esc e o ✕ fecham, e não volta sozinho` (grava a parada em que estava, `em_andamento`).
  - `o evento bellaris:tour reabre de onde parou`.

- [ ] **Passo 2:** roda → FAIL, "Cannot find module '@/components/shared/tour/tour'".

- [ ] **Passo 3: o componente.**
  - O cartão: nome, texto, imagem (`<img>` com `alt` = o título), "Fica em: <caminho>" quando houver, "Anterior", "Próximo"/"Pronto", ✕, "i de N".
  - O destaque: um recorte claro sobre o fundo escuro, no retângulo da marca, recalculado ao rolar e ao redimensionar.
  - A navegação: `router.push(href)` e espera a marca com `MutationObserver` até 3 s.
  - Se o `pathname` mudar sem ser pelo tour (um clique no menu), o tour fecha e grava `em_andamento` com a parada atual.
  - Grava o progresso a cada passo (`gravarTour('em_andamento', chave)`), sem esperar a resposta para seguir; o `{ error }` vira um toast discreto e o tour continua.
  - Teclado: Esc fecha; setas passam; o foco vai para o cartão; `role="dialog"` com `aria-labelledby` no título.
  - O cartão de boas-vindas fica no canto inferior ESQUERDO (o direito é do Copilot), sem fundo escuro.
  - No celular (largura abaixo do ponto de quebra que o design já usa), o cartão é uma folha que sobe de baixo, pelas regras de `design.md`.

- [ ] **Passo 4: os layouts.** Em `app/admin/layout.tsx`, depois do contexto, e só quando `!ctx.suporte && !ctx.isClient && ctx.internalUserId`: `lerEstadoDoTour`, `paradasDoTour(menuDaRedeFor(ctx.permissions, ctx.plano ?? null, pessoa, { adminDaRede: mexeNaConfigDaRede(ctx) }), { dashboard: '/admin/dashboard', portal: 'rede', copilot: copilotNaTela(ctx) })` e `<Tour …/>` dentro do `SidebarProvider`. Em `app/[slug]/layout.tsx`, o mesmo com `menuDaUnidadeFor(permissions, ctx.plano ?? null, pessoa, { base: \`/${branch.slug}\`, daRede: ctx.branchId === null, adminDaRede: mexeNaConfigDaRede(ctx) })`, `dashboard: \`/${branch.slug}/dashboard\``, `portal: 'unidade'`.

- [ ] **Passo 5: a Ajuda.** No painel da Ajuda (`ajuda.tsx`, a tela `lista`), um botão secundário "Conhecer o sistema" no topo, que fecha a Ajuda e dispara `bellaris:tour`. A Ajuda já some no modo suporte.

- [ ] **Passo 6:** os testes do passo 1 passam; typecheck e lint dos arquivos tocados passam.

- [ ] **Passo 7: commit** (`feat: o tour nos dois portais e na Ajuda`).

---

### Tarefa 5: O fim do setup leva ao tour

**Files:**
- Modify: `apps/web/components/setup/setup-wizard.tsx`
- Delete: `apps/web/lib/setup/proximos-passos.ts`, `apps/web/tests/setup-proximos-passos.test.ts`
- Modify (pela regra de 14/12): `tests/catalogo-plano-e-equipe-o-que-a-tela-mostra.test.ts` (sai o `describe('A10…')`), `tests/configuracoes-e-menu-da-14.test.ts` (sai o `it('o próximo passo do setup diz o nome da aba a que leva')` e o import de `PROXIMOS_PASSOS`), `e2e/setup-retoma.spec.ts` (o `test('A3/A1…')` vira o teste abaixo)

**Interfaces:**
- Consumes: `?tour=1` (Tarefa 4).

- [ ] **Passo 1: o teste que falha.** Em `e2e/setup-retoma.spec.ts`, no lugar do A3/A1: `o fim do setup oferece o tour e o painel`. No "Tudo pronto!": o botão principal "Conhecer o sistema" e o "Acessar o painel →"; nenhum `[data-proximos-passos]`. Clicar em "Conhecer o sistema" leva a `/admin/dashboard` com o tour aberto na parada do Dashboard ("2 de N"). E o `describe('A10…')` e o `it` de Configurações saem com o arquivo de passos.

- [ ] **Passo 2:** `pnpm --filter web test:e2e e2e/setup-retoma.spec.ts` → FAIL, "Conhecer o sistema" não encontrado.

- [ ] **Passo 3:** no `setup-wizard.tsx`, a lista sai. "Conhecer o sistema" (`btn-primary`) chama `handleFinish('/admin/dashboard?tour=1')`. "Acessar o painel →" vira `btn-secondary` e chama `gravarTour('pulado', null)` antes do `handleFinish()`. Apagar `proximos-passos.ts` e o que só ele importava (`passosDoPlano`).

- [ ] **Passo 4:** o spec passa, com os outros testes de `setup-retoma.spec.ts` e `setup-atritos-da-9.spec.ts`; Vitest dos três arquivos tocados passa.

- [ ] **Passo 5: commit** (`feat: o fim do setup leva ao tour`), listando cada teste alterado ou apagado e a fala de 14/12.

---

### Tarefa 6: As imagens dos cartões

**Files:**
- Create: `apps/web/scripts/capturar-tour.mjs`
- Create: `apps/web/public/tour/<chave>.png` (uma por parada)
- Test: `apps/web/tests/tour-imagens.test.ts`

**Interfaces:**
- Consumes: `PARADAS` (Tarefa 2); a homologação local com a Clínica Aurora (`scripts/homologacao.mjs --demonstracao <arq>`).

- [ ] **Passo 1: o teste que falha.** Para cada chave de `PARADAS`, existe `public/tour/<chave>.png` com até 400 KB.

- [ ] **Passo 2:** roda → FAIL, listando as imagens que faltam.

- [ ] **Passo 3: o script.** Playwright contra a homologação (`http://127.0.0.1:3200`), login pelo arquivo de credenciais que a pessoa passa por argumento (nunca senha no código), viewport 1440×900. Abre cada tela no portal da rede da Aurora, esconde o próprio tour (`tour_estado = 'concluido'` antes de capturar), salva o PNG recortado à área de conteúdo. Boas-vindas e topo usam o Dashboard. Só dados da Aurora (fictícios); nenhum banco que não seja o local (o script recusa URL que não seja 127.0.0.1).

- [ ] **Passo 4:** rodar o script, conferir cada imagem a olho (nenhum dado real, nada cortado) e o teste passa.

- [ ] **Passo 5: commit** (`feat: as imagens do tour, da rede de demonstração`).

---

### Tarefa 7: O tour de ponta a ponta, as regras e a entrega

**Files:**
- Create: `apps/web/e2e/tour.spec.ts`
- Modify: `apps/web/scripts/e2e-afetados.mjs` (área `tour`: `lib/tour/`, `components/shared/tour/`, `actions/tour.ts`, `lib/menu.ts`, os dois layouts → `e2e/tour.spec.ts`)
- Modify: `docs/regras/plataforma.md` (seção "O tour do sistema", depois da do setup), `CLAUDE.md` §1 princípio 7 (uma linha: a exceção do tour, com a fala do Heitor de 14/12), `DEVLOG.md`, a memória (`bellaris.md`)

- [ ] **Passo 1: os testes que falham** (`e2e/tour.spec.ts`, em série, com `criarMembro` e `criarOutraRede`; ler `docs/regras/e2e.md` antes)
  - `a Admin de uma rede nova faz o tour inteiro`: membro `donoDaRede` com `tour: 'nao_visto'` numa rede recém-criada (vazia). Abre o Dashboard → boas-vindas → "Começar" → cada parada: a URL é o `href`, cada marca está visível e destacada → "Pronto". No banco, `tour_estado = 'concluido'`; recarregar não abre.
  - `quem só tem a Agenda vê só as paradas dela`: boas-vindas, Dashboard, Agenda, topo; nunca passa por `/financeiro`.
  - `"Agora não" não volta, e a Ajuda reabre`.
  - `clicar no menu no meio fecha o tour` (e a Ajuda retoma daquela parada).
  - `concluído na rede, não abre na unidade` (membro da rede inteira).
  - `no portal da unidade, Automações é só cartão` (a URL não muda para `/admin`).
  - `na sessão de suporte o tour não abre e o estado não muda` (apoio de `e2e/apoio/suporte.ts`; e `gravarTour` pela ação direta, `e2e/apoio/acao-direta.ts`, devolve `{ error }`).
  - `no celular o cartão é uma folha que cabe na tela` (viewport 375×812: a folha começa abaixo da topbar e termina na tela).

- [ ] **Passo 2:** roda → FAIL nos pontos que só o conjunto prova (ex.: um destaque que não aparece numa tela vazia). Corrigir no código, nunca no teste.

- [ ] **Passo 3:** as regras. `plataforma.md`: quem vê, quando abre, os estados, as paradas pelo menu, o "não troca de portal", as marcas e o teste que as trava, as imagens da Aurora. `CLAUDE.md` §1, no princípio 7: "Exceção: o tour do sistema explica de propósito (o Heitor, 14/12: 'mostrando e explicando as funcionalides'); vale só dentro dele."

- [ ] **Passo 4: a verificação inteira, no branch.** Vitest inteiro, `pnpm typecheck`, `pnpm lint`, o build dos três apps, `test:e2e:afetados` (inclui `tour`, `setup-*` e os vizinhos dos layouts e da topbar). Os layouts e a topbar são compartilhados: avisar o Heitor que vale uma completa, sem rodar por conta própria.

- [ ] **Passo 5:** DEVLOG (entrada de 14/12 ou do dia da entrega) e memória (onde parou, a migration a aplicar no merge).

- [ ] **Passo 6: commit** (`feat: o tour de ponta a ponta`) e, com tudo verde: aplicar a migration `20270130100001` na produção, `git merge --ff-only` na `main`, push, apagar o branch. Entregar ao Heitor a lista dos testes alterados ou apagados (Tarefa 5) e o texto dos cartões para ele ler.
