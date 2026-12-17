# Conferência 2, etapa 12: Copilot (16/12/2026)

As 77 regras de `docs/catalogo/copilot.md` foram conferidas na homologação local, com o modelo real da OpenAI (`gpt-6-luna`) e uma rede fictícia de três unidades. Com esta, a Conferência 2 por módulo acabou.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 70 |
| Não cumpria, corrigida | 7 (CJ-01, CJ-08, CJ-13, CJ-16, CJ-19, CX-05, CY-03) |

## O que estava fora do ar

A OpenAI desligou o `gpt-5-mini` em 11/12, e o Copilot respondia erro a todo pedido. O modelo agora é o `gpt-6-luna` (o Heitor, 16/12: "é pra usar o gpt-6-luna em tudo"). O código ignora um modelo desligado que tenha ficado na variável `OPENAI_MODEL`. A voz segue no `gpt-4o-mini-transcribe`, porque o `gpt-6-luna` não recebe áudio; a OpenAI o desliga em 26/02/2027.

## O que foi corrigido

- **CJ-01, os lançamentos de hoje.** O Copilot filtrava pelo vencimento, e o recebido hoje sem vencimento não aparecia: dizia 2 lançamentos num dia de 21. Agora usa a data da lista do Financeiro.
- **CJ-08, o nome que é de duas pessoas.** "Os agendamentos da Camila Souza" procurava só a cliente, e os da Camila que atende não apareciam. Agora pergunta qual, e não pergunta quando a pessoa já disse.
- **CJ-13, a busca na unidade da tela.** Quem tem duas unidades, na tela da segunda, recebia os agendamentos da principal com o título "só de" a outra. Agora vale a unidade da tela.
- **CJ-16, o horário pedido.** Com a lista de horários livres vazia, o Copilot parava e pedia outro horário sem tentar o que foi pedido. Agora tenta.
- **CJ-19, "os meus agendamentos".** A quem não atende, trazia os 15 da unidade como se fossem dela. Agora diz que a pessoa não atende e oferece a agenda da unidade.
- **CX-05, a medida do estoque.** O cartão do ajuste dizia "5,93 → 2 pote". Agora, "2 potes".
- **CY-03, mudar a comissão.** A quem pode mudar, o Copilot pedia confirmação como se fosse fazer. Agora indica a Equipe, com o link.
- **Nomes sem acento** (regra de `docs/regras/busca.md`). "criolipolise" não achava a Criolipólise. Vale agora para procedimento, produto, equipe, sala, unidade, funil, etapa e oportunidade.

Provas novas: `apps/web/tests/copilot-conferencia-2.test.ts`, `apps/web/tests/copilot-busca-na-unidade-da-tela.test.ts`, `apps/web/tests/copilot-modelo.test.ts` e um caso em `apps/web/tests/estoque-embalagem-e-conteudo.test.ts`, vistos falhando antes da correção. Um teste existente mudou: o custo esperado em `e2e/copilot-cota.spec.ts`, que sai do preço do modelo.

## O que ficou só nos testes

A resposta de um modelo varia de um pedido para outro. O que depende do texto dele foi visto em uma ou poucas conversas cada; o que o servidor garante (permissão, unidade, cartão, gravação) não depende do modelo. O custo real da OpenAI (CH-09) foi conferido com a OpenAI falsa, porque pede a chave de administração.

## Regra por regra

