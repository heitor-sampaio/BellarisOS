# Campanha por WhatsApp: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a campanha sai por aviso no celular, por WhatsApp (API oficial ou WhatsApp Web) ou pelos dois, com ritmo, controle, descadastro, consentimento e resultado.

**Architecture:** cada disparo cria uma rodada com uma linha por cliente (`campanha_destinatarios`). O banco classifica, reivindica e conclui; um motor em `lib/campanhas/` envia uma a uma pelos envios do inbox, em `after()`, e o cron de cinco minutos retoma. Um número tem um remetente por vez, por reserva com prazo renovado.

**Tech Stack:** Next.js 16.3.4, Supabase (Postgres), Vitest, Playwright, Graph falsa (3199) e uazapi falsa (3197).

**Spec:** `docs/superpowers/specs/2026-12-23-campanha-whatsapp-design.md`

## Global Constraints

- TDD: o teste nasce antes, falha pelo motivo certo, e a falha vai na mensagem do commit. Teste existente só muda pela regra de 23/12 ("vamos desenvolver campanha de disparos no whatsapp", que substitui a D-3) e entra na lista ao Heitor.
- Antes de cada área: `docs/regras/automacoes.md`, `whatsapp-push.md`, `crm-inbox.md`, `design.md`, `convencoes.md`, `indicadores.md`, `infra.md`, `e2e.md`, e `node_modules/next/dist/docs/` para `after`.
- Nunca falar com a Meta nem com a uazapi reais. Nada na produção antes do merge.
- Tabela nova: RLS ligada, zero políticas para a sessão, restritivas `suporte_sem_escrita_ins/_upd/_del`. Função em `public`: `revoke execute from public, anon, authenticated`, `grant to service_role`, `search_path` vazio. Migration termina em `notify pgrst, 'reload schema'`.
- Toda leitura e gravação pelo cliente de serviço, com `tenant_id`, por `gravar`/`ler`/`lerTodas`. Lista grande volta do banco como `jsonb`, não como linhas (o corte de 1000).
- Criar, disparar, continuar, cancelar e reenviar: `assertRecurso(ctx, 'campanhas')`, `recusaDaConfigDaRede`, `assertPermission(ctx, 'marketing', 'MANAGE')`. Disparar, continuar e reenviar também `bloqueioDoSuporte`; pausar não. A recusa volta em `{ error }`.
- Na tela: "WhatsApp Web", nunca "uazapi"; "rede" e "unidade"; permissão, nunca cargo. Sem texto que explique a tela. Componente visual só depois de `/lumiere-design`.
- Padrões: Web 30 a 60 s, 09:00 às 20:00, 200 por dia. Oficial 5 s fixo, 09:00 às 20:00, sem máximo. Intervalo em segundos inteiros, a partir de 1.
- Commits no branch `entrega/campanha-whatsapp`, sem `git add -A`, terminados em `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- Deploy ou queda no meio do envio: ninguém recebe duas vezes e a rodada retoma sozinha (Task 5).
- Duas passagens do cron, ou cron e clique, ao mesmo tempo: um remetente por número (Tasks 2 e 5).
- Celular com e sem o nono dígito, com máscara ou com 55: é o mesmo celular no repetido e no descadastro (Task 1).
- Falha que chega pelo webhook depois da rodada concluída ou cancelada: corrige a linha sem reabrir a cancelada (Task 6).
- Horário permitido na virada do dia e em rede fora do fuso de Brasília (Task 3).

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20270210100001_campanha_whatsapp.sql` | tabelas, colunas, classificação, rodada, reserva |
| `supabase/migrations/20270210100002_campanha_whatsapp_inbox.sql` | gatilhos do inbox |
| `supabase/migrations/20270210100003_campanha_whatsapp_resultado.sql` | números do resultado e uso do limite |
| `apps/web/lib/campanhas/tipos.ts` | os tipos abaixo |
| `apps/web/lib/campanhas/ritmo.ts` | intervalo, horário, máximo, previsão (puro) |
| `apps/web/lib/campanhas/recusas.ts` | validação da configuração (puro) |
| `apps/web/lib/campanhas/falhas.ts` | o que cada falha faz com a fila (puro) |
| `apps/web/lib/campanhas/mensagem.ts` | o que sai para uma cliente |
| `apps/web/lib/campanhas/rodada.ts` | criar, pausar, continuar, cancelar, reenviar |
| `apps/web/lib/campanhas/motor.ts` | o laço de envio |
| `apps/web/lib/campanhas/preferencia.ts` | aceitou, saiu, palavras |
| `apps/web/lib/whatsapp/limite.ts` | nível da Meta e uso |
| `apps/web/lib/metrics/campanhas.ts` | os números da tela |

