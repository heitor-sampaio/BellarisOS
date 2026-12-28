# Saúde e gasto do WhatsApp oficial: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a rede vê se cada número oficial está em condição de enviar e quanto gastou, e é avisada quando isso muda.

**Architecture:** `saude-regras.ts` (puro) decide a situação a partir da última leitura e da recusa 131042; `saude.ts` lê a Meta em três consultas independentes, grava por uma função do banco e avisa só quem trocou a situação. Job de hora em hora, conexão, "Conferir agora" e webhook de conta chamam a mesma `conferirSaude`. O gasto sai de `metrics_whatsapp_cobranca`, já existente.

**Tech Stack:** Next 16.3.4, Supabase (Postgres 17), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-saude-do-whatsapp-design.md`

## Global Constraints

- Nenhum teste fala com a Meta real: E2E usa `subirGraphFalsa` com `config.graphBase`, e o cron só é chamado com `?rede=`.
- Na tela: "rede", "unidade", permissão; nunca "uazapi", nunca cargo fixo; sem travessão; explicação só na `Dica`.
- Preço só de `TABELA_DA_META`; cobrado é `pricing.billable`.
- Tabela nova: RLS ligada, zero políticas de leitura, restritivas do suporte. Função nova: execução só para `service_role`.
- Faixas do aviso de gasto: 80% e 100%, uma vez cada por mês. "Conferir agora": um por minuto por número.
- Migration `20270219100001_saude_do_whatsapp.sql`, em LF, com `notify pgrst, 'reload schema'` no fim. Produção só com o ok do Heitor.
- Teste existente não se altera.

## Decisões do plano (do Claude)

- **O campo que não veio não é problema.** Resposta sem `id` não conta como leitura; `primary_funding_id` ausente só é "sem pagamento" quando a resposta trouxe o `id` da conta e nenhuma mensagem cobrada foi entregue pelo número nos últimos 7 dias (se foi, o token é que não enxerga o campo: "não conferido").
- **Recusou × não respondeu.** 4xx comum: campo "não conferido". Rede, 5xx e limite de chamadas (códigos 1, 2, 4, 17, 32, 613, 80007, 80008): fica o valor anterior e a hora não anda. Código 190: token recusado.
- **Quem continua a campanha à mão vence a dúvida do pagamento** (`campanha_rodadas.continuada_em`): depois do cartão resolvido, a recusa antiga ainda vale 7 dias, e a campanha não pode ficar presa. Se a Meta recusar de novo, o 131042 pausa como hoje. Bloqueio e token continuam pausando.
- **O aviso compara com a última situação avisada** (`avisada`, nasce `ok`), então parar, ficar sem leitura e voltar avisa a volta.

## Review Focus

- Meta responde metade dos campos: a tela não pode acusar problema nem apagar o que já sabia.
- Duas leituras juntas (cron e botão): um aviso só; leitura mais velha não sobrescreve a mais nova.
- Webhook forjado com o id de uma conta real: 401 e nenhuma leitura.
- Número removido, desligado ou de rede bloqueada: não lê, não avisa, não aparece no Início do Sistema.
- Virada do mês e troca do limite: os avisos recomeçam; salvar o mesmo valor não repete o aviso.

---

### Task 1: banco

**Files:** Create `supabase/migrations/20270219100001_saude_do_whatsapp.sql`; Test `apps/web/e2e/whatsapp-saude-banco.spec.ts` (isolado; entra em `e2e/grupos.ts`).

**Interfaces, Produces:**
- `whatsapp_saude(numero_id pk, tenant_id, situacao 'ok'|'atencao'|'parado'|'nao_conferido', avisada, motivos jsonb, leitura jsonb, lida_em, tentada_em, pedida_em, desde)`
- `whatsapp_gasto_limites(tenant_id pk, limite_centavos bigint > 0, mes date, faixa smallint 0|80|100, atualizado_em)`
- `campanha_rodadas.continuada_em timestamptz`
- `whatsapp_saude_gravar(p_numero uuid, p_inicio timestamptz, p_situacao text, p_motivos jsonb, p_leitura jsonb, p_lida boolean) returns text`: a situação a avisar, ou nulo

- [ ] Teste: a primeira `ok` devolve nulo; `parado` devolve `parado` uma vez; cinco chamadas simultâneas com `atencao` devolvem `atencao` a uma só; `nao_conferido` devolve nulo e `ok` depois de `parado` devolve `ok`; `p_inicio` mais velho que `tentada_em` não grava; `desde` só muda com a situação; membro da rede pela sessão não lê nem grava.
- [ ] Rodar: falha com "relation whatsapp_saude does not exist".
- [ ] Migration; aplicar no banco local; rodar: passa. Commit.

### Task 2: as regras puras

**Files:** Create `apps/web/lib/whatsapp/saude-regras.ts`; Test `apps/web/tests/whatsapp-saude-regras.test.ts`.

**Interfaces, Produces:**
```ts
export type Situacao = 'ok' | 'atencao' | 'parado' | 'nao_conferido'
export type Resposta<T> = { tipo: 'valor'; valor: T } | { tipo: 'recusou' } | { tipo: 'sem_resposta' } | { tipo: 'token' }
export interface Bloqueio { entidade: string; situacao: 'LIMITED' | 'BLOCKED'; codigo: number | null; texto: string }
export interface Envio { podeEnviar: 'AVAILABLE' | 'LIMITED' | 'BLOCKED'; bloqueios: Bloqueio[] }
export type Qualidade = 'alta' | 'media' | 'baixa' | 'sem_nota'
export interface Leitura { envio: Envio | null; qualidade: Qualidade | null; pagamento: boolean | null; tokenRecusado: boolean }
export type TipoDoMotivo = 'token' | 'bloqueado' | 'sem_pagamento' | 'pagamento_recusado' | 'limitado' | 'qualidade_media' | 'qualidade_baixa'
export interface Motivo { tipo: TipoDoMotivo; curto: string; texto: string; lugar: 'pagamento' | 'qualidade' | 'conta' | null }
export function classificarErro(status: number, codigo: number | null): Exclude<Resposta<never>, { tipo: 'valor' }>
export function lerEnvio(corpo: unknown): Envio | null
export function lerQualidade(corpo: unknown): Qualidade | null
export function juntar(antes: Leitura | null, r: { envio: Resposta<Envio | null>; qualidade: Resposta<Qualidade | null>; pagamento: Resposta<boolean | null> }): { leitura: Leitura; completa: boolean }
export function situacaoDe(leitura: Leitura | null, pagamentoRecusadoEm: string | null): { situacao: Situacao; motivos: Motivo[] }
export function enderecoDoLugar(lugar: Motivo['lugar'], wabaId: string | null): string | null
export function faixaDoGasto(gastoCentavos: number, limiteCentavos: number): 0 | 80 | 100
```

- [ ] Testes: cada linha da tabela de situações; a pior vence e os motivos vêm dela primeiro; 141006 vira motivo de pagamento; motivo desconhecido aparece como a Meta escreveu; sem envio lido e sem problema = `nao_conferido`; campo recusado nunca vira problema; `sem_resposta` mantém o anterior e `completa: false`; sem pagamento diz que a resposta em 24 horas continua; faixas 79,99/80/99,99/100.
- [ ] Rodar (falha: módulo não existe); implementar; rodar (passa); commit.

### Task 3: ler, gravar e avisar

**Files:** Create `lib/whatsapp/saude.ts`; Modify `lib/whatsapp/official.ts` (`lerCampo(caminho, campo)`), `lib/whatsapp/limite.ts` (`soGuardado`), `e2e/apoio/graph-falsa.ts` (`falharGet(sufixo, erro, status?)`); Test `e2e/whatsapp-saude.spec.ts`.

**Interfaces, Produces:** `conferirSaude(numeroId): Promise<SaudeDoNumero | null>` (nulo: não é oficial, está desligado ou removido); `lerSaudeDaRede(tenantId): Promise<Map<string, SaudeGravada>>`; `situacaoGravada(numeroId)`.

### Task 4: job `whatsapp-saude`

**Files:** Create `app/api/cron/whatsapp-saude/route.ts`; Modify `scripts/cron.mjs` (`PADRAO`), `e2e/api-sem-credencial.spec.ts` (só acrescenta o job à lista).

- [ ] E2E das Tasks 3 e 4 juntos, pelo cron com `?rede=`: tudo certo não avisa; sem pagamento grava `parado` e avisa a Admin uma vez em duas passagens; membro que não é Admin não recebe; volta ao normal avisa; Meta fora do ar mantém situação e `lida_em`; `{}` da Meta fica `nao_conferido`; token 190 = `parado`; desligado, removido e rede bloqueada não são lidos (nenhuma chamada na Graph falsa); sem segredo, 401.
- [ ] Falhar, implementar, passar, commit.

### Task 5: conexão, "Conferir agora" e webhook de conta

**Files:** Modify `actions/integrations.ts` (`conferirSaudeAgora(numeroId): Promise<{ ok: true } | { ok: false; error: string }>`; `conectarWhatsAppPelaMeta` e `salvarNumeroWhatsApp` conferem ao ligar), `app/api/webhooks/whatsapp/route.ts`, `lib/whatsapp/factory.ts` (`getNumerosOficiaisDaConta(wabaId)`); Create `lib/whatsapp/avisos-de-conta.ts` (`contasAvisadas(corpo: unknown): string[]`).

- [ ] E2E: cada um dos quatro campos refaz a leitura; assinatura errada 401 e nenhuma chamada; conta desconhecida 200; o conteúdo do aviso não decide (aviso ruim, Meta dizendo AVAILABLE: fica `ok`); segundo "Conferir agora" em um minuto recusa; número de outra rede recusa; quem tem só Ver é recusado.
- [ ] Falhar, implementar, passar, commit.

### Task 6: gasto e limite

**Files:** Modify `lib/metrics/whatsapp.ts` (`getGastoDoWhatsapp(tenantId, agora?)` com `{ mes, anterior }`, cada um `{ total, porCategoria }`); Create `lib/whatsapp/gasto.ts` (`avisarGasto(tenantId)`, `lerLimiteDeGasto(tenantId)`); Modify `actions/integrations.ts` (`definirLimiteDeGasto(valor: string)`; vazio tira o limite); o job chama `avisarGasto`.

- [ ] E2E: 80% avisa uma vez; 100% avisa uma vez; pular direto a 100% dá um aviso só; mesmo valor salvo não repete, outro valor recomeça; mês anterior aparece inteiro; quem não é Admin da rede recebe "Esta configuração é só da Admin da rede."; zero e negativo recusados.
- [ ] Falhar, implementar, passar, commit.

### Task 7: a tela

**Files:** Create `components/admin/saude-do-numero.tsx`, `components/admin/gasto-do-whatsapp.tsx`; Modify `components/admin/lista-de-numeros.tsx` (sai `CobrancaDoMes`; ficam `data-cobranca-do-mes` e `data-pagamento-recusado`), `settings-integrations.tsx`, `app/_shared/configuracoes.tsx`. Ler `docs/regras/design.md` e a skill `lumiere-design` antes.

- [ ] E2E: selo, qualidade, limite, pagamento, gasto e hora na linha; motivo com o link certo; quadro com mês, anterior e categorias; Admin define o limite e o vê; celular 375 sem rolagem lateral; `whatsapp-cobranca.spec.ts` passa sem mudança.
- [ ] Falhar, implementar, passar, olhar no navegador, commit.

### Task 8: campanhas

**Files:** Modify `lib/campanhas/motor.ts`, `lib/campanhas/rodada.ts` (`continuada_em`), `actions/campanha-whatsapp.ts`; Test `e2e/campanha-whatsapp-saude.spec.ts`.

- [ ] E2E: `parado` pausa sem nenhum POST `/messages`, com o motivo; leitura de 2 h é refeita e, boa, envia; `atencao` e `nao_conferido` enviam; continuada à mão com motivo de pagamento envia; continuada com bloqueio pausa de novo.
- [ ] Falhar, implementar, passar, commit.

### Task 9: Início do Sistema

**Files:** Modify `apps/sistema/lib/redes/lista-de-trabalho.ts` (`listaDeTrabalho(redes, contatos, agora, parados?: Map<string, string>)`), `apps/sistema/app/(painel)/page.tsx`; Test `apps/sistema/tests/lista-de-trabalho.test.ts` (acrescenta) e E2E `sistema-inicio-whatsapp.spec.ts`.

- [ ] "WhatsApp oficial parado: <motivo curto>"; depois dos outros motivos; não aparece em rede desligada ou suspensa, nem com o número desligado ou removido.
- [ ] Falhar, implementar, passar, commit.

### Task 10: fechar

- [ ] `docs/regras/whatsapp-push.md` (§9.8.3), `plataforma.md`, `infra.md`, `DEVLOG.md`, memória, `AREAS` do E2E.
- [ ] Builds dos três apps, Vitest inteiro, typecheck, lint, E2E afetados, revisão do conjunto.
- [ ] Pedir ao Heitor o ok da migration e do merge, e passar os quatro campos de webhook.