| Regra | Situação | Como foi conferida |
|---|---|---|
| CO-01 | Cumpre | com o modelo real (texto, voz, imagem, documento) e `e2e/copilot-esqueleto.spec.ts` |
| CO-02 | Cumpre | no painel, ao vivo |
| CO-03 | Cumpre | ao vivo (quem não tem o módulo não vê o botão), `e2e/copilot-cargo.spec.ts`, `e2e/copilot-suporte.spec.ts` |
| CO-04 | Cumpre | `e2e/copilot-fora-do-plano.spec.ts` |
| CO-05 | Cumpre | `e2e/copilot-cargo.spec.ts` |
| CO-06 | Cumpre | com o modelo real: agenda, clientes, catálogo, indicadores, financeiro, estoque e CRM |
| CO-07 | Cumpre | `e2e/copilot-novidades.spec.ts` |
| CW-01 | Cumpre | com o modelo real e `e2e/copilot-cargo.spec.ts` |
| CW-02 | Cumpre | `e2e/copilot-indicadores-so-os-meus.spec.ts` |
| CW-03 | Cumpre | com o modelo real e `e2e/copilot-cp1-ferramentas.spec.ts` |
| CW-04 | Cumpre | com o modelo real |
| CW-05 | Cumpre | com o modelo real, nas recusas |
| CZ-01 | Cumpre | com o modelo real |
| CZ-02 | Cumpre | com o modelo real |
| CZ-03 | Cumpre | com o modelo real: o cartão vencido, o preço que mudou e o segundo "Confirmar" |
| CZ-04 | Cumpre | nos cartões vistos; só o ajuste mostra o saldo, que é o que ele troca |
| CZ-05 | Cumpre | com o modelo real |
| CZ-06 | Cumpre | com o modelo real (cliente sem o app) e `tests/copilot-atritos-da-17.test.ts` |
| CZ-07 | Cumpre | a recusa, com o modelo real; o cartão da desistência, só pelos testes |
| CZ-08 | Cumpre | ao vivo no celular (menos de 1 s) e `e2e/copilot-extras.spec.ts` |
| CJ-01 | Não cumpria, corrigida | ver acima; números batidos com o banco |
| CJ-02 | Cumpre | com o modelo real, batido com o banco |
| CJ-03 | Cumpre | com o modelo real, batido com o banco |
| CJ-04 | Cumpre | com o modelo real: sem a taxa de faltas na tela, disse as 15 faltas e não calculou |
| CJ-05 | Cumpre | com o modelo real |
| CJ-06 | Cumpre | com o modelo real |
| CJ-07 | Cumpre | com o modelo real |
| CJ-08 | Não cumpria, corrigida | ver acima |
| CJ-09 | Cumpre | com o modelo real |
| CJ-10 | Cumpre | com o modelo real |
| CJ-11 | Cumpre | com o modelo real |
| CJ-12 | Cumpre | com o modelo real (o dia e a unidade); o que atravessa a meia-noite, só pelos testes |
| CJ-13 | Não cumpria, corrigida | ver acima |
| CJ-14 | Cumpre | com o modelo real e `tests/copilot-achados-da-21.test.ts` |
| CJ-15 | Cumpre | com o modelo real |
| CJ-16 | Não cumpria, corrigida | ver acima |
| CJ-17 | Cumpre | com o modelo real e `e2e/copilot-cargo.spec.ts` |
| CJ-18 | Cumpre | com o modelo real |
| CJ-19 | Não cumpria, corrigida | ver acima |
| CK-01 | Cumpre | com o modelo real: 15h em Manaus gravou 19h UTC |
| CK-02 | Cumpre | com o modelo real: docx, xlsx, PDF, imagem e voz lidos; o doc antigo e a imagem de 6 MB recusados |
| CK-03 | Cumpre | com o modelo real e `tests/copilot-achados-da-22.test.ts` |
| CK-04 | Cumpre | com o modelo real |
| CK-05 | Cumpre | `tests/copilot-achados-da-21.test.ts` |
| CK-06 | Cumpre | com o modelo real |
| CX-01 | Cumpre | no banco: o evento "(via Copilot)" e a Auditoria "(pelo Copilot)" |
| CX-02 | Cumpre | com o modelo real |
| CX-03 | Cumpre | com o modelo real: "Incluído no pacote (sessão 8 de 10)"; o crédito perdido no meio, só por `e2e/copilot-agendar-ja-pago.spec.ts` |
| CX-04 | Cumpre | com o modelo real |
| CX-05 | Não cumpria, corrigida | ver acima (a medida no plural) |
| CX-06 | Cumpre | com o modelo real |
| CX-07 | Cumpre | com o modelo real |
| CX-08 | Cumpre | com o modelo real |
| CX-09 | Cumpre | com o modelo real e `e2e/copilot-gestao.spec.ts` |
| CX-10 | Cumpre | com o modelo real e `e2e/copilot-novidades.spec.ts` |
| CX-11 | Cumpre | com o modelo real |
| CX-12 | Cumpre | com o modelo real |
| CX-13 | Cumpre | com o modelo real |
| CX-14 | Cumpre | com o modelo real e `tests/copilot-horario-passado-como-a-tela.test.ts` |
| CX-15 | Cumpre | com o modelo real e `tests/copilot-recusa-so-o-que-a-tela-recusa.test.ts` |
| CX-16 | Cumpre | com o modelo real |
| CY-01 | Cumpre | com o modelo real |
| CY-02 | Cumpre | com o modelo real |
| CY-03 | Não cumpria, corrigida | ver acima |
| CY-04 | Cumpre | com o modelo real |
| CY-05 | Cumpre | com o modelo real: o CPF volta mascarado |
| CY-06 | Cumpre | com o modelo real |
| CY-07 | Cumpre | com o modelo real |
| CH-01 | Cumpre | `e2e/copilot-cota.spec.ts` |
| CH-02 | Cumpre | ao vivo e `tests/copilot-atritos-da-17.test.ts` |
| CH-03 | Cumpre | ao vivo, no celular |
| CH-04 | Cumpre | `e2e/copilot-cota.spec.ts` |
| CH-05 | Cumpre | `e2e/copilot-cota.spec.ts` |
| CH-06 | Cumpre | ao vivo no celular e `tests/copilot-fora-do-plano-nao-cobre-acao.test.ts` |
| CH-07 | Cumpre | ao vivo, com quatro permissões diferentes |
| CH-08 | Cumpre | `tests/copilot-modelo.test.ts`, `e2e/sistema-uso-do-copilot.spec.ts` |
| CH-09 | Cumpre | `e2e/sistema-uso-do-copilot.spec.ts`, com a OpenAI falsa |