```ts
// lib/campanhas/tipos.ts
export type CanalDaCampanha = 'in_app' | 'whatsapp'
export type MensagemDaCampanha =
  | { tipo: 'texto'; texto: string; imagem: string | null; foraDaJanela: ModeloDaCampanha | null }
  | { tipo: 'modelo'; modelo: ModeloDaCampanha }
export interface ModeloDaCampanha { templateId: string; valores: Record<string, string>; imagem: string | null }
export interface ConfigDoWhatsapp {
  numeroId: string; mensagem: MensagemDaCampanha
  intervaloMin: number; intervaloMax: number      // iguais = fixo
  horaInicio: string; horaFim: string             // 'HH:MM'
  maxPorDia: number | null
  quemRecebe: 'nao_saiu' | 'aceitou'
}
export type SituacaoDaRodada = 'NA_FILA' | 'ENVIANDO' | 'PAUSADA' | 'CONCLUIDA' | 'CANCELADA'
export type SituacaoDoDestinatario = 'FILA' | 'ENVIANDO' | 'ENVIADA' | 'FALHOU' | 'PULADA' | 'INCERTA' | 'CANCELADA'
export type MotivoDePular = 'sem_telefone' | 'saiu' | 'sem_consentimento' | 'celular_repetido' | 'outra_ficha' | 'inativa' | 'fora_da_janela'
```

---

### Task 1: o banco e a lista de quem recebe

**Files:** Create a migration `…100001`, `lib/campanhas/tipos.ts`; Test `apps/web/e2e/campanha-whatsapp-lista.spec.ts`

**Interfaces (Produces):**
- `notification_campaigns.whatsapp jsonb` (nulo = sem WhatsApp).
- `campanha_rodadas(id, tenant_id, campanha_id, numero_id, dia date, situacao, motivo, pausada_por_sistema boolean, espera_ate, espera_motivo, config jsonb, falhas_seguidas int default 0, criada_em, terminada_em)`, única por `(campanha_id, dia)`.
- `campanha_destinatarios(id, tenant_id, rodada_id, client_id, ordem, telefone, telefone_chave, situacao, motivo, erro_codigo, conversa_id, mensagem_id, reservada_em, enviada_em, respondida_em)`, única por `(rodada_id, client_id)` e, fora de `PULADA`, por `(rodada_id, telefone_chave)`.
- `campanha_preferencias(tenant_id, telefone_chave, situacao 'ACEITOU'|'SAIU', origem 'ficha'|'cadastro'|'portal'|'importacao'|'resposta'|'meta', em, por uuid, por_nome)`, chave `(tenant_id, telefone_chave)`, com `private.auditar`.
- `messages.de_campanha boolean not null default false`, `messages.campanha_destinatario_id uuid` (on delete set null).
- `whatsapp_numbers.campanha_dono uuid, campanha_dono_ate, campanha_proximo_em, meta_limite int, meta_limite_em` (`meta_limite` -1 = sem limite).
- `private.telefone_chave(text) returns text`: só dígitos, com 55, sem o nono dígito do celular do Brasil; número de outro país fica inteiro; curto demais é nulo. Usar `private.telefone_sem_nono` se já der isso.
- `public.campanha_classificar(p_tenant uuid, p_numero uuid, p_clientes uuid[], p_quem text) returns jsonb`: lista `{client_id, telefone, chave, motivo|null, janela_aberta}`.
- `public.campanha_criar_rodada(p_tenant uuid, p_campanha uuid, p_dia date, p_clientes uuid[], p_config jsonb) returns uuid` (nulo se a do dia já existe).

