# Conferência 2, etapa 4: Comissões (15/12/2026)

As 96 regras de `docs/catalogo/comissoes.md` foram executadas uma a uma por 8 agentes, em 8 redes de teste ("[sim] Conferência 2 CO1" a "CO8"), na homologação local (o build dos três apps contra o banco local). Cada "não cumpre" foi refeito por outro agente.

Na primeira rodada, um agente parou no meio e deixou 14 regras sem teste. Uma segunda rodada, com três agentes, executou as 14.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 90 |
| Não cumpria, corrigida | 5 (CM-06, CV-02, CV-14, CT-04 e CF-20) |
| Texto do catálogo velho, corrigido | 1 (CV-09) |
| Não testada | 0 |

- **CT-04**: com a base "Sobre o preço", a taxa do Pix e da maquininha saía também da parte paga em pontos e voucher, que não pagou taxa. Um pacote de R$ 900 pago com R$ 700 no Pix a 2% e R$ 200 em pontos tirava R$ 18 da base, e a taxa foi R$ 14. O agente deu a regra como cumprida (testou com "Sobre o valor pago", em que a conta estava certa), e outro agente viu os R$ 18 fora da lista dele. Migration `20270131100001`. Prova: `apps/web/e2e/comissoes-taxa-do-pagamento.spec.ts`.
- **CV-14** (e a VD-03 de Vendas e financeiro): no PDV da rede com mais de uma unidade, o botão "Nova venda" levava a unidade em que a tela abriu sozinha, e a venda ia para ela sem perguntar. Agora pergunta "Em qual unidade é a venda?". Prova: `apps/web/e2e/pdv-nova-venda-pergunta-a-unidade.spec.ts`.
- **CM-06**: a recusa de mudar a comissão de uma Admin da rede não falava da comissão. Agora diz "Só quem é Admin da rede altera a comissão de uma Admin da rede.".
- **CF-20**: a janela de desativar não dizia o que acontece com a comissão que espera a quitação. Agora diz. Prova das duas: `apps/web/e2e/comissoes-recusa-da-admin-e-desativar.spec.ts`.
- **CV-02**: a recusa do "Quem vendeu" não dizia toda a regra de quem pode aparecer. Prova: `apps/web/tests/comissoes-frases-da-conferencia-2.test.ts`.
- **CV-09**: a recusa certa é "Esta configuração é só da Admin da rede." (R91, o Heitor, 04/12). O sistema já dizia isso; o catálogo e a regra guardavam a frase antiga.

## Regras que a tela não deixa montar

- **CM-02, CF-07 e CF-08** pedem um plano sem comissões, um pagamento em outro mês e outro fuso. Foram provadas em `apps/web/e2e/comissoes-periodo-fuso-e-plano.spec.ts`, escrito nesta etapa.
- **CE-03**: o aviso com o nome e o valor foi visto na tela. O aviso sem o valor não tem caminho, porque quem estorna tem o Financeiro em Gerenciar. `apps/web/tests/atritos-da-20-vendas.test.ts` prova a frase.

## Fora da lista, corrigido por ferir regra escrita

