# Conferência das regras sem teste (17/12/2026)

Nas conferências por módulo, 46 regras ficaram com alguma parte sem prova, porque a tela não deixa chegar ao caso: esperar o dia 1, a rede bloqueada, duas passagens do cron ao mesmo tempo, a sessão de suporte, o plano sem o recurso. Pela escolha do Heitor (17/12, "As 46 sem teste"), cada parte virou teste automático, com o provedor falso e a data forjada no banco local.

## Placar

| Situação | Regras |
|---|---|
| Já tinham prova automática que as conferências não citavam | 14 (8 conferidas antes desta etapa; GT-01, GT-03, AX-01, AX-06, QM-05 e PA-10 achadas agora) |
| Ganharam prova, e o código já cumpria | 31 |
| Não cumpria, corrigida | 1 (EX-05) |

Fora das regras, o teste da CP-05 achou um defeito no "Enviadas" da campanha, também corrigido (abaixo).

Nenhuma das 46 ficou sem prova. Na AD-08, a regra também cita a cliente anonimizada pela LGPD, mas a anonimização não existe no sistema. O que se provou é o caminho que ela usaria: os nomes lidos na hora de mostrar.

## O que foi corrigido

- **EX-05, o estorno da venda de produto.** A janela dizia "A venda inteira: R$ 200,00". Se alguém devolvia parte da venda em outra aba enquanto ela estava aberta, confirmar estornava os R$ 100,00 que sobraram, sem avisar. O cancelamento do pacote, o do pré-pago, a devolução e o crédito interno já recusavam nesse caso. Agora o estorno também recusa: "A venda mudou desde que a janela abriu: feche e abra de novo." Migration `20270205100001`. Prova: `e2e/vendas-produto-estorno-confere-a-conta.spec.ts`. Três asserções de `tests/estorno-da-venda-no-cartao-lanca-o-que-fica.test.ts` mudaram, com o ok do Heitor (17/12, "Pode acertar"). Elas conferem o texto da assinatura, que ganhou o parâmetro novo.
- **O "Enviadas" da campanha agendada** (achado no teste da CP-05). O cron não reivindicava a campanha, o que contraria a regra do CLAUDE.md §14 sobre filas. Com duas passagens juntas nada saía duas vezes, porque o envio por cliente já era reivindicado. Mas a passagem que chegava por último gravava a conta dela, e a campanha que mandou 3 ficava com "Enviadas: 0". Prova: `tests/campanha-cron-reivindica-a-campanha.test.ts`.

## Os pontos que pareciam defeito e não eram

- **AG-25**: a agenda da rede não mostra o aviso dos atendimentos de dias anteriores. A regra põe o aviso na agenda e no dashboard da unidade e no dashboard da rede, não na agenda da rede.
- **AS-11**: a rede só passa a "em atraso" pelo aviso de vencido do Asaas. Nada no sistema faz isso só pela data, e a regra é essa (`docs/regras/plataforma.md`, "Só PAGAR… tira do atraso").
- **RX-06**: a condição "não está em" passaria com o status vazio, mas o status do agendamento nunca é vazio no banco.
- **EX-05, a comissão "sem o valor"**: a janela do estorno esconderia o valor da comissão de quem não vê a de todos. Esse caso não acontece, porque só quem tem o Financeiro em Gerenciar abre a janela, e essa pessoa vê a comissão de todos. O caminho que esconde o valor existe no código e nunca é usado.

## As provas novas

| Arquivo | Regras |
|---|---|
| `apps/web/tests/automacoes-conferencia-sem-teste.test.ts` | MO-06, MO-07, AX-01, AX-07 |
| `apps/web/tests/automacoes-conferencia-sem-teste-execucao.test.ts` | MO-06, EV-12, RX-06, QM-04 |
| `apps/web/tests/automacoes-conferencia-sem-teste-suporte-e-plataforma.test.ts` | QM-06, GT-06 (a plataforma) |
| `apps/web/tests/financeiro-conferencia-sem-teste.test.ts` | FC-03 |
| `apps/web/tests/auditoria-registro-incompleto.test.ts` | AD-10 |
| `apps/web/tests/auditoria-nomes-lidos-na-hora.test.ts` | AD-08 |
| `apps/web/tests/assinaturas-mes-do-copilot-em-brasilia.test.ts` | FU-07 |
| `apps/web/tests/indicadores-anuncios-zero-e-referencia.test.ts` | AN-01, AN-02 |
| `apps/web/tests/indicadores-anuncios-resumo-da-conta.test.ts` | AN-03 |
| `apps/web/tests/prontuario-conferencia-sem-teste.test.ts` | PT-18, PT-11, PT-05 |
| `apps/web/tests/campanha-cron-reivindica-a-campanha.test.ts` | CP-05 (o "Enviadas") |
| `apps/sistema/tests/convite-que-nao-saiu.test.ts` | SI-09 |
| `apps/web/e2e/automacoes-conferencia-sem-teste.spec.ts` | GT-06 (a sessão de suporte), QM-06, QM-04 |
| `apps/web/e2e/campanhas-conferencia-sem-teste.spec.ts` | EV-12, CP-05, QM-04 |
| `apps/web/e2e/vendas-conferencia-sem-teste.spec.ts` | VD-04, PA-12, PR-02 |
| `apps/web/e2e/financeiro-conferencia-sem-teste.spec.ts` | EX-05 (a comissão), MQ-04, FC-13 |
| `apps/web/e2e/assinaturas-conferencia-sem-teste.spec.ts` | AS-11 |
| `apps/web/e2e/vendas-produto-estorno-confere-a-conta.spec.ts` | EX-05 (a conta) |
| `apps/web/e2e/agenda-conferencia-sem-teste.spec.ts` | AG-25 |
| `apps/web/e2e/atendimento-conferencia-sem-teste.spec.ts` | AT-13, AT-21, PT-18, FI-01 |
| `apps/web/e2e/prontuario-conferencia-sem-teste.spec.ts` | PT-11 |
| `apps/web/e2e/procedimento-conferencia-sem-teste.spec.ts` | PC-10 |

Os anúncios (AN-01 a AN-03) estão fora do ar na tela. Os testes valem para quando voltarem.