- [ ] **Step 1: testes** (banco, por `service_role`): os quatro formatos `81 99600-0070`, `8196000070`, `5581996000070`, `+55 (81) 99600-0070` dão a mesma chave; sem telefone, saiu, `aceitou` sem registro e inativa recebem o motivo; duas fichas do mesmo celular: entra a dona da conversa naquele número, senão a mais antiga; dona da conversa fora do público: `outra_ficha`; 1.200 clientes voltam 1.200; criar a rodada duas vezes no dia devolve nulo na segunda e não duplica; cliente de outra rede no array é ignorada; `authenticated` não executa as funções nem lê as tabelas.
- [ ] **Step 2: rodar e ver falhar** (função inexistente).
- [ ] **Step 3: migration e tipos;** aplicar no banco local.
- [ ] **Step 4: rodar o spec, `rls-sessao-nunca-grava` e `rls-sessao-so-le`.** Expected: PASS.
- [ ] **Step 5: commit** `feat(campanha): as rodadas e a lista de quem recebe`.

### Task 2: a vez de cada cliente, no banco

**Files:** Modify a migration `…100001`; Test `apps/web/e2e/campanha-whatsapp-fila.spec.ts`

**Interfaces (Produces):**
- `campanha_pegar_numero(p_numero uuid, p_dono uuid, p_agora timestamptz) returns boolean`: reserva por 90 s; o mesmo dono renova.
- `campanha_soltar_numero(p_numero uuid, p_dono uuid) returns void`.
- `campanha_rodada_da_vez(p_numero uuid) returns uuid`: a `ENVIANDO`, senão a `NA_FILA` mais antiga, que vira `ENVIANDO`.
- `campanha_proxima(p_rodada uuid, p_dono uuid, p_agora timestamptz, p_intervalo int) returns jsonb`: só com a reserva válida e a rodada `ENVIANDO`; recupera as `ENVIANDO` órfãs, passa a próxima `FILA` a `ENVIANDO` e grava `campanha_proximo_em = p_agora + p_intervalo`. Sem mais nenhuma, conclui a rodada e devolve `{fim: true}`.
- `campanha_concluir_envio(p_destinatario uuid, p_situacao text, p_motivo text, p_erro int, p_mensagem uuid, p_conversa uuid) returns void`: zera `falhas_seguidas` no envio aceito, soma na falha.
- `campanha_devolver(p_ids uuid[]) returns int`: `FALHOU`/`ENVIANDO` para `FILA`, reabrindo a rodada `CONCLUIDA` (e a campanha `COMPLETED` volta a `ACTIVE`), nunca a `CANCELADA`.

Órfã, com a reserva vencida: sem mensagem gravada volta à `FILA`; mensagem `sent`/`delivered`/`read` vira `ENVIADA`; `failed`, `FALHOU`; `sending`, `INCERTA`.

- [ ] **Step 1: testes:** 20 chamadas paralelas de `campanha_proxima` entregam 20 clientes diferentes; dois donos não pegam o mesmo número; aos 91 s o segundo pega; os quatro casos da órfã; segunda rodada no mesmo número espera a primeira, e em outro número não; pausar entre duas chamadas faz a seguinte devolver nulo; concluir a última conclui a rodada; a campanha imediata ou de data única vira `COMPLETED`, a de todo ano segue `ACTIVE`.
- [ ] **Step 2: ver falhar. Step 3: implementar** (`for update` na linha do número e `skip locked` na do destinatário). **Step 4: ver passar.**
- [ ] **Step 5: commit** `feat(campanha): a vez de cada cliente, sem repetir`.

### Task 3: ritmo, horário, previsão e validação

**Files:** Create `lib/campanhas/ritmo.ts`, `recusas.ts`, `falhas.ts`; Test `tests/campanha-ritmo.test.ts`, `campanha-recusas.test.ts`, `campanha-falhas.test.ts`

**Interfaces (Produces):**
- `sortearIntervalo(min: number, max: number, sorte?: () => number): number` (inteiro, os dois extremos inclusos)
- `proximaAbertura(agora: Date, inicio: string, fim: string, fuso: string): Date | null` (nulo = pode agora)
- `preverTermino(e: { faltam: number; intervaloMin: number; intervaloMax: number; horaInicio: string; horaFim: string; maxPorDia: number | null; limiteEm24h: number | null; enviadasHoje: number; agora: Date; fuso: string }): Date`
- `recusaDaConfig(c: ConfigDoWhatsapp, oficial: boolean): string | null`
- `efeitoDaFalha(codigo: number | null, texto: string, oficial: boolean): 'cliente' | 'pausar' | 'esperar' | 'saiu'`

| Código | Efeito |
|---|---|
| 190, 131042, 131048, 132001, 132015, 132016 | `pausar` |
| 130429, 131056, 4, 80007 | `esperar` (5 minutos) |
| 131050 | `saiu` |
| 131026, 131047, 131049 | `cliente` |
| Web: instância desconectada | `pausar` |
| resto | `cliente` (a quinta seguida pausa e devolve as cinco) |

