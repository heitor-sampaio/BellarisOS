# Os públicos das campanhas: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a rede monta públicos com nome (regras sobre qualquer dado da cliente e dos registros dela) e escolhe um deles na campanha; a prévia e o disparo contam pela mesma função no banco.

**Architecture:** um catálogo de campos e um de operadores no banco (`private`), uma tabela `publicos` só do servidor, e uma função `publico_clientes` que confere a regra contra o catálogo e monta a consulta com `format('%L')`. A campanha troca `audience_rules` por `publico_id` (nulo = todas as clientes ativas), e o envio grava a cópia das regras com que saiu. As telas leem o catálogo e as opções pelo servidor.

**Tech Stack:** Postgres (plpgsql, migrations em `supabase/migrations`), Next 16.3.4 (server actions), Vitest, Playwright contra o build.

**Spec:** `docs/superpowers/specs/2026-12-18-publicos-das-campanhas-design.md` (aprovado pelo Heitor em 18/12).

## Global Constraints

- Branch `entrega/publicos`. Commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca `git add -A`; conferir `git diff --cached`.
- TDD: o teste nasce antes e falha pelo motivo certo; a falha vai na mensagem do commit.
- "O teste só pode ser alterado se a regra foi alterada" (o Heitor, 19/11). A regra que muda aqui é a de 18/12 ("quero poder criar esses publicos personalizados para os disparos"; "pode seguir com a regra viva"). Todo teste alterado entra na lista ao Heitor (Task 8).
- A sessão nunca lê nem grava `publicos`: RLS ligada, zero políticas, `revoke all … from anon, authenticated`, e as três restritivas `suporte_sem_escrita_*` (modelo: `20270125100001_webhooks_do_sistema.sql`).
- Função nova em `public`: `security definer` ou não, `revoke execute … from public, anon, authenticated; grant … to service_role;` e `notify pgrst, 'reload schema'` no fim da migration.
- Nenhum nome de campo, operador ou valor do usuário entra no SQL sem passar pelo catálogo ou por `format('%L')`/`%I` de identificador do catálogo.
- Toda cliente do público é `clients.is_active` da rede (`tenant_id = p_tenant`). Sem regra, o público é todas as clientes ativas.
- Mexer no público é como mexer na campanha: `assertRecurso(ctx, 'campanhas')`, `recusaDaConfigDaRede(ctx)` (devolve `{ error }`), `assertPermission(ctx, 'marketing', 'MANAGE')`. Ver e contar: `assertPermission(ctx, 'marketing', 'VIEW')`.
- O valor vazio dá falso em toda comparação; só `vazio`, `preenchido` e `nao_tem_nenhuma` olham o vazio.
- Datas em dias do relógio da rede (`public.fuso_do_recorte(p_tenant, null)`); "o disparo" é o `p_agora` passado à função.
- "Última visita" = `coalesce(greatest(último atendimento COMPLETED, ultima_visita_antes), cliente_desde, created_at)`, nunca vazia. "Cliente desde" = `coalesce(cliente_desde, created_at)`.
- Dinheiro pago parte de `metrics_receitas_pagas` (CLAUDE.md §14); pontos de `saldo_de_pontos`.
- Visual: invocar `/lumiere-design` e ler `docs/regras/design.md` antes de qualquer componente (Tasks 6 e 7). Sem texto que explique a tela (princípio 7).
- Escrita na tela e nos documentos: pt-BR, sem travessão no texto corrido, "rede"/"unidade", permissão e nunca nome de cargo.
- E2E: `cd apps/web && node scripts/com-banco-local.mjs pnpm exec playwright test -c playwright.build.config.ts e2e/<spec> --workers=1 --reporter=line`, depois do build (`node scripts/com-banco-local.mjs pnpm --dir ../web exec next build`). Spec que cria rede própria entra em `ISOLADOS` (`apps/web/e2e/grupos.ts`) e precisa cair numa área de `scripts/e2e-afetados.mjs`.
- O banco local precisa do Docker de pé (`supabase_db_banco-de-teste`); a migration se aplica com `docker exec -i supabase_db_banco-de-teste psql -U postgres -v ON_ERROR_STOP=1 < arquivo` e se registra em `supabase_migrations.schema_migrations`.

