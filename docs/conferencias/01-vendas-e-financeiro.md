# Conferência 1: Vendas e Financeiro (10/12/2026)

As 183 regras de `docs/catalogo/vendas-financeiro.md` foram executadas uma a uma em produção (app.bellarisos.com), em 8 redes de teste ("[sim] Conferência A" a "H"), por 8 agentes. Cada agente recebeu só o texto das regras do seu bloco e devolveu, por regra, cumpre, não cumpre ou não testada, com a prova. Cada "não cumpre" foi refeito por outro agente, que só confirmava se reproduzisse e se o texto da regra pedisse o que o primeiro esperava.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 157 |
| Não cumpre (confirmada) | 18 |
| Não testada | 8 |

Dos 22 "não cumpre" do primeiro agente, 18 se confirmaram. Em 2 a reprodução mostrou que a regra se cumpre (PV-13, DP-02). Nos outros 2, o texto da regra não pedia o que o agente esperava (VD-06, FP-05).

## O que as 18 falhas viraram

| Destino | Regras |
|---|---|
| Correção de código (não funciona: número, dinheiro ou gravação errados) | PV-15, PV-16, PP-02, PR-04, FP-02, CR-07, FN-06, PR-08 |
| O catálogo estava errado, o sistema seguia a regra mais nova; catálogo acertado | VD-10 (R37), EX-02 (PV-04), MQ-05 (FN-11) |
| Pergunta ao Heitor, respondida (R100: fica a CR-06; catálogo acertado) | DP-06 |
| Texto ou aviso que falta, pedido só por uma regra minha: lista do Heitor | CR-08, DP-01, PA-09, PA-21, FC-02, FC-04 |

## A tabela das regras

### O PDV, as comandas e a Nova venda

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| PV-01 | fala do Heitor | cumpre |  |
| PV-02 | fala do Heitor | cumpre |  |
| PV-03 | fala do Heitor | cumpre |  |
| PV-04 | fala do Heitor | cumpre |  |
| PV-05 | fala do Heitor | cumpre |  |
| PV-06 | fala do Heitor | cumpre |  |
| PV-07 | fala do Heitor | cumpre |  |
| PV-08 | fala do Heitor | cumpre |  |
| PV-09 | fala do Heitor | cumpre |  |
| PV-10 | fala do Heitor | cumpre |  |
| PV-11 | fala do Heitor | cumpre |  |
| PV-12 | princípio | cumpre |  |
| PV-13 | fala do Heitor | cumpre | o primeiro agente viu falha; a reprodução mostrou que cumpre |
| PV-14 | fala do Heitor | cumpre |  |
| PV-15 | princípio | não cumpre | corrigida (10/12) |
| PV-16 | fala do Heitor | não cumpre | corrigida (10/12) |
| VD-01 | fala do Heitor | cumpre |  |
| VD-02 | fala do Heitor | cumpre |  |
| VD-03 | fala do Heitor | cumpre |  |
| VD-04 | fala do Heitor | não testada | O fluxo do inbox exige um contato/conversa de WhatsApp sem ficha, e a rede não tem caixa de WhatsApp (proibido nesta conferência). |
| VD-05 | decisão do Claude | cumpre |  |
| VD-06 | fala do Heitor | cumpre | o primeiro agente esperava algo que o texto não pede |
| VD-07 | fala do Heitor | cumpre |  |
| VD-08 | fala do Heitor | cumpre |  |
| VD-09 | fala do Heitor | cumpre |  |
| VD-10 | fala do Heitor | não cumpre | o catálogo estava desatualizado (R37); acertado |

