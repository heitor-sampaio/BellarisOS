# Conferência 2, etapa 2: Automações (11/12/2026)

As 84 regras de `docs/catalogo/automacoes.md` (gatilhos, modelos, editor, ações, execução, campanhas e quem mexe) foram executadas uma a uma em produção (app.bellarisos.com), em 4 redes de teste ("[sim] Conferência 2 AU1" a "AU4"), por 4 agentes. Cada "não cumpre" foi refeito por outro agente, como na etapa 1.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 69 |
| Não cumpria, corrigida | 1 (ED-08) |
| Não testada | 14 |

Dos 3 "não cumpre" do primeiro agente:

- **ED-08** se confirmou e foi corrigida (princípio 7: "Tela que uma pessoa nova não entende sozinha é defeito"). O "Se" com uma regra sobre o que um passo anterior deixou mostrava no card "passos.avisar_a_equipe.avisados é maior que 0" e, no aviso do editor, 'a regra de "passos.avisar_a_equipe.avisados" está sem o valor com que comparar', enquanto o seletor dizia "Quantas pessoas avisou (Avisar a equipe)". Agora o card e o aviso usam o mesmo nome do seletor (`rotuloDoCaminho` recebe o fluxo). Prova: `apps/web/tests/automacoes-campo-de-passo-em-portugues.test.ts`.
- **CP-02** não se reproduziu. A campanha "numa data e hora" é recolhida pelo cron de hora em hora (`docs/regras/infra.md:251`), e o agente olhou às 19:38. Conferi no banco às 21:09: as duas campanhas agendadas (19:14 e 19:50) saíram na passagem das 20:02 e ficaram "Concluída".
- **CP-03**: o modelo "Pontos de fidelidade" existe, mas só aparece com o programa de fidelidade ligado (PG-02: com o programa desligado, nenhum sinal de pontos aparece). A rede AU4 não tinha ligado o programa. O catálogo não dizia isso; acertei o texto da CP-03.

## Não testadas

- GT-01: Conversa iniciada, mensagem recebida/enviada, conversa veio de anúncio e integração conectada/desconectada exigem WhatsApp/Meta (proibidos nesta conferência); os outros (check-in, remarcado, não compareceu, ficha alterada/arquivada/reativada, oportunidade etapa/ganha/perdida, plano proposto, pontos trocados, injetável, foto, estoque baixo, preço alterado, membro desativado/reativado, etc.) não deu tempo de exercitar.
- GT-03: Exige esperar 30 dias ou ter fato antigo; a tela não permite forjar data.
- GT-06: Exige sessão de suporte/conta da plataforma, proibida nesta conferência.
- MO-06: O ramo "cancelado/faltou/concluído não sai" (e o confirmado, que muda de situação antes do Se) exige agendar a mais de 1 dia e esperar o dia anterior; não é executável agora.
- MO-07: O disparo no dia 1 e o reenvio no mês seguinte exigem esperar o dia 1 e clientes sem atendimento há mais de 60 dias, impossível no teste.
- AX-01: A tela não permite salvar um Mandar mensagem sem canal (o seletor não tem opção vazia), e não há automação antiga sem canal; não consegui montar o caso.
- AX-06: Exige número de WhatsApp conectado (a rede não tem caixa e não pode ter).
- AX-07: O fato de conversa exige conversa de WhatsApp/Instagram; a rede não tem canal.
- EV-12: Bloquear a rede é ato da plataforma (apps sistema/suporte, plano/cobrança), proibido nesta conferência; a dona não tem tela para bloquear a própria rede.
- RX-06: Exige deixar ilegível o registro do fato (agendamento, cliente, oportunidade apagados); não achei pela tela como excluir nenhum deles (o menu Ações da oportunidade não abriu para mim) e não gravo no banco por fora.
- CP-05: Exige aparelho registrado (push/FCM) e uma ficha em duas redes; o navegador de teste devolveu Notification.permission 'denied' e a tela não oferece como ligar os avisos. Duas passagens simultâneas do envio não se provocam pela tela.
- QM-04: Exige mudar o plano da rede, e a rede está no teste grátis (proibido mexer no plano).
- QM-05: Exige sessão de suporte da plataforma, proibida nesta conferência.
- QM-06: Exige sessão de suporte da plataforma, proibida nesta conferência.

