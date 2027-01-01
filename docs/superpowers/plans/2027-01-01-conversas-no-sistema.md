# Conversas no Sistema: plano

> **Execução:** superpowers:executing-plans, nesta conversa (o Heitor, 01/01/2027:
> "aprovado, pode escrever o plano e começar a construir"). Passos com `- [ ]`.

**Objetivo:** o chat de WhatsApp Web no Sistema, ligado às redes.
**Desenho:** `docs/superpowers/specs/2027-01-01-conversas-no-sistema-design.md` (manda no plano).
**Arquitetura:** o cliente da uazapi vai para o núcleo; o Sistema tem tabelas, webhook, ações e
tela próprias; toda gravação de mensagem passa por uma função do banco.

## Restrições

- TDD: o teste falha antes, pelo motivo certo. Teste antigo só muda com regra nova (o menu, seis
  para sete entradas).
- Nunca a uazapi real: a falsa, na porta 3197. Migration na produção, variável na Railway e
  merge só com o ok do Heitor.
- Na tela, "WhatsApp", nunca "uazapi". Página com `getPlatformContext({ verSistema: true })`,
  ação com `{ papel: 'ADMIN' }`.

## Onde olhar na revisão

- O eco do envio chega antes de o envio terminar: uma mensagem só, com quem respondeu.
- A resposta do celular vem com `status` no corpo: é mensagem, e não só recibo.
- Contato que aparece primeiro como `@lid` e depois com telefone: uma conversa só.
- Telefone com e sem o 9, e cadastro com e sem o 55.
- Arquivo acima de 10 MB (o proxy do Next corta).

## Tarefas

### 1. O cliente do WhatsApp Web no núcleo
Mover para `packages/nucleo/src/lib`: `channels/{types,identity}`, `whatsapp/{types,modo-oficial,
uazapi,uazapi-admin}`, `integracoes/{cofre,sem-segredo}`, `whatsapp/arquivo` (o
`classificarArquivo`) e `components/shared/anexos`. Shims no app da rede.
Novo: `UazapiProvider.parseEnviada(payload): InboundMsg | null` (a `fromMe` ao vivo).
- [ ] Teste de `parseEnviada` falha; implementar; Vitest do web e typecheck passam; commit.

### 2. O banco
`supabase/migrations/20270224100001_conversas_do_sistema.sql`: as quatro tabelas, o bucket e
- `chat_gravar(p_contato jsonb, p_mensagens jsonb) → (conversa_id uuid, novas int)`
- `chat_enviada(p_id uuid, p_externo text)`, `chat_situacao(p_externo text, p_situacao text)`
- `chat_abrir(p_tenant uuid, p_contato jsonb) → uuid`
- `chat_lista(p_busca text, p_limite int, p_aberta uuid)`, `chat_rede(p_tenant uuid)`
- [ ] `e2e/rls-conversas-do-sistema.spec.ts`: as regras das funções e a sessão sem acesso.

### 3. Entrada, envio e número
`apps/sistema/lib/conversas/{contato,numero,gravar,enviar,historico,texto}.ts`,
`app/api/webhooks/uazapi/route.ts`, `app/api/conversas/nao-lidas/route.ts`,
`actions/conversas.ts` e `actions/conversas-numero.ts`; proxy, limites de tamanho e microfone.
- [ ] Vitest das partes puras (`tests/conversas.test.ts`), visto falhando.

### 4. As telas
`/conversas`, o bloco em Configurações, "Conversar" em Em teste e na rede, o menu com contador.
- [ ] `e2e/sistema-conversas.spec.ts` e `e2e/sistema-conversas-numero.spec.ts`; fotos em 1366 e 390.

### 5. Fechamento
Regras (`plataforma.md`, `whatsapp-push.md`, `infra.md`), DEVLOG, memória, revisão do branch
inteiro, Vitest completo, lint, typecheck, builds e E2E das áreas.
