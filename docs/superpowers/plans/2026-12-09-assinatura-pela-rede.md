# A rede assina sozinha: plano de implementação

> **Para quem executa:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development (recomendada) ou superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** a Admin da rede assina um plano, sobe e desce de plano, mexe nos adicionais e cancela sozinha, pelo Asaas.

**Arquitetura:** toda regra de dinheiro e de data mora em funções do banco (só a service role): uma SIMULA o pedido (o que a tela mostra) e outra o GRAVA, as duas sobre a mesma conta. O app da rede pede ao sistema por uma rota interna (`INTERNO_SECRET`). O sistema chama a função, leva ao Asaas o que ela devolve e registra. O que vale depois fica em `tenant_subscriptions.agendado`, e o cron `assinaturas` aplica na data.

**Stack:** Next 16.3.4 (fixo), Supabase/Postgres, Asaas v3, Playwright e Vitest.

**Desenho:** `docs/superpowers/specs/2026-12-09-assinatura-pela-rede-design.md`. Leia antes, porque as regras estão lá.

## Restrições globais

- TDD (CLAUDE.md §15): o teste nasce antes, roda e FALHA pelo motivo certo, e essa falha entra na mensagem do commit.
- Teste que já existe só muda se a regra mudou. A única regra que muda é a dos adicionais (o Heitor, 09/12, no desenho), e a entrega lista cada teste alterado.
- Migration nova: timestamp depois de `20270123100001`; termina com `notify pgrst, 'reload schema';`; função `security definer` em `public` com `revoke execute … from public, anon, authenticated` e `grant … to service_role`; nenhuma política nova para a sessão.
- A migration vai à produção só depois dos E2E da área passarem contra o build, e com o "sim" do Heitor. Antes do commit, `node scripts/banco-local.mjs conferir`.
- Só o sistema fala com o Asaas (`apps/sistema/lib/asaas/`). O app da rede não importa nada de lá.
- Ações da rede: `recusaDaConfigDaRede(ctx)`, `assertPermission(ctx, 'settings', 'MANAGE')`, `bloqueioDoSuporte(ctx, …)` e `pedidoVemDoApp()` ("Só pela versão para computador."), nessa ordem, como em `contratarAdicional`. A action devolve `{ error }` e não lança.
- Datas são de Brasília (`America/Sao_Paulo`), e o dia de hoje é `(now() at time zone 'America/Sao_Paulo')::date`.
- O mínimo do Asaas é 500 centavos. Proporcional abaixo disso vale 0.
- Antes de qualquer tela, invocar `/lumiere-design` e ler `docs/regras/design.md`.
- Os specs da plataforma só rodam contra o build (`plataformaNoAr()`). As portas 3100–3102 são disputadas com outras sessões: antes de subir o build, ler as notas em `side-session-notes/local_89f4923a-00c1-4b16-ac14-09fc17edbe7e/` e deixar uma nota lá enquanto estiver usando.
- Commits só com os próprios arquivos, por nome (nunca `git add -A`), na `main`, com o porquê na mensagem e `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Foco da revisão

1. **Estender o teste com plano escolhido.** `estenderTeste` (sistema) precisa levar junto `agendado_vale_em` e o primeiro vencimento no Asaas. Sem isso, a fatura vence no fim antigo e a rede cai em atraso no meio do teste. O teste fica na Tarefa 5.
2. **Pagar adiantado no teste** (a primeira fatura paga com `plan_status = 'trial'`). O plano escolhido vale na hora e a situação vira `active`. Se o webhook chegar duas vezes, o agendado se aplica uma vez só. O teste fica na Tarefa 4.
3. **Dois cliques em "Assinar" ou em "Subir".** Só uma assinatura no Asaas e só uma fatura proporcional por troca. O teste fica na Tarefa 4.
4. **Cancelar em atraso.** A fatura vencida sobrevive no Asaas, e a rede fica `canceled`, não `active`. O teste fica na Tarefa 4.
5. **A equipe mexe depois da rede.** `definirAssinatura` e `cancelarAssinatura` no sistema apagam o `agendado`, e o valor da próxima fatura volta ao atual. O teste fica na Tarefa 5.

---

### Tarefa 1: Estrutura e conta no banco (simular)

**Arquivos:**
- Criar: `supabase/migrations/20270124100001_assinatura_pela_rede_conta.sql`
- Teste: `apps/web/e2e/assinatura-pela-rede-conta.spec.ts` (só banco, service role, `e2e/apoio/banco.ts`; entra na área de assinaturas em `scripts/e2e-afetados.mjs`)

**Interfaces:**
- Produz (colunas de `tenant_subscriptions`):
  - `agendado jsonb null` é o estado que passa a valer na data: `{ plan_id, valor_centavos, recursos, adicionais, cancelar: boolean, motivo, origem: 'rede' }`. As chaves ausentes ficam como estão.
  - `agendado_vale_em timestamptz null`.
  - `valor_proximo_centavos int not null default 0` é o total da próxima fatura: o do `agendado` (com `cancelar`, 0), senão `valor_total_centavos`. Mantido pelo gatilho de `private.total_da_assinatura`.
  - `proporcional_pendente jsonb null` guarda `{ chave uuid, valor_centavos, descricao, asaas_payment_id }`.
- Produz `private.ciclo_pago(p_tenant uuid, p_hoje date) returns table (inicio date, fim date)`. O ciclo começa no `vencimento` da fatura de mensalidade paga mais recente (`asaas_subscription_id` não nulo, a avulsa não conta) e termina em `vencimento + interval '1 month'`. Só vale se `fim > p_hoje`; pago adiantado, o início pode estar no futuro, e a conta usa `least(...)`. Sem ciclo, nenhuma linha.
- Produz `private.proporcional_centavos(p_atual int, p_novo int, p_inicio date, p_fim date, p_hoje date) returns int`, igual a `floor((p_novo - p_atual) * least(p_fim - p_hoje, p_fim - p_inicio) / (p_fim - p_inicio))`. Abaixo de 500 ou negativo, devolve 0.
- Produz `public.assinatura_rede_simular(p_tenant uuid, p_pedido jsonb, p_hoje date default (now() at time zone 'America/Sao_Paulo')::date) returns jsonb`.
  - `p_pedido` é um destes: `{acao:'plano', plano_id}`, `{acao:'adicional', chave, quantidade}`, `{acao:'cancelar'}` ou `{acao:'desfazer'}`.
  - Devolve `{ tipo: 'escolha'|'sobe'|'desce'|'igual'|'cancela', total_atual, total_novo, proporcional_centavos, vale_em, perde: text[], recusa: text|null }`.
  - `escolha` = sem ciclo pago (teste ou primeira fatura em aberto).
  - `recusa` com fatura vencida em aberto e ação diferente de cancelar: "Pague a fatura em aberto antes de mudar a assinatura."
  - `perde` lista a condição do plano que some na troca e o plano atual fora do catálogo.

- [ ] **Passo 1: escrever o spec que falha.** Uma rede criada com `criarOutraRede`; a assinatura e as faturas são gravadas direto pela service role. Os casos:
  - "no teste, escolher o Pro é escolha sem proporcional": `tipo: 'escolha'`, `proporcional_centavos: 0`, `vale_em` = `trial_ends_at`.
  - "ciclo pago de 01/12 a 01/01, subir de 20000 para 30000 em 16/12 cobra 5161": floor(10000 × 16 ÷ 31).
  - "descer vale em 01/01 sem proporcional": `tipo: 'desce'`, `vale_em` = 01/01 00:00 em São Paulo.
  - "proporcional de R$ 3,22 vale zero": subir 10000 no último dia.
  - "fatura vencida em aberto recusa trocar e deixa cancelar".
  - "a cortesia do plano aparece em perde ao trocar".
  - "valor_proximo_centavos segue o agendado e zera ao cancelar".
- [ ] **Passo 2:** `node scripts/banco-local.mjs preparar` e depois `node scripts/com-banco-local.mjs pnpm --filter web test:e2e e2e/assinatura-pela-rede-conta.spec.ts`. Esperado: FALHA, com "function public.assinatura_rede_simular does not exist".
- [ ] **Passo 3:** escrever a migration (colunas, as duas privadas, o gatilho estendido para `valor_proximo_centavos`, a simular, as permissões e o notify).
- [ ] **Passo 4:** rodar de novo. Esperado: PASSA.
- [ ] **Passo 5:** commit (migration e spec), com a falha do Passo 2 na mensagem.

### Tarefa 2: Gravar o pedido e aplicar o agendado (banco)

**Arquivos:**
- Criar: `supabase/migrations/20270124100002_assinatura_pela_rede_gravar.sql`
- Teste: `apps/web/e2e/assinatura-pela-rede-conta.spec.ts` (blocos novos)

**Interfaces:**
- Consome da Tarefa 1: `assinatura_rede_simular`, `private.ciclo_pago`, `private.proporcional_centavos` e as colunas.
- Produz `public.assinatura_rede_pedir(p_tenant uuid, p_pedido jsonb, p_hoje date default …) returns jsonb`.
  - Trava a linha (`for update`) e roda a mesma conta da simular. Se houver `recusa`, levanta P0001 com o texto.
  - Grava:
    - `escolha`: `plan_id`, `valor_centavos` (o preço do catálogo), `recursos = null` no teste, `agendado = {recursos do plano}` e `agendado_vale_em = trial_ends_at`. Fora do teste, o retrato vale já.
    - `sobe`: o estado novo agora; o adicional passa por `assinatura_adicional_definir`. Com proporcional > 0, `proporcional_pendente = {chave: gen_random_uuid(), …}`.
    - `desce`: `agendado` e `agendado_vale_em = fim do ciclo`.
    - `cancela`: no teste, `agendado.cancelar` em `trial_ends_at`. Em dia, `agendado.cancelar` no fim do ciclo. Em atraso, `plan_status = 'canceled'` na hora.
    - `desfazer`: `agendado = null`.
  - Uma escolha de plano nova substitui o plano do `agendado`.
  - Devolve `{ tipo, asaas: 'nada'|'criar_assinatura'|'levar_valor'|'remover_assinatura'|'encerrar_mantendo_vencidas'|'religar', vencimento, proporcional: {chave, valor_centavos}|null, antes, depois }`.
- Produz `public.assinaturas_aplicar_agendadas(p_agora timestamptz default now(), p_tenant uuid default null, p_antecipar boolean default false) returns table (tenant_id uuid, de text, para text)`.
  - A reivindicação é `where agendado is not null and (agendado_vale_em <= p_agora or p_antecipar)` no próprio update.
  - Aplica o estado e limpa `agendado`. Com `cancelar`, `plan_status = 'canceled'`.
- Muda `public.assinatura_aplicar_cobranca`: o `PAYMENT_DELETED` só leva `past_due`/`suspended` a `active` se não sobrar fatura vencida. Hoje a exclusão de qualquer cobrança reativa a rede.

- [ ] **Passo 1:** blocos no spec, cada um falhando:
  - "subir com ciclo pago grava o plano já e um proporcional_pendente";
  - "descer guarda agendado para 01/01 e o retrato não muda";
  - "aplicar_agendadas em 01/01 troca o retrato e limpa; a segunda passagem não acha nada";
  - "antecipar aplica o plano escolhido no teste";
  - "cancelar em atraso vira canceled e o PAYMENT_DELETED de outra cobrança não reativa";
  - "dois pedir de subir seguidos geram um proporcional só" (o segundo é `igual`).
- [ ] **Passo 2:** rodar. Esperado: FALHA ("function public.assinatura_rede_pedir does not exist").
- [ ] **Passo 3:** escrever a migration.
- [ ] **Passo 4:** rodar. Esperado: PASSA. Depois `node scripts/banco-local.mjs conferir`.
- [ ] **Passo 5:** commit.

### Tarefa 3: Cliente do Asaas e Asaas falso

**Arquivos:**
- Modificar: `apps/sistema/lib/asaas/cliente.ts`
- Modificar: `apps/web/e2e/apoio/asaas-falso.ts`

**Interfaces:**
- Produz (no `cliente.ts`):
  - `criarCobrancaAvulsa(p: { cliente: string; valorCentavos: number; vencimento: string; descricao: string; referencia: string }): Promise<CobrancaDoAsaas>`, com POST `/payments`, `billingType: 'UNDEFINED'` e `externalReference: referencia`;
  - `cobrancaPelaReferencia(referencia: string): Promise<CobrancaDoAsaas | null>`, com GET `/payments?externalReference=`;
  - `removerCobranca(id: string): Promise<void>`, com DELETE `/payments/{id}`;
  - `encerrarAssinaturaEm(id: string, ultimoDia: string): Promise<void>`, com PUT `/subscriptions/{id}` e `{ endDate }`. Conferir o nome do campo na documentação do Asaas v3 antes de escrever.
- Produz (no falso): POST `/payments`, que devolve `pay_falsa_N` e guarda pela referência; GET `/payments?externalReference=`; DELETE `/payments/{id}`; PUT `/subscriptions/{id}`, que já existe e passa a guardar o corpo.

O teste destes fica nos E2E da Tarefa 4, que fazem a chamada de verdade ao falso. Esta tarefa não tem commit próprio: entra no commit da Tarefa 4.

### Tarefa 4: O sistema atende o pedido (rota interna e cron)

**Arquivos:**
- Criar: `apps/sistema/lib/redes/assinatura-pela-rede.ts`
- Criar: `apps/sistema/app/api/interno/assinatura/route.ts`
- Modificar: `apps/sistema/lib/redes/cobranca.ts` (`levarValorAoAsaas` e `levarValoresPendentes` passam a ler `valor_proximo_centavos`; `aplicarCobranca` chama `assinaturas_aplicar_agendadas(p_tenant, p_antecipar: true)` quando `antes = 'trial'` e `depois = 'active'`)
- Modificar: `apps/sistema/app/api/cron/assinaturas/route.ts` (aplicar as agendadas ANTES de `assinaturas_aplicar_regras`, para o cancelamento no fim do teste virar `canceled` e não `past_due`, e levar os proporcionais pendentes). Para cada agendada aplicada: expirar a tag da rede, `depoisDaMudanca` quando a situação muda e, quando só o plano muda, um aviso no sino da Admin da rede (tipo `assinatura`): "Seu plano agora é o Essencial."
- Teste: `apps/web/e2e/assinatura-pela-rede.spec.ts` (contra o build, com o Asaas falso) e um caso novo em `apps/web/e2e/api-sem-credencial.spec.ts`

**Interfaces:**
- Consome: `assinatura_rede_pedir` e `assinaturas_aplicar_agendadas` (Tarefa 2) e as funções da Tarefa 3.
- Produz `export type PedidoDaRede = { acao: 'plano'; planoId: string; documento?: string } | { acao: 'adicional'; chave: string; quantidade: number } | { acao: 'cancelar'; motivo: string } | { acao: 'desfazer' }`.
- Produz `export async function atenderPedidoDaRede(tenantId: string, pedido: PedidoDaRede, ator: { id: string; nome: string }): Promise<{ ok: true; faturaUrl?: string; aviso?: string } | { error: string }>`.
  - Com `documento` e a rede sem documento, grava em `tenants.document` antes.
  - Chama `assinatura_rede_pedir` e cumpre o `asaas` devolvido:
    - `criar_assinatura` passa por `ativarCobranca(tenantId, vencimento)`, que já tem a trava;
    - `levar_valor` passa por `levarValorAoAsaas`;
    - `remover_assinatura` passa por `removerAssinatura`;
    - `encerrar_mantendo_vencidas` usa `encerrarAssinaturaEm(id, hoje)` e depois `removerCobranca` em cada fatura em aberto que ainda não venceu;
    - `religar` passa por `ativarCobranca` com o vencimento devolvido.
  - Leva o proporcional por `levarProporcional`.
  - Registra `registrarAutomatico('assinatura.pela_rede', tenantId, { pedido, ator, antes, depois })` e chama `depoisDaMudanca` com a origem `'pagamento'` quando a situação mudar.
- Produz `export async function levarProporcional(tenantId: string): Promise<string | null>`.
  - Consulta `cobrancaPelaReferencia(chave)` antes de criar e só cria se não achar. Grava `asaas_payment_id` e devolve a `invoiceUrl`.
  - O cron chama para os pendentes sem `asaas_payment_id`.
- Rota `POST /api/interno/assinatura`, com corpo `{ tenantId, pedido, ator }`. Segue a mesma defesa de `levar-valor`: `segredoInternoConfere`, o UUID e o pedido validado com zod. Responde 200 com o resultado ou 400/401/502.

- [ ] **Passo 1:** o spec, chamando a rota direto (`E2E_SISTEMA_URL` com `INTERNO_SECRET`) e conferindo o banco e `asaasFalso.chamadas`:
  - "assinar no teste cria cliente e assinatura vencendo no fim do teste, sem proporcional";
  - "assinar sem documento recusa; com documento grava na rede e cria";
  - "dois pedidos de assinar ao mesmo tempo criam uma assinatura";
  - "o webhook de pagamento no teste aplica o plano e deixa active; repetido não aplica de novo";
  - "subir no mês pago cria UMA cobrança avulsa com a referência da chave, mesmo pedida duas vezes";
  - "descer leva o valor menor ao Asaas e o retrato fica até o cron de 01/01" (o cron é chamado com `CRON_SECRET` e o agora do banco ajustado);
  - "cancelar em dia remove a assinatura e a rede segue active até o fim do ciclo";
  - "cancelar em atraso encerra mantendo a vencida (nenhum DELETE /payments da vencida) e a rede fica canceled";
  - "desfazer o cancelamento religa com o vencimento do fim do ciclo".

  Em `api-sem-credencial`: `POST /api/interno/assinatura` sem segredo dá 401.
- [ ] **Passo 2:** buildar os três apps e rodar o spec contra o build (`playwright.build.config.ts`, com uma nota na pasta compartilhada). Esperado: FALHA (404 na rota).
- [ ] **Passo 3:** implementar a Tarefa 3 e esta.
- [ ] **Passo 4:** rodar. Esperado: PASSA, junto com `e2e/assinaturas-asaas.spec.ts` (vizinho direto).
- [ ] **Passo 5:** commit.

### Tarefa 5: A equipe vê e vence o agendado

**Arquivos:**
- Modificar: `apps/sistema/actions/sistema.ts` (`definirAssinatura`, `cancelarAssinatura` e `reabrirAssinatura` gravam `agendado = null` e `proporcional_pendente = null` junto; `estenderTeste` move `agendado_vale_em` para o fim novo e, com a cobrança ligada, chama `atualizarVencimentoDaAssinatura(id: string, vencimento: string): Promise<void>`, um PUT `/subscriptions/{id}` com `nextDueDate` e `updatePendingPayments: true`, que entra no `cliente.ts`)
- Modificar: `apps/sistema/components/sistema/blocos-da-rede.tsx` (a linha "Agendado pela rede: Plano Essencial a partir de 01/01" ou "Cancelamento em 01/01 — motivo: …")
- Modificar: `packages/nucleo/src/lib/redes/assinatura.ts` (`AssinaturaLida.assinatura` ganha `agendado: { planoNome: string | null; cancelar: boolean; motivo: string | null; valeEm: string } | null`, `valorProximoCentavos: number` e `proporcionalPendente: { valorCentavos: number; url: string | null } | null`)
- Teste: `apps/web/e2e/assinatura-pela-rede.spec.ts` (blocos novos) e `apps/sistema/tests/sistema-regras.test.ts`, se a regra for pura

- [ ] **Passo 1:** casos que falham:
  - "definirAssinatura do sistema apaga a descida agendada e o valor próximo volta ao atual";
  - "estender o teste leva o vale_em e o vencimento no Asaas (PUT com nextDueDate)";
  - "a ficha da rede mostra o agendado" (navegando como ADMIN no sistema).
- [ ] **Passo 2:** rodar. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar. Esperado: PASSA, junto com `e2e/sistema-redes.spec.ts`.
- [ ] **Passo 5:** commit.

### Tarefa 6: As actions do app da rede

**Arquivos:**
- Criar: `apps/web/lib/assinatura/pedir-ao-sistema.ts`
- Modificar: `apps/web/actions/assinatura.ts`
- Teste: `apps/web/e2e/permissoes-acoes.spec.ts` (um caso por action nova) e `apps/web/e2e/planos-adicionais.spec.ts` (só os testes da regra que mudou, listados na entrega)

**Interfaces:**
- Consome a rota da Tarefa 4 e `assinatura_rede_simular` da Tarefa 1, lida pelo cliente de serviço.
- Produz `pedirAoSistema(tenantId: string, pedido: PedidoDaRede, ator: { id: string; nome: string }): Promise<{ ok: true; faturaUrl?: string; aviso?: string } | { error: string }>`. É o irmão de `pedirAoSistemaLevarValor`, mas aqui a falha volta para a tela ("O BellarisOS não respondeu. Tente de novo em instantes."). O tipo `PedidoDaRede` vai para `packages/types`, porque os dois apps o usam.
- Produz as actions, cada uma com as quatro travas das Restrições globais e o retorno `{ ok: true; faturaUrl?: string; aviso?: string } | { error: string }`:
  - `simularPedido(pedido: PedidoDaRede): Promise<SimulacaoDoPedido | { error: string }>`, só leitura, com as mesmas travas;
  - `assinarPlano(planoId: string, documento?: string)`;
  - `trocarPlano(planoId: string)`;
  - `cancelarAssinaturaPelaRede(motivo: string)`;
  - `desfazerAgendado()`.
- `contratarAdicional(chave, quantidade)` mantém a assinatura e passa a ir por `pedirAoSistema({ acao: 'adicional', … })`.
- Rede `canceled` recusa tudo ("A assinatura está cancelada. Fale com o BellarisOS pela Ajuda."), como hoje.

- [ ] **Passo 1:** em `permissoes-acoes`, cada action nova chamada por `chamarAcao` como membro sem nada, como membro com Configurações em Gerenciar que não é Admin da rede e como admin (o controle). Também o pedido com a marca do app, que devolve "Só pela versão para computador.".
- [ ] **Passo 2:** rodar contra o build. Esperado: FALHA (a action não existe).
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar `permissoes-acoes`, `planos-adicionais` e `planos-adicionais-pelo-app`. Esperado: PASSA. Os testes de `planos-adicionais` que esperavam descontratar na hora mudam para "vale no próximo ciclo", citando a regra.
- [ ] **Passo 5:** commit, listando os testes alterados.

### Tarefa 7: As telas (aba Assinatura e conta suspensa)

**Arquivos:**
- Criar: `apps/web/components/admin/escolher-plano.tsx` (os planos lado a lado, a partir de `comparativoDosPlanos` do núcleo, com um botão por coluna: "Assinar", "Mudar para este" ou "Seu plano")
- Criar: `apps/web/components/admin/confirmar-pedido.tsx` (o modal: mostra a simulação, o campo de CPF/CNPJ quando a rede não tem, o motivo do cancelamento e "Confirmar")
- Modificar: `apps/web/components/admin/settings-assinatura.tsx` (sai "Para mudar de plano, fale com o BellarisOS pela Ajuda."; entram a linha do agendado com "Desfazer", a fatura proporcional com "Pagar" e "Cancelar assinatura" no fim)
- Modificar: `apps/web/components/admin/adicionais-da-rede.tsx` (passa a confirmar com a simulação)
- Modificar: `apps/web/app/conta-suspensa/page.tsx` (a Admin da rede sem cobrança ligada vê `EscolherPlano`; a action confere os claims e `ehAdminDaRede` como a página já faz)
- Teste: `apps/web/e2e/assinatura-pela-rede-tela.spec.ts`

Os textos que a tela mostra são estes, e não vão além disso (princípio 7):
- "Plano Pro a partir de 18/12"
- "Hoje: R$ 51,61 (proporcional de 16 dias). A partir de 01/01: R$ 300,00/mês."
- "Hoje: R$ 0,00."
- "Plano Essencial a partir de 01/01. Até lá, segue o Pro."
- "Sua assinatura termina em 01/01."
- "Desfazer"
- os itens de `perde`

- [ ] **Passo 1:** spec de navegador como Admin da rede (rede própria, Asaas falso):
  - "no teste, assinar o Pro mostra 'Plano Pro a partir de' e o Pagar";
  - "subir mostra o proporcional antes de confirmar e depois a fatura";
  - "descer mostra o agendado e Desfazer o tira";
  - "cancelar pede o motivo";
  - "rede suspensa sem cobrança assina em /conta-suspensa";
  - "no app (com a marca) a aba não oferece assinar nem trocar".
- [ ] **Passo 2:** rodar contra o build. Esperado: FALHA.
- [ ] **Passo 3:** `/lumiere-design`, `docs/regras/design.md` e depois implementar.
- [ ] **Passo 4:** rodar o spec, `assinaturas-asaas`, `planos-adicionais-pelo-app` e `configuracoes-assinatura-so-da-admin` (vitest). Esperado: PASSA.
- [ ] **Passo 5:** commit.

### Tarefa 8: Regras, registro e produção

**Arquivos:**
- Modificar: `docs/regras/plataforma.md` (um bloco "A rede assina sozinha" com as regras do desenho e as provas; troca a linha "Para mudar de plano, fale com o BellarisOS"; entra o "❌ Mudar plano, adicional ou cancelamento da rede fora de assinatura_rede_pedir" no fim)
- Modificar: `DEVLOG.md` (entrada de 09/12 em diante)
- Modificar: `C:\Users\heito\.claude\projects\D--ARCH-Projetos-BellarisOS\memory\bellaris.md` (onde parou)

- [ ] **Passo 1:** escrever as regras e a entrada no DEVLOG.
- [ ] **Passo 2:** avisar o Heitor que vale uma completa, porque o código mexeu no cron, no webhook e nas actions. A completa só roda quando ele pedir.
- [ ] **Passo 3:** pedir ao Heitor o "sim" para aplicar as duas migrations na produção (`tagetlgivjbwhfscofjs`). Aplicar e depois rodar `node scripts/banco-local.mjs conferir`.
- [ ] **Passo 4:** commit, push (se recusado, fetch e rebase) e conferir Railway web e sistema em SUCCESS.
- [ ] **Passo 5:** retomar o webhook da Escala SaaS (o desenho próprio, opção A da conversa).
