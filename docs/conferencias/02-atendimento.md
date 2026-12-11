# Conferência 2, etapa 1: Atendimento (11/12/2026)

As 198 regras de `docs/catalogo/atendimento.md` (agenda, atendimento, planos, prontuário, fichas, procedimentos e estoque) foram executadas uma a uma em produção (app.bellarisos.com), em 10 redes de teste ("[sim] Conferência 2 AT1" a "AT10"), por 10 agentes. Cada agente recebeu só o texto das regras do seu bloco e devolveu, por regra, cumpre, não cumpre ou não testada, com a prova. Cada "não cumpre" foi refeito por outro agente, que só confirmava se reproduzisse e se o texto da regra pedisse o que o primeiro esperava.

É a primeira das 13 etapas da Conferência 2 (o Heitor, 11/12: "faz 1 etapa, conserta, outra etapa, conserta, e assim vai").

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 178 |
| Não cumpre (confirmada) | 9 |
| Não testada | 10 |
| Sem resposta | 1 (AT-06, que saiu do catálogo em 23/11) |

Dos 13 "não cumpre" do primeiro agente, 9 se confirmaram. Em 2 a reprodução mostrou que a regra se cumpre (AG-59: a frase está na dica do cartão; PL-20: o selo está na ficha de tratamento, que o agente não abriu). Nos outros 2, o texto da regra não pedia o que o agente esperava (ES-02 e ES-22: nenhuma regra pede o botão "Desativar" do produto, Q30).

## O que as 9 falhas viraram

| Destino | Regras |
|---|---|
| Correção de código (não funciona: gravação indevida ou número errado) | FI-07, ES-20 |
| Não funciona, mas a parte que falha é decisão minha: pergunta ao Heitor | AG-67 (R106), ES-30 (R107) |
| Texto ou campo que falta, pedido só por uma regra minha: lista do Heitor | AG-47, AG-56, AG-61, PL-23 |
| O catálogo estava atrasado; acertado | PT-14 (o Heitor, 27/11: o mapa usa sempre o estoque) |

As correções:

- **FI-07** (o Heitor, 29/10: "tudo que for obrigatório é obrigatório e barra qualquer progressão"). O "Salvar ficha de atendimento" e o "Salvar" da ficha de saúde pela equipe barravam na tela e aceitavam a obrigatória em branco no servidor: chamada sem a tela, a ação gravou a "Queixa principal" vazia e fechou a ficha de saúde sem "Medicamentos em uso". Agora as duas ações conferem as obrigatórias com a mesma conta do "Finalizar" (`faltaNaFichaDoProcedimento`, `faltaNaAnamnese`). Prova: `e2e/atendimento-salvar-ficha-obrigatoria-no-servidor.spec.ts`.
- **ES-20** (princípio 3). No Estoque da rede em "Todas as unidades", o cartão dizia "SEM ESTOQUE 0" e o filtro "Sem estoque" listava produtos com saldo em outra unidade: o cartão contava o produto sem saldo em nenhuma unidade do recorte, o filtro o sem saldo em qualquer uma. O filtro passou a contar como o cartão. Prova: `e2e/estoque-filtro-sem-estoque-igual-ao-cartao.spec.ts`.

## As não testadas

| Regra | Por quê |
|---|---|
| AG-25 | o agendamento aberto de dia anterior não se cria (AG-06 recusa o passado) e o dia só vira à meia-noite |
| AT-13 | a recusa no servidor de receber numa sessão e o crediário com parcela vencida não se montaram |
| AT-21 | o caminho da cliente pelo app não foi feito |
| PL-21, PT-03 | saíram do catálogo |
| PT-05, PT-11 | só se conferem no arquivo do pacote LGPD, e a conferência não baixa arquivo |
| PT-18 | a tela não oferece gravar produto fora do estoque nem trocar a unidade do insumo |
| FI-01 | dois dos quatro caminhos (plano gerado e sessão de plano) ficaram sem tempo; os outros dois cumprem |
| PC-10 | o atendimento futuro não ofereceu "Iniciar" (AT-08), e o resto não se montou no tempo |

## O que os agentes viram fora da lista

Não é regra e não vira código; está em `docs/para-o-heitor.md`, seção 72, para o Heitor ler.

## Processo

Sete agentes escreveram, em algum momento, um SELECT sem o filtro da rede (para descobrir o nome de uma tabela). O ambiente barrou todos antes de rodar; nada foi lido. O app ficou instável por alguns minutos por volta das 17h00 às 17h15 (ERR_CONNECTION_TIMED_OUT, visto pelo AT10).

## A tabela das regras