## O formato do público (usado por todas as tasks)

```ts
// apps/web/lib/publicos/tipos.ts
export type Juncao = 'e' | 'ou'
export type ValorDaRegra =
  | string | number | boolean | string[]
  | { de: string; ate: string }          // entre (datas ISO yyyy-mm-dd, ou números)
  | { dia: number; mes: number }         // dia e mês iguais a
export interface RegraDeCampo { campo: string; operador: string; valor?: ValorDaRegra }
export interface RegraDeRegistro {
  registro: 'atendimento' | 'pacote' | 'pre_pago' | 'plano' | 'venda_produto'
  quantos: 'ao_menos_um' | 'nenhum' | 'pelo_menos' | 'no_maximo'
  n?: number                             // em pelo_menos / no_maximo
  condicoes: RegraDeCampo[]              // todas em E, campos do próprio registro
}
export type Regra = RegraDeCampo | RegraDeRegistro
export interface Publico { juncao: Juncao; regras: Regra[] }
export const TODAS_AS_CLIENTES: Publico = { juncao: 'e', regras: [] }
```

O mesmo jsonb vai ao banco (`publicos.regras` guarda o array; `publicos.juncao` a junção).

### Os operadores por tipo (chave → valor esperado)

- `texto`: `igual`, `diferente`, `contem`, `comeca_com` (string; sem diferença de maiúscula), `vazio`, `preenchido`.
- `numero` e `dinheiro`: `igual`, `diferente`, `maior`, `menor` (number), `entre` ({de, ate}), `vazio`.
- `sim_nao`: `sim`, `nao` (sem valor).
- `escolha`: `em`, `nao_em` (string[]).
- `lista`: `tem_todas`, `tem_alguma`, `nao_tem_nenhuma` (string[]; tags pela `private.juntar_tags`, como o filtro de tag de hoje).
- `data`: `dia_mes_do_disparo`, `mes_do_disparo` (sem valor); `dia_mes_daqui_n_dias`, `ha_mais_de_n_dias`, `ha_menos_de_n_dias`, `daqui_n_dias` (number N); `mes_daqui_n_meses` (number); `dia_mes_igual` ({dia, mes}); `mes_igual`, `dia_do_mes_igual` (number); `antes_de`, `depois_de` (string ISO); `entre` ({de, ate}); `vazio`, `preenchido`.
  - `ha_mais_de_n_dias`: o dia da data < hoje − N. `ha_menos_de_n_dias`: hoje − N ≤ dia ≤ hoje. `daqui_n_dias`: o dia = hoje + N (a régua do AU1).

### O catálogo da primeira leva (chave, tipo, fonte das opções)

Cliente (`registro` nulo): `cliente.id` escolha/`clientes` · `cliente.nome` texto · `cliente.sexo` escolha/`sexos` · `cliente.nascimento` data · `cliente.idade` numero · `cliente.cidade` texto · `cliente.bairro` texto · `cliente.estado` texto · `cliente.indicada_por` escolha/`clientes` · `cliente.tags` lista/`tags` · `cliente.desde` data · `cliente.cadastrada_em` data · `cliente.tem_app` sim_nao · `cliente.ultimo_acesso_app` data · `cliente.tem_email` sim_nao · `cliente.tem_telefone` sim_nao.
Visitas: `visitas.ultima` data · `visitas.primeira` data (`coalesce(cliente_desde, primeiro COMPLETED, created_at)`) · `visitas.numero` numero (COMPLETED) · `visitas.faltas` numero (NO_SHOW) · `visitas.cancelamentos` numero (CANCELLED).
Dinheiro: `dinheiro.total_pago` dinheiro · `dinheiro.saldo_credito` dinheiro. Fidelidade: `fidelidade.pontos` numero.
Atendimento (`appointments`): `atendimento.procedimento` escolha/`procedimentos` · `atendimento.categoria` escolha/`categorias` · `atendimento.profissional` escolha/`profissionais` · `atendimento.unidade` escolha/`unidades` · `atendimento.situacao` escolha/`situacoes_atendimento` · `atendimento.data` data · `atendimento.valor` dinheiro · `atendimento.nota` numero.
Pacote (`client_packages`): `pacote.pacote` escolha/`pacotes` · `pacote.comprado_em` data · `pacote.vence_em` data · `pacote.sessoes_restantes` numero · `pacote.situacao` escolha/`situacoes_pacote` (ativo, vencido, esgotado, cancelado).
Pré-pago (`procedure_sales`): `pre_pago.procedimento` escolha/`procedimentos` · `pre_pago.comprado_em` data · `pre_pago.vence_em` data · `pre_pago.sessoes_restantes` numero.
Plano (`treatment_plans`): `plano.situacao` escolha/`situacoes_plano` · `plano.criado_em` data · `plano.aceito_em` data · `plano.valor` dinheiro.
Venda de produto (`product_sales`): `venda_produto.produto` escolha/`produtos` · `venda_produto.data` data · `venda_produto.valor` dinheiro.