- [ ] **Step 1: testes:** 30 a 60 com sorte 0 dá 30, com 0,999 dá 60, e 45 a 45 dá 45; 20:00 em ponto está fechado e abre às 09:00 do dia seguinte; o mesmo em `America/Manaus`; 980 pessoas a 45 s de 09:00 às 20:00 sem máximo terminam no segundo dia; com 200 por dia, no quinto; limite 250 e 1.000 pessoas, no quarto; recusas `O intervalo começa em 1 segundo.`, `O segundo intervalo não pode ser menor que o primeiro.`, `O horário de início precisa ser antes do fim.`, `O máximo por dia começa em 1.`, `Escreva a mensagem.`, `Escolha o template.`; cada linha da tabela.
- [ ] **Step 2: ver falhar. Step 3: implementar. Step 4: ver passar.**
- [ ] **Step 5: commit** `feat(campanha): ritmo, horário e o que cada falha faz`.

### Task 4: a mensagem da campanha no inbox

**Files:** Create a migration `…100002`, `lib/campanhas/mensagem.ts`; Modify `lib/inbox/enviar.ts`, `actions/inbox.ts` (`sendMediaMessage`), `lib/automacoes/abrir-pelo-padrao.ts`; Test `e2e/campanha-whatsapp-inbox.spec.ts`, `tests/campanha-mensagem.test.ts`

**Interfaces (Produces):**
- `enviarNaConversa` e `enviarModeloNaConversa` aceitam `opcoes.campanha?: { destinatarioId: string }`, que grava `de_campanha` e `campanha_destinatario_id` no insert. `ResultadoDoEnvio` ganha `codigo?: number | null`.
- `enviarMidiaNaConversa(tenantId, conversationId, midia: { bytes: ArrayBuffer; mimeType: string; filename: string; path: string; url: string; legenda: string }, remetente, opcoes): Promise<ResultadoDoEnvio>`, tirada de `sendMediaMessage`, que passa a chamá-la.
- `conversaNoNumero(tenantId, clienteId, numero, opcoes?: { campanha?: boolean })`: reabre por `public.conversa_reabrir_por_campanha(p_conversa uuid)`, sem marcar espera.
- `mandarParaACliente(d: { tenantId: string; clientId: string; nome: string; destinatarioId: string; config: ConfigDoWhatsapp; campanha: string }): Promise<{ situacao: 'ENVIADA' | 'FALHOU' | 'PULADA'; motivo?: MotivoDePular; codigo?: number | null; texto?: string; mensagemId?: string; conversaId?: string }>`

`on_new_message` e `on_mensagem_aceita` atualizam prévia, `last_message_at` e `last_outbound_at` com a mensagem de campanha, e não tocam `awaiting_since` nem `first_response_seconds`. `conversa_encerrada_nao_aguarda` ignora `de_campanha` ao procurar a última resposta e, na reabertura por campanha, não recalcula. O remetente é `{ id: null, nome: 'Campanha · ' + campanha }`.

- [ ] **Step 1: testes:** cliente aguardando recebe campanha e segue aguardando, com o mesmo `awaiting_since`; encerrada reabre fora da faixa; mensagem comum continua tirando da espera (controle); a conversa nova aparece no topo da lista com a prévia e "Campanha · Dezembro"; oficial com texto livre: janela aberta manda texto, fechada sem alternativa é `PULADA`/`fora_da_janela`, fechada com template manda o template; Web com template salvo manda cabeçalho, corpo e rodapé como texto; `{{first_name}}` na mensagem e nas variáveis; nenhuma oportunidade nasce.
- [ ] **Step 2: ver falhar. Step 3: implementar.**
- [ ] **Step 4: ver passar,** mais `inbox-lista-por-conversa`, `inbox-realtime`, `whatsapp-responder-por-outro-numero`, `whatsapp-cobranca`, `automacoes-*` que abrem pelo padrão e `inbox-aguardando-da-rede-inteira`.
- [ ] **Step 5: conferir quem lê `direction = 'outbound'`** como resposta da equipe (`grep -rn outbound lib actions` e `pg_proc.prosrc`) e tirar `de_campanha` onde a conta é de atendimento, com teste para cada um que mudar.
- [ ] **Step 6: commit** `feat(campanha): a mensagem no inbox sem mexer no aguardando`.