### As formas de pagamento, o crediário e o dinheiro do plano

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| FP-01 | fala do Heitor | cumpre |  |
| FP-02 | fala do Heitor | não cumpre | corrigida (10/12) |
| FP-03 | fala do Heitor | cumpre |  |
| FP-04 | decisão do Claude | cumpre |  |
| FP-05 | decisão do Claude | cumpre | o primeiro agente esperava algo que o texto não pede |
| FP-06 | decisão do Claude | cumpre |  |
| CR-01 | fala do Heitor | cumpre |  |
| CR-02 | fala do Heitor | cumpre |  |
| CR-03 | decisão do Claude | cumpre |  |
| CR-04 | princípio | cumpre |  |
| CR-05 | fala do Heitor | cumpre |  |
| CR-06 | fala do Heitor | cumpre |  |
| CR-07 | fala do Heitor | não cumpre | corrigida (10/12) |
| CR-08 | princípio | não cumpre | texto: lista do Heitor |
| CR-09 | fala do Heitor | cumpre |  |
| CR-10 | decisão do Claude | cumpre |  |
| CR-11 | fala do Heitor | cumpre |  |
| DP-01 | fala do Heitor | não cumpre | texto: lista do Heitor |
| DP-02 | decisão do Claude | cumpre | o primeiro agente viu falha; a reprodução mostrou que cumpre |
| DP-03 | fala do Heitor | cumpre |  |
| DP-04 | fala do Heitor | cumpre |  |
| DP-05 | fala do Heitor | cumpre |  |
| DP-06 | decisão do Claude | não cumpre | o Heitor decidiu pela CR-06 (R100, 10/12); catálogo acertado |
| DP-07 | princípio | cumpre |  |
| DP-08 | fala do Heitor | cumpre |  |
| DP-09 | decisão do Claude | cumpre |  |
| DP-10 | princípio | cumpre |  |
| DP-11 | princípio | cumpre |  |