- **A taxa do passado** (MQ-14 de Vendas e financeiro: "trocar a taxa da maquininha não muda o passado"): a comissão lia a taxa cadastrada hoje. Um pacote pago no Pix a 2%, com a taxa mudada depois para 10%, dava R$ 45 na sessão seguinte em vez de R$ 49. Agora vale a taxa gravada no pagamento, como nos indicadores. Os lançamentos já gravados não foram recalculados. Mesma migration e mesma prova da CT-04.
- **A dica do pacote** prometia liberar a comissão aos poucos, e ela só sai com o pacote pago inteiro (CQ-03).
- O resto do que os agentes viram está em `docs/para-o-heitor.md`, seção 75.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| CM-01 | CO1 | Cumpre |
| CM-01a | CO1 | Cumpre |
| CM-02 | CO1 | Cumpre (provada por teste automático) |
| CM-03 | CO1 | Cumpre |
| CM-04 | CO1 | Cumpre |
| CM-05 | CO1 | Cumpre |
| CM-06 | CO1 | Não cumpria: corrigida |
| CM-07 | CO1 | Cumpre |
| CM-08 | CO1 | Cumpre |
| CM-09 | CO1 | Cumpre |
| CA-01 | CO1 | Cumpre |
| CA-02 | CO1 | Cumpre |
| CA-03 | CO1 | Cumpre |
| CA-04 | CO1 | Cumpre |
| CA-05 | CO1 | Cumpre |
| CA-06 | CO1 | Cumpre |
| CV-01 | CO2 | Cumpre |
| CV-02 | CO2 | Não cumpria: corrigida |
| CV-03 | CO2 | Cumpre |
| CV-04 | CO2 | Cumpre |
| CV-05 | CO2 | Cumpre |
| CV-06 | CO2 | Cumpre |
| CV-07 | CO2 | Cumpre |
| CV-08 | CO2 | Cumpre |
| CV-09 | CO2 | O sistema cumpre a R91; o texto do catálogo estava velho: corrigido |
| CV-10 | CO2 | Cumpre |
| CV-11 | CO2 | Cumpre |
| CV-12 | CO2 | Cumpre |
| CV-13 | CO2 | Cumpre |
| CV-14 | CO2 | Não cumpria: corrigida |
| CQ-01 | CO3 | Cumpre |
| CQ-02 | CO3 | Cumpre |
| CQ-03 | CO3 | Cumpre |
| CQ-04 | CO3 | Cumpre |
| CQ-05 | CO3 | Cumpre |
| CQ-06 | CO3 | Cumpre |
| CQ-07 | CO3 | Cumpre |
| CQ-08 | CO3 | Cumpre |
| CQ-09 | CO3 | Cumpre |
| CQ-10 | CO3 | Cumpre |
| CQ-11 | CO3 | Cumpre |
| CQ-12 | CO3 | Cumpre |
| CQ-13 | CO3 | Cumpre |
| CB-01 | CO3 | Cumpre |
| CB-02 | CO3 | Cumpre |
| CB-03 | CO3 | Cumpre |
| CB-04 | CO3 | Cumpre |
| CB-05 | CO3 | Cumpre |
| CB-06 | CO3 | Cumpre |
| CB-07 | CO3 | Cumpre |
| CB-08 | CO3 | Cumpre |
| CB-09 | CO3 | Cumpre |
| CB-10 | CO3 | Cumpre |
| CB-11 | CO3 | Cumpre |
| CB-12 | CO3 | Cumpre |
| CB-13 | CO3 | Cumpre |
| CT-06 | CO4 | Cumpre |
| CT-01 | CO6 | Cumpre |
| CT-02 | CO6 | Cumpre |
| CT-03 | CO6 | Cumpre |
| CT-04 | CO6 | Não cumpria: corrigida |
| CT-05 | CO6 | Cumpre |
| CN-01 | CO7 | Cumpre |
| CN-02 | CO7 | Cumpre |
| CN-03 | CO7 | Cumpre |
| CN-04 | CO7 | Cumpre |
| CE-01 | CO8 | Cumpre |
| CE-02 | CO8 | Cumpre |
| CE-03 | CO8 | Cumpre (o aviso sem o valor, provado por teste) |
| CE-04 | CO8 | Cumpre |
| CE-05 | CO8 | Cumpre |
| CF-01 | CO5 | Cumpre |
| CF-02 | CO5 | Cumpre |
| CF-03 | CO5 | Cumpre |
| CF-04 | CO5 | Cumpre |
| CF-05 | CO5 | Cumpre |
| CF-06 | CO5 | Cumpre |
| CF-07 | CO5 | Cumpre (provada por teste automático) |
| CF-08 | CO5 | Cumpre (provada por teste automático) |
| CF-09 | CO5 | Cumpre |
| CF-10 | CO5 | Cumpre |
| CF-11 | CO5 | Cumpre |
| CF-12 | CO5 | Cumpre |
| CF-13 | CO5 | Cumpre |
| CF-14 | CO5 | Cumpre |
| CF-15 | CO5 | Cumpre |
| CF-16 | CO5 | Cumpre |
| CF-17 | CO5 | Cumpre |
| CF-18 | CO5 | Cumpre |
| CF-19 | CO5 | Cumpre |
| CF-20 | CO5 | Não cumpria: corrigida |
| QV-01 | CO5 | Cumpre |
| QV-02 | CO5 | Cumpre |
| MC-01 | CO5 | Cumpre |
| MC-02 | CO5 | Cumpre |
| MC-03 | CO5 | Cumpre |