### Task 5: o motor e os comandos

**Files:** Create `lib/campanhas/rodada.ts`, `motor.ts`, `app/api/cron/campanhas-whatsapp/route.ts`; Modify `scripts/cron.mjs` (o job entra em `CRON_JOBS=automacoes`: a rota `automacoes` chama `retomarCampanhas()`, para não depender de variável nova no Railway), `app/api/cron/automacoes/route.ts`, `disparo-de-campanha.ts`, `app/api/cron/notification-campaigns/route.ts`, `actions/notification-campaigns.ts`; Test `e2e/campanha-whatsapp-envio.spec.ts`, `tests/campanha-motor.test.ts`

**Interfaces (Produces):**
- `rodarNumero(numeroId: string, deps?: { agora(): Date; dormir(ms: number): Promise<void>; sorte(): number; enviar: typeof mandarParaACliente }): Promise<void>`
- `retomarCampanhas(): Promise<number>`: um `rodarNumero` em `after()` por número com rodada devida; responde sem esperar o envio.
- `criarRodada(campanha, agora): Promise<{ rodadaId: string | null; error?: string }>`
- actions `pausarEnvio(rodadaId)`, `continuarEnvio(rodadaId, config?: ConfigDoWhatsapp)`, `cancelarEnvio(rodadaId)`, `reenviarFalhas(rodadaId)`, todas `Promise<{ error?: string }>`
- `avisarPausa(rodadaId, motivo)`: sino das Admins da rede, por `lib/notifications/notify.ts`.

O laço: pegar o número; rodada da vez; rede bloqueada, fora do horário, máximo do dia ou limite (Task 7) gravam `espera_ate` e `espera_motivo` e soltam; esperar até `campanha_proximo_em` renovando a reserva a cada 30 s; `campanha_proxima`; enviar; concluir pelo `efeitoDaFalha`. Antes de cada cliente, conferir de novo ficha ativa, telefone e preferência. No Web, antes da primeira e a cada 20, `GET /instance/wa_messages_limits`: `can_send_new_messages: false` pausa; erro na consulta segue.

O disparo cria a rodada e depois manda o aviso no celular, se marcado. `dispatchCampaignInline` só manda o aviso com `in_app` nos canais. `updateCampaign` recusa com rodada `NA_FILA`, `ENVIANDO` ou `PAUSADA`; trocar algo no meio é pela `continuarEnvio`, que confere `recusaDaConfig` e não muda `quemRecebe`.

- [ ] **Step 1: testes do motor** (relógio e sono falsos): o segundo envio só sai depois do intervalo sorteado; reiniciar no meio não adianta o próximo; cinco falhas seguidas pausam e devolvem as cinco; 131042 pausa e devolve a cliente; 130429 espera cinco minutos.
- [ ] **Step 2: testes de ponta a ponta** (falsos, intervalo de 1 s): Web e oficial entregam uma por cliente; cron e clique juntos não repetem; pausar para na próxima; continuar por outro número manda só a quem falta; cancelar deixa `CANCELADA` e não dispara de novo; os dois canais juntos; só celular continua igual; público vazio conclui sem envio; campanha de todo ano cancelada segue ativa; reenviar devolve só as permitidas; membro sem Marketing, com Marketing em Ver, com Gerenciar sem ser a Admin, e sessão de suporte, por `chamarAcao`, com a Admin de controle.
- [ ] **Step 3: ver falhar. Step 4: implementar.**
- [ ] **Step 5: ver passar,** mais todos os `campanha-*`, `campanhas-conferencia-sem-teste`, `cron-destino`, `cron-drena-a-fila` e `api-sem-credencial` (rota nova).
- [ ] **Step 6: commit** `feat(campanha): o envio no ritmo, com pausar, continuar e cancelar`.

### Task 6: descadastro, consentimento e o que chega depois

**Files:** Create `lib/campanhas/preferencia.ts`, `lib/campanhas/depois.ts`, `actions/preferencia-de-campanha.ts`, `components/shared/preferencia-de-campanha.tsx`; Modify `lib/inbox/resolve-conversation.ts`, os webhooks `whatsapp` e `uazapi`, `lib/whatsapp/official.ts`, `components/branch/client-profile.tsx`, o cadastro da cliente e `addClient`, `app/[slug]/cliente/perfil/page.tsx`, `lib/importacao/campos.ts` e `processar.ts`, a exportação da LGPD, `lib/auditoria/frase.ts`; Test `tests/campanha-palavras.test.ts`, `e2e/campanha-whatsapp-descadastro.spec.ts`

