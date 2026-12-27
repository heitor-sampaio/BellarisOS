# E-mails do teste grátis: plano

> **Para quem executa:** SUB-SKILL: superpowers:executing-plans, nesta conversa. Os passos usam caixas (`- [ ]`).

**Objetivo:** sete e-mails, um por dia, para quem criou a conta e está em teste, pelo Resend.

**Arquitetura:** o banco diz quem está na vez e reserva cada envio; uma regra pura
escolhe o número do dia; o app da rede monta o HTML e chama o Resend. O dia 1 sai
do cadastro, com `after()`; os outros, do job `emails-do-teste` de hora em hora. O
Sistema só lê.

**Desenho:** `docs/superpowers/specs/2026-12-27-emails-do-teste-design.md` (aprovado em 27/12).

## Restrições

- Next 16.3.4. TDD, com a falha na mensagem do commit. Teste existente só muda pela regra.
- Nenhum teste fala com o Resend real. O falso responde em `RESEND_BASE_URL_TESTE`, aceito só em 127.0.0.1.
- Sem `RESEND_API_KEY` ou `EMAILS_DO_TESTE_RESPONDER_PARA`, nada sai e nada é reservado.
- Remetente `BellarisOS <contato@bellarisos.com>`. Botão com `CLINICA_URL`; nunca `req.url`.
- Tabela nova: RLS ligada, nenhuma política de acesso, as três restritivas do suporte, `notify pgrst` no fim, LF.
- Texto em pt-BR, "clínica", sem travessão. Tela nova: `/lumiere-design`.
- Migration em produção só no merge, com o Heitor presente.

## Pontos de atenção da revisão

1. Dois agendamentos juntos, ou o cadastro e o agendamento: um e-mail só.
2. O processo cai entre reservar e gravar: a linha não pode prender a sequência, e a nova tentativa não pode duplicar.
3. Teste prorrogado ou encurtado no meio: o texto do dia 7 usa a data de agora.
4. A rede assina entre a leitura da fila e o envio: não recebe.
5. O link de sair aberto por um antivírus: a pessoa continua na lista.

## Tarefa 1: o nome no cadastro

- [x] Testes (`tests/cadastro-pelo-servidor.test.ts`, os E2E do cadastro), `registerAction` e a tela.

## Tarefa 2: o banco

**Arquivos:** `supabase/migrations/20270216100001_emails_do_teste.sql`; `e2e/rls-emails-do-teste.spec.ts`.

**Produz:**
- `platform_emails_do_teste (tenant_id, numero 1..7, situacao 'enviando'|'enviado'|'falhou'|'recusado', tentativas, reservado_em, enviado_em, erro)`, chave `(tenant_id, numero)`.
- `platform_emails_saidas (auth_id text primary key, em)`.
- `emails_do_teste_fila()`: por rede em teste, ligada, com fim no futuro, criada pelo site (sem `rede.criada` na auditoria da plataforma) e fora da lista de saída: `tenant_id, auth_id, nome, email, entrou_em, fim_do_teste, tem_unidade, slug, ultimo_numero, ultimo_enviado_em, pendente, tentativas, recusado`. Só o primeiro membro Admin da rede ativo.
- `emails_do_teste_reservar(p_tenant uuid, p_numero int, p_teto int) returns boolean`: trava por `pg_advisory_xact_lock`; confere de novo a situação, a saída e o teto do dia de Brasília; reabre `falhou` e `enviando` com mais de 15 minutos.

- [ ] E2E que falha: a sessão da Admin não lê nem grava as duas tabelas e não executa as funções; duas reservas juntas dão um `true`; rede ativa, desligada, vencida, do "Nova rede" ou que saiu da lista não aparece na fila nem reserva; o teto recusa.
- [ ] Migration; aplicar no banco local; passar; commit.

## Tarefa 3: a regra do dia

**Arquivos:** `packages/nucleo/src/lib/redes/emails-do-teste.ts`, `apps/web/lib/emails-do-teste/vez.ts`; `apps/web/tests/emails-do-teste-vez.test.ts`.

**Produz:** `TOTAL_DE_EMAILS = 7`, `TETO_POR_DIA = 60`, `numeroDaVez(rede: RedeNaFila, agora: Date): number | null`.

- [ ] Testes: sem nenhum, 1 a qualquer hora; depois, só a partir das 9h de Brasília e em dia de calendário novo; `pendente` repete o mesmo número; passou do dia, segue de um em um; 7 enviado, `null`; `recusado`, `null`; seis tentativas no mesmo número, `null`; às 23h30 e à 0h30 de Brasília conta o dia certo.
- [ ] Implementar; passar; commit.