### Bloco AT1 (AG)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| AG-01 | decisão do Claude | cumpre |  |
| AG-02 | decisão do Claude | cumpre |  |
| AG-03 | decisão do Claude | cumpre |  |
| AG-04 | princípio | cumpre |  |
| AG-05 | princípio | cumpre |  |
| AG-06 | fala do Heitor | cumpre |  |
| AG-07 | princípio | cumpre |  |
| AG-08 | princípio | cumpre |  |
| AG-09 | princípio | cumpre |  |
| AG-10 | princípio | cumpre |  |
| AG-11 | princípio | cumpre |  |
| AG-12 | princípio | cumpre |  |
| AG-13 | fala do Heitor | cumpre |  |
| AG-14 | fala do Heitor | cumpre |  |
| AG-15 | decisão do Claude | cumpre |  |
| AG-16 | fala do Heitor | cumpre |  |
| AG-17 | decisão do Claude | cumpre |  |
| AG-18 | fala do Heitor | cumpre |  |
| AG-19 | fala do Heitor | cumpre |  |
| AG-20 | fala do Heitor | cumpre |  |
| AG-21 | decisão do Claude | cumpre |  |
| AG-22 | princípio | cumpre |  |
| AG-23 | decisão do Claude | cumpre |  |
| AG-24 | decisão do Claude | cumpre |  |

### Bloco AT2 (AG)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| AG-25 | princípio | não testada | Não dá para criar agendamento aberto de dia anterior (AG-06 recusa passado) e o dia só vira à meia-noite, depois do tempo desta conferência. Também não vi o grupo 'sem chegada' nem a Minha agenda só com os dela. |
| AG-26 | decisão do Claude | cumpre |  |
| AG-27 | fala do Heitor | cumpre |  |
| AG-28 | decisão do Claude | cumpre |  |
| AG-29 | princípio | cumpre |  |
| AG-30 | saiu (23/11) | cumpre | a regra saiu do catálogo |
| AG-31 | decisão do Claude | cumpre |  |
| AG-32 | fala do Heitor | cumpre |  |
| AG-33 | decisão do Claude | cumpre |  |
| AG-34 | decisão do Claude | cumpre |  |
| AG-35 | fala do Heitor | cumpre |  |
| AG-36 | decisão do Claude | cumpre |  |
| AG-37 | decisão do Claude | cumpre |  |
| AG-38 | decisão do Claude | cumpre |  |
| AG-39 | fala do Heitor | cumpre |  |
| AG-40 | decisão do Claude | cumpre |  |
| AG-41 | fala do Heitor | cumpre |  |
| AG-42 | fala do Heitor | cumpre |  |
| AG-43 | fala do Heitor | cumpre |  |
| AG-44 | decisão do Claude | cumpre |  |
| AG-45 | decisão do Claude | cumpre |  |
| AG-46 | decisão do Claude | cumpre |  |
| AG-47 | decisão do Claude | não cumpre | lista do Heitor: o agendar do app não tem campo de observação |
| AG-48 | fala do Heitor | cumpre |  |

### Bloco AT3 (AG)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| AG-49 | fala do Heitor | cumpre |  |
| AG-50 | fala do Heitor | cumpre |  |
| AG-51 | princípio | cumpre |  |
| AG-52 | decisão do Claude | cumpre |  |
| AG-53 | decisão do Claude | cumpre |  |
| AG-54 | decisão do Claude | cumpre |  |
| AG-55 | decisão do Claude | cumpre |  |
| AG-56 | princípio | não cumpre | lista do Heitor: o Financeiro e o Histórico do app não dizem o desconto do pré-pago |
| AG-71 | decisão do Claude | cumpre |  |
| AG-57 | decisão do Claude | cumpre |  |
| AG-58 | fala do Heitor | cumpre |  |
| AG-59 | decisão do Claude | cumpre | o primeiro agente viu falha; a reprodução mostrou que cumpre |
| AG-60 | decisão do Claude | cumpre |  |
| AG-61 | decisão do Claude | não cumpre | lista do Heitor: a Equipe não diz que "Unidade" e "Atende clientes" são dois controles; o aviso das Unidades diz "Atende" |
| AG-62 | fala do Heitor | cumpre |  |
| AG-63 | decisão do Claude | cumpre |  |
| AG-64 | princípio | cumpre |  |
| AG-65 | decisão do Claude | cumpre |  |
| AG-66 | fala do Heitor | cumpre |  |
| AG-67 | decisão do Claude | não cumpre | pergunta ao Heitor (R106): o "Repassar todos para" deixa com quem estava, sem dizer, o agendamento em que a escolhida está fora do horário |
| AG-68 | princípio | cumpre |  |
| AG-69 | o "atende" não dá permissão: recomendaçã | cumpre |  |
| AG-70 | fala do Heitor | cumpre |  |
| AG-72 | a unidade nova e a reaberta: q10 e ag-62 | cumpre |  |