**Interfaces (Produces):**
- `lerPalavra(texto: string): 'sair' | 'aceitar' | null`. Sair: `parar`, `pare`, `sair`, `stop`, `descadastrar`. Aceitar: `quero receber`. A mensagem inteira, sem acento, caixa nem pontuação.
- `gravarPreferencia(p: { tenantId: string; telefone: string; situacao: 'ACEITOU' | 'SAIU' | null; origem: string; por?: { id: string; nome: string } | null }): Promise<boolean>`. A importação não troca `SAIU`; `resume` da Meta só desfaz `SAIU` de origem `meta`.
- `tratarRespostaDeCampanha(m: { tenantId: string; conversationId: string; texto: string; em: string }): Promise<{ palavra: 'sair' | 'aceitar' | null }>`: marca `respondida_em` do último envio até 7 dias; só vale palavra com campanha enviada antes naquela conversa.
- `tratarStatusDaCampanha(tenantId: string, externalId: string): Promise<void>`: `failed` vira falha pelo `efeitoDaFalha`, com pausa e devolução.
- actions `definirPreferencia(clientId, situacao)` (Clientes em Gerenciar) e `definirMinhaPreferencia(aceita: boolean)` (a cliente, por `ctx.clientId`).

A mensagem com palavra grava o `inbound` com `de_campanha = true`: aparece no histórico, não marca espera nem emite `conversa.mensagem_recebida`. A confirmação sai com `campanha` marcada: "Pronto, você não recebe mais as nossas campanhas por aqui." ou "Pronto, você volta a receber as nossas campanhas por aqui."

- [ ] **Step 1: testes:** `PARAR!`, `Sair.` e `stop` saem; `parar de doer`, `cancelar` e `quero parar o tratamento` não; `PARAR` no meio pula quem ainda ia receber; vale para outra ficha do mesmo celular e para a cadastrada depois; trocar o telefone troca a situação; `PARAR` de quem nunca recebeu campanha é mensagem comum; quem já aguardava segue aguardando; uma confirmação só; automação de resposta não dispara; `user_preferences` `stop` e `resume`; falha tardia 131026 tira das enviadas, 131042 pausa e devolve, e na cancelada só corrige a linha; portal grava só o da própria ficha; membro com Clientes em Ver não muda; importação com a coluna; a Auditoria registra.
- [ ] **Step 2: ver falhar. Step 3: implementar. Step 4: ver passar,** mais os vizinhos de ficha, perfil do portal, importação, LGPD e webhooks.
- [ ] **Step 5: commit** `feat(campanha): quem aceitou, quem saiu e a falha que chega depois`.

### Task 7: o limite da Meta

**Files:** Create a migration `…100003`, `lib/whatsapp/limite.ts`; Modify `lib/campanhas/motor.ts`, `e2e/apoio/graph-falsa.ts`; Test `tests/whatsapp-limite.test.ts`, `e2e/campanha-whatsapp-limite.spec.ts`

**Interfaces (Produces):**
- `lerNivel(valor: unknown): number | null` (`TIER_250` 250, `TIER_2K` 2000, `TIER_10K` 10000, `TIER_100K` 100000, `TIER_UNLIMITED` -1, número puro ele mesmo)
- `limiteDoNumero(numeroId: string, opcoes?: { reler?: boolean }): Promise<{ limite: number; usadas: number; consultado: boolean; abreEm: Date | null }>`; relê depois de uma hora; `GET /{phoneNumberId}?fields=whatsapp_business_manager_messaging_limit`; sem resposta, o guardado; sem guardado, 250.
- `public.whatsapp_uso_do_limite(p_tenant uuid, p_waba text, p_agora timestamptz) returns jsonb`: pessoas diferentes com modelo aceito em 24 h, sem entrada nas 24 h anteriores ao envio, por todos os números da conta, e a hora em que a primeira vence.

- [ ] **Step 1: testes:** cada valor; duas mensagens à mesma pessoa contam uma; janela aberta não conta; dois números da mesma conta somam; outra rede não entra; com limite 3 e cinco clientes, três saem, a rodada espera com hora e as outras saem depois de 24 h; quem tem janela aberta sai mesmo no limite.
- [ ] **Step 2: ver falhar. Step 3: implementar. Step 4: ver passar. Step 5: commit** `feat(campanha): o limite da Meta à vista e respeitado`.

