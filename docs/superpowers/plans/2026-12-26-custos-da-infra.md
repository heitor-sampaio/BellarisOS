# Aba Custos do Sistema: plano de implementação

**Goal:** uma aba no Sistema com o custo do mês por fornecedor, o histórico de 12 meses e o custo por rede pagante.

**Architecture:** contas puras em `apps/sistema/lib/custos/`; Supabase lido pelo Sistema (só leitura, cache de 1 h); Railway lida por um serviço separado (`scripts/custos-railway.mjs`), que entrega só o consumo ao Sistema.

**Spec:** `docs/superpowers/specs/2026-12-26-custos-da-infra-design.md`

## Global Constraints

- A chave da Railway só existe no serviço Custos Cron; nada em `apps/` ou `packages/` lê `RAILWAY_API_TOKEN`.
- Dado que falta é "—" com o motivo, nunca zero nem o valor de outro.
- Tabelas com RLS ligada, sem política de acesso, com as restritivas do suporte.
- Action com `getPlatformContext({ papel: 'ADMIN' })`; página com `{ verSistema: true }`; controles num `fieldset sistema-leitura`.
- TDD; nenhum teste contra Railway ou Supabase reais.

## Review Focus

- Resposta do Supabase com campo novo ou faltando: "—" e o motivo, a página abre.
- Ciclo que fecha no mês seguinte (dia 28 em diante): não aparece no mês errado.
- Railway repetindo a leitura, ou devolvendo consumo vazio: não apaga o valor bom.
- Serviço digitado com outra caixa ("railway"): vale como o fixo.
- Valor "1.234,56", "0", negativo e texto no lançamento.

## Tasks

- [x] **1. Contas da Railway:** `lib/custos/railway.ts`: `valorDoConsumo(medidas)`, `valorDoCiclo(ciclo)`, `conferirCiclos(corpo)`. Teste `tests/custos-railway.test.ts`.
- [x] **2. Contas e leitura do Supabase:** `lib/custos/supabase.ts` (`valorDaTarifa`, `estimativaDoCiclo`, `parteDaFatura`) e `lib/custos/ler-supabase.ts`. Teste `tests/custos-supabase.test.ts`, com a API falsa.
- [x] **3. Montagem dos meses:** `lib/custos/montar.ts`: `montarCustos(entrada)`. Teste `tests/custos-montar.test.ts`.
- [x] **4. Serviço da leitura:** `scripts/custos-railway.mjs` e a cópia no Dockerfile. Teste `tests/custos-servico-da-railway.test.ts`.
- [x] **5. Banco, rota e actions:** migration `20270214100001_custos_da_infra.sql`, `POST /api/cron/custos-railway`, `actions/custos.ts`, registros na auditoria.
- [x] **6. Tela:** `/custos`, componente e item do menu.
- [x] **7. E2E:** `e2e/sistema-custos.spec.ts` e a área em `e2e-afetados`.
- [ ] **8. Regras, DEVLOG, checagem completa, revisão e merge** (migration logo antes do push, com o Heitor; depois a fonte do Custos Cron e a conferência com as faturas).