### Bloco AT4 (AT)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| AT-01 | fala do Heitor | cumpre |  |
| AT-02 | decisão do Claude | cumpre |  |
| AT-03 | decisão do Claude | cumpre |  |
| AT-04 | decisão do Claude | cumpre |  |
| AT-05 | princípio | cumpre |  |
| AT-07 | fala do Heitor | cumpre |  |
| AT-08 | decisão do Claude | cumpre |  |
| AT-09 | decisão do Claude | cumpre |  |
| AT-10 | fala do Heitor | cumpre |  |
| AT-11 | fala do Heitor | cumpre |  |
| AT-12 | decisão do Claude | cumpre |  |
| AT-13 | fala do Heitor | não testada | Faltou o caminho de recusa no servidor (nenhuma tela dispara receber numa sessão) e montar crediário com parcela vencida; o resto ficou conferido. |
| AT-14 | decisão do Claude | cumpre |  |
| AT-15 | decisão do Claude | cumpre |  |
| AT-16 | decisão do Claude | cumpre |  |
| AT-17 | decisão do Claude | cumpre |  |
| AT-18 | decisão do Claude | cumpre |  |
| AT-19 | fala do Heitor | cumpre |  |
| AT-22 | decisão do Claude | cumpre |  |
| AT-20 | decisão do Claude | cumpre |  |
| AT-21 | fala do Heitor | não testada | O caminho da cliente pelo app exige entrar com a senha dela em produção; os números de ocupação e a automação não foram conferidos. |
| AT-23 | decisão do Claude | cumpre |  |
| AT-06 | — | sem resposta | a regra saiu do catálogo em 23/11 ("Saiu em 23/11"); não há o que conferir |

### Bloco AT5 (PL)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| PL-01 | fala do Heitor | cumpre |  |
| PL-02 | fala do Heitor | cumpre |  |
| PL-03 | fala do Heitor | cumpre |  |
| PL-04 | fala do Heitor | cumpre |  |
| PL-05 | princípio | cumpre |  |
| PL-06 | decisão do Claude | cumpre |  |
| PL-07 | fala do Heitor | cumpre |  |
| PL-08 | decisão do Claude | cumpre |  |
| PL-09 | fala do Heitor | cumpre |  |
| PL-10 | decisão do Claude | cumpre |  |
| PL-11 | fala do Heitor | cumpre |  |
| PL-12 | fala do Heitor | cumpre |  |
| PL-13 | fala do Heitor | cumpre |  |
| PL-14 | fala do Heitor | cumpre |  |
| PL-15 | decisão do Claude | cumpre |  |
| PL-16 | fala do Heitor | cumpre |  |
| PL-17 | fala do Heitor | cumpre |  |
| PL-18 | fala do Heitor | cumpre |  |
| PL-19 | fala do Heitor | cumpre |  |
| PL-20 | fala do Heitor | cumpre | o primeiro agente viu falha; a reprodução mostrou que cumpre |
| PL-21 | saiu | não testada | O texto da regra diz que ela saiu; não existe comportamento descrito para testar. |
| PL-22 | fala do Heitor | cumpre |  |
| PL-23 | fala do Heitor | não cumpre | lista do Heitor: o aviso do avulso no plano fechado tem outra redação; a sugestão do pacote cumpre (o pacote do agente não era mais barato) |

### Bloco AT6 (PT)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| PT-01 | fala do Heitor | cumpre |  |
| PT-02 | decisão do Claude | cumpre |  |
| PT-03 | saiu | não testada | Regra retirada do catálogo, sem comportamento a conferir. |
| PT-04 | decisão do Claude | cumpre |  |
| PT-05 | decisão do Claude | não testada | Conferir o pacote LGPD exige baixar arquivo, o que pede autorização do usuário em chat; não baixei. |
| PT-06 | fala do Heitor | cumpre |  |
| PT-07 | decisão do Claude | cumpre |  |
| PT-08 | decisão do Claude | cumpre |  |
| PT-09 | decisão do Claude | cumpre |  |
| PT-10 | fala do Heitor | cumpre |  |
| PT-11 | fala do Heitor | não testada | A última frase só se confere no arquivo do pacote (download), que exige autorização do usuário; não baixei. |
| PT-12 | decisão do Claude | cumpre |  |
| PT-13 | decisão do Claude | cumpre |  |
| PT-14 | decisão do Claude | não cumpre | o catálogo estava atrasado (o Heitor, 27/11: o mapa usa sempre o estoque); acertado |
| PT-15 | decisão do Claude | cumpre |  |
| PT-16 | fala do Heitor | cumpre |  |
| PT-17 | fala do Heitor | cumpre |  |
| PT-18 | decisão do Claude | não testada | A tela não oferece o caminho: a unidade do insumo e a do ponto vêm fixas do produto (sem seletor), e não há como gravar produto fora do estoque, então U×UI, ml×UI e "(fora do estoque)" não se exercitam pela tela. |
| PT-19 | decisão do Claude | cumpre |  |

