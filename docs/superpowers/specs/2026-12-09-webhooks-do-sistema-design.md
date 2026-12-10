# Webhooks do sistema: avisar quem assinou

Data: 2026-12-09. Para o sistema da plataforma (`apps/sistema`, admin.bellarisos.com).

## Por que

A Escala SaaS vai cuidar do marketing do BellarisOS e pediu os dados de cada
cadastro por webhook: um POST com JSON para uma URL deles, no formato

```json
{"name": "Ana Souza", "email": "ana@empresa.com", "phone": "11999998888", "custom_fields": {"Plano escolhido": "Pro"}}
```

O Heitor definiu o que conta como cadastro: "O que eles querem é quem realmente
contratou, durante ou ao final do periodo de testes". E pediu uma ferramenta no
sistema "onde eu possa configurar esse e outros webhooks, conforme
necessidade". Abordagem escolhida em 09/12: "pode seguir com a fila".

## Objetivos

- Quando uma rede assina, cada webhook ligado recebe um POST com os dados dela.
- Uma aba "Webhooks" no sistema para cadastrar, editar, desligar e apagar
  webhooks, e ver o que foi enviado, o que falhou e reenviar.
- O envio não se perde: se o destino estiver fora do ar, o sistema tenta de
  novo sozinho.

## Fora do escopo

- Receber webhooks de terceiros (o do Asaas já existe e não muda).
- Outros eventos além de "a rede assinou". A tabela guarda o evento, e um
  evento novo é código novo, com regra do Heitor.
- Formato de carga configurável e assinatura (HMAC) do envio: a Escala não
  pede nenhum dos dois.
- Mandar as redes que já pagaram antes do webhook existir.

## O evento: "a rede assinou"

É a **primeira fatura da assinatura paga** (situação `CONFIRMED`, `RECEIVED`
ou `RECEIVED_IN_CASH` em `subscription_invoices`, fora as removidas), uma vez
por rede, para sempre. Vale para quem assina durante o teste e para quem
assina no fim dele.

Não dispara:
- a segunda fatura em diante, nem a rede que cancelou e voltou a assinar;
- a cortesia (não tem fatura);
- a rede de simulação (`[sim]` no começo do nome, a mesma regra de
  `lib/redes/simulacao.ts`): não é cliente de verdade;
- o webhook criado depois do pagamento, nem o que estava desligado na hora.

Decisão do Claude: o evento nasce num **gatilho do banco** em
`subscription_invoices` (no insert e no update da situação: a fatura pode
nascer já paga), na mesma transação que grava a fatura paga. Quem grava a
situação é só `assinatura_aplicar_cobranca`, chamada pelo webhook do Asaas,
pelo reprocessamento do cron e pela reconciliação; o gatilho vale para os três
e não há como pagar sem gerar o envio.

Também decisões do Claude, pela fala do Heitor ("quem realmente contratou"):
- a rede que paga e depois cancela conta: ela contratou;
- o estorno ou a contestação depois do pagamento não manda nada à Escala, nem
  cancela o envio que ainda estiver na fila. Avisar o marketing de estorno é
  outro evento, fora deste escopo.

## Os dados enviados

| Campo | De onde vem |
|---|---|
| `name` | o responsável da rede: o primeiro membro com o cargo de sistema Admin da rede (a mesma regra da aba Em teste, `plataforma_redes_em_teste`: `r.key = 'NETWORK_ADMIN' and r.is_system`, `order by u.created_at, u.id`). Sem ele, o nome da rede |
| `email` | o e-mail desse membro |
| `phone` | `users.phone` desse membro; sem ele, `tenants.phone`. Só dígitos, sem o 55 do país (o exemplo da Escala é `11999998888`). Sem nenhum, vai `""` |
| `custom_fields."Plano escolhido"` | o nome do plano (`platform_plans.nome`) escolhido: `coalesce(agendado->>'plan_id', plan_id)` de `tenant_subscriptions`. Quem assina no teste tem o plano no `agendado` até o cron o aplicar, e o gatilho roda antes disso |

A carga é montada no gatilho e guardada na fila: o reenvio manda o mesmo que
a primeira tentativa, mesmo que a rede mude de plano ou de responsável depois.

## O banco

Duas tabelas novas, com RLS ligada e nenhuma política (só o servidor lê e
grava, como as outras `platform_*`), e as restritivas do suporte.

`platform_webhooks`:
- `nome` (2 a 60 caracteres), `evento` (`'rede.assinou'`), `url` cifrada,
  `ativo`, `created_at`, `updated_at`.
- A URL leva o token no caminho (o da Escala termina em `932.c5d5…`): é
  credencial. Grava cifrada pelo cofre que já existe (`cifrarSegredos`) e
  a tela só mostra o host e o fim mascarado. Editar sem mexer na URL mantém a
  gravada.