## Tarefa 4: os sete e-mails

**Arquivos:** `apps/web/lib/emails-do-teste/conteudo.ts`, `html.ts`; `apps/web/public/emails/*.jpg`; `apps/web/scripts/fotos-dos-emails.mjs`; `apps/web/tests/emails-do-teste-conteudo.test.ts`.

**Produz:** `montarEmail(numero, { nome, temUnidade, slug, fimDoTeste, agora, base, sair }): { assunto, html, texto }`.

- [ ] Testes, para os sete: assunto do desenho; três passos; duas imagens que existem em `public/emails`, com texto alternativo, até 200 KB; com unidade, o botão do dia; sem unidade, "Criar minha unidade"; "Oi, Helena." e, com nome vazio ou com "@", "Oi!"; nome com `<` escapado; link de sair; o de amanhã (o 7 não tem); o 7 diz a data e "termina amanhã" pela conta de `diasDoTeste`; nenhum travessão; versão em texto puro com o link do botão. O destino de cada botão existe em `app/`.
- [ ] Imagens recortadas das telas da clínica de demonstração.
- [ ] Implementar com o visual do exemplo do dia 1; fotografar os 14 (com e sem unidade), no computador e no celular; conferir com os olhos; commit.

## Tarefa 5: o envio

**Arquivos:** `apps/web/lib/emails-do-teste/resend.ts`, `enviar.ts`; `apps/web/app/api/cron/emails-do-teste/route.ts`; `scripts/cron.mjs` (`PADRAO`); `actions/auth.ts`; `e2e/apoio/resend-falsa.ts`; `tests/emails-do-teste-envio.test.ts`; `e2e/api-sem-credencial.spec.ts`.

**Produz:** `enviarPeloResend(m): Promise<{ ok: true } | { ok: false; definitivo: boolean; erro: string }>`; `enviarEmailsDoTeste({ tenantId?, agora? }): Promise<{ enviados, falhas }>`.

- [ ] Testes: cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post`, `Idempotency-Key` igual na nova tentativa, `reply_to`; 422 é definitivo, 429 e 5xx não; queda de rede grava `falhou`; sem as variáveis, nenhuma reserva; a chave nunca aparece no erro; uma falha não para as outras redes; o cadastro responde igual com o Resend fora do ar.
- [ ] Implementar; passar; commit.

## Tarefa 6: sair da lista e o login que leva ao destino

**Arquivos:** `apps/web/lib/emails-do-teste/saida.ts`; `apps/web/app/emails/sair/page.tsx`; `apps/web/app/api/emails/sair/route.ts`; `lib/supabase/middleware.ts`; `lib/unidades/endereco.ts` (reserva `emails`); `(auth)/login`; `actions/auth.ts`; `tests/emails-do-teste-saida.test.ts`; `e2e/emails-do-teste.spec.ts`.

**Produz:** `tokenDeSaida(authId)`, `lerTokenDeSaida(token): string | null` (sem vencimento, assinado); rota pública `/ir?para=<caminho>`: com sessão segue, sem sessão vai a `/login?para=`.

- [ ] Testes: token mexido é recusado; GET não tira da lista; o botão e o POST do cabeçalho tiram, e repetir responde 200; `para` externo cai no destino padrão; a senha provisória e a cliente final continuam indo para onde iam.
- [ ] Implementar; passar; commit.

## Tarefa 7: a aba "Em teste"

**Arquivos:** `apps/sistema/lib/redes/em-teste.ts`, a página e `acompanhamento-da-rede.tsx`; `apps/sistema/tests/emails-do-teste.test.ts`; `e2e/sistema-em-teste.spec.ts` (caso novo).

- [ ] Testes: "E-mails: 3 de 7, o último hoje às 9h", "saiu da lista", "o envio falhou", "nenhum ainda"; rede do "Nova rede" não mostra a linha.
- [ ] Implementar; passar; commit.

## Tarefa 8: fechar

- [ ] `docs/regras/plataforma.md`, `infra.md` (job e variáveis), catálogo, `DEVLOG.md`, memória; a política de privacidade cita o Resend, se ainda não citar.
- [ ] Vitest, tipos, lint, builds e E2E das áreas; revisão por um agente novo, com os pontos de atenção.
- [ ] Mandar os sete e-mails ao Heitor. Com o sim dele: migration, merge, variáveis e um envio de prova para o endereço que ele disser.