### Bloco AT7 (FI)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| FI-01 | fala do Heitor | não testada | Não executei dois dos quatro caminhos que a regra cita (plano gerado e sessão de plano), por falta de tempo; o resto da regra foi executado e cumpre. |
| FI-02 | fala do Heitor | cumpre |  |
| FI-03 | fala do Heitor | cumpre |  |
| FI-04 | fala do Heitor | cumpre |  |
| FI-05 | fala do Heitor | cumpre |  |
| FI-06 | fala do Heitor | cumpre |  |
| FI-07 | fala do Heitor | não cumpre | corrigida (11/12): o servidor recusa a obrigatória em branco no "Salvar ficha" e no "Salvar" da ficha de saúde |
| FI-08 | fala do Heitor | cumpre |  |
| FI-09 | princípio | cumpre |  |
| FI-10 | decisão do Claude | cumpre |  |
| FI-11 | o aviso, decisão do claude (o documento  | cumpre |  |
| FI-12 | decisão do Claude | cumpre |  |
| FI-13 | decisão do Claude | cumpre |  |
| FI-14 | princípio | cumpre |  |
| FI-15 | princípio | cumpre |  |

### Bloco AT8 (PC)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| PC-01 | fala do Heitor | cumpre |  |
| PC-02 | decisão do Claude | cumpre |  |
| PC-03 | fala do Heitor | cumpre |  |
| PC-04 | fala do Heitor | cumpre |  |
| PC-05 | fala do Heitor | cumpre |  |
| PC-06 | decisão do Claude | cumpre |  |
| PC-07 | fala do Heitor | cumpre |  |
| PC-08 | princípio | cumpre |  |
| PC-09 | decisão do Claude | cumpre |  |
| PC-10 | princípio | não testada | A tela do atendimento do agendamento futuro (17/12) não ofereceu 'Iniciar', então não deu para gerar comanda nem cobrar; pacote, comissão e o remarcar com sala não foram montados no tempo. |
| PC-11 | decisão do Claude | cumpre |  |
| PC-12 | princípio | cumpre |  |
| PC-13 | princípio | cumpre |  |
| PC-14 | fala do Heitor | cumpre |  |
| PC-15 | decisão do Claude | cumpre |  |

### Bloco AT9 (ES)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| ES-01 | fala do Heitor | cumpre |  |
| ES-02 | fala do Heitor | cumpre | o primeiro agente esperava algo que o texto não pede |
| ES-03 | fala do Heitor | cumpre |  |
| ES-04 | decisão do Claude | cumpre |  |
| ES-05 | fala do Heitor | cumpre |  |
| ES-06 | decisão do Claude | cumpre |  |
| ES-07 | fala do Heitor | cumpre |  |
| ES-08 | fala do Heitor | cumpre |  |
| ES-09 | princípio | cumpre |  |
| ES-10 | princípio | cumpre |  |
| ES-11 | fala do Heitor | cumpre |  |
| ES-12 | fala do Heitor | cumpre |  |
| ES-13 | fala do Heitor | cumpre |  |
| ES-14 | fala do Heitor | cumpre |  |
| ES-15 | fala do Heitor | cumpre |  |
| ES-16 | decisão do Claude | cumpre |  |

### Bloco AT10 (ES)

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| ES-17 | decisão do Claude | cumpre |  |
| ES-18 | princípio | cumpre |  |
| ES-19 | princípio | cumpre |  |
| ES-20 | princípio | não cumpre | corrigida (11/12): o filtro "Sem estoque" conta como o cartão (nenhuma unidade do recorte com saldo) |
| ES-21 | princípio | cumpre |  |
| ES-22 | princípio | cumpre | o primeiro agente esperava algo que o texto não pede |
| ES-23 | fala do Heitor | cumpre |  |
| ES-24 | decisão do Claude | cumpre |  |
| ES-25 | princípio | cumpre |  |
| ES-26 | princípio | cumpre |  |
| ES-27 | decisão do Claude | cumpre |  |
| ES-28 | a pergunta "houve devolução?" é decisão  | cumpre |  |
| ES-29 | decisão do Claude | cumpre |  |
| ES-30 | princípio | não cumpre | pergunta ao Heitor (R107): a entrada que tira o produto de "Sem estoque" e o deixa no mínimo ou abaixo não avisa no sino |
| ES-31 | fala do Heitor | cumpre |  |