### Task 8: o template com imagem

**Files:** Modify a migration `…100003` (`message_templates.header_formato` `'TEXT'|'IMAGE'`, `header_imagem_path`), `lib/templates/core.ts`, `importar.ts`, `meta-api.ts`, `lib/whatsapp/official.ts` (`subirMidia`), `lib/inbox/enviar.ts`, `reenviar.ts`, `actions/message-templates.ts`, `components/admin/templates-manager.tsx`, `inbox-template-picker.tsx`; Test `tests/templates-com-imagem.test.ts`, `tests/templates-importar.test.ts` (só o caso da imagem, regra de 23/12), `e2e/templates-com-imagem.spec.ts`

**Interfaces (Produces):**
- `subirExemploNaMeta(config: OfficialConfig, arquivo: { bytes: ArrayBuffer; mimeType: string; nome: string }): Promise<string>`: `POST /{APP_ID}/uploads` com `file_name`, `file_length`, `file_type`; `POST /upload:{sessão}` com `Authorization: OAuth`, `file_offset: 0`; devolve `h`. O app é `META_APP_ID`; em número com app próprio, o de `GET /app`.
- Criação: `{ type: 'HEADER', format: 'IMAGE', example: { header_handle: [h] } }`.
- Envio: `{ type: 'header', parameters: [{ type: 'image', image: { id } }] }`, com o id de `subirMidia`. A documentação lida em 23/12 não mostrou este corpo: conferir na referência da Meta antes de escrever o teste.
- `enviarModeloNaConversa` aceita `opcoes.imagem?: string | null` (caminho no bucket; padrão, a do template) e grava `media_type` e `media_path`.

JPG ou PNG, até 5 MB (`validarArquivo`). Vídeo, documento e localização seguem `nao_suportado`. O importado sem imagem guardada pede uma no envio: "Escolha a imagem deste template." Na automação, ele só aparece com imagem guardada.

- [ ] **Step 1: testes:** criar manda o `header_handle`; importar `IMAGE` deixa `nao_suportado` nulo e `VIDEO` não; o envio pelo inbox, pela automação e pela campanha leva a imagem; sem imagem, a recusa; a mensagem mostra a imagem no histórico; "Tentar de novo" repete a imagem.
- [ ] **Step 2: ver falhar. Step 3: implementar. Step 4: ver passar,** mais `templates-por-numero`, `templates-por-waba`, `templates-rascunho-fica-ao-desligar`.
- [ ] **Step 5: commit** `feat(templates): cabeçalho com imagem`.

### Task 9: o formulário

Antes: `/lumiere-design` e `docs/regras/design.md`.

**Files:** Create `components/admin/campanha/canais.tsx`, `mensagem-do-whatsapp.tsx`, `ritmo.tsx`, `revisao-do-whatsapp.tsx`; Modify `notification-campaign-form.tsx`, `actions/notification-campaigns.ts`, as páginas `nova` e `[id]/editar`; Test `e2e/campanha-whatsapp-formulario.spec.ts`

**Interfaces (Produces):**
- `CreateCampaignInput` ganha `whatsapp?: ConfigDoWhatsapp | null`; `channels` é validado: um ao menos, só `in_app` e `whatsapp`. `title` e `body` só são exigidos com `in_app`; sem ele gravam o nome da campanha e vazio.
- `opcoesDoWhatsapp(): Promise<{ numeros: { id: string; nome: string; oficial: boolean; padrao: boolean }[]; templates: { id: string; nome: string; texto: string; variaveis: string[]; categoria: string; temImagem: boolean; numeros: string[] }[] }>` (`numeros` = oficiais em que está aprovado)
- `revisarWhatsapp(publicoId: string | null, config: ConfigDoWhatsapp): Promise<{ total: number; recebem: number; motivos: Partial<Record<MotivoDePular, number>>; janelaAberta: number; termina: string; custo: number | null; limite: { limite: number; usadas: number; consultado: boolean } | null } | { error: string }>`
- `subirImagemDaCampanha(form: FormData): Promise<{ path: string; url: string } | { error: string }>`