- Só `https://`.

`platform_webhook_envios` (a fila):
- `webhook_id`, `tenant_id`, `evento`, `carga` (jsonb), `situacao`
  (`pendente`, `enviado`, `falhou`), `tentativas`, `proxima_em`,
  `enviando_em` (a reivindicação), `ultimo_status` (o código HTTP),
  `ultimo_erro`, `enviado_em`, `created_at`.
- Único por (`webhook_id`, `tenant_id`, `evento`): a rede gera um envio só por
  webhook, e o gatilho usa `on conflict do nothing`.
- Apagar o webhook não apaga o histórico de envios dele (`on delete set null`
  ou só desligar: o construtor escolhe, desde que a lista de envios continue
  dizendo para onde foi).

## O envio

- Quem envia: `apps/sistema/lib/webhooks/enviar.ts`. Reivindica as linhas
  `pendente` com `proxima_em <= now()` (a gravação da reivindicação é a
  condição do update, como na fila do Asaas; reivindicação com mais de 5
  minutos vale como abandonada), faz o POST com
  `Content-Type: application/json`, espera até 10 segundos.
- Resposta 2xx: `enviado`. Qualquer outra coisa (erro, tempo esgotado):
  `tentativas + 1` e a próxima tentativa em 5 min, 30 min, 2 h, 6 h e 24 h.
  Depois da sexta tentativa, `falhou`, e fica na aba para reenviar.
- Quando roda: logo depois de o webhook do Asaas processar um evento (no
  `after()` da rota, para a Escala receber em segundos) e num job novo de hora
  em hora, `/api/cron/webhooks` no sistema, com o `CRON_SECRET`. O job entra
  nas duas listas de `scripts/cron.mjs` (a de hora em hora e a dos jobs do
  sistema).
- O envio sai do servidor do sistema: o CSP do navegador não entra.

## A aba Webhooks

Nova entrada no menu do sistema, `/webhooks`.

- Lista dos webhooks: nome, evento ("Quando uma rede assina"), endereço
  mascarado, ligado ou desligado, o último envio.
- "Novo webhook" e editar: nome, endereço, ligado. Apagar pede confirmação.
- "Enviar teste": manda ao endereço uma carga de exemplo com `name` "Teste do
  BellarisOS" e mostra o código que voltou. Fica fora da fila e do histórico
  (o registro da plataforma guarda que foi feito).
- Envios recentes (os 50 últimos): rede, webhook, quando, situação,
  tentativas, último código HTTP ou erro; "Reenviar" no que falhou, que volta
  a fila com as tentativas zeradas.
- Permissão como o resto do sistema: o ADMIN edita, o GERENTE só vê.
- Tudo o que muda (criar, editar, ligar, desligar, apagar, reenviar, enviar
  teste) entra no registro da plataforma (`registrarNaPlataforma`), sem a URL.

## Restrições do projeto que valem aqui

- TDD, com a falha no commit; E2E contra o build.
- Componente visual só depois do `/lumiere-design` e do `docs/regras/design.md`.
- Função `security definer` fechada a anon e authenticated; migration termina
  com `notify pgrst, 'reload schema'`.
- Regra nova em `docs/regras/plataforma.md`, entrada no DEVLOG, migration na
  produção só com o sim do Heitor.

## Provas que o plano precisa ter

- A primeira fatura paga gera o envio para cada webhook ligado, com a carga
  exata; a segunda não; a de rede `[sim]` não; o webhook desligado não.
- O receptor fora do ar: o envio fica pendente, tenta de novo, vira `falhou`
  na sexta, e "Reenviar" o devolve à fila.
- A URL não aparece no HTML da aba nem no registro da plataforma.
- O GERENTE vê a aba sem editar; as actions recusam o GERENTE.
- Duas passagens ao mesmo tempo não enviam duas vezes.

## O cofre no sistema

O cofre mora em `apps/web/lib/integracoes/cofre.ts` e lê `CREDENCIAIS_CHAVE`.
Passa ao núcleo (`packages/nucleo`), com o shim no caminho antigo, porque agora
dois apps o usam. A URL do webhook é uma coluna, não uma config de
integração: usa o `cifrar`/`decifrar` do cofre direto, sem passar pela lista
de chaves secretas do `cifrarSegredos`. O serviço do sistema no Railway precisa da mesma
`CREDENCIAIS_CHAVE` do web: conferir pelo nome antes do deploy e, se faltar,
pedir ao Heitor.

## O que fica para o construtor

O desenho da aba dentro do padrão do sistema e a forma de apagar o webhook
sem perder o histórico.