## Fora da lista

O que os agentes viram e não é regra do bloco está em `docs/para-o-heitor.md`, seção 73.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| AU-01 | AU1 | Cumpre |
| AU-02 | AU1 | Cumpre |
| GT-01 | AU1 | Não testada |
| GT-02 | AU1 | Cumpre |
| GT-03 | AU1 | Não testada |
| GT-04 | AU1 | Cumpre |
| GT-05 | AU1 | Cumpre |
| GT-06 | AU1 | Não testada |
| GT-07 | AU1 | Cumpre |
| GT-08 | AU1 | Cumpre |
| GT-09 | AU1 | Cumpre |
| GT-10 | AU1 | Cumpre |
| GT-11 | AU1 | Cumpre |
| MO-01 | AU1 | Cumpre |
| MO-02 | AU1 | Cumpre |
| MO-03 | AU1 | Cumpre |
| MO-04 | AU1 | Cumpre |
| MO-05 | AU1 | Cumpre |
| MO-06 | AU1 | Não testada |
| MO-07 | AU1 | Não testada |
| ED-01 | AU2 | Cumpre |
| ED-02 | AU2 | Cumpre |
| ED-03 | AU2 | Cumpre |
| ED-04 | AU2 | Cumpre |
| ED-05 | AU2 | Cumpre |
| ED-06 | AU2 | Cumpre |
| ED-07 | AU2 | Cumpre |
| ED-08 | AU2 | Não cumpria: corrigida |
| ED-09 | AU2 | Cumpre |
| ED-10 | AU2 | Cumpre |
| AX-01 | AU2 | Não testada |
| AX-02 | AU2 | Cumpre |
| AX-03 | AU2 | Cumpre |
| AX-04 | AU2 | Cumpre |
| AX-05 | AU2 | Cumpre |
| AX-06 | AU2 | Não testada |
| AX-07 | AU2 | Não testada |
| AX-08 | AU2 | Cumpre |
| AX-09 | AU2 | Cumpre |
| AX-10 | AU2 | Cumpre |
| AX-11 | AU2 | Cumpre |
| AX-12 | AU2 | Cumpre |
| EV-01 | AU3 | Cumpre |
| EV-02 | AU3 | Cumpre |
| EV-03 | AU3 | Cumpre |
| EV-04 | AU3 | Cumpre |
| EV-05 | AU3 | Cumpre |
| EV-06 | AU3 | Cumpre |
| EV-07 | AU3 | Cumpre |
| EV-08 | AU3 | Cumpre |
| EV-09 | AU3 | Cumpre |
| EV-10 | AU3 | Cumpre |
| EV-11 | AU3 | Cumpre |
| EV-12 | AU3 | Não testada |
| RX-01 | AU3 | Cumpre |
| RX-02 | AU3 | Cumpre |
| RX-03 | AU3 | Cumpre |
| RX-04 | AU3 | Cumpre |
| RX-05 | AU3 | Cumpre |
| RX-06 | AU3 | Não testada |
| RX-07 | AU3 | Cumpre |
| RX-08 | AU3 | Cumpre |
| CP-01 | AU4 | Cumpre |
| CP-02 | AU4 | Cumpre (conferida depois das 20h) |
| CP-03 | AU4 | Cumpre com a fidelidade ligada (catálogo acertado) |
| CP-04 | AU4 | Cumpre |
| CP-05 | AU4 | Não testada |
| CP-06 | AU4 | Cumpre |
| CP-07 | AU4 | Cumpre |
| CP-08 | AU4 | Cumpre |
| CP-09 | AU4 | Cumpre |
| PU-01 | AU4 | Cumpre |
| PU-02 | AU4 | Cumpre |
| PU-03 | AU4 | Cumpre |
| PU-04 | AU4 | Cumpre |
| PU-05 | AU4 | Cumpre |
| PU-06 | AU4 | Cumpre |
| PU-07 | AU4 | Cumpre |
| QM-01 | AU4 | Cumpre |
| QM-02 | AU4 | Cumpre |
| QM-03 | AU4 | Cumpre |
| QM-04 | AU4 | Não testada |
| QM-05 | AU4 | Não testada |
| QM-06 | AU4 | Não testada |
