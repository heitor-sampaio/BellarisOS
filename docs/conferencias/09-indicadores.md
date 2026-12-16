# Conferência 2, etapa 8: Indicadores (16/12/2026)

As 135 regras de `docs/catalogo/indicadores.md` foram executadas uma a uma por 6 agentes, em 6 redes de teste ("[sim] Conferência 2 IN1" a "IN6"), na homologação local. Cada "não cumpre" foi refeito por outro agente.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 119 |
| Não cumpria, corrigida | 6 (FU-02, PI-05, DI-03, DI-04, CC-01, FV-01) |
| Texto da regra errado, acertado | 1 (VP-05) |
| Não montável pela tela | 6 |
| Anúncios, que estão fora do ar | 3 |

Os agentes marcaram 14 como "não cumpre". Sete não se confirmaram: FU-08, DI-07 e LU-02 não se repetiram; em DB-01, RE-01, VP-02 e CC-04 a regra não pedia o que o agente esperava.

- **FV-01**: quem atende sem ter o Financeiro vê no dashboard da rede só o dinheiro dela, mas a resposta do servidor levava também o faturamento de cada unidade, de todos. A tela não mostrava; dava para ler nas ferramentas do navegador. Agora esse número não sai do servidor.
- **FU-02**: na ficha aberta pelo portal da rede, a validade do pacote e do pré-pago saía no relógio de Brasília, e não no da unidade da venda. O dia podia virar o anterior ou o seguinte.
- **CC-01**: a última visita de antes do sistema é um dia, sem hora. Na unidade fora do horário de Brasília, aparecia o dia anterior.
- **PI-05**: o cartão "A receber" do Financeiro comparava o saldo de hoje com um período. O saldo não se compara: a comparação saiu. O "A pagar" compara o período inteiro com o anterior inteiro e diz qual, também no Financeiro da rede, que não comparava.
- **DI-03**: 47 cartões e vários quadros dos Relatórios e do dashboard da rede não tinham a dica de como o número é contado. Agora todos têm.
- **DI-04**: nenhuma dica dizia que a perda e o ajuste de estoque ficam fora do lucro.

Também corrigido:

- O "Clientes no período" dizia "até agora" num período já fechado, como o mês anterior (CC-04).
- No Financeiro da rede, o personalizado invertido (de 20/11 até 10/11) valia na ordem certa, e os dois campos seguiam ao contrário (PI-03).

Três textos do catálogo mudaram sem mudar a tela: a VP-05 ainda descrevia o "só os meus", que saiu em 23/11 (quem tem o módulo em Ver vê tudo); a VP-02 e a DB-01 passaram a dizer em qual dashboard a vista pessoal da agenda vale.

Provas novas: `apps/web/e2e/indicadores-dashboard-da-rede-resposta-crua.spec.ts` e, em `apps/web/tests/`, `visita-de-antes-no-fuso-da-unidade`, `validade-no-fuso-da-unidade-da-venda`, `financeiro-saldo-nao-compara`, `clientes-no-periodo-fechado`, `financeiro-da-rede-datas-em-ordem` e `todo-numero-tem-a-dica`.

## O que a tela não deixa montar

Nestas seis, o caso depende da virada do dia, do cron ou de uma falha do banco. A parte que se alcança pela tela cumpriu.

- **FU-03**, o número da rede com unidades em fusos diferentes: `apps/web/tests/serie-lida-no-fuso-em-que-foi-montada.test.ts` e `apps/web/tests/financeiro-da-rede-unidade-filtrada-no-relogio-dela.test.ts`.
- **FU-05**, o que é da rede no fuso da rede: `apps/web/e2e/fuso-da-unidade-sobras.spec.ts` (campanha e automações) e `apps/web/tests/lgpd-pacote-diz-o-relogio.test.ts`.
- **FU-06**, o dia sem hora no "hoje" do lugar: `apps/web/e2e/fuso-da-unidade.spec.ts` ("cliente desde") e `apps/web/tests/visita-de-antes-no-fuso-da-unidade.test.ts`.
- **FU-07**, o vencimento no dia da unidade: `apps/web/tests/fuso-sobras-f64.test.ts`. A assinatura e o mês do Copilot em Brasília eu li no código; não achei teste que os prove.
- **DI-05**, a consulta que falha vira erro: `apps/web/tests/db-helpers.test.ts`, pela função que toda leitura usa.
- **RA-03**, feito num mês e pago em outro: `apps/web/e2e/indicadores-receita-paga-por-procedimento.spec.ts`.

