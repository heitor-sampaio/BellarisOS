# Conferência 2, etapa 6: Documentos (16/12/2026)

As 94 regras de `docs/catalogo/documentos.md` foram executadas uma a uma por 4 agentes, em 4 redes de teste ("[sim] Conferência 2 DO1" a "DO4"), na homologação local. Cada "não cumpre" foi refeito por outro agente.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 89 (10 delas com uma parte provada por teste automático) |
| Não cumpria, corrigida | 3 (DQ-07, DT-01 e DE-07) |
| Texto do catálogo errado, corrigido | 2 (DA-02 e DA-04) |

- **DQ-07**: quem atende, sem módulo nenhum, abria o agendamento dela pela Minha agenda e não via documento nenhum. Agora vê o título e a situação, só para ler.
- **DT-01**: depois de gerar outro link, a tela Documentos ainda dizia "aberto em", com a data do link revogado, ao lado da validade do novo. Agora só conta a abertura do link que vale. Migration `20270201100001`.
- **DE-07**: digitar outro endereço ou fechar a aba depois de editar o plano não atualizava os documentos: num plano já aceito, o procedimento novo ficava sem o termo. Agora é como sair do editor.
- **DA-02 e DA-04**: o "Assinar todos" do app junta documentos de atendimentos diferentes, e o catálogo dizia que não. A regra aprovada pelo Heitor é a do sistema (CA4, 13/11: "Assinar todos os documentos abertos de uma vez"). O "de um mesmo momento" vale para o link e o aparelho; no app, era texto do Claude.

Também corrigido: no pagamento do plano, o aviso das variáveis vazias de um termo dizia "Confira se o texto do contrato…" (DV-08).

Provas: `apps/web/e2e/documentos-conferencia-2.spec.ts` e `apps/web/tests/documentos-conferencia-2.test.ts`.

## O que a tela não deixa montar

Nestas dez, a parte que se alcança pela tela cumpriu, menos na DE-12, DQ-08 e DQ-09, que só têm a prova automática.

- **DM-13**, a imagem do documento assinado: `apps/web/e2e/documentos-editor-rico.spec.ts` (a imagem vai pelo hash).
- **DV-04**, sem profissional: `apps/web/tests/documentos-arvore.test.ts` (variável obrigatória sem valor).
- **DE-10 e DE-11**, reabrir, desfazer a falta, trocar o procedimento e desligar a sessão do pacote: não tinham prova; agora em `apps/web/e2e/documentos-conferencia-2.spec.ts`.
- **DE-12**, o plano sem Documentos: `apps/web/e2e/planos-recursos.spec.ts`.
- **DL-06**, a janela de 24 horas da Meta: `apps/web/e2e/documentos-link-conversa.spec.ts`.
- **DC-02**, o plano sem o portal: `apps/web/e2e/documentos-pedir-no-portal-sem-plano.spec.ts`.
- **DQ-05 e DQ-09**, o Copilot: `apps/web/e2e/copilot-novidades.spec.ts`. A conversa com o Copilot de verdade fica para a etapa dele.
- **DQ-08**, a sessão de suporte: não tinha prova; agora em `apps/web/tests/documentos-conferencia-2.test.ts`, que confere a trava em cada action.

