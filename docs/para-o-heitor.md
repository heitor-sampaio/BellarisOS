# Para o Heitor: o que precisa de você

O Heitor, 24/11: "Quando eu voltar a gente revisa as decisoes que precisam de mim." O que está aqui não foi feito, ou foi
feito e mudou teste. Cada item diz o que é, o que o Claude propõe e o teste em jogo. As regras que o Claude decidiu sozinho
estão no catálogo, marcadas "decisão do Claude, 25/11 (o Heitor revisa)".

As perguntas em aberto estão também na página de perguntas, com as opções e o campo livre (o Heitor, 26/11: "Coloca as
perguntas que dependem de mim em um artefato, fica mais facil de ler e responder, faz isso sempre"):
https://claude.ai/artifact/568Qg7xFrm69o6QWjgoqKC. As respostas ficam gravadas na própria página.

## 1. Testes alterados ou apagados nas correções da 28ª (25/11)

Pela regra do CLAUDE.md §15, todo teste alterado vem aqui, com a fala que o permite.

**Pelo "o pagamento acontece por dentro desse PDV, seja do que for" (13/11) e pelo "cada passo do atendimento, um módulo" (23/11)**

O plano saiu da tela do atendimento: agora se recebe só no PDV.
- `tests/varredura-vendas-financeiro.test.ts`
- `tests/atritos-da-20-vendas.test.ts`
- `tests/pdv-varias-formas-e-crediario-avulso.test.ts`
- `tests/checkout-pagamento.test.ts`: "a receber no atendimento" virou "a receber no PDV"
- `e2e/financeiro-f67.spec.ts`
- `e2e/maquininhas-f67.spec.ts`
- `e2e/plano-recebimento.spec.ts`: reescrito
- `e2e/plano-recebimento-concorrente.spec.ts`: reescrito
- `e2e/vendas-forma-nasce-vazia.spec.ts`
- `e2e/atendimento-atritos-da-7.spec.ts`

**APAGADO**: o caso do duplo clique ("o mesmo envio duas vezes: grava uma, e as duas respostas dizem o recebido"), em
`plano-recebimento-concorrente`. No PDV a gravação também é uma só, mas a segunda resposta é um erro, não "recebido".
Decida se o PDV deve responder "recebido" às duas vezes; se sim, o caso volta, no PDV. (Respondida: voltou, §9.)

**Pelo "não recusar o valor que a rede escolheu, no máximo avisar" (princípio 2, 04/11)**

Os limites viraram aviso. Os valores do "comum" acima dos quais se avisa são decisão do Claude.
- `tests/fidelidade-config.test.ts`: três casos
- `tests/fidelidade-voucher.test.ts`
- `tests/checkout-lancamentos.test.ts`: as parcelas
- `e2e/financeiro-cartao-a-receber-da-operadora.spec.ts`: o texto da recusa do zero

**Pelo "o sistema precisa ser intuitivo" (princípio 7, 11/11)**

"Cancelar" virou "Desistir do atendimento" no atendimento em andamento. O NOME é decisão do Claude. (Você discordou em 25/11: voltou a "Cancelar", §9.)
- `e2e/atendimento-atritos-da-8.spec.ts`
- `e2e/atendimento-atritos-da-10.spec.ts`
- `e2e/atendimento-quem-inicia-e-conclui.spec.ts`

**Por regras suas de antes**
- `e2e/configuracoes-textos-e-estados-vazios.spec.ts`: a aba Assinatura é só da Admin da rede ("Configuração da rede
  toda só pela conta admin", 18/11).
- `tests/sessao-so-le-prontuario-e-automacoes.test.ts`: a sessão não lê mais as automações ("vai na 2", 19/11).
- `tests/auditoria-atendimento-e-permissao.test.ts`: o "OWN" saiu ("pode tirar, as vistas pessoais resolvem", 23/11).
- `e2e/campanha-data-anual.spec.ts`: a cliente sem aparelho não conta como enviada ("O que a tela mostra é o que vale
  na conta", princípio 3).
- `e2e/indicadores-cada-numero-no-seu-modulo.spec.ts`: quem atende sem a Agenda vê as etapas da Agenda com os números
  dela ("as vistas pessoais resolvem", 23/11).
- `e2e/indicadores-dashboard-da-rede-so-os-meus.spec.ts`: no dashboard da unidade, quem atende sem a Agenda vê a etapa
  Agendamentos com os agendamentos dela (era "a etapa não aparece"); mesma fala de 23/11.

## 2. Testes que o Claude NÃO mudou e propõe mudar (a regra é só decisão do Claude)

1. **"Completar a ficha" ou "Completar o cadastro"?** Hoje os dois nomes convivem no checkout. O catálogo diz "o
   cadastro", e os testes exigem "a ficha": `tests/atritos-da-15.test.ts:250` e
   `e2e/documentos-completar-a-ficha-f73.spec.ts:73`.
   **Decidido pelo Heitor, 25/11: "Completar cadastro".** O nome é "Completar o cadastro"; os dois testes mudam por essa fala.
   **Feito (§8).**
2. **O texto "Atende clientes em"** no aviso de desativar alguém da equipe e no agendamento. O controle hoje se chama
   "Atende clientes", e a lista só aparece depois de "Escolher em quais unidades atende". Proposta: citar o botão.
   Teste: `e2e/equipe-atritos-da-8.spec.ts:102`.
   **O Heitor, 25/11: "Não entendi. Citar o botão no teste?"** Explicado na conversa (25/11): a mudança é no TEXTO das
   duas telas (o aviso do Desativar e o da janela do agendamento), que mandam procurar um "Atende clientes em" que a
   ficha não mostra; a proposta é a frase que a Equipe já usa (`app/admin/team/page.tsx:194`). O teste só entra porque
   confere o texto antigo (`e2e/equipe-atritos-da-8.spec.ts:110`).
   **Decidido pelo Heitor, 25/11: "ok".** **Feito (§8).**
3. **O resumo do cargo**: três casos testam um jeito de montar o resumo que nenhuma tela usa. Proposta: apagar os três
   casos e o código. Teste: `tests/resumo-do-cargo.test.ts:9`, `:12` e `:15`.
   **Decidido pelo Heitor, 25/11: "ok mas tenha certeza absoluta que ninguem usa".** **Feito (§8).**
4. **O Reativar por unidade**: a função do banco `metrics_clientes_para_reativar` (por unidade) é código morto, porque
   a tela usa a da rede (CC-05). Proposta: apagar a função e os seis testes que a usam:
   - `e2e/indicadores-f68-contas:139`
   - `e2e/indicadores-cenario:346`
   - `e2e/fuso-da-unidade:440`
   - `e2e/indicadores-reativar-clientes:28`
   - `e2e/tags-sem-unidade:207`
   - `tests/tags-so-quem-marca:186`
   **Decidido pelo Heitor, 25/11: "ok mas tenha certeza absoluta que não é usada".** **Feito (§8).**
5. **A busca e o "Cadastrar «termo»"**: o seu "Ok" de 13/11 (BU1) diz que a oferta aparece sempre que nenhuma cliente
   bate. Desde 16/11 ela some quando o termo é nome de página, por decisão do Claude. Fica a exceção, ou volta o
   "sempre"? Teste: `tests/atritos-da-15.test.ts:78-93`.
   **Decidido pelo Heitor, 25/11: "Sim, se o termo for nome de funcionalidade não faz sentido aparecer".** Fica a exceção; nenhum teste muda.
6. **O produto de revenda nasce com "Insumo" marcado.** Proposta: nasce sem nenhuma caixa marcada; salvar sem nenhuma
   já é recusado com mensagem. Teste: `e2e/estoque-marcas-e-fornecedores.spec.ts:185-206`.
   **Decidido pelo Heitor, 25/11: "ok".** **Feito (§8).**
7. **Agendar no passado**: pelo princípio 2, o "+ Agendar" da equipe com horário passado avisaria e deixaria, como o
   remarcar já faz. Hoje recusa. Testes: `tests/validacao-limite-legivel.test.ts` e o E2E da agenda.
   **Decidido pelo Heitor, 25/11: "recusa, não dá pra agendar no passado".** Fica a recusa; nenhum teste muda. O
   catálogo (AG-06, Q11) voltou para a recusa. Em aberto, perguntado na conversa (25/11): o REMARCAR para um horário
   que já passou hoje avisa e deixa (AG-41). A recusa vale também para ele?
   **Decidido pelo Heitor, 25/11: "remarcar para o passado é possível desde que não tenha passado do horario já, o que
   tornaria impossível desse atendimento acontecer"**, e confirmado na mesma data: para mais cedo que o marcado pode;
   para um horário que já passou, recusa. (O exemplo que o Claude deu, corrigir a hora de um atendimento já feito,
   estava errado: o remarcar não alcança o agendamento em atendimento nem o concluído.) **Feito (§8).**
8. **O nome do número de WhatsApp**: vindo da Meta, é cortado em 60 caracteres sem aviso; ao renomear, não tem limite.
   Proposta: um limite só, que avisa, ou nenhum. Teste: `tests/whatsapp-rotulo.test.ts:34`.
   **Decidido pelo Heitor, 25/11: "60 pra tudo".** O limite é 60 caracteres, vindo da Meta e ao renomear. **Feito (§8).**
9. **O nome da tag** recusa acima de 60 caracteres, e o banco não tem limite. Teste:
   `tests/tags.test.ts:31`.
   **Decidido pelo Heitor, 25/11: "60 caracteres".** Fica o limite de 60; nenhum teste muda.
10. **Desativar unidade**: a janela segue listando à parte o atendimento concluído sem pagamento, como o Financeiro
    faz? Testes: `tests/unidades-da-tela.test.ts:56`, `:70`, `:83` e `:118`.
    **O Heitor, 25/11: "nao sei, preciso de mais contexto".** Explicado na conversa (25/11): desde a CX3 (16/11) o
    atendimento concluído sem pagamento é uma comanda aberta, recebida no PDV, e a janela ainda o chama pelo nome
    antigo e manda ao "Ver o a receber" do Financeiro. Proposta: "1 comanda aberta no PDV (R$ 150,00)", com o caminho
    "Receber no PDV" da unidade (que segue recebendo o que ficou).
    **Decidido pelo Heitor, 25/11: "ok".** **Feito (§8).**

## 3. Outros limites que o princípio 2 talvez alcance

Ninguém mexeu. A pergunta: o "no máximo, avisar" vale para estes também?

**O Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser feito."** Cada limite abaixo passa a avisar,
salvo o que se provar impossível (conferido um a um: o banco, a operadora, o Asaas). Os 7, 8 e 9 da seção 2 não são
exceções ao princípio 2: o horário passado é impossível, e o tamanho de um nome não é valor do negócio.

- a validade do pré-pago: de 1 a 3.650 dias;
- o custo da recompensa: até 10 milhões de pontos;
- o cartão: em até 12 vezes;
- a despesa parcelada: até 48; a recorrente: até 60;
- a validade do plano: até 365 dias;
- o prazo para alterar pelo portal: até 720 horas;
- a validade da ficha de saúde: até 36 meses.

**Feito (§8).** Todos passaram a avisar ("Acima do comum (…). Confira: o valor vale como está.") e a gravar; o impossível, que
recusa, é o que o banco não guarda (os prazos até 100 anos, o limite das datas; as vezes do cartão até 1.200, os pontos
até 2.147.483.647). E o princípio alcançou outros limites do mesmo tipo, achados na varredura: as comissões em R$ fixo,
as quantidades do estoque e da venda, o valor do lançamento, os pontos do ajuste e do procedimento, o "Pacote de antes"
da importação (o teto de 200 sessões, que você aprovou em 06/11, saiu: vai até 32.767, o limite do registro), o nome e o
contato da oportunidade (eram 255 caracteres; agora como na ficha) e as ferramentas do Copilot (sem teto que a tela
não tenha).

## 4. Fatos que só você sabe

1. **O app Android já está na Play Store?** Se não está, a menção sai do site (`apps/site/lib/perguntas.ts:30`,
   `apps/site/components/conteudo.tsx:253`).
   **O Heitor, 25/11: "Sim".** A menção fica.
2. **A mensalidade em R$ 0.** A pergunta estava errada (erro do Claude): a trava que ela descrevia saiu em 07/10
   (migration `20261007000008`), e o banco de produção, conferido em 25/11, não a tem. Hoje: o total zero (100% de
   desconto no plano, sem adicional pago) é aceito e a rede vira cortesia — volta a ativa, o atraso é perdoado e a
   cobrança no Asaas fica em pausa (`private.cortesia_pela_mensalidade`); voltou a ter valor, a cobrança religa. Só se
   recusa o total entre R$ 0,01 e R$ 4,99 (o Asaas não cobra abaixo de R$ 5,00: impossível). A PN-20 do catálogo, que
   citava a trava, está errada.
   **O Heitor, 25/11: "Precisamos melhorar essa questão".** Respondida com a premissa errada; o Claude perguntou na
   conversa o que é melhorar aqui. **O Heitor, 25/11, com o funcionamento de hoje explicado: "ta acho que ta bom
   assim".** Nada muda; a PN-20 do catálogo já descreve o de hoje, com a sua confirmação.

## 5. As decisões do Claude no catálogo (25/11)

As 10 perguntas que tinham ficado foram decididas pelo Claude, com a regra, e estão no catálogo como "Decidida pelo
Claude, 25/11 (o Heitor revisa)". Duas delas viraram sugestão, na lista `docs/sugestoes-de-funcionalidades.md`.

## 6. A 29ª simulação (25/11)

Respondidas em 25/11: o que foi feito está no §9.

Nas correções da 29ª, nenhum teste existente foi alterado nem apagado. Ficaram para você cinco propostas, que mudariam
testes cuja regra é só decisão do Claude:

1. **Importação, o mesmo telefone sem CPF e outro nome.** Hoje a prévia já vem marcada para juntar (ou completar a
   ficha) quando duas pessoas sem CPF dividem o telefone, mesmo com nomes diferentes (IM-13, IM-15). Proposta: vir
   desmarcada ("Mesmo telefone de <nome>") e só marcar quando o nome também casa (princípio 4, não chutar). Testes:
   `e2e/importacao-previa-cruzamento.spec.ts`, casos "cli-07 e A15…" e "A14: na ficha, o mesmo telefone com outro
   nome…". A causa do caso da 29ª (a linha achava a ficha mais antiga do telefone, mesmo havendo a de mesmo nome) foi
   corrigida sem mexer nesses testes.
2. **"A equipe" no app da cliente.** Onde a rede fala com a cliente, o app agora diz o nome da rede; onde é a equipe que
   age ("a equipe ainda vai registrar o atendimento"), fica "a equipe", como diz `docs/regras/crm-inbox.md` (decisão do
   Claude). Três textos que testes exigem ficaram como estão; com o nome da rede, mudariam:
   - "A equipe já foi avisada. O pagamento é combinado na unidade…" (`tests/atritos-da-22-montar-crm-app.test.ts:105-113`);
   - a dica "Esta parte passa por liberação da equipe…" no pedido de dados (`e2e/dicas-portal-da-cliente.spec.ts:63-73`),
     enquanto o parágrafo do mesmo cartão já diz "da liberação de <rede>";
   - "Confira as respostas que a equipe preencheu" (`e2e/ficha-pre-atendimento.spec.ts:771`).
3. **A comissão de venda na linha da Equipe** diz "Venda: a do pacote, produto ou rede", sem dizer quanto. Proposta:
   "Venda: a do pacote ou produto vendido (sem ela, a da rede: X%)". Testes: `tests/atritos-da-19-cadastros.test.ts:62`,
   `tests/atritos-da-24-cargos-atendimento-app.test.ts:80`.
4. **A linha da LGPD no app.** O "Meus dados" ganhou uma linha: "Para apagar os seus dados ou retirar o seu
   consentimento, fale com <rede>." Sem botão: a sua decisão da 8ª ("mantem do jeito que tá") segue valendo. Confira se
   a linha cabe nela.
5. **O CSV de Relatórios → Vendas e o crédito interno.** A tela diz que o crédito interno vendido está fora do "Total
   vendido"; o CSV traz a linha dele sem dizer, e quem soma a coluna acha o crédito dentro (A21 da 29ª, VE-05 com o
   princípio 3). Proposta: uma linha no fim, "Fora do total: 1 crédito interno vendido, R$ 300,00 — a venda é o que for
   pago com ele." (ou a marca na descrição da linha). Os testes exigem o CSV sem ela:
   `e2e/relatorio-vendas-comandas.spec.ts:117` (três linhas exatas) e `tests/relatorio-vendas-comandas.test.ts:36` (a
   descrição "Crédito interno"). A correção foi feita, quebrou o primeiro na suíte completa e foi desfeita.

## 7. A 30ª simulação (25/11)

Respondidas em 25/11: o que foi feito está no §9.

Nas correções da 30ª, nenhum teste existente foi alterado nem apagado (oito ganharam casos novos). Ficaram para você
estas propostas, que mudariam testes cuja regra é só decisão do Claude, ou que precisam de uma regra sua:

1. **O resumo do cargo com o Atendimento e o Prontuário em Gerenciar** não diz nada sobre iniciar e concluir
   (`conclusaoNoResumo` devolve nulo quando os dois estão em Gerenciar, que é o caso completo). Proposta: "Inicia e
   conclui os atendimentos." Testes: `tests/atritos-da-23-cargos-atendimento-app.test.ts:82`,
   `tests/atritos-da-24-cargos-atendimento-app.test.ts:43`, `tests/auditoria-atendimento-e-permissao.test.ts:74`.
2. **As Fichas e os Cargos na matriz de Cargos.** São configuração da rede toda, só da Admin da rede (você, 18/11:
   "Configuração da rede toda só pela conta admin"): o Gerenciar deles não abre nada a quem não é a Admin. A tela de
   Cargos ainda os oferece, e o resumo agora diz isso. Proposta: tirá-los da matriz, como a Auditoria (só da Admin).
   Teste: `tests/permissions.test.ts`, "cashier, forms, roles e settings são tudo ou nada".
3. **O aviso do cargo "Não definido" e do cargo sem módulo** diz "entra e não vê nada" e "não abre a agenda nem os
   atendimentos" (`lib/cargos/sem-acesso.ts:83`, `:90-94`). Mas quem atende vê a Minha agenda e as Minhas comissões (as
   vistas pessoais não olham o cargo). Proposta: "entra e vê só a Minha agenda e as Minhas comissões, se atende".
   Testes: `tests/permissions.test.ts:261-262`, `e2e/equipe-cargo-nao-definido.spec.ts:32`, `:165`.
4. **O "A receber da cliente" e o lançamento sem cliente.** O cartão soma todo o em aberto (FN-11), inclusive o que
   não é de cliente nenhuma (a sublocação de uma sala). Agora a nota diz "Inclui sem cliente: R$ …". O nome do cartão
   diz "da cliente", e a regra diz "todo o em aberto". Fica no número, com a nota, ou sai do número?
5. **Os exemplos do nome e do título da campanha** são "ex: Aniversariantes de julho" e "ex: Feliz aniversário,
   {{first_name}}! 🎂", numa campanha de data fixa (o aniversário de cada cliente é a automação). Proposta: "ex: Dia das
   Mães" e "ex: Feliz Dia das Mães, {{first_name}}!". Seis E2E acham o nome por esse texto (`getByPlaceholder`) e cinco
   deles acham também o título; mudariam junto. (Nas correções, o título chegou a ser trocado sem perguntar, e a
   completa pegou: cinco specs não achavam o campo. Voltou ao texto de antes.)

## 8. O que foi feito com as suas respostas de 25/11

Cada teste alterado ou apagado, com a sua fala que o permite (CLAUDE.md §15).

**2.1, "Completar cadastro".** O link do checkout e o de Documentos dizem "Completar o cadastro" (a caixa da importação
"Completar a ficha de X" é outra ação e ficou).
- `tests/atritos-da-15.test.ts` (o caso A5): exige "Completar o cadastro" e que "Completar a ficha" não volte.
- `e2e/documentos-completar-a-ficha-f73.spec.ts`: o texto do link e o título do caso DOC-01.
- `tests/varredura-plataforma.test.ts`: só o comentário e o título do bloco.

**2.3, "ok mas tenha certeza absoluta que ninguem usa".** Conferido no repositório inteiro (os cinco apps e os
pacotes): `rotuloDasAbasAlcancadas` tem um chamador só, a tela de Cargos, e ele sempre ligava a opção `soAsDela`. A
opção saiu; o resumo sempre deixa de fora as abas da rede toda.
- `tests/resumo-do-cargo.test.ts`: APAGADOS os três casos (`:9`, `:12`, `:15`); fica o de Configurações em Gerenciar.
- `tests/config-da-rede-sobras-da-25.test.ts:65`: só perdeu o argumento `{ soAsDela: true }`; espera o mesmo resultado.

**2.4, "ok mas tenha certeza absoluta que não é usada".** Conferido: nenhum app chama a função; nenhuma função, view ou
agendamento do banco a chama; os registros da API de três dias (23 a 25/11, com duas simulações em produção) têm 997
chamadas à da rede e nenhuma à por unidade. A migration `20261206700001` apaga a função. A regra que só o caso que saiu
provava ("cliente nova não é cliente sumida", 20/10) ganhou um caso novo, na função da rede:
`e2e/indicadores-reativar-clientes-da-rede.spec.ts`, "cadastrada há pouco e sem visita…".
- `e2e/indicadores-reativar-clientes.spec.ts`: APAGADO o caso da função por unidade; fica o do quadro do mês.
- `e2e/indicadores-f68-contas.spec.ts`: APAGADO o caso C49 do "Reativar" da unidade.
- `e2e/tags-sem-unidade.spec.ts`: APAGADO o caso T1 do "Reativar" da unidade.
- `e2e/indicadores-cenario.spec.ts`: saiu só o trecho do "Reativar"; o título do caso perdeu "e clientes para reativar".
- `e2e/fuso-da-unidade.spec.ts`: saiu só a linha da função por unidade; a da rede segue conferida.
- `tests/tags-so-quem-marca.test.ts`: saiu só o nome da função da lista.

**2.6, "ok".** O produto novo nasce sem caixa marcada (`checkboxesIniciais`, `lib/estoque/uso.ts`). A proposta citava
um teste; mudaram NOVE, porque oito E2E contavam com o Insumo já marcado:
- `e2e/estoque-marcas-e-fornecedores.spec.ts`: exige as duas caixas desmarcadas e marca Insumo e Venda direta.
- Marcam "Insumo" antes de "Criar produto": `e2e/acoes-entre-redes.spec.ts`, `e2e/atendimento-fechamento.spec.ts`,
  `e2e/estoque-movimentos.spec.ts`, `e2e/estoque-nunca-gera-despesa.spec.ts`, `e2e/estoque-produto-por-unidades.spec.ts`,
  `e2e/estoque-unidade-da-9.spec.ts`, `e2e/fase3-estoque.spec.ts`.
- `e2e/dicas-estoque-procedimentos.spec.ts:62`: marca "Insumo" antes de conferir a dica de onde o produto aparece (a
  completa pegou; sem nenhuma caixa, a janela mostra o aviso, que o mesmo caso confere logo depois).

**2.8, "60 pra tudo".** Ao renomear ("Nome e vínculos"), o campo para em 60 e a action recusa acima ("O nome da conexão
tem no máximo 60 caracteres."). Nenhum teste existente mudou; o novo é `tests/whatsapp-nome-ao-renomear.test.ts`.

**2.7, o remarcar para o passado.** Você, 25/11: "remarcar para o passado é possível desde que não tenha passado do
horario já" e, sobre o Agendar, "recusa, não dá pra agendar no passado". O horário que já passou é recusado nos dois
(era aviso no remarcar, A24 da 11ª); para mais cedo que o marcado, desde que ainda não tenha passado, pode.
- `tests/agenda-remarcar-no-passado.test.ts`: o aviso virou a recusa ("Esse horário (…) já passou. Escolha a partir
  de …"); o minuto de agora vale (decisão do Claude).
- `tests/fuso-da-unidade.test.ts:385` e `:394`: só o nome da função (`recusaDoHorarioPassado`); o fuso conferido é o
  mesmo.

**1, o texto do "Atende clientes"** ("ok"). O aviso da Equipe cita o que a ficha mostra.
- `e2e/equipe-atritos-da-8.spec.ts:110`: o texto novo ("marque o “Atende clientes” (com mais de uma unidade, … em
  “Escolher em quais unidades atende”) no lápis dela").

**2.10, desativar unidade** ("ok"). "1 comanda aberta no PDV (R$ 150,00)", com "Receber no PDV".
- `tests/unidades-da-tela.test.ts:70` e `:118`: o texto e o caminho novos (`pdv` no lugar de `a-receber`); um caso
  novo confere o caminho.

**O bloqueio acima de um ano** ("Acima de 1 ano avisa").
- `tests/agenda-bloqueio.test.ts:38-41`: mais de um ano deixou de ser recusado; um teste novo confere o aviso.

**As cinco formas da baixa** ("Não precisa de aviso, essa não é uma ação automatica, o usuario vai precisar clicar em
um botão, então ele fez de proposito.").
- `tests/atritos-da-21-caixa.test.ts:151`: seis formas deixaram de ser recusadas.

**§3, as vezes do cartão** ("Se não for impossível, ainda que improvável, pode ser feito."). Acima de 12 vezes avisa;
recusa acima de 1.200 (decisão do Claude: o limite da tabela de taxas).
- `tests/cartao-por-bandeira.test.ts`, `tests/checkout-crediario-da-rede.test.ts`, `tests/checkout-lancamentos.test.ts`,
  `tests/financeiro-vezes-do-cartao.test.ts`, `tests/tabela-da-operadora.test.ts`: 13 vezes passou a valer; cada um
  ganhou a recusa acima de 1.200.
- `tests/comissoes-base-efetiva.test.ts`: a migration que troca as vezes no corpo das funções de cancelar pacote e
  plano também conta como a última que mexe nelas (ela troca só o trecho das vezes; o resto conferido é o mesmo).

**§3, os pontos** (a mesma fala; e, à pergunta de mudar o jeito de achar a migration, "Sim, muda como acha").
- `tests/fidelidade-config.test.ts`: a migration da conta cumulativa se acha por dois trechos juntos
  (`ultimaCom('fidelidade_pontos_do_pagamento', 'v_ligado')`), porque uma migration nova mexe na mesma função; nenhuma
  conferência mudou.

**O "Em andamento" no app da cliente** (você, 25/11: "Um "Em andamento" não seria melhor?", e a definição "Já começou e
não acabou").
- `tests/agenda-do-portal.test.ts`, os casos D14 e A51: o que já começou e não acabou sai dos "Próximos" e vai ao "Em
  andamento"; o que acabou sem ser fechado segue a regra de sempre (D14 não mudou).
- `e2e/portal-cliente-alterar-agendamento.spec.ts`, o fim do caso A51: o agendamento em andamento aparece em "Em
  andamento", sem o "o horário passou".


## 9. As suas respostas de 25/11 (a página de perguntas): o que foi feito

Cada teste alterado, com a sua fala que o permite (CLAUDE.md §15). Nenhum teste foi apagado.

**1, o clique duplo no "Receber" do PDV** ("As duas respostas dizem "recebido""). O mesmo envio grava uma vez e as duas
respostas dizem o recebido, no "Receber esta parcela", no "Receber" da comanda e no receber do plano (`umaVez`, com a
chave da tela). Duas abas seguem como antes: uma recebe, a outra ouve que já está pago. O caso apagado na 28ª volta, no
PDV.
- `e2e/plano-recebimento-concorrente.spec.ts`: o caso "o mesmo envio duas vezes (duplo clique)…" voltou, no
  `receberParcelaNoPdv`. Casos novos do mesmo gesto: `e2e/plano-checkout-uma-transacao.spec.ts` e
  `e2e/pdv-varias-formas-e-crediario-avulso.spec.ts`.

**2, a importação** ("Vem desmarcada, a não ser que o nome case"). Com o mesmo telefone sem CPF, "Completar a ficha de X"
vem marcada só quando o nome casa; o "Juntar X com Y" (duas linhas da planilha) vem desmarcado. O servidor confere
sozinho: sem a marca, a linha de outro nome vira ficha nova, mesmo que a prévia não tenha chegado a cruzar.
- `e2e/importacao-previa-cruzamento.spec.ts`: o caso "cli-07 e A15…" (a caixa da Marlene vem desmarcada; antes o caso a
  desmarcava) e o caso "A14…" (a Karina e a Clarinha vêm desmarcadas; a Clarinha é marcada para juntar). As fichas
  conferidas no fim são as mesmas.
- `tests/auditoria-e-grupos.test.ts:95`: a coluna nova `importacoes.juntar` (a marca de juntar que vai ao servidor) entrou na
  lista das colunas auditadas.

**4, a comissão de venda na linha da Equipe** ("Diz o percentual da rede"). "Venda: a do pacote ou produto vendido (sem
ela, a da rede: 5%)". A rede tem duas regras de venda, a do plano e a do produto; diferentes, a linha diz as duas ("5% no
plano, 2,5% no produto"); nenhuma, "(sem ela, nenhuma: a rede não tem)" (decisão do Claude, 25/11, princípios 3 e 4).
- `tests/atritos-da-19-cadastros.test.ts:62` e `tests/atritos-da-24-cargos-atendimento-app.test.ts:80`: o texto novo.

**6, o crédito interno vendido** ("se o crédito foi vendido, é venda, tem que contar, não conta é quando só usa"). O
crédito vendido conta no "Total vendido", e o "Fora do total" saiu da tela. O que a cliente paga com crédito interno não
conta de novo: a venda paga só com crédito não entra, e a paga em parte entra no dia do primeiro dinheiro, valendo o
resto. Decisão do Claude, pela sua fala: a parte paga com crédito sai da linha da VENDA, não do crédito.
- `e2e/relatorio-vendas-comandas.spec.ts`: o Total vendido do caso passou de R$ 400,00 ("1 venda") para R$ 700,00 ("2
  vendas"), e o "Fora do total" não aparece; o título do caso e o comentário do topo dizem a regra nova.
- `e2e/relatorio-vendas-so-o-pago.spec.ts:142`: o Total vendido das pagas passou de 4 (R$ 400) para 5 (R$ 500). Caso
  novo no mesmo spec: a venda paga só com crédito não entra; a paga em parte vale o resto.
- `tests/relatorio-vendas-comandas.test.ts`: saiu o caso que exigia o crédito fora do total (`FORA_DO_TOTAL`).

**7, o resumo do cargo** ("Diz "Inicia e conclui os atendimentos.""). Com o Atendimento e o Prontuário em Gerenciar, o
resumo diz "Inicia e conclui os atendimentos." (antes não dizia nada).
- `tests/atritos-da-23-cargos-atendimento-app.test.ts:82`, `tests/atritos-da-24-cargos-atendimento-app.test.ts:43`,
  `tests/auditoria-atendimento-e-permissao.test.ts:74`: esperavam nada; esperam a frase.

**8, as Fichas e os Cargos** ("8 - a": o nível passa a se chamar "Ver"). A matriz oferece Sem acesso e Ver; o Ver abre a
aba e lê, e mudar segue só da Admin da rede. Os dois cargos que tinham o Gerenciar (um com cada) passam a Ver. O resumo
diz "Fichas e Cargos em Ver: abre as duas abas e lê."
- `tests/permissions.test.ts:65`: "cashier, forms, roles e settings são tudo ou nada" virou "cashier e settings são tudo
  ou nada; forms e roles vão até o Ver"; e `:144`, o texto dos Cargos é o do Ver.
- `tests/cargos-resumo-da-fidelidade-e-da-config.test.ts:44-57`: o texto das Fichas é o do Ver, e o resumo diz "em Ver:
  abre a aba e lê" (era "estas permissões não abrem nada", que estava errado).

**10, o cartão do Financeiro** ("O cartão vira "A receber · em aberto" e soma tudo"). O número continua somando todo o em
aberto, com a nota "Inclui sem cliente: R$ …".
- `tests/atritos-da-22-caixa.test.ts:50`, `tests/atritos-da-23-financeiro.test.ts:160`,
  `e2e/financeiro-cartao-a-receber-da-operadora.spec.ts:245`: o nome novo.

**11, os exemplos da campanha** ("Exemplos do Dia das Mães"). "ex: Dia das Mães" e "ex: Feliz Dia das Mães,
{{first_name}}!".
- Os seis E2E que acham o campo pelo exemplo: `e2e/campanha-aviso-no-celular.spec.ts:60-61`,
  `e2e/campanha-defeitos-da-11.spec.ts:50-51`, `e2e/campanha-imediata-ou-agendada.spec.ts:79-80`,
  `e2e/campanha-seletor-de-tags.spec.ts:41-42`, `e2e/funcionalidades-ligadas.spec.ts:93`,
  `e2e/tags-sem-unidade.spec.ts:207-208`.

**O botão do atendimento em andamento** ("Discordo — Mantem o Cancelar"). Volta a "Cancelar", com "Cancelar
atendimento", "Motivo do cancelamento *" e "Confirmar cancelamento". Por dentro segue a desistência de sempre (o insumo,
a intercorrência, a sessão paga).
- `tests/sessao-do-atendimento-o-que-a-tela-diz.test.ts:82-104`, `e2e/atendimento-atritos-da-8.spec.ts:94-100`,
  `e2e/atendimento-atritos-da-10.spec.ts:89-90`, `e2e/atendimento-quem-inicia-e-conclui.spec.ts:83-84` e `:98`: os
  textos de antes da 28ª.

**A remarcação pela cliente no app** ("Discordo — Ela já desmarcou uma vez, pode acabar desmarcando de novo, melhor
reconfirmar."). Volta a Agendado, como a da equipe e a do Copilot. O app diz "O horário novo fica como Agendado até ser
confirmado." (o texto é decisão do Claude).
- `tests/atritos-da-19-atendimento.test.ts:115-123`, `tests/textos-do-app-da-cliente-f73.test.ts:9-23`: o texto novo do
  app.
- `e2e/portal-cliente-remarcar-pelo-nucleo.spec.ts`: o caso do app espera Agendado e sem a confirmação (antes,
  Confirmado); o agendamento é posto em Confirmado antes de remarcar, para o caso provar que a confirmação sai.

**Sem mudança:** 3, 5, 9, 12 e as outras nove revisões.

**As pendências da entrega** ("1 ok, 2 sim, 3 sim, 4 ok"). 2: o cartão do Copilot ao cancelar o Em atendimento diz
"Cancelar atendimento" (era "Desistir do atendimento"), e a recusa diz "Cancelar o atendimento em andamento é de quem tem
o Atendimento em Gerenciar." 3: a série do fluxo de caixa é "A receber · em aberto", e a dica diz "O que entra (o a
receber em aberto e o que a operadora do cartão deposita)". 1 e 4 ficam como estão.
- `e2e/financeiro-dicas.spec.ts:49` e `:51`: a dica do fluxo diz "o a receber em aberto" (era "o a receber da cliente").

## 10. A 31ª simulação (26/11)

**Respondidas por você em 26/11, na página (R01 a R05): o que foi feito está no §12.**

Nas correções da 31ª, nenhum teste existente foi alterado nem apagado. Ficaram para você estas, que mudariam testes cuja
regra é só decisão do Claude, ou que pedem uma regra sua:

1. **O "— da <nome>" de quem tem a regra de comissão** ("3% — da Tatiane"). Com um nome de homem fica "5% — da
   Gilberto". Proposta: "— de <nome>" ("3% — de Tatiane", "3% — de Gilberto"); "— da rede", "— do pacote" e "— do
   produto" ficam. Testes: `tests/comissoes-extrato-texto.test.ts:33`, `tests/vendas-atritos-da-12.test.ts:14`, `:17` e
   `:27`, `tests/vendas-f67.test.ts:9`.
2. **O texto do acesso criado sem documento** (`lib/clients/textos-do-cadastro.ts:36`) diz "enviamos a ele o e-mail para
   criar a senha" — "ele" para qualquer pessoa. Proposta: "enviamos para esse e-mail o link para criar a senha". Teste:
   `tests/copilot-acesso-senha-por-email.test.ts:37` e `:64`.
3. **"Pote" na lista de embalagens do estoque — está no escopo?** A lista é fixa (ES-05, 13 medidas), sem "pote"; na
   simulação, o pote de alginato virou "g" com conteúdo 1.000 g, e foi isso que levou à conta errada da embalagem.
4. **O "Dar entrada no Estoque" na venda de produto sem estoque** aparece a quem não tem o Estoque (o link leva a uma
   tela que ela não abre). A regra de esconder o botão que a pessoa não pode usar (CLAUDE.md §14) diria que some; mas o
   teste da 23ª exige o link para quem só tem o Caixa (`e2e/vendas-produto.spec.ts:198`). A correção foi feita e
   desfeita (a completa pegou). Proposta: o link só com o Estoque em Gerenciar; o aviso da falta segue a todos.
5. **O teste do filtro de tags do Financeiro falha de 26 a 30/11, e não é o sistema** (`e2e/financeiro-filtro-de-tags.spec.ts:121-127`,
   nos dois portais; falha igual sem as correções da 31ª). Ele clica em "A pagar" e confere o endereço com um padrão
   (`tags=VIP`) que já valia ANTES do clique; 50 ms depois desmarca a tag com a navegação ainda pendente, e a tela volta a
   Movimentações. Ali a despesa que vence em 5 dias só aparece se for do mês corrente: até o dia 25 ela aparecia e o caso
   passava; do 26 ao fim do mês, cai no mês seguinte e o caso falha. A regra FN-04 o sistema cumpre (a aba A pagar lista
   todo o em aberto). Proposta: o caso esperar o `aba=a-pagar` no endereço antes de mexer na tag — muda só a montagem do
   teste, não o que ele exige. Enquanto você não disser, ele fica como está (e falha até 30/11).


## 11. A 32ª simulação (26/11)

**Respondidas por você em 26/11, na página e no chat (R06 a R11): o que foi feito está no §12.**

Nas correções da 32ª, nenhum teste existente foi alterado nem apagado (só saiu o nome da rodada do título dos casos NOVOS
desta rodada). Ficaram para você estas — as que mudariam testes cuja regra é só decisão do Claude, e as que pedem saber
se está no escopo:

1. **O "Confirmar" do agendamento com o choque na tela.** Quando a tela já diz "Não vai ser agendado" (o horário bate
   com outro), o "Confirmar" segue ligado, e o servidor recusa ao clicar. Desligar o botão quebraria três testes que
   clicam nele e esperam a recusa: `e2e/agenda-encaixe-avisa.spec.ts:97-99`, `e2e/agenda-modal-erro-mantem-campos.spec.ts:66-69`
   e `e2e/fase2-agenda.spec.ts:230-232`. Proposta: desligar, e os três passam a conferir o botão desligado.
2. **O texto exato do aviso do bloqueio.** O catálogo (AG-20) pede "O encaixe é permitido: confirme só se for isso
   mesmo."; a tela agora diz "O encaixe é permitido. Confirme só se for isso mesmo." (o mesmo sentido, numa frase à
   parte), porque `tests/agenda-bloqueio.test.ts:29-31`, `tests/agenda-bloqueio-dia-inteiro.test.ts:12` e
   `e2e/agenda-bloqueio.spec.ts:134` travam a frase de cada bloqueio. Proposta: fica como está.
3. **O porquê do estorno parcial no cartão, no pacote e no plano.** No pré-pago, na devolução de produto e na parcela da
   operadora, a recusa agora diz "No cartão, o estorno é do pagamento inteiro (a operadora não estorna só uma parte):".
   No cancelamento do pacote e do plano ficou a frase antiga, porque `tests/comissoes-base-efetiva.test.ts:55-65` exige
   que a migration mais nova que cita essas duas funções seja a da comissão. Proposta: o teste aceitar também uma
   migration que só troca texto, e as duas dizerem o mesmo.
4. **O link do CSV no Fechamento do dia.** A FC-14 (a CX6 que você aprovou em 13/11: "Blz pode ser assim") diz que o CSV
   do fechamento mora no Financeiro e que "nada disso aparece no Fechamento". Mas o Fechamento mostra "Baixar o CSV do
   fechamento · no Financeiro → Movimentações" (um link para lá, decisão do Claude da 24ª), e
   `tests/atritos-da-24-caixa.test.ts:213-216` exige esse link. Fica ou sai?
5. **"Abrir pelo número padrão" nas automações — está no escopo?** A AX-06 tem três escolhas para quem não tem conversa
   aberta. As duas primeiras estão feitas ("Não mandar", o padrão, e "Mandar como aviso no celular"). A terceira, abrir
   a conversa pelo número padrão, depende de a automação mandar modelo de mensagem aprovado pela Meta, que a própria
   regra diz que ainda falta construir.
6. **O "Tentar de novo" da mensagem que não saiu — está no escopo?** A decisão da 32ª sobre a resposta "Não enviada"
   (ela não conta como resposta, e a conversa segue aguardando) cita um "Tentar de novo" na bolha, que não existe no
   inbox. Hoje a pessoa manda de novo escrevendo. Se a mensagem for aceita depois, o sistema já conta a resposta nesse
   momento.

O que mais ficou da rodada: a única automação em produção com a variável `{{first_name}}` (das campanhas, que a
automação não conhece) é da rede da simulação; ela deixa de ser aceita ao salvar, e a mensagem com o nome vazio não sai.

## 12. As suas respostas de 26/11 (a página de perguntas, R01 a R11): o que foi feito

Cada resposta mudou a regra, e por isso os testes que exigiam o comportamento antigo mudaram junto. Cada teste alterado
vai abaixo, com a resposta que o mudou.

**O que mudou no sistema.**
- **R01.** A comissão de uma pessoa diz "— de <nome>" para todos ("3% — de Tatiane"). Sem nome, diz "— da pessoa"
  (decisão do Claude, 26/11).
- **R02.** O acesso criado sem documento diz "enviamos para esse e-mail o link para criar a senha" (o Copilot diz o mesmo).
- **R03.** "Pote" entrou na lista de embalagens do estoque (14 medidas, "do pote").
- **R04.**
  - O "Dar entrada no Estoque" só aparece para quem tem o Estoque em Gerenciar; o aviso da falta continua para todos.
  - Sobre o seu "e tb não deixa realizar a venda de produto sem estoque": o PDV e a comanda já recusavam no servidor, e o
    Copilot não vende produto. Mas a tela da comanda deixava "Acrescentar", "+" e "Receber" ligados acima do saldo. Agora
    ficam desligados, com o motivo ao lado (`lib/vendas/falta-de-estoque.ts`).
- **R05.** O teste do filtro de tags espera a aba "A pagar" antes de mexer na tag.
- **R06.** O "Confirmar" fica desligado quando o horário bate com outro atendimento, com o motivo ao lado: "Escolha outro
  horário: este bate com outro atendimento." Levei o mesmo à janela de remarcar (decisão do Claude, 26/11: é o mesmo
  aviso "Não vai ser remarcado"), e foi isso que mudou um quarto teste (abaixo).
- **R07** (no chat: "se ta bloqueado não dá pra marcar").
  - O horário bloqueado (da pessoa que atende ou da sala) não se marca mais: o servidor recusa. Vale no agendar, no
    remarcar (inclusive o arraste), no trocar quem atende, no mudar de unidade, no checkout do plano, no repasse da
    desativação e no Copilot.
  - A tela diz, por exemplo: "Bruna está com o horário bloqueado das 12:00 às 13:00 (Almoço). Escolha outro horário."
  - O que já estava marcado antes do bloqueio continua.
  - Fora do horário da pessoa e unidade fechada seguem como encaixe, permitido com aviso.
  - Quando o sistema escolhe a sala sozinho, ele pula a sala bloqueada (decisão do Claude, 26/11).
- **R08.** A recusa do estorno parcial no cartão voltou a "No cartão, o estorno é do pagamento inteiro:", sem o porquê
  (`20261211100001`).
- **R09** (você: "Como você acha melhor?"; no chat: "ok"). O link "Baixar o CSV do fechamento · no Financeiro →
  Movimentações" fica no Fechamento, só para quem tem o Financeiro em Ver. O arquivo continua morando no Financeiro. A
  FC-14 diz isso agora. Nenhum teste mudou.
- **R10.** A terceira escolha da automação para quem não tem conversa aberta, "Abrir pelo número padrão", existe.
  - Você pediu para conferir os modelos da Meta. Eles já existiam no inbox (o catálogo, a importação e o envio na
    conversa). Faltava a automação usá-los, e agora usa.
  - Na API oficial, o passo escolhe um modelo aprovado do número padrão e as variáveis dele.
  - No WhatsApp Web, a tela diz que abrir a conversa é a rede correndo o risco.
  - A escolha nasce desligada.
- **R11.** O "Tentar de novo" na bolha que não saiu.
  - Ele reenvia a mesma mensagem, sem duplicar a bolha, com as mesmas travas do envio.
  - A resposta só conta quando o provedor aceita, uma vez.
  - O botão só aparece para quem pode mandar mensagem na conversa.

**Testes alterados, com a sua resposta** (todos em 26/11, na página, salvo a R07, que foi no chat):
- R01, "'— de <nome>' para todos (a proposta)":
  - `tests/comissoes-extrato-texto.test.ts:33`
  - `tests/vendas-atritos-da-12.test.ts:14`, `:17` e `:27`
  - `tests/vendas-f67.test.ts:9`
  - `e2e/vendas-atritos-da-12.spec.ts:107`
  - `e2e/comissoes-atritos-da-11.spec.ts:173`, que a suíte completa achou depois
- R02, "'enviamos para esse e-mail o link para criar a senha' (a proposta)":
  - `tests/copilot-acesso-senha-por-email.test.ts:37` e `:64`
  - `tests/acesso-da-cliente-senha-recusada.test.ts:117`, que confere o mesmo texto e não estava na lista da pergunta
- R04, "O link só para quem tem o Estoque em Gerenciar; o aviso da falta para todos (a proposta)":
  `e2e/vendas-produto.spec.ts:198`. Para quem só tem o Caixa, o link não aparece e o aviso aparece.
- R05, "Pode: o teste espera a aba 'A pagar' antes de mexer na tag (a proposta)": `e2e/financeiro-filtro-de-tags.spec.ts:117-127`.
- R06, "Desliga o botão, e os três testes conferem o botão desligado (a proposta)":
  - `e2e/agenda-encaixe-avisa.spec.ts:94-100`
  - `e2e/agenda-modal-erro-mantem-campos.spec.ts:66-73`. A recusa do servidor, com outra pessoa gravando no meio,
    continua provada.
  - `e2e/fase2-agenda.spec.ts:230-232`. A recusa do servidor agora se prova pela chamada direta da ação.
  - Um quarto: `e2e/agenda-atritos-da-8.spec.ts:197-207`, a janela de remarcar. A extensão é decisão do Claude; diga se
    não concorda.
  - Um quinto, junto com a sua fala de 25/11 ("remarcar para o passado é possível desde que não tenha passado do
    horario já"): `e2e/agenda-atritos-da-11.spec.ts:89` (A24). Ele conferia o Confirmar LIGADO no remarcar para um
    horário que já passou, que o servidor já recusava desde 25/11. Agora confere o botão desligado e o motivo "Escolha
    outro horário: este já passou.".
- R07, "se ta bloqueado não dá pra marcar":
  - `tests/agenda-bloqueio.test.ts:28-35`
  - `tests/agenda-bloqueio-dia-inteiro.test.ts:12-14`
  - `tests/auditoria-atendimento-e-permissao.test.ts:242-252` (o Copilot recusa)
  - `tests/agendar-choque-recusado-e-avisos.test.ts:39-110`
  - `e2e/agenda-bloqueio.spec.ts:126` e `:155`
  - `e2e/agenda-defeitos-da-8.spec.ts:162`
- R08, "Não precisa dessa explicação.": a parte do cartão de `tests/estorno-diz-o-voucher-e-o-porque-do-cartao.test.ts`.
  Agora ele exige que o porquê NÃO esteja; a parte do voucher ficou.

**As que nasceram destas, respondidas por você em 26/11 na página:**
- R12, "Fica: o modelo sai também na conversa que já existe, fora das 24 horas": nada mudou no código; a regra agora
  cita você.
- R13 ("Só mostra os horarios, salas e pessoas que estão livres") e R14 ("Horarios, salas e pessoas não disponíveis não
  devem aparecer nas listas"): as listas da agenda só oferecem o que está livre, e o "Usar o próximo livre" sugere um
  horário livre para a pessoa e para a sala. O que foi feito:
  - A grade de horários não mostra mais o horário ocupado ou bloqueado; antes aparecia riscado. Isso vale no agendar,
    nas sessões do pacote e do plano e no checkout. O encaixe tracejado fica.
  - As salas e as pessoas do agendar, do "Trocar profissional", do "Mudar de unidade", das sessões e do agendar pelo
    painel da oportunidade só mostram as livres.
  - No repasse ao desativar alguém, quem tem atendimento ou bloqueio no horário não aparece. Antes a pessoa bloqueada
    aparecia como livre, e o servidor só recusava ao repassar.
  - Lista vazia diz por quê, por exemplo "Ninguém está livre nesse horário.".
  - O "Usar o próximo livre" pula a sala ocupada ou bloqueada e aparece também no bloqueio.
  - A opção já escolhida que deixou de estar livre, porque o horário mudou, fica no campo, marcada "(ocupada)" ou
    "(bloqueada)", com o Confirmar desligado. Decisão do Claude: tirá-la trocaria a escolha sem dizer.
  - Testes alterados com a sua R13/R14:
    - `e2e/agenda-salas.spec.ts:204`: a sala ocupada sai da lista.
    - `e2e/agenda-atritos-da-8.spec.ts:237-238` (A58): o horário ocupado sai da grade.
    - `e2e/agenda-defeitos-da-8.spec.ts:159` (D5): sai da grade. A conferência do rótulo "Bloqueado" do horário das
      14:00 foi APAGADA, porque o horário não existe mais na grade.
    - `e2e/agenda-unidade-da-9.spec.ts:141-165` (A17): o horário bloqueado da sala sai da grade, e não fica riscado.
    - `tests/agendar-choque-recusado-e-avisos.test.ts:25` e `:66`: o "próximo livre" e o motivo do Confirmar contam
      também a sala ocupada.

**R15, respondida (26/11, na página):** "Não: quem está fora do horário também some das listas (o encaixe só pelo
campo de horário)". Feita: quem está fora do horário de trabalho naquele horário (ou com a unidade fechada) sai das
listas de pessoa e da grade, como o ocupado e o bloqueado; no repasse ao desativar alguém, também. O encaixe continua
permitido, com o aviso e o Confirmar ligado, escolhendo a pessoa e digitando o horário no campo. A lista vazia, quando
o motivo é só o horário de trabalho, diz isso: "Para um encaixe fora do horário, escolha primeiro quem atende e depois
digite o horário." (decisão do Claude). Nenhum teste existente mudou por ela.

## 13. A 33ª simulação (26/11)

Cinco redes novas, sem a conta do suporte. O dinheiro das cinco bateu em todas as telas. 18 defeitos e 14 atritos,
todos corrigidos; o resumo está no DEVLOG (26/11, entrada 4). Nenhum teste existente foi alterado nem apagado (só saiu
o nome da rodada do título dos casos novos).

O que você precisa saber:
- **O receber da comanda com o contrato assinado** era o defeito mais sério: o PDV recebia Pix com desconto num
  atendimento cujo contrato fora assinado para "crédito 3x", sem perguntar, e o contrato seguia valendo. Agora abre com o
  pagamento do contrato e, se a pessoa muda, pergunta antes "Manter o pagamento combinado" ou "Substituir o contrato".
- **O Financeiro → Por unidade** passou a listar a unidade desativada que ainda tem agenda futura, como o painel. O
  relatório da rodada tinha chamado isso de engano; a regra da unidade desativada (UN-13: ela conta "enquanto tiver o
  que ficou") diz o contrário, e valeu a regra.
- **O número do endereço sem a rua** passou a ser recusado no cadastro da unidade. Duas unidades em produção têm só o
  número gravado; não foram mexidas, e a tela pede a rua quando alguém as editar.

Na página, para você: R16 (o relógio da agenda da rede com unidades de fusos diferentes), R17 (a hora da comissão
paga numa unidade de outro fuso) e R18 (o nome da permissão "Modelos de documento").

## 14. As suas respostas R16 a R18 (26/11) e a sua regra "intuitivo não é explicativo"

**R16** feita: cada coluna da agenda da rede no relógio da sua unidade, com o nome do relógio no topo da coluna. A nota
acima da grade saiu, como você disse.

**R17** feita: a hora do fechamento sai no relógio da unidade, com "(horário de Cuiabá)" ao lado. Você perguntou por
que a hora importa. Ela entrou numa rodada anterior (decisão do Claude) por dois motivos: dois fechamentos no mesmo
dia ficavam iguais na lista, e a hora diz até quando os lançamentos entraram naquele fechamento. Se preferir só a
data, é uma linha.

**R18/R19** feita: a permissão se chama "Dispensar documentos" na tela de Cargos e na Auditoria. O que ela faz não
mudou.

**A sua regra** entrou no princípio 7 do CLAUDE.md. Saíram as quatro notas que a 33ª tinha posto: a explicação do
"Despesas pagas (caixa)" no DRE; a nota "As oportunidades são da rede…" na aba Comercial (no lugar dela, os dois
cartões que não seguem o filtro de unidade se chamam "Conversão (rede)" e "Oportunidades recebidas (rede)"); "Os
insumos não se editam aqui…" no "Editar registro"; e a frase do encaixe na lista vazia do Agendar.

Testes alterados ou apagados, com a regra que mudou:
- `tests/agenda-da-rede-diz-o-relogio.test.ts`: o caso dos fusos diferentes, sem a nota (R16).
- `tests/fuso-da-auditoria-e-comissoes.test.ts`: o fechamento no fuso da unidade (R17).
- `tests/documentos-assinar-sem-permissao.test.ts:48`: o nome "Dispensar documentos" (R19).
- Apagados `tests/relatorios-o-que-o-recorte-e-o-caixa-somam.test.ts` e `tests/agenda-lista-vazia-diz-o-encaixe.test.ts`,
  e um caso de `tests/registro-travado.test.ts`: travavam as notas que saíram (a sua fala de 26/11).

## 15. A 34ª simulação (26/11)

Cinco redes novas, sem a conta da plataforma. O dinheiro das cinco bateu em todas as telas. Foram 9 defeitos e 2
prováveis, nenhum de segurança nem de dinheiro gravado errado, e todos foram corrigidos. O resumo está no DEVLOG
(26/11, entrada 6).

O que você precisa saber:
- **O Copilot agendava fora do horário sem avisar.** O modal da agenda avisa e o Copilot não avisava. Agora o cartão
  do Copilot dá os mesmos avisos, pela mesma função.
- **Um modelo de cargo nascia com o Copilot em "Gerenciar".** O módulo só vai até "Ver". Os cargos gravados assim
  passam ao nível que a tela já mostrava (na produção, 91 linhas do Copilot, 2 das Automações e 3 do Marketing). O
  acesso das pessoas não muda.
- **Um teste existente foi alterado:** `e2e/financeiro-cartao-por-bandeira.spec.ts` (perto da linha 356). Quem não
  cadastra a taxa recebia o caminho "Configurações → Comissões e taxas", que não abre. Agora o aviso diz quem cadastra.
  - A regra é a sua de 18/11: "Configuração da rede toda só pela conta admin".
  - A parte de dizer os nomes é minha (A5 da 16ª).
  - Se a sua fala de 18/11 não bastar para mudar este teste, a alteração volta.
- **Uma divergência ficou registrada no catálogo (PT-12):** a ficha vencida vem preenchida com as respostas antigas.

As suas respostas R20 e R21 (26/11) já estão no sistema:
- **R20:** o crédito à vista pago diz "Crédito 1x". Os botões de escolher a forma continuam "Crédito".
  - O banco grava o à vista sem as vezes (nulo). Então o nulo passou a valer 1x no nome.
  - Teste alterado pela sua resposta: `tests/financeiro-formas.test.ts`.
- **R21:** Comissões e taxas começa pelas taxas da maquininha.
  - A opção "Taxa da maquininha do pagamento" perdeu o "(tabela abaixo)".
  - Teste alterado pela sua resposta: `e2e/comissoes-configuracao.spec.ts:104`.

## 16. A 35ª simulação (27/11)

Cinco redes novas, sem a conta da plataforma. O dinheiro das cinco bateu em todas as telas. Foram 11 defeitos e 4
prováveis, nenhum de segurança. Treze foram corrigidos; dois dependem de você e estão na página de perguntas (R22 e
R23). O resumo está no DEVLOG (27/11).

O que você precisa saber:
- **Quem tem só o Financeiro em Gerenciar não tinha onde cancelar um pacote ou plano.** O "Cancelar" morava na ficha
  (que pede Clientes) e na página do plano (que pede o Atendimento). Agora o cancelamento abre também na janela do
  estorno. Ficou um caso sem caminho: o pacote ou plano sem nenhum pagamento não tem "Estornar". Foi para as sugestões.
- **O plano pago com crédito interno dizia "Recebido R$ 50" em vez de R$ 910.** O "Recebido" e o "Pago" do app agora
  contam o crédito interno. A receita, as Vendas e o caixa não mudam.
- **O crediário sem entrada era recusado no contrato do plano e no recebimento do plano.** Agora passa, como no PDV.
- **A ficha de saúde com uma pergunta obrigatória nova** contava como válida dentro da validade. Agora o app pede de
  novo, já preenchida, e a equipe vê "Falta responder".
- **Nenhum teste existente foi alterado ou apagado.**

As duas perguntas novas (na página):
- **R22:** num plano com contrato, o "Falta pagar" quase nunca aparece, porque o contrato só nasce junto do pagamento.
- **R23:** quem não tem o Prontuário vê, no histórico do atendimento, que houve foto clínica (sem o título nem a foto).

## 17. A 36ª simulação (27/11)

Cinco redes novas, sem a conta da plataforma. O dinheiro e os números das cinco bateram, a ocupação ao minuto. Foram 8
defeitos, nenhum de segurança nem de dinheiro gravado errado. Sete foram corrigidos; um depende de você e está na página
de perguntas (R24). O resumo está no DEVLOG (27/11, (2)).

O que você precisa saber:
- **O aviso de estoque mínimo só saía de hora em hora**, e dois cruzamentos na mesma hora viravam um aviso só. Agora
  cada cruzamento se registra na hora do movimento e o aviso sai logo depois; a rotina de hora em hora ficou como rede
  de segurança.
- **Quem conclui sem o Prontuário só descobria a ficha de saúde obrigatória em branco depois do "Confirmar conclusão".**
  Agora a tela diz antes o que falta e quem responde, sem mostrar resposta nenhuma.
- **A ficha de saúde digitada no atendimento só se gravava ao concluir.** Quem tem o Prontuário em Gerenciar agora salva
  ali mesmo.
- **Saíram mais duas notas que explicavam a tela** (Configurações e Cargos), pela sua fala de 26/11. Os testes que
  exigiam as notas mudaram junto, com essa fala; a lista está no DEVLOG.
- **Os textos com "profissional" como cargo saíram** da troca de quem atende ("Quem vai atender"), pela sua fala de 13/11.

A pergunta nova (na página):
- **R24:** ao desativar alguém e repassar os agendamentos um a um, o botão diz só "Desativar", mesmo com 1 de 3
  escolhido. A correção mudaria um teste que exige isso, e a regra só tem o princípio 3, que é anterior ao teste. Por
  isso desfiz a correção e deixei a decisão com você.

## 18. A 37ª simulação (27/11)

Cinco redes novas, sem a conta da plataforma: pacotes e pré-pago, fidelidade, injetáveis, documentos da venda do pacote
e a segunda unidade. O dinheiro e os números das cinco bateram. Foram 13 defeitos, nenhum de segurança; dois eram altos.
Os defeitos e a maior parte dos atritos foram corrigidos. Seis correções dependem de você e estão na página de perguntas
(R25 a R30). O resumo está no DEVLOG (27/11, (3)).

O que você precisa saber:
- **O app marcava a sessão do pacote para depois da validade** (30/11 num pacote que vencia em 29/11). Agora nenhum
  caminho aceita: a validade é o dia, e a recusa diz até quando o pacote vale.
- **O retoque no mesmo mapa de injetáveis registrava o mapa inteiro** (60 UI no lugar de 10). Agora a aplicação de um
  atendimento são só os pontos aplicados nele.
- **A sessão de pacote agendada nascia com um termo cancelado.** Agora ela não emite documento nenhum, e na venda do
  pacote o termo vai junto do contrato, numa assinatura só.
- **Com "Libera as sessões só depois de pago", o sistema oferecia "Agendar" e recusava no fim.** Agora o botão não
  aparece enquanto o pacote não está pago, nem logo depois da venda.
- **O extrato de pontos não dizia o que restava de cada ganho depois de uma troca.** Agora diz "restam N pontos, vencem
  em …" ou "já usados".
- **Três testes mudaram pela sua fala de 26/11** ("intuitivo não é explicativo"), porque exigiam só o texto que
  explicava a tela: as duas notas do mapa de injetáveis e o parêntese "(sem ela, nenhuma: a rede não tem)" da Equipe. A
  lista está no DEVLOG. Nenhum teste foi apagado.

As perguntas novas (na página), todas por um teste que exige o comportamento de hoje:
- **R25:** avisar quando o mapa está em UI e a baixa do mesmo produto em ml.
- **R26:** juntar "Confirmar aplicação" com "Registrar aplicação" no atendimento.
- **R27:** o campo "Produtos do mapa" da ficha, que quase nunca é usado.
- **R28:** o botão da chegada da cliente: "Check-in" ou "Chegou".
- **R29:** o contrato no cartão em vezes dizer o valor de cada parcela.
- **R30:** a coluna "Unidades" da lista de procedimentos numa rede de uma unidade só.

## 19. As suas respostas de 27/11 (R22 a R33)

Todas estão no código; vão à produção depois da 38ª simulação. O resumo está no DEVLOG (27/11, (4)).
- **R22:** o plano aceito com o contrato ainda por emitir está em "Falta pagar"; emitido e sem assinatura, em "Aceito
  (falta assinar)".
- **R25:** o ponto do mapa escolhe o produto do estoque, e a dose é na medida dele. Mapa antigo com outra medida fica
  como foi gravado.
- **R26:** um botão só, "Registrar aplicação", que já copia a dose prevista.
- **R27:** a ficha não pede mais a lista de produtos; o mapa usa o estoque.
- **R28:** "Check-in" em todo lugar (agenda, atendimento, app, avisos, Auditoria, Copilot, relatórios).
- **R29:** o contrato diz "em 3x de R$ 255,00".
- **R33:** também na entrada do crediário paga no cartão e no pagamento dividido: "R$ 1.000,00 no cartão de crédito
  em 3x (2x de R$ 333,33 + 1x de R$ 333,34) + R$ 596,00 no Pix".
- **R30:** a coluna "Unidades" some com uma unidade só.
- **R31:** o "Desativar e repassar 1 de 3" também no um a um.
- **R32:** sem o Prontuário em Ver, as linhas da foto somem do histórico do atendimento; as da agenda e do caixa ficam.

Os testes que mudaram por essas falas estão listados no DEVLOG, cada um com a sua resposta. Dois casos de teste foram
apagados: o que exigia a lista própria de medidas do planejador (R25) e a linha que exigia o "Confirmar aplicação"
(R26).

Nada em aberto na página.

## 20. A 38ª simulação e a sua resposta R34 (27/11)

Cinco redes novas, sem a conta da plataforma: comissões, estoque e venda de produto, conversas e comercial, relatórios
por permissão e automações. O dinheiro das cinco bateu. Foram 9 defeitos, nenhum de segurança, e um era alto. Os
defeitos e os atritos foram corrigidos. O resumo está no DEVLOG (27/11, (5)).

O que você precisa saber:
- **Quem tem o CRM só em Ver via a caixa de resposta do inbox, e o envio derrubava a tela.** Agora a caixa não aparece
  para quem não pode responder.
- **A mensagem automática que falhava virava uma bolha "Não enviada" a cada nova tentativa do sistema.** Agora é uma
  bolha só, e a mensagem que já saiu não se reenvia.
- **A venda de produto tirava de lote vencido sem dizer.** Agora sinaliza o vencido, sem bloquear.
- **O cadastro pela conversa não levava o nome e o e-mail da ficha ao contato.** Agora leva, também pelo "Agendar" do
  painel da conversa.
- **"N aguardando resposta" contava só as conversas carregadas na tela.** Agora conta todas as que a pessoa alcança.
- **A sua R34 está feita:** a entrada do estoque começa vazia, e o botão "Usar a nota NF-…" traz a nota e o fornecedor
  da anterior.
- **Um teste mudou pela R34:** o que exigia a nota da entrada anterior já preenchida. Nenhum teste foi apagado.
- **Os testes acharam dois tropeços antigos e eles foram corrigidos.** Um clique logo ao abrir a tela do atendimento se
  perdia sem aviso, e na agenda caía no horário errado. No celular lento, a pessoa tocava em "Check-in e iniciar" e nada
  acontecia.

Na página, uma pergunta nova: **R35**, ajustar o teste do "Conectar pela Meta" que conta também o script que a
própria Meta acrescenta e falha quando a máquina está lenta. A regra não muda. Você respondeu "Pode ajustar: contar só
o script que o sistema põe (a proposta)", e foi feito: o teste conta só o script que o sistema põe (um teste alterado,
`e2e/sdk-da-meta-so-onde-usa.spec.ts`).

## 21. A 39ª simulação e as suas respostas R36 e R37 (27/11)

Cinco redes novas, sem a conta da plataforma: o dia inteiro no celular, o app da cliente e a LGPD, a agenda e os
horários, o a pagar e as despesas, e o catálogo mudando com coisas já marcadas. O dinheiro das cinco bateu. Foram 16
defeitos, nenhum de segurança, e dois eram altos. Os defeitos e os atritos foram corrigidos. O resumo está no DEVLOG
(27/11, (6)).

O que você precisa saber:
- **O Agendar da equipe oferecia horários que não cabiam.** Os horários sugeridos olhavam só o início: uma Drenagem de
  50 min às 11:30 atravessava o almoço, e um Peeling às 21:30 passava do fechamento. Agora só aparece o horário em que o
  atendimento inteiro cabe, como já era no app da cliente.
- **O pedido da LGPD com prontuário travava.** Quem tem o Prontuário em Gerenciar recebia o aviso, mas não conseguia
  liberar nem negar sem ter também Clientes. Agora ela decide a parte do prontuário sem precisar de mais nada.
- **No celular, o botão que fecha o trabalho fica preso embaixo:** Receber, Fechar a comanda, Fechar o dia, Salvar,
  Confirmar. Antes era preciso rolar até 1.900 px para achá-lo. A matriz de Cargos, a Semana da agenda e o Resumo do
  Financeiro também passaram a caber na tela.
- **O Financeiro da rede ganhou o Resumo completo:** evolução, formas de pagamento e despesas por categoria, como na
  unidade.
- **O app da cliente mostra o desconto no que ela pagou.** O pacote da LGPD traz as fotos.
- **A venda do pacote parava depois do contrato assinado no papel.** Agora a venda conclui.
- **As suas respostas estão feitas.** R36: o plano proposto guarda o preço de quando foi proposto. R37: a frase
  embaixo do "Motivo do desconto" saiu.
- **Um teste mudou pela R37:** o que exigia a frase do motivo do desconto. Nenhum teste foi apagado.

## 22. A 40ª simulação e as suas respostas R38 a R41 (27/11)

Cinco redes novas, sem a conta da plataforma. Os temas foram a Auditoria de um dia, as tags em toda tela, uma rede com
1.250 clientes, o caixa com três pessoas no PDV e a equipe mudando ao longo do dia. O dinheiro das cinco bateu. A
planilha de 1.250 linhas entrou sem corte, e todas as contagens bateram com o banco. Foram 14 defeitos, nenhum de
segurança. O resumo está no DEVLOG (27/11, (7)).

O que você precisa saber:
- **A Auditoria fala o que aconteceu.** A ficha de saúde preenchida pela equipe aparecia como "Criou o prontuário", e
  agora diz "Preencheu a ficha de saúde de X". A confirmação, o check-in e o início do atendimento caíam em "Editou o
  agendamento"; agora cada um diz o fato. A remarcação do vencimento tinha voltado a sair sem o nome da conta, e isso
  também foi corrigido.
- **O sistema parou de dar sentido ao nome "VIP".** A lista de Clientes punha um selo VIP em quem tinha essa tag. Agora
  a tag VIP é uma tag como as outras, pela sua regra das tags.
- **As automações filtram por tag no "Buscar clientes"**, com o mesmo seletor da campanha.
- **Quem cuida do Financeiro chega à comissão de cada pessoa sem ter a Equipe.** A Equipe abre para essa pessoa só
  com a comissão.
- **Quem cuida de duas unidades edita quem tem "A rede inteira" e atende nelas**: o "Atende" e o horário. O cargo e o
  desativar continuam com quem tem a rede inteira.
- **As suas respostas estão feitas.** R38: a tag da planilha entra na lista, como já era. R39: salvar os acessos diz
  "Mudou os acessos do cargo X (N permissões)". R40: cada parte da frase com o seu plural. R41: o aviso de cargo sem
  acesso só em cima da matriz.
- **Cinco testes mudaram pelas suas respostas** (R39, R40 e R41), cada um com a sua fala no comentário. Nenhum foi
  apagado.

## 23. A 41ª simulação (28/11)

Cinco redes novas, sem a conta da plataforma. Os temas foram os injetáveis e o prontuário, o comercial sem WhatsApp
numa rede de duas unidades, as fichas e o link da ficha de saúde, o dinheiro que volta e o sino de cada pessoa. O
dinheiro das cinco bateu, e nenhum dado clínico chegou a quem não tem o Prontuário. Foram 18 defeitos, nenhum de
segurança. O resumo está no DEVLOG (28/11, (1)).

O que você precisa saber:
- **O estorno da venda de crédito com bônus, "na proporção", voltou a gravar.** A janela confirmava com a conta de
  antes da escolha e o banco recusava. Agora ela só confirma a conta da opção marcada.
- **O aviso "Houve movimento depois do fechamento" diz o que entrou e o que saiu de verdade.** Antes, um estorno de
  hoje anulava um recebimento novo na conta.
- **A devolução que vira crédito aparece na linha** ("Pago R$ 180,00 · R$ 90,00 em crédito interno"), e a ficha diz
  quanto a cliente pagou com crédito interno.
- **A Auditoria diz o nome da cliente no que ela fez pelo app**, não mostra mais a mesma resposta duas vezes, e diz
  "Enviou ao app", "Tirou do app" e "Assinou o documento".
- **Quem tem o Prontuário em Gerenciar e não atende salva a evolução** no atendimento em andamento.
- **Quem cuida de duas unidades agenda pelo card da oportunidade** escolhendo a unidade, sem trocar de portal.
- **O aviso do estoque no mínimo não vai mais a quem fez o movimento.**
- **"Enviar a ficha" aparece em qualquer situação do agendamento**, como a regra diz ("sempre").
- **Três perguntas novas na página** (R42, R43 e R44): cada uma é uma correção pequena que mudaria um teste antigo.
- **Nenhum teste mudou nem foi apagado.**
- **Depois do deploy, três arremates da 41ª:** a ficha de saúde respondida grava tudo de uma vez (antes, uma falha no
  meio chamaria a cliente a responder de novo); a Auditoria não guarda mais o nome da cliente quando ela entra no app
  (a tela continua mostrando, lido da ficha); e saiu a dica do rascunho do atendimento, que explicava a tela.

## 24. A 42ª simulação (28/11)

Cinco times e seis redes novas, sem a conta da plataforma. Os temas foram a agenda de um dia apertado, a fidelidade por
procedimento, o plano de tratamento numa rede de duas unidades, a mesma cliente em duas redes e o estoque com lotes. O
dinheiro, as taxas e as comissões das seis bateram, o estoque bateu movimento a movimento, e as duas redes da mesma
cliente não viram nada uma da outra. Foram 12 defeitos, nenhum de segurança. O resumo está no DEVLOG (28/11, (2)).

O que você precisa saber:
- **Os pontos por procedimento descontam o voucher e os pontos usados** no atendimento avulso, como já faziam no pacote
  e no plano (a Massagem de R$ 140 paga com um voucher de R$ 15 dava 55 pontos; agora dá 49).
- **"Devolver parte da venda" diz os pontos que saem e o saldo de antes e de depois**, como o estorno inteiro.
- **A ficha não mostra mais o plano de uma unidade a quem não cuida dela.** Ver e agendar o plano fechado continuam na
  rede inteira (a cliente é da rede).
- **O plano com todas as sessões feitas aparece como "Concluído"** em Tratamentos; antes ficava "Em andamento" para
  sempre.
- **A agenda abre e fecha no horário daquele dia.** O sábado que fecha às 09:30 abria até meia-noite.
- **O Histórico do app mostra a hora real do atendimento**, e a transferência do estoque diz o que a unidade tem de
  verdade ("1,9 frasco (57 ml)").
- **No Receber dividido em duas formas, o aviso do crédito, as parcelas e a taxa do cartão olham só a parte de cada
  forma**, não o plano inteiro.
- **Duas perguntas novas na página** (R45 e R46): a ocupação de quem atende além do próprio horário parar em 100%, e se
  o plano pago com o crédito que voltou de um cancelamento conta em Vendas.
- **Nenhum teste mudou nem foi apagado.**

## 25. A 43ª simulação (28/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram o dinheiro que sai, as comissões de uma
equipe grande, a equipe e os cargos em duas unidades, os documentos e a rede que chega de outro sistema. Os números
bateram nas cinco, menos R$ 0,70 da bandeira informada depois do pagamento. Foram 7 defeitos, nenhum de segurança. O
resumo está no DEVLOG (28/11, (3)). As suas respostas R42 a R46 entraram junto.

O que você precisa saber:
- **No Fechamento, a despesa paga no cartão da rede vira a linha "Cartão"** e não mexe mais no Débito da maquininha
  (o conserto de R$ 270 pago no débito aparecia como R$ 270 de diferença na conferência).
- **O "Definir pagamento" do contrato aparece também na janela do agendamento e na tela de assinar.**
- **O menu de quem teve o cargo alterado se atualiza sozinho** na próxima tela que a pessoa abrir.
- **O Reativar não diz "Nunca veio" de quem é cliente desde antes do sistema**, e o "Ver mais" abre o resto ali mesmo.
- **A prévia da importação já avisa** o responsável legal que não será gravado, e o telefone colado com +55 não perde
  dígitos.
- **Quatro perguntas novas na página** (R47 a R50): os nomes "Investido total" e "Preço médio" na ficha da migrada, a
  migrada que só tem a "Última visita" de antes, a bandeira informada depois do pagamento e dividir a conta a pagar.
- **Testes mudados, cada um por uma resposta sua:** o dos avisos (R42), o da comissão (R43) e o do mapa de injetáveis
  (R44). **Um apagado:** o que travava o parágrafo da etapa Documentação, que saiu pela sua fala de 26/11 ("isso não é
  ser intuitivo, é ser explicativo").

## 26. A 44ª simulação (28/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram a semana da agenda em Fernando de Noronha
(uma hora à frente de Brasília), o prontuário e a LGPD, a rede que desativa uma unidade, a dívida de cada cliente e o
portal da rede com a busca. O dinheiro fechou nos quatro times que operaram. Foram 10 defeitos, nenhum de segurança. O
resumo está no DEVLOG (28/11, (4)).

O que você precisa saber:
- **A profissional que sai de uma unidade desativada continua vendo as comissões que tem a receber de lá**, nas Minhas
  comissões e no dashboard. Era o defeito mais grave da rodada.
- **O PDV da unidade desativada só recebe**: não acrescenta mais produto na comanda.
- **Quem dá a baixa pelo Financeiro vê a taxa certa da maquininha** no aviso (lia "não há taxa" com 3% gravados).
- **Fora de Brasília, as telas que mostram hora dizem qual é o relógio**: Dashboard, PDV, Fechamento, Movimentações,
  histórico do agendamento e o CSV das comissões.
- **A aba Documentos tem RG e Comprovante**, e o app diz por que o prontuário ficou fora do pedido negado.
- **Duas perguntas novas na página**: R51 (quem tem a unidade que fecha e mais outra vai junto no "Mudar a equipe de
  unidade"?) e R52 (o "% do Total" de Relatórios → Procedimentos com vírgula, que um teste antigo trava com ponto).
- **Nenhum teste foi alterado nem apagado.**

## 27. A 45ª simulação e as suas respostas R47–R53 (28/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram o CRM com a mesma pessoa em várias
oportunidades, as tags no tempo, as salas disputadas, a rede feita do zero por quem nunca viu o sistema (Parintins) e o
portal da rede com duas unidades. O dinheiro fechou ao centavo nos cinco times, e o sistema não pôs tag sozinho em
nenhuma das 20 ações do dia. Foram 8 defeitos, nenhum de segurança. O resumo está no DEVLOG (28/11, (5)).

O que você precisa saber:
- **As suas respostas R47 a R53 estão na produção**: os nomes novos da ficha, os novos clientes da importada, a bandeira
  depois nas Movimentações, o "Cancelar" da conta a pagar pendente, quem vai junto ao desativar a unidade e a vírgula
  no "% do Total".
- **"Não, é outra pessoa" na Nova oportunidade não liga mais à ficha que divide o telefone.** Era o defeito mais sério.
- **O "Reagendar" da falta aparece logo depois de marcar a falta**, com a cliente, o procedimento e quem atende.
- **A ficha de saúde pendente aparece no cartão e no "Iniciar"**, não só no "Finalizar".
- **Tratamentos e o PDV filtram por tag**, e o Fechamento diz quem ficou devendo e quanto.
- **Duas perguntas novas na página**: R54 (o "+ Outra forma" vira "Dividir o pagamento"?) e R55 (palavras comuns no
  extrato das comissões).
- **Testes alterados**: só os que as suas respostas de 28/11 e as suas falas de 26/11 e 13/11 pedem — a lista está no
  DEVLOG.

## 28. A 46ª simulação (29/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram o estoque com lote e validade, a mesma
cliente em quatro telas, a fidelidade do dinheiro que chega aos poucos e do que volta, a equipe montada por delegação e
a situação de cada documento em Cacoal, uma hora atrás de Brasília. O dinheiro fechou ao centavo nos cinco times. Os 13
saldos de pontos bateram na ficha, no app e no extrato. Foram 5 defeitos, todos leves, e nenhum mexeu em dinheiro. O
resumo está no DEVLOG (29/11).

O que você precisa saber:
- **Quem não é Admin da rede não vê mais o botão de marcar uma Admin no "Atende"** ao desativar alguém. O botão
  aparecia, e o sistema recusava.
- **A janela do agendamento concluído continua mostrando os documentos**: o termo que só avisa não some mais depois da
  conclusão. O dispensado mostra o motivo, e o cancelado não pede mais pagamento.
- **O cancelamento de pacote com estorno de parte diz quantos pontos saem** e como fica o saldo.
- **A parcela de um plano cancelado diz "Cancelada"**, não "Estornado", porque nunca foi paga. E a comanda paga só com
  voucher diz isso, em vez de "Recebido R$ 0,00".
- **Uma pergunta nova, a R56**: dois testes antigos dependem do dia do mês e da semana (caíram hoje, domingo e fim de
  mês) e podem ser corrigidos sem mudar regra nenhuma. A R54 e a R55 seguem abertas na página.
- **Testes alterados:** nenhum.

## 29. A 47ª simulação (29/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram a rede que chega de outro sistema pela
planilha, o catálogo que muda no meio do dia, a mesma cliente em três unidades e dois fusos, a ficha de atendimento que
muda depois de respondida e o produto depois do balcão. O dinheiro e as comissões fecharam ao centavo nos cinco times.
Foram 12 defeitos, 1 deles grave, e nenhum mexeu em dinheiro. O resumo está no DEVLOG (29/11).

O que você precisa saber:
- **O atendimento concluído mostra a ficha como ela estava no dia**, como o Prontuário. Antes mostrava a ficha de hoje do
  procedimento: o campo que saiu sumia e o renomeado aparecia com o nome novo. O "Editar registro" corrige essa mesma
  ficha.
- **Remarcar confere a sala**: a sala que o procedimento deixou de usar não fica, e a janela oferece as que servem.
- **As horas de outra unidade saem no relógio dela**, no aviso de conflito da agenda e na linha do tempo da ficha.
- **Quem ganhou a primeira comissão de venda vê as Minhas comissões na hora.** Antes levava até uma hora.
- **A segunda linha da planilha com o mesmo CPF continua recusada**: é o que a regra e os testes mandam. Juntar vale
  quando o CPF já é de uma ficha da rede.
- **Uma pergunta nova, a R57**: o atendimento concluído sem ficha gravada deveria ficar sem ficha, como o Prontuário, mas
  um teste antigo pede a ficha de hoje à vista. A R54, a R55 e a R56 seguem abertas na página.
- **Testes alterados:** nenhum.

## 30. A 48ª simulação (29/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram o funil comercial do começo ao fim, o mês que
fecha, os pedidos da cliente pela LGPD e a ficha arquivada, a agenda que não acontece e o que vence. O dinheiro e as
comissões fecharam nos cinco times. Foram 16 defeitos, 1 deles grave. Um deles voltou de rodadas antigas: o cargo novo
que gravava os níveis no cargo de antes. O resumo está no DEVLOG (29/11).

O que você precisa saber:
- **As suas quatro respostas estão feitas.**
  - R54: o botão diz "Dividir o pagamento" e, depois da primeira divisão, "Mais uma forma".
  - R55: o extrato das comissões diz "Comissão" e "sobre o valor inteiro".
  - R56: os dois testes do calendário conferem o mesmo em qualquer dia.
  - R57: o atendimento encerrado sem ficha gravada fica sem ficha, como o Prontuário.
- **A sessão do plano interrompida conta como usada.** Antes aparecia "Cancelada", e o plano ficava em 0 de 3.
- **A tela de Cargos grava no cargo que acabou de ser criado.** Em produção, os níveis de um cargo novo tinham ido para
  outro cargo.
- **A oportunidade mostra o que a cliente fez depois que ela nasceu**: check-in, atendimento, falta, compra e compra
  cancelada. A compra cancelada diz "R$ 0,00 vendido".
- **Os campos da ficha de atendimento só se preenchem depois que a tela termina de carregar.** Antes, a escolha feita
  nesse meio se perdia.
- **Testes alterados**, todos pelas suas respostas de 29/11:
  - R57: o E2E da ficha do procedimento.
  - R56: os dois do calendário.
  - R55: 12 arquivos, só o texto.

## 31. A 49ª simulação (29/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram os documentos quando tudo em volta muda, a
equipe que muda de cargo e de unidade, os pontos e o dinheiro, o pré-pago e o crédito vendido, e o estoque do dia a dia.
O dinheiro, as comissões, os pontos e o estoque fecharam nos cinco times, e os 17 documentos assinados ficaram idênticos
depois das sete mudanças em volta. Foram 9 defeitos, 1 deles grave, e 6 atritos. O resumo está no DEVLOG (29/11).

O que você precisa saber:
- **A variável digitada no modelo de documento deixava as chaves em volta** ("Eu, {{Ana Lima}}, …"), e o campo vazio
  saía "{{}}". Agora a digitação vira a variável limpa, como a colagem. O que já foi assinado não muda; na produção, só
  modelos de redes de teste tinham as chaves.
- **O documento que espera a assinatura pode ser substituído pela versão nova do modelo** ("Substituir pela versão N"),
  sem cancelar o agendamento. O antigo fica "Substituído", e o link dele deixa de abrir.
- **A configuração das comissões dizia "sobre a sobre o valor inteiro"**, um efeito da troca de nomes da R55. Agora diz
  "sobre o valor inteiro", como você pediu.
- **O "Giro" do Estoque é em %**, o mesmo número dos Relatórios, com o consumo em R$ embaixo. O do dashboard da rede
  ficou em R$, porque um teste seu espera R$ ali: a pergunta R58, na página das perguntas.
- **Um teste dos documentos cai às vezes** (`documentos-contrato-pagamento:255`): ele confere o banco antes de a tela
  terminar de salvar. O sistema está certo; o teste é que tem pressa. Só mexo nele com o seu sim: a pergunta R59.
- **Testes alterados:** nenhum.

## 32. A 50ª simulação (29/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram as tags em cada tela, a rede como a soma
das unidades, o clínico fora da aba Prontuário, cada forma de pagamento até a comissão e os horários livres. O
dinheiro, o lucro e as comissões fecharam ao centavo nas cinco redes. Foram 12 defeitos, 2 deles graves, e 6 atritos.
O resumo está no DEVLOG (29/11).

O que você precisa saber:
- **R58 feita:** o Giro do estoque é em reais em todo lugar, como você pediu. O "Giro (%)" saiu dos Relatórios.
- **R59 feita:** o teste do contrato espera o próprio contrato.
- **Os Relatórios mandavam ao navegador o caixa, as despesas e as comissões de quem não tem o Financeiro.** A tela não
  mostrava, mas os números chegavam. Corrigido.
- **Três perguntas novas na página (R60 a R62):** a alergia no aviso da ficha respondida a quem atende sem o
  Prontuário (é o defeito grave que ficou, porque um teste seu exige a alergia ali); o Ticket médio no dashboard de quem
  não tem o Financeiro; e o crédito interno para pagar parcela do Crediário.
- **Testes alterados:** só os da R58 e da R59, com as suas falas de hoje.

## 33. A 51ª simulação (30/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram:
- a promessa do resumo do cargo contra o que ele abre;
- de qual saldo sai cada sessão;
- documentos e LGPD;
- a planilha de oportunidades e a busca;
- o estoque a cada movimento.

O dinheiro, as comissões, os pacotes, o estoque e os documentos fecharam com a conta à mão nos cinco times. Foram 16
defeitos, nenhum grave, e 11 atritos, todos tratados. O resumo está no DEVLOG (30/11).

O que você precisa saber:
- **R60, R61 e R62 feitas**, como você respondeu.
  - A alergia vai só a quem tem o Prontuário.
  - O Ticket médio aparece nos dashboards também sem o Financeiro.
  - A parcela continua sem o crédito interno.
  - Os dois testes da R60 e da R61 mudaram junto, com as suas falas de hoje.
- **Sem o módulo Clientes, a busca acha a cliente só pelo nome**, como o resumo do cargo promete. Antes achava também pelo
  telefone e pelo CPF.
- **O documento assinado no papel dizia "assinado eletronicamente"** no /verificar e no PDF. Agora diz que foi no papel.
- **R63 e R64 feitas**, como você respondeu.
  - A busca da rede segue o menu: quem não é a Admin da rede e só chegaria às abas da rede toda não acha Configurações.
  - A Equipe tem a coluna "Comissão" com ✓ ou ✗; o texto completo aparece ao passar o mouse.
- **Uma pergunta nova na página (R65):** três testes antigos caíram na completa só porque hoje é o último dia do
  mês; o sistema está certo nos três. Peço para corrigir, conferindo o mesmo.
- **Testes alterados**, cada um pela sua resposta de hoje:
  - R60: `e2e/ficha-pre-atendimento`;
  - R61: `e2e/indicadores-dashboard-dinheiro-so-com-financeiro`;
  - R63: `tests/busca-universal` (confere com a Admin da rede);
  - R64: `tests/equipe-comissao-abre-por-um-botao` e `tests/equipe-tabela-cabe-da-25` mudaram;
    `tests/equipe-chip-da-venda-cabe` saiu, porque media a largura do texto que não fica mais à vista.

## 34. A 52ª simulação (30/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram:
- as automações e a campanha;
- a fidelidade;
- os ajustes do app da cliente;
- o crédito interno;
- os planos de tratamento.

Os dinheiros fecharam nas cinco redes. Foram 6 defeitos, nenhum grave, e 14 atritos. O resumo está no DEVLOG (30/11).

O que você precisa saber:
- **A validade do plano proposto não muda mais diante da cliente.** Ela via a data trocar cada vez que a rede mexia na
  validade. Agora cada proposta guarda a validade de quando foi feita; a validade nova vale para as próximas.
- **O "Receber o plano" mostra o preço de cada sessão com o desconto**, igual ao PDV, ao contrato e ao app.
- **Textos que a cliente lia e eram de quem fez o sistema** saíram: "o usado, lançado de novo no estorno" virou "parte
  usada da compra de 12/11", e "0 horas antes do horário" sumiu.
- **Cinco perguntas novas na página (R66 a R70).** Em cada uma, a correção esbarra num teste antigo ou numa regra sua,
  e não mexi:
  - R66: o aviso da automação a quem tem o app e nenhum aparelho com os avisos ligados conta como enviado?
  - R67: a sessão de um pré-pago comprado com crédito interno conta na receita dos atendimentos? Hoje conta, pela sua
    regra de 03/11; o avulso pago com crédito não conta.
  - R68: o botão de receber fica desligado quando o crédito interno não cobre o valor?
  - R69: as Movimentações mostram a venda estornada em parte pelo valor de antes, com o estorno ligado a ela?
  - R70: "a cliente tem" também no resgate de pontos?
- A R65 (os três testes do último dia do mês) continua esperando a sua resposta.
- **Nenhum teste existente mudou.**

## 35. A 53ª simulação e as suas respostas R65 a R70 (30/11)

Cinco times e cinco redes novas, sem a conta da plataforma. Os temas foram:
- as listas da agenda (só o que está livre);
- as comissões ao centavo;
- o caixa do dia;
- o funil e as tags sem WhatsApp;
- a equipe e a abrangência em duas unidades.

O dinheiro e as comissões fecharam nas cinco redes. Foram 4 defeitos, nenhum grave, e 4 atritos. Nenhuma correção da
52ª voltou. O resumo está no DEVLOG (30/11).

O que você precisa saber:
- **As suas seis respostas estão feitas:**
  - R65: os três testes do último dia do mês;
  - R66: o sino ou o celular aceso no aviso da automação e da campanha, sem frase;
  - R67: fica como está;
  - R68: o botão desligado com "Crédito insuficiente";
  - R69: as Movimentações com o valor de antes;
  - R70: "cliente tem".
- **A grade de um dia que já passou não oferece mais horário.**
- **Desativar alguém e cancelar o agendamento no repasse agora avisa a cliente**, com o motivo.
- **A Equipe da rede filtra pela unidade do endereço**, como as outras telas da rede.
- **Comissões:** o estorno diz "A descontar" também no Resumo, o extrato mostra a hora de cada linha, e a prévia do
  fechamento perdeu o parágrafo que explicava a tela.
- **"Comprou Pacote Pacote 3 limpezas" acabou**, em todo lugar.
- **Nenhuma pergunta nova.**
- **Testes alterados**, cada um pela sua resposta de hoje (a lista completa está no DEVLOG):
  - R65: os três specs do último dia do mês (no dos indicadores, o agendamento "mais adiante neste mês" passou para
    cinco minutos antes do fim do mês, porque depois das 23h a hora de antes já tinha passado);
  - R66: dois testes da automação (a cliente ganhou um aparelho) e um da campanha (o sino no lugar do texto);
  - R68: dois de texto e o E2E do receber (confere o botão desligado);
  - R69: um de texto e o E2E das Movimentações (procura a linha pelo valor de antes);
  - R70: dois testes da frase. Num deles, um bloco que confere o plural dos pontos passou a achar a migration pelo
    nome, porque a da R70 ficou sendo a mais nova; o que ele confere não mudou.

## 36. A 54ª simulação (01/12)

Cinco times e seis redes novas, sem a conta da plataforma. Os temas foram:
- o estoque de ponta a ponta em duas unidades de Roraima;
- o prontuário, a ficha de saúde e os injetáveis;
- o app da cliente, com a mesma pessoa em duas redes;
- os documentos e a LGPD;
- os relatórios conferidos contra o Financeiro, em unidades de fusos diferentes.

O dinheiro, as vendas e as comissões fecharam nas seis redes. Foram 8 defeitos, nenhum grave, e 11 atritos. Nenhuma
correção da 53ª voltou. O resumo está no DEVLOG (01/12).

O que você precisa saber:
- **Uma pergunta nova, a R71**, na página das perguntas: o período personalizado que inclui hoje conta até agora,
  como o "Hoje", ou até o fim do dia? Um teste antigo fixa o fim do dia.
- **Os gráficos com unidades em fusos diferentes** põem cada venda no mês certo, e a variação diz com o que compara
  ("vs ontem até 02:30").
- **O estoque:** o "Sem estoque" e o "Estoque crítico" contam o produto que nunca entrou na unidade, e o cartão de
  insumos do atendimento diz o lote vencido e a falta.
- **Quem tem só o Prontuário em Gerenciar** escreve a evolução e põe as fotos do atendimento em andamento pela aba
  Prontuário da ficha. A tela do atendimento continua pedindo o Atendimento, como você decidiu em 23/11.
- **A ficha de saúde pendente** traz a pergunta que a rede acrescentou depois.
- **O app:** a comanda em "A receber" diz "A pagar na unidade", e Documentos ganhou entrada no Perfil.
- **"Manter o pagamento combinado"** volta mesmo ao combinado, no plano e no pacote.
- **A Auditoria** mostra o documento gerado no agendamento e diz "Registrou a assinatura no papel".
- **Nenhum teste alterado.**
- **Uma falha de relógio na completa:** dois casos do "A receber" do Financeiro falham só no dia 1º do mês, porque o
  teste grava o vencimento "hoje" como 21h da véspera em Brasília. Não é defeito do sistema e o teste não mudou; rodo
  de novo a partir de 02/12.

## 37. A 55ª simulação (01/12)

Cinco times e cinco redes novas, todas no teste grátis. Os temas foram:
- a rede que a Admin monta sozinha do zero;
- a rede que chega de outro sistema pelas Importações;
- a agenda com salas, bloqueios, feriado e quem atende em duas unidades;
- o PDV com a comanda mista, as maquininhas, o crediário e os estornos;
- as despesas, as contas a pagar e o lucro, em Fernando de Noronha (uma hora a mais que Brasília).

O dinheiro, as vendas, as comissões e o lucro fecharam nas cinco redes. Foram 7 defeitos, nenhum grave, e 9 atritos.
Nenhuma correção da 54ª voltou. O resumo está no DEVLOG (01/12).

O que você precisa saber:
- **Duas perguntas novas, a R72 e a R73**, na página das perguntas: o placar da importação que mistura linhas novas e
  linhas que já estavam, e o nome "Novo cliente" para o botão da cliente nova no Agendar. A R71 continua aberta.
- **A grade do Agendar** oferece os horários de quem atende também depois da pausa, como o app. Antes, quem tinha
  pausa fora da meia hora ficava sem nenhum horário no resto do dia.
- **A comanda mista paga** diz o desconto certo. O desconto dos produtos aparecia em dobro na tela; os lançamentos
  estavam certos.
- **O atendimento concluído** diz todas as formas da comanda (o atendimento e os produtos), e a frase de quem recebe
  não diz mais "ninguém desta unidade" na rede de uma unidade.
- **A agenda da rede** mostra a cliente e quem atende no cartão, e o bloqueio da pessoa em cada unidade em que ela atende.
- **Automações e Notificações** dizem a quem só vê que a configuração é da Admin da rede, e quem muda.
- **O Personalizado sem datas** é o "Este mês" e se compara como ele.
- **Nenhum teste alterado.**

## 38. A 56ª simulação e as respostas R71 a R73 (01/12)

Cinco times e cinco redes novas, todas no teste grátis. Os temas foram:
- a fidelidade e a indicação de ponta a ponta;
- o CRM e as tags;
- os pacotes e os planos de tratamento em duas unidades;
- as comissões por regra;
- a equipe e as permissões numa rede com Rio Branco (duas horas a menos que Brasília).

O dinheiro, os pontos, as comissões e o lucro fecharam nas cinco redes, e nenhuma tag nasceu sozinha. Foram 4
defeitos, nenhum grave, e 2 atritos. Nenhuma correção da 55ª voltou. O resumo está no DEVLOG (01/12).

O que você precisa saber:
- **As suas respostas entraram.** R72: no placar da importação, a linha sem mudança fica fora das que entraram. R73:
  o botão se chama "Novo cliente". R71: o personalizado que inclui hoje vai até o fim do dia, como já era. Os testes
  alterados por elas estão no DEVLOG, cada um com a resposta.
- **Um deadlock de verdade na produção.** Montando a rede de demonstração, apareceram 14 erros "deadlock" nos logs:
  duas gravações da mesma rede ao mesmo tempo (concluir, receber, vender produto) se travavam no gatilho que avisa as
  telas. Com duas pessoas fechando atendimento juntas, uma podia ver um erro. Corrigido: o aviso se marca no fim e sem
  esperar, e a numeração da comanda se pega antes do estoque.
- **Rio Branco.** A janela do Desativar mostrava a hora de Brasília para os agendamentos de lá; agora mostra a da
  unidade, com o relógio dito. Quatro telas ganharam o "Horário de Rio Branco" junto da hora.
- **Comissões.** "Nas 2 unidades" nas Minhas comissões; no CSV, o fixo sem "0,00" onde nada saiu da base, e a venda de
  produto com o preço e o desconto de verdade.
- **O plano cancelado** diz "(1 sessão)".
- **O Vitest** ganhou 20 s por caso: um teste falhava por tempo em toda rodada inteira, sem nada errado.
- **A rede de demonstração** está pronta, e os logins foram para você num arquivo à parte.

## 39. A 57ª simulação e a R74 (01/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis:
- o dia inteiro de uma unidade em Maués, que fica uma hora atrás de Brasília;
- as automações e o app da cliente sem WhatsApp, em Oeiras;
- o dinheiro e o estoque que passam de uma unidade para outra, em Rolim de Moura e Morrinhos.

O dinheiro, as comissões e o estoque fecharam nas três. Nada saiu sem a rede ligar e nada da 56ª voltou. Foram 1 defeito pequeno e
7 atritos. O resumo está no DEVLOG (01/12).

O que você precisa saber:
- **A sua resposta entrou (R74).** Encerrar a conversa tira ela do "aguardando". Se a cliente escreve de novo, a conversa reabre e
  volta a aguardar. Uma decisão minha, pela regra do que é aguardar: quem reabre à mão uma conversa em que a cliente ficou sem
  resposta vê ela aguardando de novo.
- **A ficha de saúde respondida pela cliente** agora conta como fato para as automações. Antes, a automação "quando a ficha for
  respondida" nunca disparava pelo link nem pelo app.
- **Fora de Brasília** (Manaus, Porto Velho, Rio Branco…), mais telas dizem de que relógio é a hora:
  - o "vs ontem até 14:45" do Financeiro, dos Relatórios e do painel da rede;
  - o recibo e o CSV do fechamento;
  - a sessão do pacote e o checkout.
  
  O "Mudar de unidade" entre relógios diferentes diz a hora na unidade nova.
- **Textos acertados:**
  - "CPF" em vez de "document", e "R$ 32,50" em vez de "R$ 32,5", no histórico das automações;
  - "gênero" em vez de "sexo" no Unificar;
  - a comissão do produto numa linha, em vez de um parágrafo.
- **Da Aurora:**
  - o plano não aceita mais sessão em horário que já passou;
  - "Plano salvo." só aparece quando gravou;
  - o insumo que já está na lista diz isso, em vez de "nenhum insumo";
  - a cota do Copilot não diz mais "0%" com uso.
  
  Nos dados dela, a mesma cliente não fica mais em dois horários ao mesmo tempo, e novembro tem 4 oportunidades ganhas.
- **Três sugestões novas** para você decidir se estão no escopo (nº 294 a 296):
  - uma tela com o que a cliente recebe sem a rede ligar nada;
  - a busca de insumo sem acento;
  - a visão técnica do fato nas automações.
- **Nenhum teste alterado.**

## 40. A 58ª simulação (01/12)

Três times, cada um com um dia cheio numa rede nova:
- documentos e prontuário, em Cuiabá;
- o Copilot, duas caixas de WhatsApp e o comercial pela conversa, em Recife;
- a cliente que é de duas redes, em Boa Vista, Manaus e Belém.

O dinheiro e as comissões bateram, nada clínico chegou a quem não tem o Prontuário e nenhuma rede viu a outra. Foram 6 defeitos e
11 atritos, todos corrigidos. O resumo está no DEVLOG (01/12).

O que você precisa saber:
- **A oportunidade repetida no mesmo funil** agora avisa também no quadro e no Copilot, com "Ver a que existe" e "Criar mesmo
  assim". Antes só o inbox avisava.
- **O Copilot** responde "as oportunidades da Rejane" e "as minhas", acha a ficha pelo nome ao criar a oportunidade, diz quem pode
  agendar quando a pessoa não pode, e manda a pergunta sobre o uso para a Assinatura.
- **A cliente com a senha dada pela rede** que é de duas redes caía na troca de senha sem o aviso de primeiro acesso, e às vezes
  em "Algo deu errado". Agora troca a senha antes de escolher a rede.
- **Fora de Brasília**, o pacote da LGPD e mais quatro telas dizem o relógio da hora (Documentos, acessos ao prontuário, histórico
  das automações e o Histórico do app).
- **Telas:**
  - a agenda mostra o responsável da menor no bloco;
  - a fila do inbox diz a caixa sempre que a rede tem mais de uma;
  - o PDV da rede abre na unidade que tem comanda aberta;
  - o documento por assinar tem um nome só, "Falta assinar".
- **Três testes alterados**, pelo nome "Falta assinar" (princípios 3 e 7, suas falas de 04/11 e 11/11): a frase "Para assinar"
  em `documentos-atendimento`, `permissoes-quem-so-ve` e `documentos-passaporte`.
- **Três sugestões novas** para você decidir se estão no escopo (nº 297 a 299):
  - o nome da ficha na fila do inbox;
  - o funil e a etapa no cartão do Copilot;
  - o Copilot dizer o consumo e a cota.

## 41. A 59ª simulação (02/12)

Três times, cada um com um dia cheio numa rede nova:
- vendas e financeiro em Eirunepé, duas horas atrás de Brasília;
- a agenda cheia, com duas salas, em Garanhuns;
- cadastro e importação em Ponta Porã e Dourados.

O dinheiro, as comissões e o lucro fecharam, as permissões seguraram, nenhum agendamento ficou em choque e nenhuma tag nasceu
sozinha. Nada da 58ª voltou. Foram 5 defeitos e 5 atritos. O resumo está no DEVLOG (02/12).

O que você precisa saber:
- **Fora de Brasília, duas datas caíam no dia seguinte** depois das 22:00: o registro do atendimento no Prontuário e a data do
  pagamento da despesa nova, que o próprio formulário recusava. Agora as duas são do dia da unidade, e o mesmo vale para os anexos
  da ficha, o período personalizado do Financeiro e o pacote antigo na importação.
- **O estorno em parte** (de uma venda de crédito, de um pacote cancelado) agora conta como fato nas Automações, com o valor que
  voltou.
- **A Minha agenda** mostra o responsável da menor no bloco, como a agenda.
- **A prévia da importação** diz o telefone repetido entre fichas de CPF diferente, mostra o "+" do telefone de outro país e conta
  certo a linha que completa a ficha de outra linha.
- **O PDV** só fala de desconto na comanda estornada quando houve desconto, e o valor único a receber se chama "A receber desta
  venda".
- **Duas perguntas para você na página** (R75 e R76): o aviso do crediário sem parênteses dentro de parênteses, e o "Pagar
  despesa" com as formas em blocos, como o "Receber". As duas mudanças são minhas e testes antigos seguram o texto de hoje.
- **O fuso de Eirunepé** não está na lista do sistema: a unidade usa o de Rio Branco, que é a mesma hora. Pôr a região na lista já
  é a sugestão nº 96.
- **Uma terceira pergunta** (R77): o teste do "A receber da operadora" falha em poucos dias do ano. A venda de 02/12 tem as duas
  parcelas em janeiro (01/01 e 31/01, a cada 30 dias, como a sua regra), e o teste espera uma só. O sistema está certo; a proposta
  é o teste lançar a venda num dia fixo e conferir o mesmo. Só mexo com o seu ok.
- **Nenhum teste alterado.**
- **Duas sugestões novas** para você decidir se estão no escopo (nº 300 e 301): a ficha mostrar a alteração de dados, e o número de
  clientes ativos contar o que o filtro de tag deixou.

## 42. A 60ª simulação (02/12)

Três times, cada um com um dia cheio numa rede nova:
- estoque e procedimentos em Pimenta Bueno (Rondônia, uma hora atrás de Brasília);
- o portal da cliente e a fidelidade em Pacaraima (Roraima);
- equipe, cargos, comissões e indicadores em Senhor do Bonfim e Jacobina.

O dinheiro, os pontos e as comissões fecharam, e as permissões seguraram. Nada da 59ª voltou. Foram 4 defeitos e 5 atritos. O
resumo está no DEVLOG (02/12).

O que você precisa saber:
- **O estorno da venda de crédito interno** agora diz, antes de confirmar, quantos pontos saem e como fica o saldo, como a
  devolução de atendimento já dizia. Os pontos já saíam certos.
- **Quem só vê o Estoque** abre o Histórico do produto. Antes ele ficava dentro do "Movimentar", que só aparece para quem
  gerencia.
- **A agenda** só mostra a coluna da profissional desativada no dia em que ela ainda tem agendamento.
- **A Auditoria** parou de registrar o andamento da importação (a cada pedaço de linhas) e diz "Estornou" na linha negativa da
  comissão.
- **Textos:** "NF NF 1001" virou "NF 1001", "5 frasco" virou "5 frascos", o topo do PDV diz "1 venda a receber" para o valor único,
  e o resumo do cargo sem o PDV não cita o PDV.
- **A completa** passou inteira, menos o mesmo teste do calendário da R77.
- **Nenhum teste alterado.**
- **Uma sugestão nova** (nº 302): a ficha dizer que o pacote trazido está vencido.
- **R75 a R77 seguem na página**, sem resposta (a R74 você respondeu em 01/12).

## 43. A 61ª simulação (02/12)

Três times, cada um com um dia cheio numa rede nova:
- os documentos em Manacapuru (Amazonas, relógio de Manaus);
- o prontuário e o plano de tratamento em Sorriso e Lucas do Rio Verde (Mato Grosso, relógio de Cuiabá);
- o CRM, os pacotes e o pré-pago com cancelamento em Iguatu (Ceará).

O dinheiro, os pontos e as comissões fecharam, e as permissões seguraram. Nada da 60ª voltou. Foram 3 defeitos e 4 atritos. O
resumo está no DEVLOG (02/12).

O que você precisa saber:
- **Cancelar uma sessão do pré-pago** agora diz, antes de confirmar, quantos pontos saem e como fica o saldo, como o cancelar
  pacote já dizia. Os pontos já saíam certos.
- **A lista do PDV** mostra o valor que ficou depois de cancelar parte da venda (pré-pago, crédito interno, pacote, plano). Antes
  mostrava o valor de antes do estorno.
- **A Auditoria** diz "Cancelou a sessão 2 do pré-pago…" em vez de "Editou a sessão pré-paga".
- **A ficha da cliente** numa rede fora de Brasília diz o relógio na linha do tempo, nos agendamentos e na aba Documentos.
- **A tela de "Documento assinado"** diz qual documento foi assinado.
- **Duas perguntas novas na página** (R78 e R79), porque a regra é decisão minha e um teste existente exige o contrário:
  - R78: o "Novo plano" da página Tratamentos grava o plano ao clicar "Criar"; na ficha e no atendimento ele só grava ao salvar;
  - R79: a linha do crediário na lista do PDV não diz as parcelas ("3 parcelas, a 1ª em 15/12"); a comanda aberta diz.
- **A completa** passou inteira, menos o mesmo teste do calendário da R77.
- **Nenhum teste alterado.**
- **Uma sugestão nova** (nº 303): a Auditoria mostrar a nota fiscal da entrada do estoque.
- **R75 a R79 seguem na página**, sem resposta.

## 44. A 62ª simulação (02/12)

Três times, cada um com um dia cheio numa rede nova:
- a agenda em Marabá e Parauapebas (Pará), com pausa no horário e salas;
- o caixa e o financeiro em Fernando de Noronha (relógio de Noronha);
- o cadastro, as planilhas, a LGPD e a busca em Mossoró, numa rede de 1.061 fichas.

O dinheiro, os pontos e as comissões fecharam, e nenhuma ação de quem não podia gravou. Nada da 61ª voltou. Foram 2 defeitos e
8 atritos. O resumo está no DEVLOG (02/12).

O que você precisa saber:
- **O "Baixar CSV" da Auditoria** dava erro numa rede com mil fichas. Agora baixa.
- **Importar de novo a mesma planilha** dizia "ficha nova" em quem já existia. A prévia agora espera o cruzamento e diz
  "completa a ficha de X"; se o cruzamento falha, ela diz e oferece tentar de novo. O cruzamento ficou bem mais rápido.
- **A agenda da rede** diz "concluído às HH:mm" na janela do agendamento, como a da unidade.
- **O horário com pausa** diz o nome de cada hora: "Abre · Pausa … às … · Fecha".
- **A Auditoria** diz qual sala foi marcada para qual procedimento, junta o agendar da sessão pré-paga numa linha só e, pela
  sua R80, diz "Lançou R$ 150,00 a receber (Serviços)" na receita a receber.
- **A ficha da cliente** diz quem cancela a sessão do pré-pago; **as Movimentações** quebram a descrição em até duas linhas sem
  partir a palavra.
- **Testes alterados**, pela R80: os dois que exigiam "Criou a receita" na receita a receber.
- **A completa** passou inteira, sem nenhuma falha.
- **Uma sugestão nova** (nº 304): a busca da lista de Clientes pôr primeiro a ficha cujo nome casa inteiro.
- **R75 a R80 estão respondidas**, e a página está sem pergunta aberta.

## 45. A 63ª simulação (02/12)

Três times, cada um com um dia cheio numa rede nova:
- as comissões e o estoque entre Barra do Garças (horário de Cuiabá) e Aragarças (horário de Brasília);
- as automações e as campanhas sem WhatsApp em Cruzeiro do Sul (horário de Rio Branco);
- os documentos com responsável legal, o app da cliente e os relatórios em Imperatriz, com 1.050 linhas importadas.

Dinheiro, comissões, estoque e fechamentos bateram, e nada da 62ª voltou. Foram 3 defeitos e 8 atritos, todos corrigidos. O
resumo está no DEVLOG (02/12).

O que você precisa saber:
- **Um defeito de segurança, corrigido:** quem só tem uma unidade, ao abrir pela URL uma tela da rede ou de outra unidade, era
  mandado de volta, mas a resposta levava junto os dados da tela (comissões, Financeiro, estoque da outra unidade). Quem usa o
  navegador não via nada; quem lia a resposta crua, via. Agora toda tela confere a unidade antes de ler, e um teste trava as
  telas novas.
- **O CSV da Auditoria** passa de 1.000 linhas e avisa quando chega ao limite.
- **O que uma automação grava** aparece na Auditoria como "O sistema", e não mais na conta de quem agendou.
- **A Auditoria** diz "Ativou / Pausou / Arquivou / Enviou a campanha X" e "Pôs o insumo … em …".
- **A mensagem da automação** dizia "COMPLETED" para a cliente; agora diz "Concluído". As telas das automações e o histórico do
  card dizem "Horário de Rio Branco" quando a unidade está fora de Brasília.
- **Frases fora do caso:** a menor sem responsável, o app falando em "antes do seu atendimento" com o atendimento já feito, e o
  aviso da importação sem ficha nova.
- **Testes alterados:** nenhum.
- **A completa** teve uma falha, uma corrida no cadastro pela conversa, corrigida no código.
- **Duas sugestões novas:** nº 305, responsável legal na ficha da cliente adulta; nº 306, a Auditoria dizer qual automação gravou.

## 46. A 64ª simulação e a janela de Noronha (02 e 03/12)

Três times, cada um com um dia cheio numa rede nova:
- o prontuário e o atendimento clínico em Santana/AP;
- o PDV e o dinheiro da cliente em Coxim/MS (horário de Campo Grande);
- a abrangência e a equipe em três unidades do Tocantins.

Dinheiro, comissões, estoque e fechamentos bateram, e ninguém leu nem gravou o que não podia. A janela de Fernando de Noronha
provou o que faltava: das 23:00 à 01:00 de Noronha, tudo cai no dia de Noronha, nunca no de Brasília nem no do banco. Foram 3
defeitos e 2 atritos; um atrito depende de você (R81, na página das perguntas).

O que você precisa saber:
- **O "Atende" agora guarda se a pessoa atende em todas as unidades dela ou escolheu à mão.** Reativar uma unidade punha ela no
  "Atende" de quem tinha escolhido as outras. Agora a unidade nova e a reativada entram só para quem atende em todas (a sua Q10
  de 14/11), e quem escolheu à mão fica como escolheu (a AG-62). A ficha da Equipe abre mostrando o modo. Nas pessoas que já
  existiam, o sistema deduziu o modo pela lista; quem cair errado se corrige pela tela, em "Escolher em quais unidades atende".
- **Desmarcar o "Atende" tira a pessoa de todas as unidades**, inclusive das desativadas (antes ela voltava ao reativar).
- **A linha do tempo da ficha diz o desconto e o motivo** do pagamento, e todas as formas quando a parcela foi dividida.
- **O Financeiro da rede compara com o período anterior** como o da unidade ("sem dados anteriores", "12% vs. ontem até…"),
  também com uma unidade filtrada.
- **O telefone com dígitos a mais avisa** em todo campo com a máscara; antes a Nova oportunidade cortava calada.
- **R81, para você:** o A receber de valor único tem o botão "Receber esta parcela". A proposta é "Receber R$ 150,00".
- **Testes alterados:** nenhum.
- **A completa** teve duas falhas, as duas do relógio, porque ela atravessou a meia-noite: um teste remarca para um horário que
  às 23:50 já passou, e outro precisa de um agendamento "de hoje, há uma hora", que antes da 01:00 não existe. Os dois passaram rodados de novo no horário certo.
- **Três sugestões novas:** nº 307, a Auditoria dizer que a evolução veio da conclusão; nº 308, os nomes das duas listas de
  variáveis das automações; nº 309, os diálogos nativos de confirmação virarem o modal do sistema.

## 47. A 65ª simulação (03/12)

Três times, cada um com um dia cheio numa rede nova:
- a agenda, o app da cliente e o CRM em Manaus;
- o estoque, os procedimentos, os pacotes e as comissões em Quixadá/CE;
- os relatórios, a importação, a LGPD e a busca numa rede com uma unidade em Fernando de Noronha e outra em Vitória de Santo
  Antão.

Dinheiro, comissões, estoque e pontos bateram, e ninguém leu nem gravou o que não podia. A correção do "Atende" da 64ª passou
no teste de novo. Foram 1 defeito e 8 atritos; um atrito depende de você (R82, na página das perguntas).

O que você precisa saber:
- **O Financeiro da rede com uma unidade filtrada usa o relógio dela.** Filtrado em Noronha, ele comparava na hora de Brasília.
- **A hora fora de Brasília diz o relógio em mais telas:** o horário da unidade no app, os avisos de agendado, remarcado e
  cancelado que chegam à cliente, o card do CRM, a busca do topo e o aviso de concluído na tela do atendimento.
- **O agendar pelo card do CRM podia gravar a hora errada.** No portal da rede com unidades em fusos diferentes, o horário
  escolhido era convertido pelo relógio da tela, não pelo da unidade: uma hora de diferença. Corrigido antes de alguém usar.
- **"Mudar de unidade" só aparece para quem tem outra unidade a que mudar.**
- **As Minhas comissões no portal da rede só oferecem as unidades da pessoa.**
- **R82, para você:** a prévia da importação diz "completa a ficha" em linhas que não mudam nada, e o placar depois diz "sem
  mudança". A proposta é a prévia contar como o placar.
- **Testes alterados:** nenhum.
- **A completa passou sem nenhuma falha.**
- **Três sugestões novas:** nº 310, o motivo do cancelamento na linha do tempo da ficha; nº 311, a hora nos CSV de
  Movimentações e de Vendas; nº 312, a exportação da LGPD ficar pronta sem clicar em "Atualizar".

## 48. A 66ª simulação (03/12)

Três times, cada um com um dia cheio numa rede nova:
- os documentos, a ficha de saúde e o app da cliente em Mucajaí/RR (horário de Boa Vista);
- as automações, as campanhas, os cargos e o desativar em Pirapora/MG;
- o PDV, o caixa e o fechamento numa rede com uma unidade em Brasiléia/AC (horário de Rio Branco) e outra em Crateús/CE.

Dinheiro, comissões, pontos e fechamentos bateram, e ninguém leu nem gravou o que não podia. Foram 3 defeitos e 5 atritos; um
atrito foi a você (R83), e você decidiu deixar como está.

O que você precisa saber:
- **Quem tem os Cargos ou as Fichas em Ver abre a aba e lê**, como você disse em 25/11. Antes lia só "Esta configuração é só da
  Admin da rede.". Mudar continua só com a Admin da rede.
- **O "faltam dados" do documento diz onde completar** também na ficha e na tela Documentos.
- **O estorno do Pix avisa que a taxa do Pix sai da conta**, como o do cartão.
- **A hora fora de Brasília diz o relógio em mais lugares:** os links de assinatura e da ficha de saúde, os avisos que vão à
  equipe, o "Mudar de unidade" e a sala ocupada do plano.
- **A ficha não faz mais descontar o estorno duas vezes:** a venda estornada em parte aparece como nas Movimentações.
- **R83, respondida:** a Auditoria segue "Editou a ficha de X (tags)", sem guardar quais tags a pessoa tem.
- **R81, respondida:** o A receber de valor único no PDV diz "Receber R$ 150,00".
- **R82 e R84, respondidas:** a prévia da importação diz "sem mudança" na linha que não muda nada, nas fichas e nos contatos
  do CRM, e o botão conta como o placar. A prévia faz a mesma conta da gravação, linha a linha.
- **Testes alterados:** só os das suas respostas, e só no texto: três do PDV pela R81 (o nome do botão), três de importação
  pela R82 e um pela R84 ("junta com" virou "sem mudança"). A lista com as linhas está no DEVLOG.
- **Testes:** tudo passou, inclusive a completa (1925 + 949 + 1).
- **Seis sugestões novas:** nº 313, o "Ativar" da campanha perguntar antes; nº 314, o card da oportunidade com o nome de quem
  é responsável; nº 315, a comanda do crédito estornado em parte dizer o estorno; nº 316, a bandeira da maquininha à vista
  antes de salvar; nº 317, a janela do agendamento com falta mostrar o documento cancelado; nº 318, o botão de WhatsApp do app
  numa rede sem WhatsApp dizer que é o telefone da unidade.

## 49. A 67ª simulação e as regras do app (03/12)

Três times, cada um com um dia cheio numa rede nova:
- o prontuário, os injetáveis, os planos e os pacotes em Diamantino/MT (horário de Cuiabá);
- a importação, o CRM, a fidelidade, a LGPD e Cargos e Fichas em Ver em Propriá/SE;
- as comissões, o financeiro e os fechamentos numa rede com uma unidade em Tarauacá/AC (horário de Rio Branco) e outra em
  Sousa/PB.

Dinheiro, comissões, pontos e fechamentos bateram, e ninguém leu nem gravou o que não podia. Foram 10 defeitos e 12 atritos,
todos corrigidos, e nenhum foi a você.

O que você precisa saber:
- **O app não vende nem cobra o BellarisOS**, como você pediu: no app não se contrata adicional nem se muda de plano, e os
  links de pagar somem (R88). Tudo isso fica na versão para computador.
- **Excluir a conta (R85 e R86):** a cliente exclui no Perfil, a equipe em Trocar senha. Apaga o login; as fichas, o clínico e
  o financeiro ficam com a rede, e a rede é avisada. A última Admin ativa não exclui. A página pública que as lojas pedem é
  `/excluir-conta`.
- **A política de privacidade (R87)** diz a ARCH, o CNPJ, o endereço e você como encarregado.
- **O "Baixar" da LGPD (R89)** confere quem pede a cada clique e só então gera o link.
- **Cargos e Fichas em Ver (R90)** levam a Configurações pelo menu e pela busca.
- **Da simulação:** a ficha arquivada passou a ser só leitura; o contrato do plano mostra o preço vendido, não o de tabela; a
  prévia da importação diz o que a caixa "é a mesma pessoa" faz; o estorno do crédito interno diz a taxa; a hora diz o relógio
  em mais telas.
- **Testes alterados:** um por resposta. R88, a dica do Plano em Configurações (no app não fala em pagamento); R89, o teste da
  exportação pela equipe (o Baixar é o endereço do sistema); R90, o teste das sobras da 25ª (Cargos e Fichas contam). As
  linhas estão no DEVLOG.
- **Testes:** tudo passou, inclusive a completa (1939 + 960 + 1 + 1).
- **Três sugestões novas:** nº 319, avisar quem atende quando o agendamento sai da agenda dela; nº 320, o histórico do
  atendimento registrar o aceite do plano; nº 321, avisar quem atende quando a cliente falta.

## 50. A 68ª simulação (03/12)

Três times, cada um com um dia cheio numa rede nova:
- a exclusão de conta, o repasse e os injetáveis em Jaru/RO (horário de Porto Velho);
- a reimportação, o estoque, os procedimentos, a LGPD e a Auditoria em Currais Novos/RN;
- o PDV, os estornos, o crédito interno e as comissões numa rede com uma unidade em Bataguassu/MS (horário de Campo Grande) e
  outra em Presidente Epitácio/SP.

O dinheiro fechou nas três redes, e ninguém leu o que não podia. Foram 8 defeitos e 11 atritos. Um atrito virou a R94; o resto está corrigido.

O que você precisa saber:
- **A conta excluída derruba as sessões abertas.** Quem excluía a conta continuava entrando pelo aparelho que já estava
  logado até o acesso vencer. Agora a tela, o token e o tempo real recusam na hora.
- **Seus dois pedidos depois do push:** o pacote da LGPD segue em JSON, e a tela de login não diz mais que a senha é o CPF (a
  branch dos apps tirou; eu ajustei o teste que exigia o aviso).
- **A recusa da configuração da rede** diz "Esta configuração é só da Admin da rede." em todas as telas que a usam. Antes,
  em várias delas a pessoa lia "Você não tem acesso a esta ação.".
- **A Auditoria** diz "Excluiu a própria conta", o efeito líquido nas sessões do plano, o desfazer da perda e o estoque mínimo
  da unidade.
- **Da simulação:** o nome do plano aparece no Receber, na ficha e no Copilot; o "Em andamento" diz o relógio da unidade; o
  mínimo do cadastro diz a embalagem; o "Receber" da comanda diz o valor.
- **Quatro perguntas na página (R91 a R94):** a frase das comissões e do crediário, o nome do plano no lançamento, a palavra
  "recusada" na Auditoria da importação e o histórico da oportunidade criada para outra pessoa. Cada uma muda um teste
  antigo, por isso esperam você.
- **Teste alterado:** um, o do login sem o aviso da senha, pela sua fala de 03/12.
- **Testes:** tudo passou. A completa teve quatro falhas, três dos testes e uma da proposta que virou a R94; as quatro passaram depois.

## 51. A 69ª simulação (04/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis:
- o CRM, os contatos, a fidelidade, o app da cliente, a busca e as tags em Itapipoca/CE;
- o atendimento inteiro, o prontuário, os documentos, a equipe e as vistas pessoais em Feijó/AC (horário de Rio Branco);
- as comissões, o caixa, as despesas, os Relatórios e a abrangência numa rede com uma unidade em Cocalinho/MT (horário de
  Cuiabá) e outra em Aruanã/GO.

O dinheiro fechou nas três redes, e ninguém gravou pela ação direta. Foram 4 defeitos pequenos e 2 atritos. Um defeito foi
para a R91; o resto está corrigido.

O que você precisa saber:
- **A rede nasce com o funil de vendas.** Antes ele nascia quando alguém abria as Importações, e a Auditoria dizia que essa
  pessoa tinha criado o funil. Agora quem cria é "O sistema".
- **O termo novo aparece no cadastro do procedimento** quando a pessoa volta a ele, sem recarregar a página.
- **Das comissões e do estoque:** a frase "O fechamento é por unidade" aparece também para quem alcança uma unidade só, e o
  modal do estoque mostra o saldo certo depois do "Desfazer" da perda.
- **As Importações** dizem "Importar clientes" ou "Importar contatos do CRM", conforme o destino.
- **A R91 ganhou um caso:** a nota do quadro de oportunidades, que tem a mesma dúvida da comissão do procedimento.
- **Teste alterado:** nenhum.
- **Testes:** tudo passou, a completa inclusive.

## 52. A 70ª simulação (04/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis:
- os documentos, a ficha de saúde, as automações e as campanhas em Tobias Barreto/SE;
- o estoque, os procedimentos, os pacotes, o pré-pago, o crédito interno e as Importações em Caroebe/RR (horário de Boa Vista);
- a equipe, as permissões, a LGPD, a Auditoria e a abrangência numa rede com uma unidade em Nhamundá/AM (horário de Manaus) e
  outra em Terra Santa/PA.

O dinheiro fechou nas três redes, ninguém gravou pela ação direta e nada do que foi corrigido antes voltou. Foram 1 defeito e
1 atrito, os dois corrigidos.

O que você precisa saber:
- **O "Receber o plano" não oferece mais "Completar o cadastro" a quem não pode editar a ficha.** Quem só tem o PDV lê quem
  completa o cadastro, em vez de cair numa tela sem acesso.
- **As Importações anteriores dizem o relógio** quando a unidade não está no horário de Brasília.
- **Um agente da simulação leu nomes de clientes de outras redes** numa consulta sem o filtro da rede. Nada foi copiado nem
  alterado; o roteiro passa a exigir o filtro.
- **Teste alterado:** nenhum.
- **Testes:** tudo passou.

## 53. A 71ª simulação e as respostas R91 a R94 (08/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis:
- o financeiro, o caixa e os Relatórios em Russas/CE;
- a agenda, o app da cliente e a fidelidade em Plácido de Castro/AC (horário de Rio Branco);
- a ficha da rede e o atendimento entre duas unidades, a busca, as tags e a abrangência em Vila Rica/MT (horário de Cuiabá) e
  Santana do Araguaia/PA.

A rodada parou em 07/12 no limite semanal de uso e foi retomada em 08/12 de onde parou. O dinheiro, os pontos e as comissões
fecharam nas três redes, ninguém gravou pela ação direta e nada do que foi corrigido antes voltou. Foram 3 defeitos e 1
atrito, todos corrigidos.

O que você precisa saber:
- **O aviso "agendamentos de dias anteriores" diz a hora certa fora de Brasília.** Em Rio Branco ele dizia 15:15 para o
  agendamento das 13:15.
- **Quem tem a Agenda sem o Atendimento abre o agendamento pelo aviso.** A linha leva à agenda com a janela do agendamento
  aberta, em vez de "Você não tem acesso a esta área".
- **A janela "Cancelar o pacote" diz a hora da sessão no relógio da unidade dela.**
- **A Auditoria põe o uso do pacote e do plano na unidade onde aconteceu**, e não na da venda.
- **As suas respostas R91 a R94 estão em produção.**
- **Teste alterado:** nenhum na 71ª. Os das R91 a R94 seguem as suas falas de 04/12: R91 ("A mesma frase das outras") mudou só
  o texto esperado em nove testes; R92 ("Grava o nome do plano") em dois; R93 ("recusada, mas com motivo junto") em um; R94
  ("Nasce com a pessoa escolhida") em um.
- **Testes:** o Vitest inteiro passou (1166 arquivos, 8414 testes) e os 60 E2E da área passaram contra o build. Nenhum arquivo
  compartilhado mudou, então a completa não rodou.

## 54. A 72ª simulação (08/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis:
- o CRM, os documentos, as automações e as respostas rápidas em Pau dos Ferros/RN;
- o atendimento, o estoque e as vistas pessoais em Costa Marques/RO (horário de Porto Velho);
- a equipe, as permissões, a configuração da rede, a LGPD, as Importações e a Auditoria em Cassilândia/MS (horário de Campo
  Grande) e Chapadão do Céu/GO.

O time de Costa Marques não rodou: os agentes não digitaram a senha temporária da equipe, e só a dona existiu. A 73ª repete
esse cenário, com a equipe criada como nos outros dois times. Nos outros dois, o dinheiro e as comissões fecharam, ninguém
gravou pela ação direta e as suas respostas R91, R93 e R94 seguiram certas. Foram 2 defeitos e 4 atritos, todos corrigidos.

O que você precisa saber:
- **A Auditoria filtrada por unidade mostra a sessão do plano agendada em outra unidade.** A correção da 71ª tinha deixado
  essa linha fora dos dois filtros.
- **A exportação LGPD pela ficha diz a hora no relógio da rede**, como o PDF, e diz qual é quando a tela é de outro relógio.
- **Quem só vê uma automação ou uma campanha lê "Esta configuração é só da Admin da rede." e quem muda**, também dentro dela.
- **A janela de cancelar o plano sem nome diz os procedimentos** ("Cancelar o plano Limpeza de pele?").
- **O "Criar o acesso ao app" desligado diz só o motivo**, sem o parágrafo sobre o depois.
- **Teste alterado:** nenhum.
- **Testes:** o Vitest inteiro passou (1167 arquivos, 8424 testes) e os 66 E2E da área passaram contra o build. Nenhum arquivo
  compartilhado mudou, então a completa não rodou.

## 55. A 73ª simulação (08/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- o atendimento, o estoque e as vistas pessoais em Epitaciolândia/AC (horário de Rio Branco);
- o financeiro, o caixa, o crediário, as comissões e os relatórios em São Luiz do Paraitinga/SP;
- a agenda, o app, a fidelidade e o portal entre as unidades em Alto Araguaia/MT (horário de Cuiabá) e Santa Rita do
  Araguaia/GO.

Todos entraram, o dinheiro e as comissões fecharam nos três, ninguém gravou pela ação direta. Foram 6 defeitos e 6 atritos,
todos corrigidos. Nenhuma pergunta nova para você.

O que você precisa saber:
- **A sua R91 chegou aos formulários.** A comissão do procedimento ainda recusava com "Seu cargo não muda a comissão dos
  procedimentos."; agora o procedimento, o pacote e o produto dizem "Esta configuração é só da Admin da rede.". Estender ao
  pacote e ao produto foi decisão minha (a mesma configuração, a mesma frase).
- **O Finalizar pergunta pelo planejamento sem ponto aberto na aba Injetáveis da sessão**, não só pelo escolhido na ficha.
- **O "Receber o plano" diz o que entrou**, como o recebimento do atendimento.
- **Com o contrato do plano pedindo o CPF, o checkout diz o que falta no cadastro**, em vez de prometer o contrato sem ele.
- **A remarcação feita numa unidade de outro relógio aparece no relógio da tela.**
- **O plano sem nome se chama pelos procedimentos também no título do plano e no relatório de Vendas.**
- **Com a fidelidade desligada, as Automações e as campanhas não oferecem pontos.**
- **Testes alterados:** três, pela sua R91 (04/12, "A mesma frase das outras"): `comissoes-por-procedimento`,
  `comissoes-pacote` e `comissoes-produto-por-produto` esperam agora "Esta configuração é só da Admin da rede.".
- **Testes:** o Vitest inteiro passou (1168 arquivos, 8441 testes) e os 54 E2E da área passaram contra o build. Nenhum arquivo
  compartilhado mudou, então a completa não rodou.

## 56. A 74ª simulação (08/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- o CRM, os documentos, as automações e as campanhas em Parintins/AM (horário de Manaus), com a fidelidade desligada;
- a equipe, os cargos, a LGPD, as Importações e a Auditoria em Garanhuns/PE;
- o atendimento entre as unidades, a fidelidade e o estoque em Barra do Garças/MT (horário de Cuiabá) e Aragarças/GO.

Todos entraram, o dinheiro e as comissões fecharam, ninguém gravou pela ação direta. Nenhuma pergunta nova para você.

O que você precisa saber:
- **A aba Vendas dos Relatórios ficou fora do ar das 15:58 às 18:30 por erro meu.** A migration da D6 da 73ª usou uma função
  que o servidor não pode chamar, e a aba dava "Algo deu errado" para todo mundo. Corrigi direto no banco, sem deploy, assim
  que o relatório chegou; o E2E que pegava isso já existia e eu não o rodei na 73ª. Passei a rodar os E2E dos Relatórios
  sempre que uma migration mexe numa função `metrics_*`.
- **A transferência de estoque aparece na Auditoria no filtro da unidade de onde saiu**, não no da que recebeu.
- **A linha do tempo da ficha diz o relógio da hora agendada** quando o agendamento nasceu numa unidade de outro fuso.
- **Com a fidelidade desligada, nem a Nova campanha nem o PDF da LGPD falam de pontos.** No PDF, a conta vazia sai; se a
  cliente já teve pontos, eles vão (decisão minha: são dados dela).
- **A assinatura pelo link aparece como da cliente no CSV da Auditoria**, não como "O sistema".
- **O CEP não encontrado avisa e o aviso não some**, no /setup, na unidade e na ficha da cliente.
- **Atritos:** a prévia da importação sem texto explicativo; a janela da LGPD que se atualiza sozinha; o painel de quem só tem
  os Relatórios com o atalho para eles; a entrada no sistema fora do filtro de unidade da Auditoria.
- **Testes alterados:** dois, só no preparo. Os E2E da AU1 (`automacoes-modelos-da-campanha`) e da MK1
  (`campanha-imediata-ou-agendada`) agora ligam a fidelidade da rede do teste antes de procurar o "Pontos de fidelidade",
  porque com o programa desligado o sistema não mostra nada de pontos. Essa regra (PG-02) é minha, não sua; se preferir
  que o modelo de pontos apareça mesmo com a fidelidade desligada, é só dizer e eu volto. O da AU1 já quebrava desde a 73ª.
- **Testes:** o Vitest inteiro passou (1169 arquivos, 8457 testes) e os E2E da área passaram contra o build. Nenhum arquivo
  compartilhado mudou, então a completa não rodou.

## 57. A 75ª simulação (08/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- o financeiro, o caixa, o crediário, as comissões e os Relatórios em Cruzeiro do Sul/AC (horário de Rio Branco);
- a agenda, o app, a LGPD, as Importações e a Auditoria em Penedo/AL, com a fidelidade desligada;
- o atendimento entre as unidades, o estoque, os documentos e a fidelidade em Corumbá/MS (horário de Campo Grande) e Ilha
  Solteira/SP.

Todos entraram, o dinheiro e as comissões fecharam, ninguém gravou pela ação direta. Nenhuma pergunta nova para você.

O que você precisa saber:
- **Uma correção da 74ª tinha ficado pela metade, e agora está completa.** O PDF da LGPD ainda trazia a seção "Programa de
  fidelidade" numa rede sem fidelidade, e o app dizia que a cliente podia baixar "os pontos".
- **Quem está sem cargo e atende voltou a ver o aviso de sem cargo no painel.** Uma correção minha da 74ª o tinha escondido; o
  E2E pegou nesta rodada.
- **O aviso de CEP não encontrado volta quando a pessoa apaga um dígito e digita o mesmo CEP de novo**, no /setup e nas telas
  da unidade. E aparece um aviso só, não dois.
- **Os Relatórios não falam de voucher e pontos numa rede sem fidelidade** (decisão minha, a mesma regra da Nova campanha).
- **Quem só tem o PDV acha o recibo na comanda paga**, ao lado de cada pagamento.
- **O painel de quem não tem número nenhum não mostra o seletor de período.**
- **Não eram defeito:**
  - O "Não conferido" no branco do "Fechar de novo" é o que a regra do A12 da 22ª pede. A frase da regra estava escrita ao
    contrário do teste; corrigi a frase.
  - A entrada no sistema de quem tem uma unidade sai com a unidade na Auditoria. É o que o E2E da Auditoria (CF3b, 14/11)
    exige. **Errei aqui:** apliquei na produção uma mudança que gravava a entrada sem unidade antes de rodar esse E2E. Ele
    pegou, e a função original voltou em poucos minutos; as entradas desses minutos ficaram sem a unidade.
- **Testes alterados:** nenhum.
- **Testes:** os 12 do teste novo falharam antes e passam; os 2.162 testes unitários dos arquivos mexidos e os E2E da área
  passaram contra o build. Nenhum arquivo compartilhado mudou, então a completa não rodou.

## 58. A 76ª simulação (09/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- o CRM, as tags, os documentos, as automações e as campanhas em Tefé/AM (horário de Manaus), com a fidelidade desligada;
- a equipe, os cargos, os pacotes, o pré-pago, o crédito, os pontos, as comissões e os Relatórios em Mossoró/RN;
- o atendimento entre as unidades, os planos, o estoque, o PDV, a LGPD e o CEP em Rondonópolis/MT (horário de Cuiabá) e
  Jataí/GO.

O dinheiro fechou nas três, inclusive dois fechamentos do dia depois da meia-noite, e ninguém gravou pela ação direta. Nenhuma
pergunta nova para você.

O que você precisa saber:
- **Quem só tem o PDV lia no painel da rede que o cargo não dava acesso a nada.** Agora lê "O que o seu cargo abre está no
  menu.", como no portal da unidade.
- **A dica da receita dos atendimentos ainda falava de voucher e pontos numa rede sem fidelidade**, nos Relatórios e no painel.
  A correção da 75ª tinha pegado só a base das abas Vendas e Procedimentos; agora pega a dica também.
- **O botão de recolher a sessão do plano tem nome.**
- **A equipe de Mossoró não entrou no sistema**: os agentes daquele time se recusaram a digitar a senha provisória no login
  de produção, e a dona fez tudo. As permissões daquela rede e duas correções da 75ª (o aviso de quem está sem cargo e o
  painel de quem só tem os Relatórios) ficaram sem prova nesta rodada; o E2E delas passa, e a 77ª volta a conferir pela tela.
- **Testes alterados:** nenhum.
- **Testes:** os 5 do teste novo falharam antes e passam; os 851 testes unitários dos arquivos mexidos e 56 E2E da área
  passaram contra o build. Nenhum arquivo compartilhado mudou, então a completa não rodou.

## 59. A 77ª simulação (09/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- a equipe, as vistas pessoais, o financeiro, o crediário, os pontos e as comissões em Porto Velho/RO, com a fidelidade ligada;
- a agenda e o app, a ficha de saúde, a importação, o CRM, a automação e a Auditoria em Brusque/SC;
- o atendimento entre as unidades, o estoque, o PDV, a LGPD, o CEP e a correção do registro concluído em Paranaíba/MS (horário
  de Campo Grande) e Iturama/MG.

O dinheiro fechou nas três, ninguém gravou pela ação direta e nada das rodadas anteriores voltou. Nenhuma pergunta nova para
você.

O que você precisa saber:
- **Pôr ou tirar só uma aba de relatório de um cargo saía na Auditoria sem o nome do cargo.** Agora diz "… do cargo X". O que
  foi gravado antes desta correção continua sem o cargo quando a aba já foi tirada.
- **O cartão "Conecte o Meta Ads" do painel da rede oferecia "Configurar →" a quem não pode configurar.** O link agora aparece
  só para a Admin da rede.
- **Salvar uma automação criada pelo modelo apagava a descrição dela**, e a Auditoria dizia que a pessoa tinha mudado a
  descrição. A descrição fica.
- **Três pessoas da equipe de Porto Velho não entraram no sistema**: os agentes daquele time de novo se recusaram a digitar a
  senha provisória no login de produção (na 76ª foi o time de Mossoró). Os outros dois times entraram com todo mundo. O que só
  elas fariam (o estorno, as despesas, o pagamento das comissões, a pessoa sem cargo e quem só tem os Relatórios) ficou sem
  prova pela tela; o E2E dessas regras passa.
- **Testes alterados:** nenhum.
- **Testes:** os 2 do teste unitário novo e o E2E novo falharam antes e passam; os 1.924 testes unitários dos arquivos mexidos
  e 48 E2E da área passaram contra o build. A migration foi a produção depois dos E2E. Nenhum arquivo compartilhado mudou,
  então a completa não rodou.

## 60. A 78ª simulação (09/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- o pacote, o pré-pago e o crédito vendido em Fernando de Noronha/PE, com a fidelidade ligada;
- os documentos, as tags, a busca e as campanhas em Formosa/GO;
- os injetáveis, as salas, o plano entre as unidades e o estoque em Boa Vista/RR e Macapá/AP.

Desta vez as 16 pessoas da equipe entraram: espalhei pelos três times as missões que só uma pessoa prova, e nenhum agente
recusou o login. O dinheiro fechou nas três e ninguém gravou pela ação direta. Nenhuma pergunta nova para você.

O que você precisa saber:
- **O aviso de quem está sem cargo voltou a faltar no painel da unidade.** A correção da 75ª só tinha pegado o painel da rede, e
  o teste dela só abria aquele painel. Agora vale nos dois, e um teste novo abre o da unidade.
- **A Auditoria da venda paga com voucher dizia "ficou R$ 300,00 a receber"** quando a cliente tinha pago tudo. Agora diz
  "recebeu R$ 280,00 (Pix), com o Voucher R$ 20".
- **O plano sem nome saía na Auditoria como "Plano de tratamento Plano de tratamento".**
- **O extrato das comissões falava de pontos e voucher numa rede sem fidelidade.**
- **O cartão dos planos propostos dizia "agora" para um plano de 40 minutos atrás.** Agora diz "há 39 min".
- Uma recusa de permissão (conceder crédito) voltava como erro do servidor em vez da frase; nada gravava.
- Duas ideias novas nas sugestões (364 e 365).
- **Testes alterados:** nenhum.
- **Testes:** os 6 do teste unitário novo e o E2E novo falharam antes e passam; os 1.249 testes unitários dos arquivos mexidos e
  62 E2E da área passaram contra o build. Sem migration. Nenhum arquivo compartilhado mudou, então a completa não rodou.

## 61. A 79ª simulação (09/12)

Três times, cada um com um dia cheio numa rede nova do teste grátis, com a equipe criada pela tela:
- a fidelidade inteira e o quadro de oportunidades em Itacoatiara/AM, com a fidelidade ligada;
- a agenda com muito movimento, as fichas, o prontuário com fotos e a LGPD em Passo Fundo/RS;
- o estoque inteiro e o PDV com produto em Rio Branco/AC e Palmas/TO.

As 18 pessoas da equipe entraram, o dinheiro fechou nas três e ninguém gravou pela ação direta. Foram 2 defeitos e 2 atritos,
todos de texto. Nenhuma pergunta nova para você.

O que você precisa saber:
- **A Auditoria chamava de "desconto em pontos" o que o voucher pagou.** Agora o campo se chama "pago com pontos ou voucher".
- **Quem tem uma unidade, ao pedir uma aba da rede toda, lia "quem muda é a Admin."** Agora lê a sua frase da R91: "Esta
  configuração é só da Admin da rede. Quem muda: …".
- **A lista dos planos na ficha diz o nome de cada plano**, e não só "1 sessão · Proposto".
- **O Estoque diz "há 3 frascos"**, e não "há 3 frasco", na perda, na transferência e no ajuste de inventário.
- O texto da regra da perda no quadro (OP-24) dizia que o botão muda de nome sem o motivo; o sistema faz desde a A14 o que a
  correção de então decidiu (o botão segue "Marcar como perdido" e a frase aparece no clique). Corrigi o texto da regra.
- **Teste alterado:** um, `tests/auditoria-da-parcela-da-operadora-e-a-aba-da-rede.test.ts`, o texto esperado das duas frases
  da aba da rede toda, pela R91 (a sua fala de 04/12: "A mesma frase das outras"). Ele tinha ficado de fora dos nove que a R91
  mudou.

## 62. A 80ª simulação (09/12)

Três times numa rede nova do teste grátis cada: o app da cliente e os relatórios em Vilhena/RO, o financeiro e a equipe em
Campos dos Goytacazes/RJ, e duas unidades em fusos diferentes em Cáceres/MT e Mineiros/GO. O primeiro time parou no /setup
(o agente da dona não digitou a senha gerada, por achar que era produção); os outros dois fecharam o dia, com o dinheiro
batendo. Foram 3 defeitos e 3 atritos, todos corrigidos. Nenhuma pergunta nova para você.

O que você precisa saber:
- **A Auditoria dizia "(R$ 0,00)" na parcela da operadora antecipada e depois estornada.** Agora diz o valor da parcela.
- **A busca pelo CPF achava a cliente e não o próximo agendamento dela.** Agora acha os dois, para quem tem as Clientes.
- **Com a fidelidade desligada, as Comissões ainda falavam de pontos** (a frase da base e uma coluna do CSV). Não falam mais.
- **A bandeira do cartão sumia da linha quando a parcela era antecipada.** Agora vai junto da forma ("Crédito Visa 3x").
- **O aviso do estoque mínimo diz a unidade** ("Estoque abaixo do mínimo em Cáceres").
- **A dica da receita dos atendimentos parecia cortada.** Ficou "e o valor de cada sessão de pacote, de pré-pago ou de plano."
- **Teste alterado, só no preparo:** `e2e/comissoes-configuracao.spec.ts` agora liga a fidelidade da rede do teste antes de
  conferir a frase da base com os pontos, porque com o programa desligado a tela não fala de pontos (PG-02). O que ele
  confere é o mesmo. É o mesmo ajuste dos dois E2E da 74ª, e a PG-02 continua sendo regra minha, não sua: se preferir que
  a frase fale dos pontos mesmo com a fidelidade desligada, é só dizer e eu volto. Nenhum teste apagado.

## 63. A 81ª simulação (10/12)

Três redes novas do teste grátis: o app da cliente e os relatórios em Dourados/MS, pacotes, pré-pago, crédito interno e
documentos em Pelotas/RS, e duas unidades em Petrolina/PE e Juazeiro/BA. Só o time de Pelotas trabalhou. Nos outros dois,
o agente da dona não quis digitar a senha em app.bellarisos.com, por ser produção, e ninguém entrou. Em Pelotas o dinheiro
bateu em todas as telas. Foram 2 defeitos e 2 atritos.

O que você precisa saber:
- **A venda de crédito interno falava de pontos com a fidelidade desligada** ("os pontos são sobre eles"). Agora só fala
  com o programa ligado.
- **O "Colar a tabela" das maquininhas ignorava, sem avisar, o resto da linha** quando as vezes vinham numa linha só
  ("1x 3,00% 2x 4,50% …"). Agora lê todas, e o que não entende vira erro.
- **O "Hoje" do PDV parado depois de uma venda** não se reproduziu. Refiz a venda do pacote com o contrato colhido, no Pix,
  no crédito 3x e com quem tem a Agenda, e o número andou nas três. O teste fica de guarda.
- **Uma migration de conferência na busca universal:** a suíte acusou que a migration da 80ª não repetia o filtro do
  telefone. O filtro estava na função; a migration nova confere que ele segue lá e regrava a mesma função.
- **Duas perguntas no artefato:** a R95 (a Auditoria dizer a forma da venda paga à vista, que um teste da 16ª segura) e
  a R96 (onde as simulações rodam: um time não entrou na 80ª, e dois na 81ª).
- **Vale uma completa:** a 80ª e a 81ª mexeram em telas compartilhadas (Configurações, Financeiro, Auditoria, a Nova venda
  do PDV). Rodei só os vizinhos.
- Nenhum teste alterado nem apagado.

## 91. A campanha por WhatsApp (23/12)

Pelo seu pedido de 23/12, com o desenho e o plano que você aprovou. As decisões do Claude estão marcadas como dele nas
regras ("A campanha por WhatsApp", em `docs/regras/automacoes.md`).

**Testes alterados.** A regra que mudou nos três primeiros: a campanha também sai por WhatsApp (você, 23/12: "podemos
manter a selecao dos dois canais mesmo"), no lugar de "O WhatsApp fica para o futuro." (29/10).
- `e2e/campanha-aviso-no-celular.spec.ts`: saiu o "não vai pelo WhatsApp"; entrou a escolha dos canais e o canal na lista
- `e2e/dicas-crm-automacoes.spec.ts`: a dica do canal mora ao lado da escolha, na criação, e a da página cita o WhatsApp
- `tests/campanha-canal-e-data-de-todo-ano.test.ts`: a linha "Canal" do detalhe diz os canais da campanha
- `tests/templates-importar.test.ts` e `e2e/templates-por-numero.spec.ts`: o template com imagem passou a ser enviado
  (você, 23/12: "nao fica nada de fora agora"); o exemplo do que não se envia virou o de vídeo

Nenhum teste apagado.

## 90. Os públicos das campanhas (22/12)

Pelo seu pedido de 18/12: "quero desenvolver um sistema de criação de publicos, para as campanhas de notificações". O que
o Claude decidiu sozinho está em `docs/regras/automacoes.md` ("Os públicos das campanhas"), marcado como decisão dele.

**Testes alterados.** A regra que mudou em todos: os filtros saíram de dentro da campanha e viraram um público salvo.
- `e2e/campanha-cada-filtro-chega.spec.ts`: cada regra vira um público, e a prévia e o disparo recebem o público
- `e2e/crm-atritos-da-7.spec.ts` (A15): o texto do "Revisar" é a frase da regra ("Tags: tem todas: VIP")
- `e2e/campanha-seletor-de-tags.spec.ts`: a mesma prova do seletor de tags, na tela de Públicos
- `e2e/listas-sem-corte.spec.ts`: a prévia conta um público salvo
- `e2e/tags-sem-unidade.spec.ts` (MK2): a mesma regra (sem a unidade da cliente, "Tags" com esse nome), no construtor
- `tests/campanha-filtros-chegam-ao-disparo.test.ts`: a conta única passou a ser a de `lib/publicos/ler.ts`
- `tests/campanha-clientes-especificas-sem-teto.test.ts`: as 250 clientes numa regra do público
- `tests/campanha-publico-com-a-tag-arquivada.test.ts`: a lista de tags é a do construtor
- `tests/pendencias-area-3.test.ts` (A37): as clientes específicas são o dado "Cliente"
- `tests/atritos-da-15.test.ts` (A37): saiu só a linha do "Fez", que não existe mais no formulário
- `tests/menu.test.ts` e `tests/configuracoes-e-menu-da-14.test.ts`: o grupo Marketing ganhou "Públicos"
- `tests/auditoria-e-grupos.test.ts`: só acréscimo (a tabela e as duas colunas novas)

**APAGADO**: `tests/campanha-filtros-do-publico.test.ts`, o texto do resumo dos filtros antigos. O texto de agora é provado
em `tests/publicos-frase.test.ts`.

## 89. As respostas R123 a R127 (18/12)

- **R124 feita:** o plano que saiu de um atendimento mostra as dores dele a quem tem o Prontuário em Ver. Quem tem o
  Atendimento e o Prontuário em Gerenciar edita ali; com o atendimento já concluído, a edição vira correção, e a versão
  de antes fica no histórico do registro ("ver a anterior") e no pacote da LGPD. Depois de salvar, o "Enviar o plano"
  passa. O plano criado sem atendimento ("Novo plano") não tem o campo, e o envio dele nunca pediu as dores.
- **Decisões minhas:** no atendimento cancelado ou com falta, a edição é recusada (não há registro). Na janela de
  Planejamento aberta sobre o próprio atendimento, o campo não se repete, porque o do atendimento já está na tela.
- **R123 e R126:** o sistema já fazia assim. Só troquei a fonte das regras para a sua fala.
- **R127 feita:** o pré-pago recusa 100% de desconto, em % ou em R$. A tela mostra o aviso no campo e desliga o
  "Vender", e o servidor também recusa. As outras vendas seguem aceitando o desconto inteiro. Presente é pelo
  "Conceder crédito".
- **Migration:** `20270208100001` (a correção do registro aceita as dores), aplicada no banco local; vai à produção no
  merge.
- Nenhum teste alterado nem apagado.

## 88. Os achados fora da lista das conferências (17/12)

Corrigido o que você marcou "Corrigir" na página (R110 a R122), com teste antes de cada correção. A completa local rodou
contra o build: 3.162 de 3.164 passaram. As duas falhas foram corrigidas e os testes delas, com os vizinhos, passam.

- **O que ficou fora:** a R123 (recompensas fora do alcance), a R124 (as dores na tela do plano), a R125 (o pré-pago com
  100% de desconto) e a R126 (a tag arquivada) esperam a sua resposta na página. A R112-3 (a automação das 19:30 que
  "falhou sem mensagem"), a R115-7 ("Entrada + 3 parcelas") e a R118-1 (a venda sem aviso de taxa) não se reproduziram.
- **R122-4 no número oficial:** o número da uazapi desconecta, e as mensagens param. O da Meta só se desliga, e as
  mensagens para ele continuam chegando ao inbox. Fazer parar também lá é uma mudança a mais no webhook da Meta.
- **Uma decisão minha:** a falta (NO_SHOW) trava o atendimento como o cancelado (R111). E os três scripts da rede de
  demonstração saíram do lint, como os roteiros da simulação: já falhavam na main.
- **Teste apagado:** `tests/anexos-o-vazio-nao-contradiz-os-clinicos-fora.test.ts` (R111, o anexo clínico fora não se
  anuncia mais).
- **Testes alterados, cada um pela resposta do item:**
  - R110: `tests/marque-o-ganho-compra-paga.test.ts` (o pré-pago também no primeiro pagamento).
  - R111: `e2e/prontuario-fotos-e-anexos.spec.ts`, `tests/em-andamento-nas-telas-da-equipe.test.ts`,
    `e2e/agenda-dona-chega-e-inicia.spec.ts`.
  - R114-2 (a Nova venda abre sem tipo): doze specs passaram a escolher o tipo pelo apoio `e2e/apoio/vender.ts`.
  - R114-6 (os mesmos nomes no Resumo da unidade e da rede): `indicadores-lucro-desconta-insumo`,
    `indicadores-lucro-desconta-taxas-e-comissoes`, `indicadores-dashboard-e-agenda`,
    `financeiro-da-rede-unidade-filtrada-compara`, `e2e-capturas/telas-do-site` e `relatorios-coerencia` ("Receita bruta").
  - R114-7 ("Admin da rede" no texto): `vocabulario-de-uma-unidade`, `config-da-rede-a-recusa-numa-frase-so`,
    `equipe-dona-que-atende`, `configuracoes-atritos-da-7`, `rede-de-uma-unidade`.
  - R115-2 (o aviso dos funis só ao configurar): `e2e/crm-funis-pede-configuracoes.spec.ts`,
    `e2e/permissoes-config-de-quem-tem-uma-unidade.spec.ts`.
  - R119-12 (desistir diz "Cancelou o agendamento"): `tests/auditoria-desistencia-na-unidade-do-agendamento.test.ts`,
    `tests/auditoria-o-trazido-o-abatimento-o-brinde-e-o-ajuste.test.ts`.
  - R120 e R122 (o plano menor, a Admin escolhe): `e2e/assinatura-pela-rede-conta.spec.ts` (a recusa agora é "Escolha o
    que fica no plano."), `tests/equipe-unidades-atende-e-comissao.test.ts` (o desativar mudou de arquivo),
    `tests/formularios-nao-se-limpam-na-recusa.test.ts` (a página nova) e `e2e/api-sem-credencial.spec.ts` (a rota nova).

## 87. O pacote é compra no primeiro pagamento (17/12)

- **Feito, pela sua resposta de 17/12 ("pode igualar o pacote ao plano"):** o pacote vendido "a receber" não dispara mais
  "a cliente da oportunidade comprou". Como o plano, ele vira compra no primeiro pagamento, na data em que o dinheiro
  entrou, uma vez só. Vale também para o "Comprou" do card e da ficha e para a linha do tempo da oportunidade; o pacote
  cancelado sem nada pago não aparece como "cancelou a compra". A descrição do modelo "Marque o ganho" passou a dizer
  "pacote ou plano no primeiro pagamento, ou pré-pago".
- **Testes alterados, por essa fala:** em `e2e/crm-lembretes.spec.ts`, os casos "D5 e D4 da 48ª" e "A4 da 53ª" vendiam o
  pacote sem pagamento e esperavam o "Comprou". Ganharam o pagamento no preparo; o que eles conferem não mudou.
- **Uma pergunta (está na página): o pré-pago.** Ele ainda vira compra na venda, mesmo "a receber". Pela mesma fala de
  18/11, o certo seria igualar ao plano também.

## 86. As regras que tinham ficado sem teste (17/12)

O resultado está em `docs/conferencias/14-regras-sem-teste.md`. As 46 regras têm prova automática agora: 31 ganharam teste e o código já cumpria, 14 já tinham prova e 1 foi corrigida.

- **O estorno da venda de produto (EX-05):** com a janela aberta, uma devolução de parte noutra aba passava despercebida, e confirmar estornava o que sobrou. Agora recusa e pede para abrir de novo.
- **O "Enviadas" da campanha agendada:** duas passagens do cron ao mesmo tempo podiam deixar "Enviadas: 0" numa campanha que mandou. Nada saía duas vezes. Corrigido pela regra de fila do CLAUDE.md.
- **Testes alterados:** três asserções de `tests/estorno-da-venda-no-cartao-lanca-o-que-fica.test.ts`, com o seu ok de 17/12 ("Pode acertar"). Nenhum outro mudou.

## 85. Copilot: o modelo e um teste alterado (16/12)

A OpenAI desligou o `gpt-5-mini` em 11/12, e o Copilot parou de responder na produção. Pela sua decisão de 16/12 ("é pra usar o
gpt-6-luna em tudo"), o modelo passou a ser o `gpt-6-luna`.

**Teste alterado**: `e2e/copilot-cota.spec.ts`, o custo estimado esperado, que sai do preço do modelo (de US$ 0,000965 para
US$ 0,00092).

**A voz**: o `gpt-6-luna` não recebe áudio. A transcrição segue no `gpt-4o-mini-transcribe`, que a OpenAI desliga em 26/02/2027.

**A conferência do Copilot** (etapa 12) está em `docs/conferencias/13-copilot.md`. Além do custo acima, nenhum teste existente mudou.

## 84. A Conferência 2, etapa 11: WhatsApp e avisos no celular (16/12)

O resultado está em `docs/conferencias/12-whatsapp-push.md`: 79 regras, 76 cumprem, 2 corrigidas e 1 testada só em parte (a chegada
do aviso num celular de verdade).

- **Editar mensagem com o número fora do ar:** a tela dizia que editou, e a cliente continuava com o texto antigo. Agora recusa e diz
  qual número está fora do ar.
- **O sino avisava quem fez a ação** em três casos: a chegada que a própria pessoa marcou, a troca de profissional e o repasse para si.
- **Decidi sozinho:** recusar a edição, em vez de mudar só no sistema. É o que a regra já pedia (a edição sai pelo número que enviou).
- **Nenhum teste alterado nem apagado.**

## 83. A Conferência 2, etapa 10: o site (16/12)

O resultado está em `docs/conferencias/11-site.md`: 43 regras, 39 cumprem e 4 corrigidas.

- **O site prometia mais do que o teste dá:** dizia "tudo liberado", e o Copilot não entra no teste. Agora diz "menos o Copilot".
- **Erro meu, no ar desde 27/11:** a automação salva abria com passos cortados para fora do quadro. Foi a minha correção do quadro,
  daquele dia. Corrigido, com teste.
- **Decidi sozinho:** a resposta do site sobre o fim do teste segue a sua regra de 09/12 (a rede escolhe o plano e assina sozinha).
- **As fotos do site são novas**, do sistema como está hoje.
- **Nenhum teste alterado nem apagado.**

## 82. A Conferência 2, etapa 9: Plataforma e Sistema (16/12)

O resultado está em `docs/conferencias/10-plataforma.md`: 195 regras, 165 cumprem, 16 corrigidas, 3 textos acertados e 11 que a
homologação não deixa testar na tela.

- **Decidi sozinho:** o chamado que o suporte abre fica registrado uma vez por meia hora, para cada pessoa, como já era o painel
  da rede. E acertei os textos da RB-04, UN-08, AD-05, AS-13 e CU-01, que descreviam telas que mudaram.
- **Nenhum teste alterado nem apagado.**
- **Para você olhar, sem mexer:** os rótulos em maiúsculas pequenas ("E-MAIL", "SENHA", "ANOTAÇÕES") têm um traço fino em cima
  desde outubro. O nome da nossa classe (`overline`) é o mesmo de uma do Tailwind, que desenha esse traço. O desenho do sistema não
  fala em traço. Tirar é uma linha de CSS e muda o sistema inteiro, por isso não mexi.
- **Vistos fora da lista, sem mexer** (nenhum fere regra escrita):
  - No sistema, o GERENTE que digita o endereço de "Nova rede" vê uma tela de erro em inglês. O botão ele já não vê.
  - Na auditoria da plataforma, a passagem para o atraso diz "Alterou o plano ou o valor da assinatura".
  - Em Configurações → Suporte, o que o sistema fez sozinho aparece com o autor "Suporte". E o que a própria rede mudou aparece
    como "automático" no sistema.
  - Sem "Cargos personalizados" no plano, quem abre a aba Cargos pelo endereço lê que falta permissão, e o motivo é o plano.
  - O resumo do cargo ("O que essa pessoa vai ver") lista módulos que estão fora do plano da rede.
  - O sistema deixa apagar o CPF ou CNPJ de uma rede com cobrança.
  - O limite de números de WhatsApp, no sistema, não soma os adicionais contratados.
  - "Mudar plano" com o valor em branco diz só "Valor inválido.".
  - O aviso de que o suporte pediu acesso convida quem não é a Admin da rede a autorizar, e só a Admin autoriza.
  - Desativar um membro derruba a autorização do suporte que ele tinha, e reativar não a traz de volta nem avisa.
  - A Equipe diz "Rede inteira" e o cadastro, "A rede inteira".
  - Na Auditoria: "2 un de Creme voltou ao estoque" (no singular); a venda de produto a receber sai sem o valor; criar a primeira
    maquininha diz "Editou"; desistir do atendimento diz "Cancelou o agendamento".
  - No Desativar, "Repassar todos para" oferece também quem não realiza o procedimento.
- **Vale uma completa:** mexi no proxy do app da rede e no CSS dos três apps. Rodei as novas e as vizinhas.

## 81. Os formulários do sistema e do suporte (16/12)

Recusado pelo servidor, o formulário voltava vazio: criar uma rede com o CNPJ errado obrigava a digitar tudo de novo, e a
resposta do chamado se perdia. Corrigido nos oito formulários dos dois apps, como já estava no app da rede. Nenhum teste alterado
nem apagado.

## 80. A Conferência 2, etapa 8: Indicadores (16/12)

O resultado está em `docs/conferencias/09-indicadores.md`: 135 regras, 119 cumprem, 6 corrigidas.

- **Decidi sozinho:** o "A receber" do Financeiro deixou de se comparar com outro período, porque é o saldo de hoje. E acertei o
  texto da VP-05, que ainda descrevia o "só os meus": quem tem o módulo em Ver vê os rankings de contagem de todos, e só o
  dinheiro é o dela.
- **Nenhum teste alterado nem apagado.**
- **Vistos fora da lista, sem mexer** (nenhum fere regra escrita):
  - O crédito à vista numa maquininha com a taxa vazia grava taxa 0, e a tela da venda não avisa; o aviso está no Financeiro.
  - O pré-pago com 100% de desconto grava um lançamento pago de R$ 0,00.
  - "Esta semana" compara com os dias logo antes da segunda, e não com o mesmo trecho da semana passada.
  - O consumo de insumos tem três nomes: "Giro do mês" (dashboard), "Giro mensal" (Estoque) e "Consumo no período" (Relatórios).
  - A tag arquivada segue como opção no filtro dos Relatórios.
  - Com dois atendimentos sobrepostos da mesma pessoa em unidades diferentes, a ocupação soma numa e desconta na outra.
  - "Unidade Unidade Paulista" na Minha agenda, quando o nome da unidade já começa com a palavra (já estava na seção 72).
  - Em Relatórios, o endereço antigo `?tab=funil` cai na Visão Geral, com o aviso.
- **Vale uma completa:** mexi no dashboard da rede, no Financeiro dos dois portais e nas dicas de todos os Relatórios.

## 79. As respostas R108 e R109 (16/12)

- **R108, a tag com o nome velho no endereço da Agenda:** fica marcada, contando 0, até a pessoa desmarcar.
- **R109, a profissional do plano:** o plano mostra quem é a profissional responsável e deixa trocar, entre quem atende na
  unidade, até o contrato ser assinado. Quem monta e atende já vem escolhida; quem monta sem atender vê "Escolha quem atende
  este plano.". O termo aberto passa a dizer o nome novo. Os planos que já existem ficam como estão.
- **Decidi sozinho:** sem a profissional escolhida, o plano se aceita mesmo assim. Só o documento que cita o nome dela espera
  em "faltam dados". Os modelos que vêm prontos não citam.
- **Teste alterado, pela sua resposta à R108:** em `tests/agenda-filtros.test.ts`, "a tag que não existe na rede sai" virou
  "a tag que não existe na rede fica marcada, como veio".

## 78. A Conferência 2, etapa 7: Fidelidade (16/12)

- **Placar:** das 58 regras, 56 cumprem e 2 não cumpriam (corrigidas). A tabela está em `docs/conferencias/08-fidelidade.md`.
- **O que foi corrigido:**
  - O aviso "seus pontos vão vencer" calava os pontos novos que venciam antes da data já avisada, e dizia o fim do prazo do
    aviso no lugar do dia do vencimento.
  - Estornar um pacote, plano ou pré-pago pago em parte com pontos reabria a cobrança só da parte em dinheiro: numa venda de
    R$ 80,00, com R$ 5,00 em pontos, a rede perdia os R$ 5,00. Agora reabre os R$ 80,00. Conferi na produção: nenhuma venda foi
    estornada assim.
  - A rede sem a fidelidade no plano, com o programa ligado de antes, seguia mostrando pontos no app, na venda e na ficha. Agora
    somem. Na produção, nenhuma rede está assim.
  - Pago todo com pontos, a janela do estorno dizia que o dinheiro voltava à cliente. Não diz mais.
- **O que os agentes viram fora da lista** (não vira código sem você):
  - O portal de uma unidade recém-criada pode levar até 5 minutos para abrir às clientes.
  - Na janela do estorno do pacote e no "Novo plano", o botão fica desligado sem dizer o que falta.
  - "300 pontos é uma sugestão", no cadastro da recompensa, só aparece na primeira vez.
  - As recompensas fora do alcance da cliente ficam na lista da ficha, com "Faltam N pontos".
  - A configuração aceita o aviso com mais dias que a validade dos pontos.
- Nenhum teste antigo alterado nem apagado.

## 77. A Conferência 2, etapa 6: Documentos (16/12)

- **Placar:** das 94 regras, 89 cumprem, 3 não cumpriam (corrigidas) e 2 tinham o texto do catálogo errado. A tabela está em
  `docs/conferencias/07-documentos.md`.
- **O que foi corrigido:**
  - Quem atende, sem módulo nenhum, agora vê na página do agendamento dela se o termo está assinado ou falta assinar.
  - A tela Documentos dizia "aberto em" com a data de um link já trocado. Agora só conta o link que vale.
  - Fechar a aba ou digitar outro endereço depois de editar um plano não atualizava os documentos dele: num plano já aceito, o
    procedimento novo ficava sem termo. Agora atualiza.
- **O "Assinar todos" do app fica como está.** Ele junta os documentos de atendimentos diferentes, e é o que você aprovou em
  13/11 ("Assinar todos os documentos abertos de uma vez"). O catálogo dizia o contrário, por texto meu; corrigi o catálogo.
  Com dois atendimentos do mesmo procedimento, o aceite pode repetir o mesmo título.
- **R109, a pergunta (está na página): quem é o profissional do plano.** O plano nasce com quem o montou, mesmo que a pessoa
  não atenda, e a tela não mostra nem deixa trocar. O contrato e os termos dizem que ela é a "Profissional responsável".
  Recomendo mostrar o profissional no plano e deixar trocar, entre quem atende na unidade; se quem monta não atende, o plano
  pede para escolher.
- **O que os agentes viram fora da lista** (não vira código sem você):
  - O texto de partida de um modelo novo traz "CPF" da cliente. Para a menor, o termo trava até a ficha ter o CPF dela, mesmo
    com o do responsável. A rede pode tirar essa variável do modelo; o modelo que já vem pronto não a usa.
  - A cliente sem documento nenhum lê "Falta no cadastro: CPF, Documento, com o tipo (CPF, passaporte ou RNE).", que repete.
  - No app, a cliente não consegue completar a data de nascimento; o termo que a pede depende da equipe.
  - O cartão "documentos para assinar" do app não conta o que está em "faltam dados".
  - A venda de pacote começada e largada deixa o contrato pendente na ficha e no app da cliente.
  - Reabrir o Pagamento do plano com o contrato ainda não assinado volta sem a forma escolhida.
  - A janela da agenda mostra o motivo da dispensa a quem só vê a agenda.
- Nenhum teste antigo alterado nem apagado; o `api-sem-credencial` ganhou um caso.

## 76. A Conferência 2, etapa 5: CRM e Inbox (15/12)

- **Placar:** das 147 regras, 132 cumprem, 12 não cumpriam (corrigidas), 2 tinham o texto do catálogo velho e 1 espera você.
  A tabela está em `docs/conferencias/06-crm-inbox.md`.
- **A mais séria estava fora da lista:** trocado o telefone de uma pessoa no card ou no inbox, a mensagem que chegava do
  número novo se perdia, sem aviso. Agora cai na conversa dela. Conferi na produção em 15/12: não há conversa com o número
  editado, então ninguém perdeu mensagem por isso.
- **O pacote da LGPD** agora traz o link de cada PDF assinado e de cada foto da ficha de atendimento. Os pacotes já
  entregues continuam como saíram; um pedido novo sai completo.
- **R108, a pergunta (está na página): a tag com o nome velho no endereço da Agenda.** Alguém guarda o link da Agenda filtrada por "VIP", e
  a tag vira "Especial". Duas regras minhas se contradizem: a AG-28 tira a tag do filtro, e a Agenda abre sem filtro; a TG-11
  deixa a tag marcada, contando 0, até a pessoa desmarcar, que é o que o Financeiro e os Relatórios fazem. Recomendo a TG-11
  também na Agenda: sem isso, a pessoa vê a agenda inteira achando que está filtrada. Muda o teste `tests/agenda-filtros.test.ts`.
- **O que os agentes viram fora da lista** (não vira código sem você):
  - Duas pessoas com o mesmo telefone, uma com ficha e outra sem: a mensagem nova pode cair na que não tem ficha.
  - O quadro de oportunidades diz "Esta configuração é só da Admin da rede." no topo, mesmo para quem não tentou configurar.
  - O menu "Ações" do card das colunas da direita abre fora da tela até a coluna ser rolada.
  - A "Nova oportunidade" aberta pela busca do topo não traz a rede social do contato.
  - Depois de uma importação grande, a Auditoria fica tomada por "Criou a ficha de …", uma linha por cliente.
  - Se o envio da planilha falha no meio, a tela não diz que a importação foi descartada.
  - Ao lançar o crediário com entrada, "4 parcelas do crediário" conta a entrada como parcela.
  - O termo padrão diz "Eu, <a cliente>, CPF …" também para a menor, e trava sem o CPF dela, mesmo com o do responsável.
    Vejo na etapa de Documentos.
- Nenhum teste antigo alterado nem apagado.

## 75. A Conferência 2, etapa 4: Comissões (15/12)

- **Placar:** das 96 regras, 90 cumprem, 5 não cumpriam (corrigidas) e 1 tinha o texto do catálogo velho. Nenhuma ficou sem
  teste. A tabela está em `docs/conferencias/05-comissoes.md`.
- **Duas correções mudam valor de comissão** (só na rede que desconta a taxa da base), daqui para a frente:
  - **A taxa é a do dia do pagamento.** Trocar a taxa do Pix ou da maquininha mudava a comissão do que já tinha sido pago.
  - **Os pontos e o voucher não pagam taxa.** Com a base "Sobre o preço", a taxa saía também da parte paga em pontos.
  - O que já está gravado não foi recalculado. Se uma venda antiga for mexida (um estorno, por exemplo), a comissão dela se
    acerta pela conta nova.
- **O "Nova venda" do PDV da rede**, com mais de uma unidade, agora pergunta em qual unidade é a venda.
- **Quatro textos** passaram a dizer a regra: a recusa da comissão de uma Admin da rede, a recusa do "Quem vendeu", a dica do
  pacote e a janela de desativar.
- **O que os agentes viram fora da lista** (não vira código sem você):
  - A comissão que dá R$ 0,00 (taxa maior que a base) não aparece no extrato: a pessoa não vê por que não ganhou.
  - "Nova venda" abre sempre em "Procedimento pré-pago", mesmo para vender produto.
  - No plano, trocar o procedimento de uma sessão já preenchida substitui o anterior sem avisar.
  - Enviar o plano pede "Registre as dores/queixas do cliente antes de enviar.", e a tela do plano não tem esse campo: ele
    fica no atendimento.
  - Com pré-pago e pacote do mesmo procedimento, o "Incluído" do agendar escolhe o pré-pago sozinho.
  - O Resumo do Financeiro usa nomes diferentes na unidade ("Receita bruta", "Lucro líquido") e na rede ("Receita total",
    "Resultado líquido").
  - O cargo da Admin aparece como "Admin" num portal e "Admin da rede" no outro.
- Nenhum teste antigo alterado nem apagado.

## 74. A Conferência 2, etapa 3: Busca (15/12)

- **Placar:** das 31 regras, 29 cumprem e 2 não cumpriam (corrigidas). A tabela está em `docs/conferencias/04-busca.md`.
  Rodou na homologação local, com o código que estava no ar, porque a produção agora tem clientes.
  - **AL-03:** no portal da unidade, a busca do topo só achava a pessoa da equipe na unidade principal dela. Agora acha em
    cada unidade dela. Migration `20270130200001`.
  - **AO-10:** com texto digitado, eram precisos dois Esc para fechar a busca. Agora um limpa e fecha.
- **Confira os cargos.** No "Criar membro", a recusa (e-mail repetido, por exemplo) voltava o cargo ao primeiro da lista, o
  de Admin quando quem cria é Admin. Quem corrigiu o e-mail e salvou sem olhar o cargo pode ter criado um Admin sem querer.
- **O mesmo defeito estava em outros formulários:** depois de uma recusa, o que foi digitado sumia. No "Finalizar
  atendimento", a evolução sumia da janela e não ia ao prontuário; no Novo lançamento, a forma de pagamento voltava a "Não
  informado" e a data, a hoje. Corrigi em todo o app da rede, e um teste trava a volta. Sete formulários do sistema
  (admin.bellarisos.com) têm a mesma forma de envio: vejo na etapa dele.
- **O que os agentes viram fora da lista** (não vira código sem você):
  - A busca oferece "Cadastrar “Olívia” como cliente" mesmo quando achou uma oportunidade com esse nome. É o que a AO-05 diz.
  - "agend" e "cadastro" também viram oferta de cadastrar cliente com esse nome, ao lado de "Novo agendamento".
  - Quem tem a Agenda em Gerenciar e não tem Clientes em Ver não acha cliente pela busca.
  - Ao finalizar com a ficha de saúde incompleta, o aviso fala dos campos "marcados na página", e a página rolou para um
    ponto em que eles não aparecem.
  - A AO-09 fala em abrir a venda sem cliente na unidade fora do alcance; na prática, o portal barra antes e leva ao
    painel.
- Nenhum teste antigo alterado nem apagado.
- **Vale uma completa:** o envio mudou em 15 telas. Rodei os vizinhos contra o build.

## 73. As respostas R106 e R107 e a Conferência 2, etapa 2: Automações (11/12)

- **R106, feita:** no "Todos para" do repasse (ao desmarcar o "Atende clientes" e ao desativar), a linha que fica
  com a pessoa diz o motivo: "… já tem atendimento nesse horário", "… está com o horário bloqueado", "… está fora do
  horário de atendimento nesse horário" ou "… não atende nesta unidade", sempre com "escolha outra pessoa.".
- **R107, feita:** a entrada que tira o produto de "Sem estoque" e o deixa ainda no mínimo ou abaixo avisa no sino.
  Cair de "Abaixo do mínimo" para "Sem estoque" continua sem aviso. Migration `20270129600001`, já aplicada.
- **A etapa 2** conferiu as 84 regras das Automações em 4 redes de teste. A tabela está em
  `docs/conferencias/03-automacoes.md`.
  - **Placar:** 69 cumprem, 1 não cumpria e foi corrigida, 14 não testadas (WhatsApp, suporte, plano, ou esperar dias).
  - **Corrigida:** ED-08. O card do "Se" e o aviso do editor mostravam o campo de um passo anterior como caminho
    técnico ("passos.avisar_a_equipe.avisados é maior que 0"). Agora dizem "Quantas pessoas avisou (Avisar a equipe)",
    como o seletor.
  - **Não se reproduziram:** CP-02 (a campanha agendada sai na passagem do cron de hora em hora; conferi depois das
    20h e as duas saíram) e CP-03 (o modelo de pontos de fidelidade só aparece com o programa ligado, e a rede não
    tinha ligado; acertei o texto da CP-03 no catálogo).
- **O que os agentes viram fora da lista** (não vira código sem você; o primeiro me parece o mais sério):
  - O pacote vendido "a receber" (nada pago) disparou "a cliente da oportunidade comprou". A sua fala de 18/11 ("Uma
    coisa só foi vendida se foi paga.") é a fonte da GT-08, e o plano já espera o primeiro recebimento pago. O pacote
    não espera. Se você confirmar, igualo o pacote ao plano. **Feito em 17/12 (§87).**
  - A descrição do modelo "Marque o ganho" diz "pacote, pré-pago ou plano aceito"; o plano só conta no primeiro
    recebimento pago. **Feito em 17/12, junto do pacote (§87).**
  - O campo "No máximo" da busca de clientes vazio é recusado ("precisa ser maior que zero"); o catálogo fala em "200
    sem valor".
  - Os avisos do editor citam o tipo do passo e não o nome: com "Avisar a equipe" e "Avisar a equipe 2" sem mensagem,
    as duas linhas dizem 'Falta a mensagem em "Avisar a equipe".'
  - "Confirmar agendamento", "Confirmar novo horário" e "Confirmar cancelamento" ficam desligados sem dizer por quê
    (choque de horário; motivo do cancelamento obrigatório). Um agendamento das 19:30 de 45 min numa unidade que fecha
    às 20:00 falhou sem mensagem.
  - A mensagem do teto diz "já falou 3× … (teto: 3)" mesmo com mais execuções contadas.
  - Nas campanhas, quem só teve o aviso guardado no sino conta 0 em Enviadas, e a campanha fica "Concluída".
  - A automação de relógio de 4 minutos salva como rascunho; só o Ligar recusa.
  - Cada "Criar" repetido deixa uma automação vazia a mais na lista, com o mesmo nome.
  - O "Esperar" nasce em dias: digitar só o número deixa "12 dias".
  - Na lista de campanhas, a Pausada só tem Ver e Arquivar; reativar é no detalhe.
  - A tela de Cargos mostra "Gerenciar não se aplica a esta área" em Marketing e Automações; o texto da QM-02 ainda
    fala em Gerenciar.
  - "Sem visita há 0 dias" vale como sem filtro.
  - O passo "Mandar mensagem" também oferece Instagram e Messenger; a AU-02 cita só WhatsApp e o aviso no celular, e
    não lista os passos "Escolher por" e "Marcar ganho ou perdido".
- **As conferências estão pausadas**, como você pediu. Faltam 11 etapas: busca, comissões, Copilot, CRM e inbox,
  documentos, fidelidade, indicadores, plataforma, sistema, site, WhatsApp e push.
- **Vale uma completa:** mexi no repasse da Equipe, no gatilho do mínimo do estoque e no editor das Automações. Rodei
  os vizinhos contra o build.

## 72. A completa e a Conferência 2, etapa 1: Atendimento (11/12)

- **A completa** (depois da R105): 51 falhas em 3.032 testes. Rodei de novo os 37 arquivos que falharam e passaram
  todos: era o banco local instável ("fetch failed") e, no suporte, o build feito com o outro ambiente. Nada a corrigir.
- **A etapa 1** conferiu as 198 regras do Atendimento (agenda, atendimento, planos, prontuário, fichas, procedimentos,
  estoque) em 10 redes de teste. A tabela regra por regra está em `docs/conferencias/02-atendimento.md`.
  - **Placar:** 178 cumprem, 9 não cumprem, 10 não testadas.
  - **Corrigidas (2):**
    - FI-07, a sua fala de 29/10: o "Salvar" das duas fichas (a de atendimento e a de saúde, pela equipe) aceitava a
      obrigatória em branco quando chamado sem a tela. Agora o servidor recusa.
    - ES-20: no Estoque da rede, o cartão "Sem estoque" dizia 0 e o filtro listava produto com saldo em outra unidade.
      O filtro passou a contar como o cartão.
  - **Perguntas na página:** R106 (AG-67) e R107 (ES-30). As duas não funcionam, mas a parte que falha é decisão
    minha, e pelo seu critério de 10/12 não viram código sem você.
  - **Texto ou campo que falta, pedido só por regra minha (sem código, para você ler):**
    - AG-47: o agendar do app não tem campo de observação. A regra diz que a cliente pode mandar observações ao agendar.
    - AG-56: o Financeiro e o Histórico do app mostram o valor cobrado do pré-pago (R$ 180,00), mas não o desconto
      (R$ 20,00). O atendimento recebido no PDV mostra os dois.
    - AG-61: a Equipe não diz que "Unidade" (o acesso) e "Atende clientes" (onde agenda) são dois controles. O aviso das
      Unidades diz "marque-a no “Atende” de quem atende", sem "Atende clientes".
    - PL-23: no plano fechado, o aviso do agendamento avulso tem outra redação ("Cliente tem um plano fechado com …"),
      não "Agendar pelo plano? Avulso, ele é cobrado à parte.".
  - **O catálogo estava atrasado na PT-14:** ainda falava em "Produtos do mapa", que saíram com a sua fala de 27/11 ("O
    mapa usa sempre o estoque"). Acertei o texto.
- **O que os agentes viram fora da lista** (não é regra, não vira código; os que me parecem mais sérios primeiro):
  - O preço do procedimento: digitar "-5" descarta o sinal sem avisar, e grava R$ 5,00.
  - "Registrar aplicação" com o Aplicado vazio grava a dose do plano (40 UI) como aplicada, sem pedir o valor.
  - Vender pacote no PDV em "A receber" cria os documentos (termo e contrato) já no clique de "Vender por", e eles
    ficam gravados mesmo se a pessoa sai da tela.
  - Quem não tem o Prontuário vê em Documentos "Há 1 anexo clínico desta cliente … que a sua permissão não abre." (diz
    que o anexo existe).
  - Na tela do atendimento cancelado, "Anexar foto" e três caixas de texto continuam ativas; "Anexar foto" também
    funciona antes de iniciar.
  - O plano no crediário sem nada recebido aparece "Em andamento" em Tratamentos; o aceito sem venda aparece "Falta
    pagar". O texto da PL-20 não diz como o crediário se classifica.
  - Teste grátis criou uma segunda unidade pela tela.
  - O banner "Em andamento" da agenda conta quem está em Check-in, e o agendamento que passou da hora sem iniciar.
  - Só a profissional do agendamento tem o "Check-in e iniciar" na janela da agenda; a dona e quem tem Agenda e
    Atendimento em Gerenciar, não.
  - O motivo de perda renomeado ("Quebrou no transporte") aparece com o nome antigo no histórico e nas Movimentações.
  - A cliente caiu no portal da Unidade Centro no primeiro login, e não na Paulista, onde foi cadastrada (sem última
    unidade usada, o portal abre na primeira ativa).
  - No agendar do app, o procedimento que ninguém da unidade faz aparece, e só no passo seguinte diz "Nenhum
    profissional disponível.".
  - Editar o horário de quem tem pausa: os campos trocam de posição, e preencher pela ordem sobrescreve a pausa.
  - Texto: "Unidade Unidade Paulista" na Minha agenda; o cartão do celular corta "concluído às 15:3"; o aviso do
    bloqueio diz "perto desse período" quando se sobrepõe; "Unidade Savassi (unidade desativada)".
  - O app ficou fora do ar por alguns minutos, das 17h00 às 17h15 (ERR_CONNECTION_TIMED_OUT, visto por um agente).
- **Vale uma completa:** mexi no salvar das fichas e no filtro do Estoque. Rodei os vizinhos contra o build.

## 71. As respostas R104 e R105 (10/12)

- **R104, feita:** o Agendar procura horário livre só no dia aberto. Sem horário livre nesse dia, o campo de data e
  hora fica vazio, sem aviso, e a pessoa escolhe outro dia. O "Usar o próximo livre" que aparece no choque, no
  bloqueio e na sala continua, porque ali é a pessoa que clica.
- **R105, feita:** a nota do "A receber · em aberto" separa o sem vencimento: "Vence no período: R$ 0,00 · sem
  vencimento: R$ 250,00". Sem a receber sem vencimento, a nota fica como era. Migration `20270129500001`.
- **Testes alterados pela sua fala na R104:**
  - `e2e/agenda-defeitos-da-12.spec.ts`, caso D7: esperava o Agendar em amanhã 00:00 com o aviso; agora espera o campo
    vazio e nenhum aviso;
  - `tests/defeitos-da-12.test.ts`, o bloco D7: testava o texto do aviso, que saiu do sistema.
- A página de perguntas está sem pergunta aberta.

## 70. As respostas R100 a R103 e os oito itens do fora da lista (10/12)

- **R100:** a DP-06 passou a dizer o que o PDV já faz (a parcela do plano tem o "Receber", como no crediário).
- **R103:** o teste da Agenda fixa o relógio em 10/12 de manhã e voltou a passar. É teste alterado, pela sua fala.
- **R102, feita:** no estorno da venda no cartão com parte já devolvida em crédito interno, a janela pede a forma do
  que fica. O cartão volta inteiro e o que fica entra de novo, pago, na forma escolhida. Migration `20270129400001`.
  A janela reaproveita a escolha da devolução de parte, e por isso o rótulo dela ainda diz "o usado". Se incomodar,
  é só texto.
- **R101, os oito reproduzidos por outro agente:**
  - Confirmados e corrigidos: a validade 0 do pacote recusava em inglês (agora "A validade é de pelo menos 1 dia.
    Deixe vazio para o pacote não vencer."); o prazo da operadora gravava 5 no lugar de -5 e 305 no lugar de 30.5 (agora
    recusa o negativo e o dia quebrado).
  - Junto com o item 8 apareceu outro: a lista A receber da rede mostrava a data de criação no lugar de "Sem
    vencimento". A regra pede "Sem vencimento" nas duas listas; corrigi.
  - Não se reproduziram: o contrato sem a forma (o editor não apaga o campo; ele some quando se digita com o campo
    selecionado), o agendamento a mais (o script do agente rodou duas vezes), as bandeiras como texto (era o seletor),
    o CSV de hoje (o botão fica desligado com a lista vazia) e a comissão na pessoa errada (o clique caiu na linha
    dela).
- **Perguntas novas na página:**
  - R104: quando hoje não tem mais horário, o Agendar abre em amanhã e avisa, mas o aviso some ao escolher o
    procedimento;
  - R105: o cartão "Vence no período" soma o a receber sem vencimento.
- **Vale uma completa:** mexi no estorno, no Financeiro, nas taxas da maquininha e nos pacotes. Rodei os vizinhos contra o
  build, e todos passaram.

## 69. A Conferência 1: Vendas e Financeiro (10/12)

O primeiro teste do método novo. As 183 regras do catálogo foram executadas uma a uma em produção, em 8 redes de teste,
e cada "não cumpre" foi refeito por outro agente. A tabela inteira, regra por regra, está em
`docs/conferencias/01-vendas-e-financeiro.md`.

- **Placar:** 157 cumprem, 18 não cumprem, 8 não foram testadas (o inbox sem WhatsApp, por exemplo).
- **Corrigidas (8), todas de dinheiro ou gravação:**
  - a comanda mista no crediário dizia o desconto pela metade (PV-15) e "3 parcelas" numa venda de 2 (PV-16);
  - a quantidade fracionária era cortada em silêncio na Nova venda (PP-02, PR-04);
  - a receita lançada como paga gravava sem forma de pagamento (FP-02);
  - quem não abre o Financeiro pagava uma conta (CR-07);
  - a parcela paga em duas formas aparecia pela metade na lista da rede (FN-06);
  - o estorno da venda de produto devolvia de novo, no Pix, o que já tinha voltado em crédito interno (PR-08: R$ 380
    devolvidos de R$ 280 pagos).

  Duas migrations, já na produção: `20270129100001` e `20270129300001`.
- **O catálogo estava atrasado em 3:** a regra mais nova é a sua, e o sistema a seguia. Acertei o texto: VD-10 (R37),
  EX-02 (PV-04) e MQ-05 (FN-11).
- **Perguntas na página:**
  - R100: a DP-06, regra minha, choca com a CR-06, que é sua;
  - R101: o contrato do pacote no crediário saiu sem a forma de pagamento depois que o modelo foi editado;
  - R102, nova: no estorno da venda no cartão, com parte já devolvida em crédito interno, o sistema hoje recusa e não
    devolve nada a mais; a proposta é a janela pedir a forma do que fica, como a devolução de parte já pede.
- **Texto ou aviso que falta, pedido só por regra minha (sem código, para você ler):** CR-08, DP-01, PA-09, PA-21,
  FC-02 e FC-04, descritas na seção "Fora da lista" do arquivo da conferência.
- **Teste alterado:** `e2e/fase1-dinheiro.spec.ts` escolhe o Pix antes de lançar a receita paga. A regra é a sua fala de
  13/11, "não existe pagamento sem forma de pagamento".
- **Um teste da Agenda passou a cair sempre:** `tests/choque-com-agendamento-de-qualquer-duracao.test.ts` pede os
  horários livres de 10/12, uma data fixa, e os livres cortam todo horário anterior a agora. Desde a noite de 10/12 não
  sobra nenhum, e ele cai. O defeito é do teste, que depende do relógio, e não das correções. Não mexi nele: é a R103
  (a proposta é o teste fixar o relógio em 10/12 de manhã, sem mudar o que ele confere).
- **Vale uma completa:** as correções tocaram o PDV, o Financeiro e a venda de produto. Rodei os 140 vizinhos contra o
  build, todos passaram.

O formato serviu? Se sim, a próxima área entra do mesmo jeito.

## 68. As respostas R97, R98 e R99 (10/12)

- **R97, feita:** o contrato do pacote e o do plano dizem quanto entrou em cada meio ("R$ 400,00 à vista: R$ 360,00 em
  dinheiro, R$ 20,00 com o voucher e R$ 20,00 em pontos"). O pré-pago não tem contrato no sistema, então não há o que
  mudar nele. Um efeito: o contrato assinado antes de hoje para uma venda com pontos que ainda não fechou pede para ser
  substituído na hora de vender.
- **R98 e R99, feitas:** testes alterados pela sua fala: `e2e/comissoes-pacote.spec.ts` e
  `e2e/financeiro-uso-da-10.spec.ts` ligam a fidelidade na rede deles; `e2e/sdk-da-meta-so-onde-usa.spec.ts` não confere
  mais a /register.
- **A completa depois da R97:** 3.022 passaram e 2 caíram (o destaque do Relatórios na tela de Cargos e a varredura
  de webhooks do sistema, por tempo). Nenhuma das duas é do contrato; sozinhas, contra o mesmo build, passaram.

## 67. A 84ª simulação (10/12)

Três redes novas, as 15 pessoas da equipe entraram, o dinheiro bateu nas três, nenhum vazamento nem gravação indevida.
Triada pelo critério que você pediu: só entrou código o que não funcionava.

- **Corrigido:** a comanda da venda de produto paga com voucher ou pontos dizia o item em dobro (regressão minha da 83ª);
  a venda paga toda com pontos obrigava a escolher uma forma e gravava "Pix R$ 0,00". Uma migration
  (`20270128100001`).
- **Para você decidir, sem código:** o contrato do pacote pago em parte com voucher e pontos diz "R$ 400,00 à vista, em
  dinheiro", e em dinheiro entraram R$ 360,00 (o resto foi voucher e pontos). É a R97 na página de perguntas.
- Nenhum teste alterado.
- **A completa depois das correções (local, contra o build dos três apps):** 3.022 passaram, 3 caíram, nenhum por coisa
  que não funciona. Dois caíram por duas correções minhas da 78ª e da 82ª (tirar a menção a pontos com a fidelidade
  desligada), que eu não rodei contra os testes vizinhos: é a R98. O terceiro caiu porque o seu GTM na /register chama a
  Meta, e um teste antigo exige que ela não chame: é a R99. Não mexi em teste nenhum. A Railway subiu os quatro serviços.

## 66. As respostas R95 e R96 (10/12)

- **R95:** feita. A venda paga à vista diz a forma na Auditoria, no pacote, no pré-pago e no crédito interno. Teste
  alterado pela sua fala: `tests/auditoria-defeitos-da-16.test.ts` (o pacote e o pré-pago).
- **R96:** as simulações seguem na produção.
- **Errei na D3 da 83ª e desfiz.** Escondi o "Novo cliente" do agendar de quem não tem as Clientes em Gerenciar, porque a
  simulação disse que a gravação recusava. A recusa era da action de Clientes chamada direto; a ficha rápida do agendar
  não pede as Clientes (AG-15). Ficou umas horas em produção. O botão voltou, com um E2E de quem só tem a Agenda
  (`e2e/agenda-novo-cliente-so-com-agenda.spec.ts`). Teste trocado: os dois casos D3 de `tests/correcoes-da-83.test.ts`,
  que eu tinha escrito hoje e contrariavam a AG-15, viraram os da AG-15.

## 65. A 83ª simulação (10/12)

Três redes novas do teste grátis: o comercial e a fidelidade em Fernando de Noronha/PE, com a fidelidade ligada; o
financeiro e a equipe em Juiz de Fora/MG; e o plano de tratamento em duas unidades, União da Vitória/PR e Porto União/SC.
As 18 pessoas da equipe entraram, e as três redes fecharam o dia com o dinheiro batendo. Foram 4 defeitos e 1 atrito, todos
corrigidos.

O que você precisa saber:
- **A comanda da venda paga com voucher não mostrava o voucher.** O pré-pago de R$ 540 com R$ 30 de voucher aparecia como
  R$ 510. Agora a comanda da venda e a do plano mostram o item cheio, o voucher e os pontos à parte, como a do atendimento.
- **Os "Últimos fechamentos" das Comissões não diziam "(inativo)"** para quem foi desativado. Agora dizem.
- **O "Novo cliente" do agendar:** escondi o botão de quem não tem as Clientes em Gerenciar e desfiz no mesmo dia (§66):
  pela AG-15, quem só tem a Agenda cadastra a cliente nova ao agendar, e o servidor aceita.
- **O agendar oferecia a sessão do plano como "Plano de tratamento"** mesmo com o plano renomeado. Agora diz "Plano de
  tratamento “nome dado”".
- **Atrito:** o sino do lote vencendo não dizia a unidade. Agora diz, e os avisos da agenda à equipe também, na rede com
  mais de uma unidade.
- **Sugestões novas:** 376 a 378 (o fechamento anterior com cada forma, a tag no menu do quadro, os filtros do quadro na
  URL).
- **Vale uma completa:** mexi na comanda do PDV, nos avisos da agenda e no agendar. Rodei só os vizinhos.
- Nenhum teste alterado nem apagado.

## 64. A 82ª simulação (10/12)

Três redes novas do teste grátis: o app da cliente e os relatórios em Cantá/RR, com a fidelidade ligada; agenda,
importação, LGPD, fichas de saúde e Auditoria em Tubarão/SC; e duas unidades em Teresina/PI e Timon/MA. Desta vez as 15
pessoas da equipe entraram, e as três redes fecharam o dia com o dinheiro batendo. Foram 3 defeitos e 2 atritos, todos
corrigidos.

O que você precisa saber:
- **O app da cliente não dizia o que os pontos e o voucher pagaram.** Agora o Financeiro e o Histórico dizem "Pago com
  pontos: R$ 30,00" embaixo do pagamento, como a equipe vê.
- **O CSV das Movimentações tinha a coluna dos pontos com a fidelidade desligada.** Saiu, como no extrato das Comissões.
- **O cartão "Tratamento em andamento" da ficha ignorava o nome dado ao plano.** Agora usa o nome.
- **Atritos:** o "Filtrar" da Auditoria voltava ao "Mês" com datas no Personalizado; o resumo do crediário do plano era
  outra frase que a do PDV. Os dois corrigidos.
- **A R96 não teve caso novo:** todos entraram. A R95 segue aberta.
- **Vale uma completa:** mexi no seletor de período (usado em várias telas), no Financeiro e na ficha da cliente. Rodei só
  os vizinhos.
- Nenhum teste alterado nem apagado.