Fontes fixas (`sexos`, `situacoes_*`) vêm do catálogo com os rótulos da tela; as da rede vêm de `opcoesDoPublico` (Task 5).

## Review Focus

1. Público com OU e uma regra "nenhum atendimento": a cliente sem registro nenhum entra (o `nenhum` é verdadeiro para ela) e a de outra rede nunca. Teste na Task 3.
2. Campanha agendada cujo público foi arquivado depois de ativada: segue disparando com ele. Teste na Task 6.
3. "Aniversário no mês do disparo" com a cliente nascida em 29/02 e a data guardada à meia-noite UTC: o mês é o da data gravada (`at time zone 'UTC'`, como `clientes_do_publico` faz hoje), nunca a véspera. Teste na Task 2.
4. Valor de texto com aspa, ponto e vírgula e `%`: vira valor literal (`contem` não vira curinga do usuário). Teste na Task 2.
5. A cliente com duas fichas no login (outra rede): o público de uma rede não conta a ficha da outra, e o "com aparelho" segue a régua de `publico_com_aparelho` (aparelho de qualquer ficha do login). Teste na Task 2.

---

### Task 1: a tabela, o catálogo e os operadores

**Files:**
- Create: `supabase/migrations/20270209100001_publicos.sql`
- Create: `apps/web/e2e/publicos-motor.spec.ts` (o `describe` do catálogo; as Tasks 2 e 3 acrescentam)
- Modify: `apps/web/e2e/grupos.ts` (ISOLADOS), `apps/web/scripts/e2e-afetados.mjs` (área de campanhas pega `publicos-*` e `lib/publicos/`)

**Interfaces:**
- Produces: `public.publicos(id uuid pk, tenant_id uuid not null → tenants on delete cascade, nome text not null check 2..60, juncao text not null default 'e' check in ('e','ou'), regras jsonb not null default '[]', arquivado_em timestamptz, criado_por uuid → users on delete set null, created_at, updated_at)`, `unique (tenant_id, lower(nome))` por índice.
- Produces: `private.publico_campos(chave text pk, registro text null, assunto text, rotulo text, tipo text, expressao text, natureza text check in ('dia','instante'), fonte text null, ordem int)` e `private.publico_operadores(tipo text, operador text, rotulo text, valor text check in ('nenhum','numero','texto','lista','faixa','dia_mes','data'), ordem int, primary key (tipo, operador))`.
- Produces: `public.publico_catalogo() returns jsonb` ({campos: [...sem expressao], operadores: [...], registros: [{chave, rotulo}], fontes_fixas: {sexos: [...], situacoes_atendimento: [...], ...}}), só `service_role`.
- Produces: gatilhos de auditoria em `publicos` (rótulo `nome`, valores `juncao,regras,arquivado_em`, mesmo `private.auditar` de `20261116000001_auditoria.sql`), `updated_at`, e o sinal `['publicos', 'campanhas']` (`private.marcar_sinal`).

- [ ] **Step 1: o teste do catálogo e da tabela fechada**