### Os pacotes

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| PA-01 | fala do Heitor | cumpre |  |
| PA-02 | fala do Heitor | cumpre |  |
| PA-03 | fala do Heitor | cumpre |  |
| PA-04 | fala do Heitor | cumpre |  |
| PA-05 | fala do Heitor | cumpre |  |
| PA-06 | fala do Heitor | cumpre |  |
| PA-07 | decisão do Claude | cumpre |  |
| PA-08 | fala do Heitor | cumpre |  |
| PA-09 | princípio | não cumpre | texto: lista do Heitor |
| PA-10 | fala do Heitor | não testada | Exigiria criar termos e outros documentos no editor de modelos e ligá-los aos procedimentos; não deu tempo. Na rede de teste os procedimentos não têm termo (a janela do pacote diz "Os procedimentos deste pacote não têm t |
| PA-11 | decisão do Claude | cumpre |  |
| PA-12 | fala do Heitor | não testada | A rede só tem uma unidade; exigiria criar uma segunda unidade, equipe e preços próprios; não deu tempo. |
| PA-13 | princípio | cumpre |  |
| PA-14 | princípio | cumpre |  |
| PA-15 | fala do Heitor | cumpre |  |
| PA-16 | fala do Heitor | cumpre |  |
| PA-17 | fala do Heitor | cumpre |  |
| PA-18 | fala do Heitor | cumpre |  |
| PA-19 | princípio | cumpre |  |
| PA-20 | fala do Heitor | cumpre |  |
| PA-21 | fala do Heitor | não cumpre | texto: lista do Heitor |
| PA-22 | fala do Heitor | cumpre |  |
| PA-23 | fala do Heitor | cumpre |  |
| PA-24 | fala do Heitor | cumpre |  |
| PA-25 | princípio | cumpre |  |
| PA-26 | decisão do Claude | cumpre |  |

### O pré-pago, a venda de produto e o crédito interno

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| PP-01 | fala do Heitor | cumpre |  |
| PP-02 | fala do Heitor | não cumpre | corrigida (10/12) |
| PP-03 | fala do Heitor | cumpre |  |
| PP-04 | decisão do Claude | cumpre |  |
| PP-05 | princípio | cumpre |  |
| PP-06 | decisão do Claude | cumpre |  |
| PP-07 | princípio | cumpre |  |
| PP-08 | decisão do Claude | cumpre |  |
| PR-01 | fala do Heitor | cumpre |  |
| PR-02 | fala do Heitor | não testada | A tela não oferece desativar produto (o catálogo de Atendimento, ES-22/Q30, diz que nenhuma tela desativa) e a embalagem aberta pede consumo por atendimento, que não montei. Conferi o resto: a lista do PDV traz só produt |
| PR-03 | fala do Heitor | cumpre |  |
| PR-04 | fala do Heitor | não cumpre | corrigida (10/12) |
| PR-05 | fala do Heitor | cumpre |  |
| PR-06 | decisão do Claude | cumpre |  |
| PR-07 | princípio | cumpre |  |
| PR-08 | decisão do Claude | não cumpre | corrigida (10/12) |
| CI-01 | fala do Heitor | cumpre |  |
| CI-02 | fala do Heitor | cumpre |  |
| CI-03 | fala do Heitor | cumpre |  |
| CI-04 | fala do Heitor | cumpre |  |
| CI-05 | decisão do Claude | cumpre |  |
| CI-06 | decisão do Claude | cumpre |  |
| CI-07 | princípio | cumpre |  |
| CI-08 | fala do Heitor | cumpre |  |
| CI-09 | princípio | cumpre |  |
| CI-10 | fala do Heitor | cumpre |  |

### O estorno, o CSV e o recibo, e os pagamentos no app da cliente

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| EX-01 | fala do Heitor | cumpre |  |
| EX-02 | fala do Heitor | não cumpre | o catálogo contrariava a PV-04; acertado |
| EX-03 | decisão do Claude | cumpre |  |
| EX-04 | decisão do Claude | cumpre |  |
| EX-05 | princípio | não testada | Sem regra de comissão configurada para ninguém (Caio sem comissão; tentativa de configurar não concluída) e não montei a mudança de valores no meio da confirmação. As demais partes da regra foram observadas e cumprem. |
| EX-06 | fala do Heitor | cumpre |  |
| EX-07 | decisão do Claude | cumpre |  |
| EX-08 | fala do Heitor | cumpre |  |
| EX-09 | fala do Heitor | cumpre |  |
| EX-10 | princípio | cumpre |  |
| EX-11 | fala do Heitor | cumpre |  |
| CS-01 | decisão do Claude | cumpre |  |
| CS-02 | decisão do Claude | cumpre |  |
| CS-03 | princípio | cumpre |  |
| CS-04 | fala do Heitor | cumpre |  |
| CS-05 | fala do Heitor | cumpre |  |
| CS-06 | princípio | cumpre |  |
| AC-01 | princípio | cumpre |  |
| AC-02 | decisão do Claude | cumpre |  |
| AC-03 | fala do Heitor | cumpre |  |
| AC-04 | fala do Heitor | cumpre |  |
| AC-05 | decisão do Claude | cumpre |  |

### O cartão, as maquininhas e as taxas

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| MQ-01 | fala do Heitor | cumpre |  |
| MQ-02 | fala do Heitor | cumpre |  |
| MQ-03 | princípio | cumpre |  |
| MQ-04 | fala do Heitor | não testada | A parte "passa a recebida sozinha quando vence" e "a que venceu não se desfaz" exige esperar 30 dias ou mais (o menor prazo é 1 dia e o dia seguinte não chega nesta sessão). |
| MQ-05 | fala do Heitor | não cumpre | o catálogo estava com o nome antigo (FN-11); acertado |
| MQ-06 | fala do Heitor | cumpre |  |
| MQ-07 | fala do Heitor | cumpre |  |
| MQ-08 | fala do Heitor | cumpre |  |
| MQ-09 | fala do Heitor | cumpre |  |
| MQ-10 | fala do Heitor | cumpre |  |
| MQ-11 | fala do Heitor | cumpre |  |
| MQ-12 | fala do Heitor | cumpre |  |
| MQ-13 | fala do Heitor | cumpre |  |
| MQ-14 | fala do Heitor | cumpre |  |
| MQ-15 | princípio | cumpre |  |
| MQ-16 | fala do Heitor | cumpre |  |
| MQ-17 | fala do Heitor | cumpre |  |
| MQ-18 | fala do Heitor | cumpre |  |
| MQ-19 | fala do Heitor | cumpre |  |

### O Fechamento do dia

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| FC-01 | fala do Heitor | cumpre |  |
| FC-02 | fala do Heitor | não cumpre | texto: lista do Heitor |
| FC-03 | decisão do Claude | não testada | A linha "Sem forma (pontos)" exige um pagamento totalmente pago com pontos, que depende de fidelidade com pontos acumulados; não montei a fidelidade. |
| FC-04 | princípio | não cumpre | texto: lista do Heitor |
| FC-05 | princípio | cumpre |  |
| FC-06 | princípio | cumpre |  |
| FC-07 | fala do Heitor | cumpre |  |
| FC-08 | fala do Heitor | cumpre |  |
| FC-09 | fala do Heitor | cumpre |  |
| FC-10 | princípio | cumpre |  |
| FC-11 | princípio | cumpre |  |
| FC-12 | fala do Heitor | cumpre |  |
| FC-13 | princípio | não testada | A frase "Quem recebeu não registrado" exige lançamento sem quem recebeu gravado, que a tela não produz; o resto da regra cumpre. |
| FC-14 | fala do Heitor | cumpre |  |
| FC-15 | princípio | cumpre |  |
| FC-15a | fala do Heitor | cumpre |  |

### O Financeiro

| Regra | Fonte | Situação | O que aconteceu |
|---|---|---|---|
| FN-01 | fala do Heitor | cumpre |  |
| FN-02 | fala do Heitor | cumpre |  |
| FN-03 | fala do Heitor | cumpre |  |
| FN-04 | fala do Heitor | cumpre |  |
| FN-05 | fala do Heitor | cumpre |  |
| FN-06 | fala do Heitor | não cumpre | corrigida (10/12) |
| FN-07 | fala do Heitor | cumpre |  |
| FN-08 | fala do Heitor | cumpre |  |
| FN-09 | princípio | cumpre |  |
| FN-10 | fala do Heitor | cumpre |  |
| FN-11 | fala do Heitor | cumpre |  |
| FN-12 | fala do Heitor | cumpre |  |
| FN-13 | fala do Heitor | cumpre |  |
| FN-14 | princípio | cumpre |  |
| FN-15 | fala do Heitor | cumpre |  |
| FN-16 | princípio | cumpre |  |
| FN-17 | princípio | cumpre |  |
| FN-18 | fala do Heitor | cumpre |  |
| FN-19 | fala do Heitor | cumpre |  |
| FN-20 | fala do Heitor | cumpre |  |

## Fora da lista

O que os agentes viram e que não é regra do catálogo. Fica só para leitura: nada disto vira código sem o Heitor decidir.

### O PDV, as comandas e a Nova venda

- A aba Crédito interno da Nova venda não tem desconto nem "Quem vendeu" (VD-02 cita desconto e Quem vendeu para as quatro abas; VD-08 não lista o crédito).
- Na ficha, "N comanda(s) aberta(s) no PDV" só apareceu com o atendimento concluído; com a comanda aberta e o atendimento em andamento (nº2, nº4) a ficha da dona não mostrou nada.
- Na comanda mista paga em crediário, o produto fica quase todo na última parcela (parcela 2/2 R$ 25,71 do atendimento + R$ 74,29 do produto) e a entrada vai toda no atendimento.
- Só a profissional do agendamento vê "Check-in e iniciar"; outra pessoa com Atendimento em Gerenciar só vê "Check-in". Agendamento de amanhã não tem botão de iniciar.
- O PDV de uma unidade só diz "Hoje:" e não "Hoje em <unidade>" (só com 2+ unidades).
- Vender pacote exige assinar o contrato de pacote antes ("Antes do pagamento, a cliente assina o contrato"), mesmo para quem só quer fechar a venda.
- O atendimento não tem como marcar falta em atendimento iniciado nem agendado de hoje antes da hora; não consegui chegar em "A cliente não compareceu".
- Finalizar o atendimento exige responder a ficha de saúde (4 perguntas) por quem tem o Prontuário em Gerenciar.

### As formas de pagamento, o crediário e o dinheiro do plano

- Parcelas de plano na comanda e na Nova venda mostram 'Receber' mesmo com vencimento futuro (CR-06 pede isso, DP-06 diz o contrário para plano): vale o dono decidir qual vale.
- O diálogo de Crédito mostra 'Bandeira (opcional)' e o cartão no Financeiro mostra 'Crédito 1x' para o à vista (não é 'Crédito'); e a lista de Movimentações do /admin lista as bandeiras (Não informada, Visa...) como texto solto dentro da célula do método.
- Novo lançamento de Despesa oferece também 'Crédito interno' como forma de pagar despesa.
- O app da cliente não tem a rota /cliente/planos (lista): a tela 'Página não encontrada'; o plano só abre pelo link /cliente/planos/<id> na Início.
- Ao receber o plano com 'Quem vendeu' em branco, o PDV pergunta 'Vender assim?' e, na Nova venda, o botão 'Vender' sem quem vendeu fica habilitado sem aviso visível no cliente (a venda saiu normalmente).
- Duas tentativas de criar o agendamento das 19:00 pela agenda da rede geraram um agendamento extra para 11/12 às 19:00 (22:00 UTC) da Cliente Quatro que eu não pedi.
- Plano proposto na avaliação aberta pelo Atendente (Atendimento Gerenciar) trava por 'ficha de saúde' que só quem tem Prontuário Gerenciar responde; mensagem clara, mas a Atendente não consegue aceitar sozinha.

### Os pacotes

- Contrato de pacote enviado por link (Dora, crediário 3x R$ 200) mostra "Forma de pagamento: " em branco no documento que a cliente vê e assina.
- Janela "Trazer pacote de fora": depois de recusar 32.768 sessões, a mensagem "No máximo 32.767 sessões num pacote (o limite do registro)." continua na janela mesmo com 6 sessões e válido.
- Pacote com validade 0: a recusa é a mensagem técnica em inglês "Number must be greater than or equal to 1".
- Agendar uma sessão de futuro (dia seguinte) não permite Check-in; para concluir hoje foi preciso cancelar e reagendar para hoje.
- A seleção de 'Estorno' na janela de cancelar continua marcada depois que a janela se atualiza sozinha com os valores novos, mas o botão só informa a mudança quando se clica (a janela já mostra os valores atualizados antes do clique).
- Na ficha da Clara (app), o CPF aparece inteiro na tela Perfil (dado inventado).
- Nova venda de pacote com cliente que tem comanda aberta abre direto a comanda (sem as abas Pacote/Pré-pago); só pela URL ?nova=1&cliente=<id> aparece o formulário de venda.
- O link de assinatura do contrato só aparece uma vez na tela ("se perder, gere outro"); gerar outro cancela o anterior.

### O pré-pago, a venda de produto e o crédito interno

- Aviso do modal da agenda para pré-pago diz "Incluído no pré-pago de Drenagem Modeladora (sessão 1 de 2)"; a regra PP-07 só traz o exemplo do pacote.
- O botão pós-venda do pré-pago diz "Agendar a 1ª sessão agora?" e não "Agendar agora" (PP-06).
- Relatórios > Vendas não lista a venda toda a receber (Elisa, Limpeza x4 R$ 450; Protetor R$ 90) até haver pagamento; isso segue a VE-02 de Indicadores (só o pago é venda), então não é falha, mas confunde com o PDV, que mostra essas vendas.
- A conta da janela do estorno do crédito (CI-05) é em linhas (Vendido | Já usado | Volta à cliente), e na venda com bônus só aparece depois de escolher "Como o bônus sai?"; antes de escolher a janela não mostra a conta.
- O texto "Estornar esta venda de produto?" vale para a venda a receber parcelada (crediário com entrada) e a janela chama de "venda inteira R$ 270,00 (Pix R$ 60,00; R$ 210,00 a receber)"; não testei confirmar esse estorno.
- O dia 10/12 já tem consulta 'Check-in e iniciar' que avisa "faltam 47 min. Iniciar mesmo assim?" e a ficha de saúde obrigatória trava o Finalizar (4 respostas): confuso para quem só quer concluir um pré-pago, mas é regra de Atendimento.
- Em Equipe, "Atende clientes" aparece como uma caixa por unidade dentro de "UNIDADES", sem rótulo próprio (a unidade tem de ser marcada para a pessoa aparecer na agenda); fácil de perder.
- Não existe tela para desativar produto (catálogo de Atendimento ES-22/Q30 já registra).
- Venda pré-paga de 101 sessões gera uma ficha com 105 botões "Cancelar" e uma lista longa de sessões, sem recolher.

### O estorno, o CSV e o recibo, e os pagamentos no app da cliente

- Gil (cargo Teste SóFin: só Clientes Ver e Financeiro Gerenciar) vê 'Equipe' e 'Configurações' no menu lateral; não conferi se Equipe vem de permissão do cargo.
- Em Movimentações, a linha do pagamento da Fabi em 'Crédito 3x' mostra dentro da célula Pagamento o texto 'Não informada / Visa / Mastercard / Elo / Amex / Hipercard / Outras' (as opções do seletor de bandeira aparecem como texto).
- A janela do estorno do atendimento chama o lançamento 'Limpeza de pele E' na lista do Financeiro e 'Atendimento concluído' na ficha e na página do atendimento.
- A linha 'A taxa do Pix deste pagamento sai da conta' e a de pontos só aparecem cerca de 4 segundos depois de a janela abrir.
- Em Financeiro → A receber, o card 'Vence no período: R$ 1.000,00' conta um a receber 'Sem vencimento' (do estorno de entrada à vista).
- Para a venda de produto, a recusa do estorno só do dinheiro diz 'Diga se o produto voltou ao estoque.', diferente da frase do catálogo ('estorne a venda, dizendo se o produto voltou').
- Pacote com 1 sessão é recusado ('Um pacote tem pelo menos 2 sessões.').
- A janela de estorno do pacote da Elis avisa que saem 1.000 pontos dela e diz o saldo antes e depois (comportamento não coberto pela lista de regras).
- No Histórico → Pagamentos do app, o atendimento fechado em 'A receber' aparece como 'A pagar na unidade' com a etiqueta 'Pendente'.
- Fidelidade foi ligada na rede ([sim] Conferência E) para testar pontos: 1 ponto por R$ 1, 1 ponto = R$ 1, até 100%.

### O cartão, as maquininhas e as taxas

- Ficha da cliente, aba Histórico (Linha do tempo): os pagamentos aparecem só como "Débito" e "Crédito", sem bandeira, vezes nem maquininha (a aba Financeiro da mesma ficha mostra "Crédito Visa 2x"). Captura apps/web/.sim/f/capturas/MQ-15-historico-debora.png.
- Colar a tabela: linhas só de texto ("banana", "lixo qualquer") são ignoradas sem erro e sem aviso (tratadas como cabeçalho).
- Colar a tabela aceita 13x e 15x na lista "Vai preencher" mesmo com a maquininha em Automático (limite 12).
- Estorno guarda maquininha_id nulo (a maquininha aparece pelo lançamento de origem, estorno_de).
- Parcelas de uma venda estornada (6x) continuam com estornado=0/estornada_em vazio em recebiveis_do_cartao; não conferi se saem do A receber da operadora.
- Campo de prazo e de taxa aceitam digitação com máscara que descarta sinal e ponto ("-5" virou 5 dias, "30.5" virou 305).
- Taxa por parcela: o botão "Preencher" e o painel "Taxa por parcela (%)" não dizem "à vista, inclusive"; ver MQ-19.
- A mensagem "Salvo." e avisos de salvamento anteriores continuam na tela depois de novas edições (ex.: "Ficou salvo como está" persistente).
- A conta de cliente criada com acesso só aceitou entrar com a senha provisória e trocou na primeira entrada (update-password) normalmente.

### O Fechamento do dia

- O Fechamento de Fabio (Financeiro Ver) mostrou uma vez "Algo deu errado" no primeiro carregamento direto de /pdv?fechar=1; não reproduziu em 3 recargas nem pelo menu.
- O topo do PDV mostrou "1 venda a receber" quando eu não tinha usado Crediário nem A receber ("Hoje: R$ 4.460,00 recebidos · 4 comandas abertas · 1 venda a receber"); não investiguei a origem.
- Como a rede não tem produto nem pacote, só consegui vender Crédito interno e um procedimento pré-pago; o PDV oferece "Procedimento pré-pago | Crédito interno" na Nova venda.
- O Débito exige escolher a maquininha na Nova venda (botão "Vender por" fica desabilitado até escolher).
- Com Genoveva no Dinheiro, digitar valor negativo no contado do Dinheiro resulta em "—" na diferença (sem mensagem).
- No CSV, as linhas "não conferido" (3x, 1x) têm a coluna Diferença vazia, enquanto a tela diz "não conferido".
- Na Equipe, o clique em "Sem comissão de atendimento" na primeira linha abriu a pessoa errada (Genoveva, a Admin): gravei por engano "venda 50%" nela; ficou assim.
- O Fechamento do dia de 07/12 foi tentado com R$ 90.071.992.547.409,92 (recusado) e ficou sem fechar; 08/12 (20.000.000) e 09/12 (R$ 0,00) ficaram fechados pelo Caio na rede de teste.

### O Financeiro

- Com uma unidade só, o /admin/financeiro não mostra 'Por unidade' nem o campo Unidade no Novo lançamento; com duas aparecem (a FN-02 e a FN-17 não dizem que somem com uma).
- O link da aba Comissões leva ?tags= quando há tag marcada, embora a FN-08 diga que na aba Comissões o filtro não acompanha; a página de Comissões tem o próprio botão Tags.
- O CSV marca a conta a pagar cancelada como 'Estornado', enquanto a tela diz 'Cancelada'.
- Mesmo marcando 'Não usar — cobrar no atendimento' antes do procedimento, escolher o procedimento depois troca o campo 'Incluído' de volta para o pré-pago; o campo tem de ser mudado por último.
- O atendimento só finaliza com a ficha de saúde respondida (4 obrigatórias); a tela diz 'Faltam 4 respostas obrigatórias'.
- Depois de estornar o pagamento em dinheiro da Carla, a venda pré-paga volta a ficar R$ 200 a receber 'Sem vencimento' em vez de sumir.
- Em ?period=today o botão Exportar CSV não gerou download em /admin (timeout); com ?period=month gerou.
- Agenda: Paula Neves (agendamento de 11/12 08:00) ficou 'Agendado', sem o botão Iniciar atendimento, porque falta Confirmar agendamento; o plano de tratamento (FN-14) não foi exercitado.
- Resumo da rede: o cartão 'Por unidade' mostra Despesas R$ 1.530,00 para a Paulista e a tela da rede tem 'Despesas pagas (caixa)' R$ 1.350,00 antes de duas baixas; a diferença é só o tempo entre as capturas.

## A reprodução do fora da lista (R101, 10/12)

O Heitor respondeu "Os oito entram: reproduz e corrige o que se confirmar". Cada item foi refeito por um agente cético,
em produção, nas redes da conferência.

| Item | Veredito | O que se fez |
|---|---|---|
| 1. Contrato do pacote sem a forma | não reproduziu | o editor não apaga o campo ao salvar; ele some ao digitar com o campo selecionado |
| 2. Validade 0 do pacote em inglês | confirmado | corrigido: a recusa diz a validade mínima em português |
| 3. Agendamento a mais | não reproduziu | o script do agente rodou duas vezes; saiu a pergunta R104 (o aviso do próximo livre some) |
| 4. Bandeiras como texto | não reproduziu | era o innerText do seletor de bandeira |
| 5. Prazo da operadora | confirmado (só o prazo) | corrigido: o campo guarda o digitado e recusa o negativo e o dia quebrado |
| 6. CSV de hoje | não reproduziu | o botão fica desligado com a lista vazia |
| 7. Comissão na pessoa errada | não reproduziu | o clique caiu na linha da própria pessoa |
| 8. "Vence no período" | confirmado, mas é o que a FN-09 diz | pergunta R105; a lista A receber da rede sem "Sem vencimento" foi corrigida |