- [ ] **Step 1: testes:** desmarcar os dois canais não deixa seguir; só WhatsApp não pede título; trocar para número oficial troca os padrões que a pessoa não mexeu; ritmo variável grava 30 e 60 nas duas conexões e fixo grava o mesmo valor nos dois; número de outra rede e template de outra conta são recusados; a revisão bate com a rodada criada em seguida; custo de 10 marketing = R$ 3,22; o texto do limite; "Responda PARAR para não receber mais." entra com um clique; rede sem número conectado vê "Conectar um número"; tudo cabe em 375 px.
- [ ] **Step 2: ver falhar. Step 3: implementar. Step 4: ver passar,** mais `campanha-aviso-no-celular`, `campanha-canal-e-data-de-todo-ano` e `campanha-com-publico`; alterar só as afirmações de "não vai pelo WhatsApp".
- [ ] **Step 5: commit** `feat(campanha): o WhatsApp no formulário`.

### Task 10: o resultado e os comandos na tela

**Files:** Create `lib/metrics/campanhas.ts`, `components/admin/campanha/envio.tsx`, `destinatarios.tsx`; Modify a migration `…100003`, `campaign-detail-content.tsx`, `notification-campaigns-list.tsx`, `lib/notifications/acoes-da-campanha.ts`, `app/admin/notificacoes/[id]/page.tsx`; Test `e2e/campanha-whatsapp-resultado.spec.ts`

**Interfaces (Produces):**
- `public.metrics_campanha_rodada(p_tenant uuid, p_rodada uuid) returns jsonb` e `resultadoDaRodada(tenantId: string, rodadaId: string): Promise<{ total; enviadas; entregues; lidas; respondidas; sairam; falharam; puladas; incertas; faltam: number; custo: number | null; termina: string | null }>` (contadores numéricos). Lida conta como entregue; entregue conta como enviada.
- `destinatariosDaRodada(rodadaId, filtro, cursor): Promise<{ linhas: { nome: string; situacao: SituacaoDoDestinatario; motivo: string | null; conversaId: string | null }[]; proximo: string | null }>`, com `conversaId` só para quem tem o CRM em Ver e alcança o número (`caixasDoAlcance`).
- `reenvioDisponivel(rodadaId): Promise<{ quantas: number; fora: Partial<Record<string, number>> }>`

`campanha_rodadas` marca o sinal `campanhas` por comando. A lista soma as enviadas dos dois canais.

- [ ] **Step 1: testes:** os contadores depois de entregue, lida, resposta em 6 dias e em 8 dias, falha tardia e `PARAR`; mais de 1.000 destinatários; botões por situação (Pausar, Continuar, Cancelar, Enviar de novo); o motivo da pausa na tela; "Na fila"; a tela se atualiza sozinha; Marketing em Ver não vê os botões; sem CRM não vê o link; dois anos da campanha anual, um bloco por rodada.
- [ ] **Step 2: ver falhar. Step 3: implementar. Step 4: ver passar,** mais `campanha-lista-explica-enviadas`, `campanha-concluida-se-arquiva`.
- [ ] **Step 5: commit** `feat(campanha): o resultado e os comandos do envio`.

### Task 11: regras, verificação e registro

**Files:** Modify `docs/regras/automacoes.md`, `whatsapp-push.md`, `crm-inbox.md`, `indicadores.md`, `infra.md`; o catálogo (CP-04, NC-06 e as regras novas, com a fala de 23/12 ou "decisão do Claude"); `CLAUDE.md` §9 (`lib/campanhas/` na tabela); `DEVLOG.md`; `docs/para-o-heitor.md` §91; `scripts/e2e-afetados.mjs` (área); a memória.

- [ ] **Step 1: verificação inteira,** em partes simultâneas: `pnpm typecheck`; `pnpm lint`; `vitest run --shard=1/2` e `2/2`; o build; e depois os E2E das Tasks 1 a 10 com os vizinhos. Expected: tudo verde; o vermelho entra no relato pelo nome.
- [ ] **Step 2: conferir a tela** em 1280 e 375 px, claro, com campanha enviando, pausada e concluída.
- [ ] **Step 3: documentos e commit** `docs: a campanha por WhatsApp nas regras e no DEVLOG`.
- [ ] **Step 4: relato ao Heitor:** o que mudou, cada teste alterado com a regra, e que vale uma completa (mexe em inbox, webhook e cron), que só roda quando ele pedir. Migration e merge só com ele presente.