```ts
test.describe('o catálogo', () => {
  test('todo campo da primeira leva existe, com tipo e operadores do tipo', async () => {
    const { data, error } = await banco().rpc('publico_catalogo')
    expect(error).toBeNull()
    const chaves = data.campos.map((c: { chave: string }) => c.chave)
    for (const k of ['cliente.nascimento', 'cliente.tags', 'cliente.id', 'visitas.ultima', 'atendimento.procedimento', 'pacote.vence_em', 'venda_produto.produto'])
      expect(chaves).toContain(k)
    expect(data.campos.every((c: Record<string, unknown>) => !('expressao' in c))).toBe(true)
    const tipos = new Set(data.campos.map((c: { tipo: string }) => c.tipo))
    for (const t of tipos) expect(data.operadores.some((o: { tipo: string }) => o.tipo === t), `operadores de ${t}`).toBe(true)
  })
  test('a sessão não lê nem grava publicos, e o catálogo não abre a quem tem só a chave pública', async () => {
    // token de membro (criarMembro) pelo PostgREST: select devolve [] ou erro; insert recusa; rpc publico_catalogo recusa
  })
})
```

- [ ] **Step 2: rodar e ver falhar** (`publico_catalogo` não existe). Expected: FAIL `Could not find the function public.publico_catalogo`.
- [ ] **Step 3: escrever a migration** (tabela, catálogo, operadores, função, gatilhos, restritivas) e aplicar no banco local.
- [ ] **Step 4: rodar e ver passar;** conferir também `e2e/rls-sessao-nunca-grava.spec.ts` (Expected: PASS, `e2e_gravacoes_pela_sessao()` vazia).
- [ ] **Step 5: commit** `feat(publicos): a tabela, o catálogo de campos e os operadores`.

### Task 2: o motor, dados da cliente e datas