O que os agentes viram fora da lista está em `docs/para-o-heitor.md`, seção 77.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| DM-01 | DO1 | Cumpre |
| DM-02 | DO1 | Cumpre |
| DM-03 | DO1 | Cumpre |
| DM-04 | DO1 | Cumpre |
| DM-05 | DO1 | Cumpre |
| DM-06 | DO1 | Cumpre |
| DM-07 | DO1 | Cumpre |
| DM-08 | DO1 | Cumpre |
| DM-09 | DO1 | Cumpre |
| DM-10 | DO1 | Cumpre |
| DM-11 | DO1 | Cumpre |
| DM-12 | DO1 | Cumpre |
| DM-13 | DO1 | Cumpre (parte provada por teste automático) |
| DM-14 | DO1 | Cumpre |
| DM-15 | DO1 | Cumpre |
| DM-16 | DO1 | Cumpre |
| DV-01 | DO1 | Cumpre |
| DV-02 | DO1 | Cumpre |
| DV-03 | DO1 | Cumpre |
| DV-04 | DO1 | Cumpre (parte provada por teste automático) |
| DV-05 | DO1 | Cumpre |
| DV-06 | DO1 | Cumpre |
| DV-07 | DO1 | Cumpre |
| DV-08 | DO1 | Cumpre |
| DV-09 | DO1 | Cumpre |
| DE-01 | DO2 | Cumpre |
| DE-02 | DO2 | Cumpre |
| DE-03 | DO2 | Cumpre |
| DE-04 | DO2 | Cumpre |
| DE-05 | DO2 | Cumpre |
| DE-06 | DO2 | Cumpre |
| DE-07 | DO2 | Cumpre pela tela; fechar a página não emitia: corrigida |
| DE-08 | DO2 | Cumpre |
| DE-09 | DO2 | Cumpre |
| DE-10 | DO2 | Cumpre (parte provada por teste automático) |
| DE-11 | DO2 | Cumpre (parte provada por teste automático) |
| DE-12 | DO2 | Cumpre (parte provada por teste automático) |
| DE-13 | DO2 | Cumpre |
| DE-14 | DO2 | Cumpre |
| DE-15 | DO2 | Cumpre |
| DE-16 | DO2 | Cumpre |
| DD-01 | DO2 | Cumpre |
| DD-02 | DO2 | Cumpre |
| DD-03 | DO2 | Cumpre |
| DD-04 | DO2 | Cumpre |
| DD-05 | DO2 | Cumpre |
| DD-06 | DO2 | Cumpre |
| DD-07 | DO2 | Cumpre |
| DD-08 | DO2 | Cumpre |
| DG-01 | DO3 | Cumpre |
| DG-02 | DO3 | Cumpre |
| DG-03 | DO3 | Cumpre |
| DG-04 | DO3 | Cumpre |
| DG-05 | DO3 | Cumpre |
| DG-06 | DO3 | Cumpre |
| DA-01 | DO3 | Cumpre |
| DA-02 | DO3 | Texto do catálogo errado: corrigido |
| DA-03 | DO3 | Cumpre |
| DA-04 | DO3 | Texto do catálogo errado: corrigido |
| DA-05 | DO3 | Cumpre |
| DA-06 | DO3 | Cumpre |
| DA-07 | DO3 | Cumpre |
| DA-08 | DO3 | Cumpre |
| DA-09 | DO3 | Cumpre |
| DA-10 | DO3 | Cumpre |
| DA-11 | DO3 | Cumpre |
| DA-12 | DO3 | Cumpre |
| DA-13 | DO3 | Cumpre |
| DL-01 | DO3 | Cumpre |
| DL-02 | DO3 | Cumpre |
| DL-03 | DO3 | Cumpre |
| DL-04 | DO3 | Cumpre |
| DL-05 | DO3 | Cumpre |
| DL-06 | DO3 | Cumpre (parte provada por teste automático) |
| DF-01 | DO4 | Cumpre |
| DF-02 | DO4 | Cumpre |
| DC-01 | DO4 | Cumpre |
| DC-02 | DO4 | Cumpre (parte provada por teste automático) |
| DC-03 | DO4 | Cumpre |
| DC-04 | DO4 | Cumpre |
| DC-05 | DO4 | Cumpre |
| DT-01 | DO4 | Não cumpria: corrigida |
| DT-02 | DO4 | Cumpre |
| DT-03 | DO4 | Cumpre |
| DT-04 | DO4 | Cumpre |
| DQ-01 | DO4 | Cumpre |
| DQ-02 | DO4 | Cumpre |
| DQ-03 | DO4 | Cumpre |
| DQ-04 | DO4 | Cumpre |
| DQ-05 | DO4 | Cumpre (parte provada por teste automático) |
| DQ-06 | DO4 | Cumpre |
| DQ-07 | DO4 | Não cumpria: corrigida |
| DQ-08 | DO4 | Cumpre (parte provada por teste automático) |
| DQ-09 | DO4 | Cumpre (parte provada por teste automático) |
