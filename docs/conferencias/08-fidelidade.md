# Conferência 2, etapa 7: Fidelidade (16/12/2026)

As 58 regras de `docs/catalogo/fidelidade.md` foram executadas uma a uma por 3 agentes, em 3 redes de teste ("[sim] Conferência 2 FI1" a "FI3"), na homologação local. O "não cumpre" foi refeito por outro agente.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 56 (8 delas com uma parte provada por teste automático) |
| Não cumpria, corrigida | 2 (SA-06 e PG-02) |

- **SA-06**: avisada de um lote de pontos, a cliente não recebia o aviso de um lote novo que vencesse antes da data já avisada. Agora a conta guarda quais lotes já foram avisados. O "vencem até" também dizia o fim da janela do aviso (04/07), e não o dia em que os pontos vencem (16/06). Migration `20270202100001`.
- **PG-02**: com a fidelidade fora do plano da assinatura e o programa ainda ligado, os pontos seguiam aparecendo no app da cliente, na Nova venda e no Financeiro da ficha, e o aviso de vencimento saía. O ponto já não nascia. Os agentes não tinham como montar o caso; apareceu quando fui buscar a prova dele. Na produção, nenhuma rede está assim.

Também corrigido, no estorno do que foi pago com pontos ou voucher:

- O pré-pago, o pacote ou o plano pago em parte com a fidelidade reabria só a parte em dinheiro. Os pontos voltavam à cliente, e a venda de R$ 80,00 ficava com R$ 75,00 a receber. Agora reabre os R$ 80,00 (EX-08). Na produção, nenhuma venda foi estornada assim.
- Pago todo com a fidelidade, a janela dizia "O dinheiro volta à cliente". Agora diz só o que volta a receber, e o botão é "Desfazer o pagamento" também na ficha (EX-11).
- A comanda dizia o estorno só com o dinheiro; agora diz também a parte da fidelidade (EX-10).
- Dois textos: o "sem prêmio" da indicação não falava do prêmio desligado na hora do pagamento, e o cancelamento do voucher dado de prêmio falava em devolver pontos que ninguém gastou.

Provas: `apps/web/e2e/fidelidade-conferencia-2.spec.ts` e `apps/web/tests/fidelidade-conferencia-2.test.ts`.

## O que a tela não deixa montar

Nestas oito, a parte que se alcança pela tela cumpriu.

- **GA-03**, a fidelidade fora do plano da assinatura: `apps/web/tests/fidelidade-pontos-do-procedimento-com-o-programa-desligado.test.ts`.
- **SA-04**, os pontos que vencem em 30 dias, e **SA-05**, a ordem de gasto e a baixa do vencido: `apps/web/e2e/fidelidade-validade.spec.ts`.
- **SA-07**, o dia no fuso da rede: `apps/web/tests/fuso-da-unidade.test.ts`.
- **PD-03**, a venda paga toda em pontos não vai à Meta: `apps/web/e2e/fidelidade-desconto-no-pagamento.spec.ts`.
- **RV-05**, o voucher vencido: `apps/web/e2e/fidelidade-vouchers.spec.ts`.
- **BO-01**, quem nasceu em 29/02: `apps/web/e2e/fidelidade-opcionais.spec.ts`.
- **BO-02**, a mesma pessoa em duas redes: `apps/web/e2e/portal-cliente-varias-redes.spec.ts`.

O que os agentes viram fora da lista está em `docs/para-o-heitor.md`, seção 78.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| PG-01 | FI1 | Cumpre |
| PG-02 | FI1 | Programa desligado cumpre; fora do plano da assinatura não cumpria: corrigida |
| PG-03 | FI1 | Cumpre |
| PG-04 | FI1 | Cumpre |
| PG-05 | FI1 | Cumpre |
| PG-06 | FI1 | Cumpre |
| PG-07 | FI1 | Cumpre |
| PG-08 | FI1 | Cumpre |
| GA-01 | FI1 | Cumpre |
| GA-02 | FI1 | Cumpre |
| GA-03 | FI1 | Cumpre (parte provada por teste automático) |
| GA-04 | FI1 | Cumpre |
| GA-05 | FI1 | Cumpre |
| GA-06 | FI1 | Cumpre |
| GA-07 | FI1 | Cumpre |
| GA-08 | FI1 | Cumpre |
| GA-09 | FI1 | Cumpre |
| GA-10 | FI1 | Cumpre |
| ES-01 | FI1 | Cumpre |
| ES-02 | FI1 | Cumpre |
| ES-03 | FI1 | Cumpre |
| ES-04 | FI1 | Cumpre |
| ES-05 | FI1 | Cumpre |
| PD-01 | FI2 | Cumpre |
| PD-02 | FI2 | Cumpre |
| PD-03 | FI2 | Cumpre (parte provada por teste automático) |
| PD-04 | FI2 | Cumpre |
| PD-05 | FI2 | Cumpre |
| PD-06 | FI2 | Cumpre |
| PD-07 | FI2 | Cumpre |
| PD-08 | FI2 | Cumpre |
| PD-09 | FI2 | Cumpre |
| PD-10 | FI2 | Cumpre |
| RV-01 | FI2 | Cumpre |
| RV-02 | FI2 | Cumpre |
| RV-03 | FI2 | Cumpre |
| RV-04 | FI2 | Cumpre |
| RV-05 | FI2 | Cumpre (parte provada por teste automático) |
| RV-06 | FI2 | Cumpre |
| SA-01 | FI2 | Cumpre |
| SA-02 | FI2 | Cumpre |
| SA-03 | FI2 | Cumpre |
| SA-04 | FI2 | Cumpre (parte provada por teste automático) |
| SA-05 | FI2 | Cumpre (parte provada por teste automático) |
| SA-06 | FI2 | Não cumpria: corrigida |
| SA-07 | FI2 | Cumpre (parte provada por teste automático) |
| BO-01 | FI3 | Cumpre (parte provada por teste automático) |
| BO-02 | FI3 | Cumpre (parte provada por teste automático) |
| BO-03 | FI3 | Cumpre |
| BO-04 | FI3 | Cumpre |
| BO-05 | FI3 | Cumpre |
| BO-06 | FI3 | Cumpre |
| BO-07 | FI3 | Cumpre |
| BO-08 | FI3 | Cumpre |
| AP-01 | FI3 | Cumpre |
| AP-02 | FI3 | Cumpre |
| AP-03 | FI3 | Cumpre |
| AP-04 | FI3 | Cumpre |