**AN-01, AN-02 e AN-03** ficam sem teste: os anúncios estão "em breve", e nenhuma tela os mostra. Conferir quando voltarem.

O que os agentes viram fora da lista está em `docs/para-o-heitor.md`, seção 80.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| FU-01 | IN1 | Cumpre |
| FU-02 | IN1 | Não cumpria: corrigida |
| FU-03 | IN1 | Não montável pela tela; provada por teste automático |
| FU-04 | IN1 | Cumpre |
| FU-05 | IN1 | Não montável pela tela; provada por teste automático |
| FU-06 | IN1 | Não montável pela tela; provada por teste automático |
| FU-07 | IN1 | Não montável pela tela; parte por teste, parte lida no código |
| FU-08 | IN1 | Cumpre |
| FU-09 | IN1 | Cumpre |
| PI-01 | IN1 | Cumpre |
| PI-02 | IN1 | Cumpre |
| PI-03 | IN1 | Cumpre nos valores; os campos do Financeiro da rede foram corrigidos |
| PI-04 | IN1 | Cumpre |
| PI-05 | IN1 | Não cumpria: corrigida |
| PI-06 | IN1 | Cumpre |
| DI-01 | IN1 | Cumpre |
| DI-02 | IN1 | Cumpre |
| DI-03 | IN1 | Não cumpria: corrigida |
| DI-04 | IN1 | Não cumpria: corrigida |
| DI-05 | IN1 | Não montável pela tela; provada por teste automático |
| DI-06 | IN1 | Cumpre |
| DI-07 | IN1 | Cumpre |
| DB-01 | IN2 | Cumpre; texto da regra acertado |
| DB-02 | IN2 | Cumpre |
| DB-03 | IN2 | Cumpre |
| DB-04 | IN2 | Cumpre |
| DB-05 | IN2 | Cumpre |
| DB-06 | IN2 | Cumpre |
| DB-07 | IN2 | Cumpre |
| UU-01 | IN2 | Cumpre |
| AN-01 | IN2 | Não testada: os anúncios estão fora do ar |
| AN-02 | IN2 | Não testada: os anúncios estão fora do ar |
| AN-03 | IN2 | Não testada: os anúncios estão fora do ar |
| TF-01 | IN2 | Cumpre |
| TF-02 | IN2 | Cumpre |
| TF-03 | IN2 | Cumpre |
| TF-04 | IN2 | Cumpre |
| TF-05 | IN2 | Cumpre |
| RE-01 | IN3 | Cumpre |
| RE-02 | IN3 | Cumpre |
| RE-03 | IN3 | Cumpre |
| RE-04 | IN3 | Cumpre |
| RE-05 | IN3 | Cumpre |
| RE-06 | IN3 | Cumpre |
| RE-07 | IN3 | Cumpre |
| RE-08 | IN3 | Cumpre |
| RE-09 | IN3 | Cumpre |
| RE-10 | IN3 | Cumpre |
| RE-11 | IN3 | Cumpre |
| LU-01 | IN3 | Cumpre |
| LU-02 | IN3 | Cumpre |
| LU-03 | IN3 | Cumpre |
| LU-04 | IN3 | Cumpre |
| LU-05 | IN3 | Cumpre |
| LU-06 | IN3 | Cumpre |
| LU-07 | IN3 | Cumpre |
| LU-08 | IN3 | Cumpre |
| LU-09 | IN3 | Cumpre |
| LU-10 | IN3 | Cumpre |
| LU-11 | IN3 | Cumpre |
| LU-12 | IN3 | Cumpre |
| LU-13 | IN3 | Cumpre |
| LU-14 | IN3 | Cumpre |
| LU-15 | IN3 | Cumpre |
| VE-01 | IN4 | Cumpre |
| VE-02 | IN4 | Cumpre |
| VE-03 | IN4 | Cumpre |
| VE-04 | IN4 | Cumpre |
| VE-05 | IN4 | Cumpre |
| VE-06 | IN4 | Cumpre |
| VE-07 | IN4 | Cumpre |
| VE-08 | IN4 | Cumpre |
| VE-09 | IN4 | Cumpre |
| VE-10 | IN4 | Cumpre |
| VE-11 | IN4 | Cumpre |
| VE-12 | IN4 | Cumpre |
| VE-13 | IN4 | Cumpre |
| FV-01 | IN4 | Não cumpria: corrigida |
| FV-02 | IN4 | Cumpre |
| FV-03 | IN4 | Cumpre |
| FV-04 | IN4 | Cumpre |
| VP-01 | IN4 | Cumpre |
| VP-02 | IN4 | Cumpre; texto da regra acertado |
| VP-03 | IN4 | Cumpre |
| VP-04 | IN4 | Cumpre |
| VP-05 | IN4 | Texto da regra errado: acertado |
| VP-06 | IN4 | Cumpre |
| CC-01 | IN5 | Não cumpria: corrigida |
| CC-02 | IN5 | Cumpre |
| CC-03 | IN5 | Cumpre |
| CC-04 | IN5 | O quadro cumpre; a dica do período fechado foi corrigida |
| CC-05 | IN5 | Cumpre |
| CC-06 | IN5 | Cumpre |
| CC-07 | IN5 | Cumpre |
| CC-08 | IN5 | Cumpre |
| CC-09 | IN5 | Cumpre |
| FO-01 | IN5 | Cumpre |
| FO-02 | IN5 | Cumpre |
| FO-03 | IN5 | Cumpre |
| FO-04 | IN5 | Cumpre |
| FO-05 | IN5 | Cumpre |
| FO-06 | IN5 | Cumpre |
| FO-07 | IN5 | Cumpre |
| ER-01 | IN5 | Cumpre |
| ER-02 | IN5 | Cumpre |
| ER-03 | IN5 | Cumpre |
| ER-04 | IN5 | Cumpre |
| ER-05 | IN5 | Cumpre |
| ER-06 | IN5 | Cumpre |
| TM-01 | IN6 | Cumpre |
| TM-02 | IN6 | Cumpre |
| TM-03 | IN6 | Cumpre |
| TM-04 | IN6 | Cumpre |
| RA-01 | IN6 | Cumpre |
| RA-02 | IN6 | Cumpre |
| RA-03 | IN6 | Não montável pela tela; provada por teste automático |
| RA-04 | IN6 | Cumpre |
| RA-05 | IN6 | Cumpre |
| RA-06 | IN6 | Cumpre |
| RA-07 | IN6 | Cumpre |
| RA-08 | IN6 | Cumpre |
| RA-09 | IN6 | Cumpre |
| RA-10 | IN6 | Cumpre |
| OC-01 | IN6 | Cumpre |
| OC-02 | IN6 | Cumpre |
| OC-03 | IN6 | Cumpre |
| OC-04 | IN6 | Cumpre |
| OC-05 | IN6 | Cumpre |
| OC-06 | IN6 | Cumpre |
| OC-07 | IN6 | Cumpre |
| OC-08 | IN6 | Cumpre |
| OC-09 | IN6 | Cumpre |
| OC-10 | IN6 | Cumpre |
| OC-11 | IN6 | Cumpre |
| OC-12 | IN6 | Cumpre |
