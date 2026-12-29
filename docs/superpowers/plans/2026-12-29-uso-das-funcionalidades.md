# Uso das funcionalidades: plano

> Execução direta nesta conversa (superpowers:executing-plans), com TDD.

**Goal:** a aba Redes → Uso do Sistema, com o que cada rede abre, usa e volta a usar.
**Spec:** `docs/superpowers/specs/2026-12-29-uso-das-funcionalidades-design.md`

**Architecture:** um catálogo no núcleo diz os endereços e as regras de uso de cada funcionalidade. O app da
rede grava as aberturas (`uso_do_sistema`). A função `plataforma_uso` recebe as regras e soma aberturas,
Auditoria, mensagens e conversas do Copilot por rede e funcionalidade. O Sistema classifica e desenha.

## Global Constraints

- Desenho inteiro vale; `/lumiere-design` e `docs/regras/design.md` nas telas.
- Nenhum nome de pessoa nem endereço aberto sai do banco ou entra nele.
- Migration `20270220100001_uso_do_sistema.sql`, na produção só no merge, com o ok do Heitor.
- Teste que já existe só muda pela regra nova (o menu ganha as abas de Redes; a lista de crons, o job).

## Ajuste ao desenho

O navegador acha a funcionalidade pelo catálogo e manda só a chave dela, não o endereço: menos dado
trafegado e o mesmo resultado. O servidor recusa chave fora do catálogo.

## Review Focus

- Mensagem de documento ou de ficha mandada pela pessoa não é uso do Inbox.
- A comanda que nasce com o agendamento não é uso do PDV; o termo que nasce com a venda não é uso de Documentos.
- O cadastro da própria Admin da rede não é uso da Equipe.
- Virada de semana e de dia em Brasília (domingo 23h50).
- Rede em teste tem o Copilot; adicional contratado também conta como "tem".

## Tasks

1. **Catálogo** (`packages/nucleo/src/lib/uso/catalogo.ts`; teste `apps/web/tests/uso-catalogo.test.ts`):
   `USO: FuncionalidadeDeUso[]`, `chaveDaTela(caminho, busca): string | null`, `regrasDeUso()`. Cobre o
   catálogo dos planos no ar e o menu; toda `tabela` das regras é auditada.
2. **Leitura** (`apps/sistema/lib/uso/resumo.ts`; teste `apps/sistema/tests/uso-resumo.test.ts`):
   `resumoDoUso(linhas, redes, hoje, contaDesde)`, com cada corte e a exceção dos 14 dias.
3. **Banco**: `uso_do_sistema`, `platform_redes_internas`, `plataforma_uso(p_desde, p_regras, p_somente_teste, p_grupo)`.
4. **Registro**: `lib/uso/registrar.ts`, `POST /api/uso`, `<RegistroDeUso>` nos dois layouts, a rede no layout do
   portal, o job `uso-retencao`, a política de privacidade. Prova: `e2e/uso-registro.spec.ts`.
5. **Tela**: `/redes/uso` e `/redes/uso/[chave]`, as abas no menu, "Rede interna" na página da rede.
   Prova: `e2e/sistema-uso.spec.ts`, com o cenário fechado.
6. **Fecho**: `docs/regras/plataforma.md`, `infra.md`, DEVLOG, memória, `AREAS`; builds, Vitest, tipos, lint,
   E2E afetados, revisão do conjunto, olhar a tela no computador e a 375 px.