**Files:**
- Modify: `supabase/migrations/20270209100001_publicos.sql`
- Modify: `apps/web/e2e/publicos-motor.spec.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `public.publico_conferir(p_publico jsonb) returns text` (nulo = certo; senão a frase da recusa, por exemplo `A regra 2 usa um campo que não existe.`, `A regra 1: "há mais de" pede um número de dias.`).
- Produces: `public.publico_clientes(p_tenant uuid, p_publico jsonb, p_agora timestamptz default now()) returns table(id uuid, name text, phone text, auth_id text)`; lança `raise exception using errcode = '22023', message = <frase de publico_conferir>` quando a conferência recusa.
- Produces: `public.publico_com_aparelho_de(p_tenant uuid, p_publico jsonb, p_agora timestamptz default now()) returns integer` (a régua de `publico_com_aparelho`).

- [ ] **Step 1: os testes.** Uma rede própria (`criarOutraRede`) com fichas feitas para cada caso; `p_agora` fixo em `2027-03-15T15:00:00Z`. Um `test` por linha, cada um com quem entra e quem não entra:
  - `cliente.nascimento mes_do_disparo` pega a nascida em 03/1990 e não a de 04; `dia_mes_do_disparo` só a de 15/03; `dia_mes_daqui_n_dias 7` só a de 22/03; `mes_igual 2` pega a de 29/02/2000.
  - `visitas.ultima ha_mais_de_n_dias 60`: entra a que veio há 100 dias, a que nunca veio cadastrada há 200 dias e a que tem `ultima_visita_antes` de 100 dias atrás; não entra a que veio há 10 dias nem a cadastrada ontem.
  - `cliente.sexo nao_em ['F']`: entra a M, não entra a F nem a sem sexo (vazio dá falso).
  - `cliente.tags tem_todas`, `tem_alguma`, `nao_tem_nenhuma` (a sem tag nenhuma entra no último).
  - `cliente.nome contem "a'b;%"`: só a ficha cujo nome tem esse texto literal.
  - `juncao: 'ou'` com duas regras: a união.
  - outra rede: a ficha da outra rede com os mesmos dados nunca entra.
  - `publico_com_aparelho_de` conta a que tem `push_tokens` em outra ficha do mesmo login.
  - `publico_conferir` recusa campo inexistente, operador de outro tipo, valor de tipo errado e `registro` desconhecido; `publico_clientes` com essa regra dá erro 22023 e nada lê.
- [ ] **Step 2: rodar e ver falhar** (`publico_clientes` não existe).
- [ ] **Step 3: implementar** em plpgsql: `publico_conferir` lê os catálogos; `publico_clientes` monta um `where` por regra a partir de `publico_campos.expressao` e do operador (uma função `private.publico_condicao(campo, operador, valor, hoje date, fuso text) returns text` por regra), junta com `and`/`or` conforme a junção, e roda `return query execute`. Campos `natureza = 'instante'` viram dia por `(x at time zone fuso)::date`; `'dia'` (nascimento) por `(x at time zone 'UTC')::date`.
- [ ] **Step 4: rodar e ver passar.**
- [ ] **Step 5: commit** `feat(publicos): o motor do público, dados da cliente e datas`.

### Task 3: o motor, "tem registro que..."

**Files:** os mesmos da Task 2.

**Interfaces:**
- Consumes: Task 2 (`private.publico_condicao` serve às condições do registro, com a expressão do campo sobre o alias do registro).
- Produces: suporte a `RegraDeRegistro` em `publico_conferir` e `publico_clientes`. `ao_menos_um` = `exists`, `nenhum` = `not exists`, `pelo_menos n` = `count >= n`, `no_maximo n` = `count <= n`; o registro sempre preso a `client_id = c.id`.

- [ ] **Step 1: os testes:** "fez Botox concluído há mais de 120 dias" (entra a de 150, não a de 30, não a que só agendou); "nenhum atendimento" (entra a sem atendimento, com `juncao: 'ou'` e outra regra também; Review Focus 1); "pelo menos 2 atendimentos concluídos"; "pacote vence daqui a 7 dias e não cancelado"; "plano situação aceito"; "venda de produto do produto X"; `condicoes` com campo de outro registro recusado por `publico_conferir`.
- [ ] **Step 2: rodar e ver falhar.**
- [ ] **Step 3: implementar.**
- [ ] **Step 4: rodar e ver passar.**
- [ ] **Step 5: commit** `feat(publicos): o motor do público, tem registro que`.

### Task 4: a campanha aponta para o público, e as regras antigas migram

**Files:**
- Create: `supabase/migrations/20270209100002_publicos_das_campanhas.sql`
- Create: `apps/web/e2e/publicos-migracao.spec.ts`

**Interfaces:**
- Produces: `notification_campaigns.publico_id uuid null references publicos(id) on delete restrict`, `notification_campaigns.publico_enviado jsonb null` ({nome, juncao, regras, enviado_em}).
- Produces: `public.publico_das_regras_antigas(p_regras jsonb) returns jsonb` (o `Publico`), só `service_role`. Tradução: `genders` → `cliente.sexo em`; `tags` → `cliente.tags tem_todas`; `procedure_ids` → registro `atendimento` `ao_menos_um` com `atendimento.procedimento em` e `atendimento.situacao em ['COMPLETED']`; `has_app_account: true` → `cliente.tem_app sim`; `max_days_since_visit N` → `visitas.ultima ha_mais_de_n_dias N`; `min_visits N` → `visitas.numero maior N-1`; `client_ids` → `cliente.id em`; `branch_ids` some. Junção `e`.
- Produces: a migração dos dados: cada campanha com `audience_rules` não vazio (depois de tirar `branch_ids`) ganha `publicos(nome = 'Público de ' || name, cortado em 60)` com a tradução, e `publico_id` aponta para ele. `audience_rules` fica na tabela e deixa de ser lida.

- [ ] **Step 1: o teste da equivalência.** Copiar as fichas e os casos de `e2e/campanha-cada-filtro-chega.spec.ts` (sem alterar aquele arquivo aqui) e, para cada regra antiga, conferir que `publico_clientes(rede, publico_das_regras_antigas(regras), agora)` devolve exatamente as mesmas clientes que o caso espera. Mais um caso: `client_ids` com 250 ids traduz para `cliente.id em` com os 250. E o de dados: inserir uma campanha com `audience_rules: { tags: [...] }`, rodar o bloco de migração (exposto como `public.publico_migrar_campanhas()` só `service_role`, chamado pela própria migration e pelo teste) e conferir `publico_id` preenchido e o público com o nome "Público de <nome>".
- [ ] **Step 2: rodar e ver falhar.**
- [ ] **Step 3: escrever a migration.**
- [ ] **Step 4: rodar e ver passar.**
- [ ] **Step 5: commit** `feat(publicos): a campanha aponta para o público, e as regras antigas migram`.

### Task 5: as actions e o lado do servidor do público

**Files:**
- Create: `apps/web/lib/publicos/tipos.ts` (o formato acima, `TODAS_AS_CLIENTES`, `regraIncompleta(regra, catalogo): string | null`)
- Create: `apps/web/lib/publicos/ler.ts`: `lerClientesDoPublico(tenantId, publico, agora?)`, `contarClientesDoPublico(tenantId, publico, agora?)`, `contarComAparelhoDoPublico(tenantId, publico, agora?)` (em páginas por `lerTodas`, como `lib/clientes/publico.ts`), e `publicoDaCampanha(tenantId, publicoId: string | null): Promise<{ id: string | null; nome: string; publico: Publico }>`.
- Create: `apps/web/actions/publicos.ts`
- Create: `apps/web/tests/publicos-regra-incompleta.test.ts`
- Create: `apps/web/e2e/publicos-permissoes.spec.ts`

**Interfaces:**
- Produces (`actions/publicos.ts`):
  - `listarPublicos(): Promise<PublicoDaLista[]>` com `PublicoDaLista = { id; nome; juncao; regras; arquivado_em: string | null; campanhas: { id: string; name: string; status: string }[] }` (VIEW).
  - `catalogoDoPublico(): Promise<Catalogo>` (VIEW; o retorno de `publico_catalogo`).
  - `opcoesDoPublico(): Promise<Record<string, { valor: string; rotulo: string }[]>>` com `procedimentos`, `categorias`, `profissionais`, `unidades` (`unidadesParaLer`), `pacotes`, `produtos`, `tags` (as do filtro, `useTagsDaRede(true,'filtro')`, TG-14) (VIEW).
  - `contarPublicoNaTela(publico: Publico): Promise<{ count: number; comAparelho: number } | { error: string }>` (VIEW; a recusa do banco vira `{ error }`).
  - `salvarPublico(input: { id?: string; nome: string; publico: Publico }): Promise<{ id: string } | { error: string }>` (a trava de mexer; confere com `publico_conferir` antes de gravar; nome repetido na rede → `Já existe um público com esse nome.`).
  - `arquivarPublico(id: string, arquivar: boolean): Promise<{ error?: string }>`.
  - `apagarPublico(id: string): Promise<{ error?: string }>`; com campanha apontando → `Este público é usado por uma campanha. Arquive em vez de apagar.`
  - Os clientes do campo `cliente.id` e `cliente.indicada_por` usam a `buscarClientesParaCampanha` que já existe.

- [ ] **Step 1: os testes.** Vitest: `regraIncompleta` recusa regra sem valor onde o operador pede, `entre` com `de > ate`, `pelo_menos` sem `n`. E2E de permissão por `chamarAcao`, com membro sem o Marketing, com o Marketing em Ver, quem não é a Admin da rede (`criarMembro` sem `donoDaRede`) e a Admin como controle: `salvarPublico`, `arquivarPublico`, `apagarPublico` recusam e não gravam; `contarPublicoNaTela` responde ao Ver; id de público de outra rede em `salvarPublico({ id })` e `apagarPublico` → não encontrado e nada muda.
- [ ] **Step 2: rodar e ver falhar.**
- [ ] **Step 3: implementar.** Toda leitura e gravação pelo cliente de serviço, com `.eq('tenant_id', ctx.tenantId!)`; `revalidatePath('/admin/notificacoes/publicos')`.
- [ ] **Step 4: rodar e ver passar** (`pnpm exec vitest run tests/publicos-regra-incompleta.test.ts`, e o spec).
- [ ] **Step 5: commit** `feat(publicos): as actions do público`.

### Task 6: a campanha usa o público no disparo

**Files:**
- Modify: `apps/web/actions/notification-campaigns.ts` (`AudienceRules` sai do input; entra `publico_id: string | null`; `createCampaign`/`updateCampaign` conferem que o público é da rede e não está arquivado para uma campanha nova ou que troca de público; `previewAudienceCount(publicoId: string | null)`)
- Modify: `apps/web/lib/notifications/disparo-de-campanha.ts` (lê `publicoDaCampanha`, dispara por `lerClientesDoPublico`, grava `publico_enviado` com `enviado_em`)
- Modify: `apps/web/lib/notifications/gatilho-de-hoje.ts`, `apps/web/app/api/cron/notification-campaigns/route.ts`
- Delete: `apps/web/lib/notifications/filtros-da-campanha.ts` (sem leitor)
- Modify (testes, regra de 18/12): `apps/web/tests/campanha-filtros-chegam-ao-disparo.test.ts` (passa a travar: o disparo, a prévia e o cron leem o público por `publicoDaCampanha`), `apps/web/e2e/campanha-cada-filtro-chega.spec.ts`, `apps/web/e2e/campanha-data-anual.spec.ts`, `apps/web/e2e/crm-atritos-da-7.spec.ts` (gravam o público e o `publico_id` em vez de `audience_rules`, com as mesmas clientes esperadas), `apps/web/tests/auditoria-e-grupos.test.ts` e `apps/web/lib/auditoria/frase.ts` (colunas novas: `publico_id`, `publico_enviado`; tabela `publicos`). Conferir também `tests/campanha-clientes-especificas-sem-teto.test.ts` e `tests/pendencias-area-3.test.ts`.
- Create: `apps/web/e2e/campanha-com-publico.spec.ts`

**Interfaces:**
- Consumes: Tasks 4 e 5.

- [ ] **Step 1: o teste novo.** Na rede própria: (a) campanha imediata com o público "tag VIP": a prévia (`previewAudienceCount`) e o disparo (`activateCampaign`) chegam às mesmas clientes; `publico_enviado` guarda as regras. (b) Editar o público depois do envio não muda `publico_enviado`. (c) Agendada de todo ano ativa, público arquivado depois: o cron (`/api/cron/notification-campaigns?hora=10` com o segredo) ainda dispara. (d) `createCampaign` com público arquivado ou de outra rede → recusa. (e) `publico_id` nulo vai a todas as clientes ativas.
- [ ] **Step 2: rodar e ver falhar.**
- [ ] **Step 3: implementar;** alterar os testes da lista (cada um mantém as mesmas clientes esperadas).
- [ ] **Step 4: rodar o spec novo e os alterados.** Expected: PASS em todos.
- [ ] **Step 5: commit** `feat(publicos): a campanha dispara pelo público salvo` (a mensagem lista os testes alterados e a fala de 18/12).

### Task 7: as telas

Antes: `/lumiere-design` e `docs/regras/design.md`.

**Files:**
- Create: `apps/web/app/admin/notificacoes/publicos/page.tsx` (lista), `.../publicos/novo/page.tsx`, `.../publicos/[id]/page.tsx` (editor), cada um com `portalDaRede()`, `assertRecurso(ctx, 'campanhas')`, `assertPermission(ctx, 'marketing', 'VIEW')`, e `idOu404` no `[id]`.
- Create: `apps/web/components/admin/publicos/lista.tsx`, `editor.tsx`, `linha-da-regra.tsx`, `contagem-ao-vivo.tsx`
- Create: `apps/web/lib/publicos/frase.ts`: `fraseDaRegra(regra, catalogo, nomes): string` e `fraseDoPublico(publico, catalogo, nomes): string[]` (a regra por extenso, como a tela a mostra: `Data de nascimento: mês igual ao do disparo`, `Tem ao menos um atendimento em que procedimento é Botox, situação é Concluído e data há mais de 120 dias`)
- Create: `apps/web/tests/publicos-frase.test.ts`
- Modify: `apps/web/lib/menu.ts` (item `{ key: 'publicos', recurso: 'campanhas', group: 'marketing', label: 'Públicos', href: '/admin/notificacoes/publicos', visible: p => has(p, 'marketing') }` logo depois de `notificacoes`; conferir os testes do menu e do tour que listam os itens)
- Modify: `apps/web/components/admin/notification-campaign-form.tsx` (o passo Público vira a escolha "Todas as clientes ativas" ou um público salvo não arquivado, com "Novo público" abrindo `/admin/notificacoes/publicos/novo` em outra aba, e a contagem pela `previewAudienceCount(publicoId)`; o "Revisar" mostra o nome e `fraseDoPublico`; saem os filtros soltos e o `TagPicker` deste passo)
- Modify: `apps/web/app/admin/notificacoes/[id]/page.tsx`, `[id]/editar/page.tsx`, `nova/page.tsx` (o detalhe mostra as regras de `publico_enviado` quando a campanha já saiu, com a data, e as do público quando não saiu)
- Delete se ficarem sem uso: `apps/web/lib/notifications/resumo-do-publico.ts`, `apps/web/lib/notifications/clientes-da-campanha.ts`, `apps/web/components/admin/audience-preview.tsx` (ou adaptar ao `publicoId`)
- Create: `apps/web/e2e/publicos-tela.spec.ts`

**Interfaces:**
- Consumes: Task 5 (actions), Task 6 (`previewAudienceCount(publicoId)`).
- O editor: nome; "Entra quem atende [todas | qualquer uma] das regras" (`SegSelect`); a lista de regras, cada linha com campo (agrupado por assunto, "Tem registro…" como um assunto), operador do tipo, valor do jeito do operador; "+ Regra"; "Hoje, N clientes · M recebem" ao vivo pela `contarPublicoNaTela` (só com as regras completas); as campanhas que usam o público; arquivar e apagar (apagar só sem campanha). Quem não pode mexer vê o editor só leitura, sem os botões.

- [ ] **Step 1: os testes.** Vitest de `fraseDaRegra` para um operador de cada tipo e para uma regra de registro. E2E como Admin da rede: montar "Aniversariantes do mês" (Data de nascimento, mês igual ao do disparo), ver a contagem certa, salvar, achar na lista; criar campanha escolhendo esse público, chegar ao Revisar com o nome e a regra por extenso; tentar apagar o público em uso → a mensagem, arquivar → some da escolha de campanha nova. Como membro com o Marketing em Ver: a lista e o editor abrem sem botão de mexer. No celular (375×812): o editor monta uma regra sem barra de rolagem à mostra.
- [ ] **Step 2: rodar e ver falhar.**
- [ ] **Step 3: implementar.**
- [ ] **Step 4: rodar e ver passar,** mais os vizinhos: `campanha-imediata-ou-agendada`, `campanha-defeitos-da-12`, `campanha-defeitos-do-levantamento`, `campanhas-conferencia-sem-teste`, `funcionalidades-ligadas`, `permissoes-config-de-quem-tem-uma-unidade`, `permissoes-acoes`.
- [ ] **Step 5: commit** `feat(publicos): as telas dos públicos e o passo Público da campanha`.

### Task 8: regras, verificação e registro

**Files:**
- Modify: `docs/regras/automacoes.md` (a seção do público da campanha passa a ser os públicos: o formato, o catálogo, o vazio, a última visita, o dia da rede, o envio que guarda as regras, quem mexe; e o "O que nunca fazer aqui": campo fora do catálogo no SQL, público lido fora de `publico_clientes`), `docs/catalogo/` da área (as regras novas com a fonte: a fala de 18/12 ou "decisão do Claude"), `CLAUDE.md` §9 (linha de `automacoes.md` ganha `publicos`, `lib/publicos/`, `actions/publicos.ts`), `DEVLOG.md`, `docs/para-o-heitor.md` (seção 90, com a lista dos testes alterados e a regra de 18/12), a memória (`bellaris.md`).

- [ ] **Step 1: a verificação inteira.** Na raiz: `pnpm typecheck`, `pnpm lint`; em `apps/web`: `pnpm exec vitest run`, o build, e os E2E das Tasks 1 a 7 mais `rls-sessao-nunca-grava`, `rls-sessao-so-le`, `api-sem-credencial`. Expected: tudo verde; qualquer vermelho entra no relato pelo nome.
- [ ] **Step 2: os documentos.**
- [ ] **Step 3: commit** `docs: os públicos das campanhas nas regras, no DEVLOG e para o Heitor`.
- [ ] **Step 4: avisar o Heitor** que mexeu em arquivo compartilhado (menu, auditoria): vale uma completa, que só roda quando ele pedir. Merge e migration na produção só com ele presente.
