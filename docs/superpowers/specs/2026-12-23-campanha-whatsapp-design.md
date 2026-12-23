# Campanha por WhatsApp

> Aprovado pelo Heitor em 23/12 com ajustes ("resto ok"), já incluídos aqui. O
> registro de consentimento é proposta do Claude, aprovada por ele em 23/12
> ("aprovado, pode executar o plano"). O que é dele está entre aspas; o que é
> proposta do Claude diz "proposta".

## Para que serve

A campanha hoje só chega como aviso no celular, e na produção, em 23/12, nenhuma
das 7.682 clientes ativas (redes de teste incluídas) tinha aparelho registrado.
Todas têm telefone. A rede passa a disparar a campanha também pelo WhatsApp, pela
API oficial da Meta ou pelo WhatsApp Web, para um público salvo.

O pedido (o Heitor, 23/12): "vamos desenvolver campanha de disparos no whatsapp,
api oficial e nossa". Substitui a D-3 (29/10: "O WhatsApp fica para o futuro.").

Deu certo quando a rede escolhe um público, dispara e acompanha até o fim sem
mandar duas vezes, sem mandar a quem pediu para parar e sem o número cair por um
ritmo que ela não escolheu.

## O que o Heitor decidiu (23/12)

- **Canal**: "podemos manter a selecao dos dois canais mesmo". A campanha marca
  aviso no celular, WhatsApp ou os dois. Com os dois, a cliente recebe nos dois.
- **Número**: a rede escolhe por qual sai ("Sobre o numero ok").
- **Ritmo**: "para a de notificacao push nao precisa de ritmo, mas para whatsapp
  sim, entao vamos permitir a configuracao de um ritmo fixo, ou, variavel
  randomico, por exemplo, um disparado a cada 30 a 60 segundos".
- **Controle**: pausar, continuar e cancelar ("Gostei das opcoes de controle").
- **Descadastro e resultado**: como propostos ("Descadastro e resultado ok").
- **Inbox**: "faz mais sentido aparecer na lista, independente de resposta, assim
  quem tiver atendendo sabe que a msg foi enviada".
- **Limite da Meta**: ver, mostrar à rede "e ai sim limitar o envio".
- **Ritmo variável também na oficial**: "pode deixar configurar intervalo
  variavel na oficial tambem".
- **Texto livre ou template**: "para whatsapp, permitir escolher texto livre se
  estiver dentro da janela, ou, template salvo".
- **Nada para depois**: "nao fica nada de fora agora, ja escreve o plano da
  feature completa". Entram o modelo oficial com imagem, o reenvio das que
  falharam e o registro de consentimento.
- **Construção**: a fila própria ("a opcao 1 é a melhor mesmo").

## Fora desta entrega

- Teste A/B, Instagram e Messenger, e modelo com vídeo ou documento (não pedidos).
- Conferir antes se o número tem WhatsApp. Quem não tem aparece como falha.

O que seria um fracasso mesmo funcionando: mandar duas vezes, mandar a quem pediu
para parar, ou sumir com uma cliente da faixa "aguardando resposta".

## Caminhos considerados

1. **Fila própria, igual para as duas conexões** (escolhido). Uma linha por
   cliente, enviada no ritmo. Pausa, horário, máximo, descadastro e resultado são
   um código só. O ritmo depende do nosso servidor: se reiniciar, o envio para
   por até cinco minutos e retoma.
2. **O disparo em massa do servidor do WhatsApp Web.** Sorteia o intervalo e
   pausa, mas a documentação dele não mostra horário permitido nem máximo por
   dia, quem pede para parar depois da entrega da lista ainda pode receber, e a
   oficial exigiria outro sistema.
3. **O motor das automações.** Não tem ritmo entre clientes, e campanha não é
   automação (24/09).

## A tela da campanha

O formulário continua o de hoje (tipo, conteúdo, público, revisão) e ganha:

```
Canal    [x] Aviso no celular   [x] WhatsApp

WhatsApp
  Número      [ Recepção · WhatsApp Web            v ]
  Mensagem    (o) Texto livre   ( ) Template salvo
              [ Oi, {{first_name}}! ...              ]
  Imagem      [ Escolher ]
  Fora da janela de 24 horas  [ Não enviar         v ]   (oficial, texto livre)
  Quem recebe [ Quem não pediu para sair           v ]
  Ritmo       (o) Variável: de [30] a [60] segundos
              ( ) Fixo: a cada [45] segundos
  Horário     das [09:00] às [20:00]
  Máximo      [200] por dia
```

- **Conteúdo por canal** (proposta): o aviso tem título e texto; o WhatsApp tem a
  mensagem dele. Só aparecem os campos do canal marcado. Ao menos um canal.
- **Número**: os ativos da rede, com o provedor. O padrão vem escolhido.
- **Texto livre**: com imagem, se quiser. No Web vale para todas. Na oficial, a
  Meta só entrega a quem escreveu para aquele número nas últimas 24 horas, e a
  janela se confere na vez de cada cliente. Para quem está fora dela, a rede
  escolhe "Não enviar" (o padrão) ou um template aprovado (proposta).
- **Template salvo**: na oficial, os aprovados da conta daquele número que o
  sistema monta. No Web, qualquer template salvo da rede sai como texto, sem os
  botões, e não precisa da aprovação da Meta (proposta). Cada variável recebe um
  texto, que pode ter `{{first_name}}`. Sem template, a tela leva a eles.
- **Template com imagem**: a tela de templates passa a criar o cabeçalho de imagem
  (JPG ou PNG), e o que já existe na conta da Meta deixa de vir como "não
  suportado". A campanha usa a imagem do template ou outra. O inbox e a
  automação também passam a enviá-lo.
- **Ritmo**: em segundos inteiros, a partir de 1; no variável, o segundo valor
  não é menor que o primeiro. Cada intervalo é sorteado na hora.
- **Padrões** (proposta): Web, de 30 a 60 segundos, das 09:00 às 20:00, 200 por
  dia. Oficial, fixo de 5 segundos (ou variável), mesmo horário, sem máximo da rede (vale o da
  Meta). Tudo editável; máximo vazio é sem máximo.
- **Horário**: no relógio da rede. O início é antes do fim.
- **Avisos, sem bloquear** (princípio 2): no Web, "Disparo em massa pode fazer o
  WhatsApp banir este número."; nos dois, "Mande só a quem aceitou receber
  mensagens da rede."; ritmo do Web abaixo de 10 segundos repete o risco.

A revisão mostra, antes de disparar:

- quantas clientes no público, quantas vão receber por WhatsApp, e as que não
  vão com o motivo (sem telefone, pediu para sair, sem consentimento, celular repetido);
- a previsão de término, pelo ritmo médio, pelo horário e pelo máximo;
- na oficial, com texto livre, quantas estão com a janela aberta agora;
- no oficial, o custo estimado (`TABELA_DA_META`, pela categoria do modelo) e a
  linha do limite: "Limite da Meta: 250 pessoas a cada 24 horas. 40 já usadas
  por este sistema." Público maior que o limite: "Vai levar cerca de 5 dias."

O `<CanalDaCampanha>` e os textos "não vai pelo WhatsApp" da lista, da criação e
do detalhe passam a dizer os canais da campanha.

## O disparo

**A rodada.** Cada disparo cria uma rodada, e a campanha de todo ano cria uma por
ano. Ela guarda a mensagem, o número, o ritmo, o horário e o máximo com que saiu.
A lista de clientes é calculada nesse momento, pelo público, e fica gravada, uma
linha por cliente. Público vazio conclui a rodada sem envio.

**Celular repetido** (proposta): duas fichas do público com o mesmo celular
recebem uma mensagem só: a ficha dona da conversa naquele número ou, sem
conversa, a mais antiga. A outra fica como "celular repetido". Se a dona da
conversa está fora do público, não manda, com o motivo (a regra de não misturar
duas fichas, a mesma da automação). A revisão já conta assim.

**Na vez de cada cliente** o sistema confere de novo se ela está ativa, tem
telefone e não pediu para parar. Se não, pula com o motivo.

**Uma mensagem por vez em cada número.** Duas campanhas no mesmo número não se
somam: a segunda espera a primeira acabar, ser pausada ou ser cancelada, e diz
"Na fila". Números diferentes andam juntos. O máximo por dia conta tudo o que as
campanhas mandaram por aquele número no dia da rede.

**Os dois canais**: o aviso no celular sai na hora, inteiro, como hoje. O
WhatsApp segue na fila. A campanha só fica "Concluída" quando a rodada termina.

**Quem faz andar.** O disparo começa logo depois do clique, em segundo plano. O
serviço que já acorda a cada cinco minutos para as automações retoma o que
estiver parado. Um número só tem um remetente: quem envia reserva a vez dele por
prazo curto e a renova a cada envio, e o prazo vencido libera para outro. O
horário do próximo envio fica gravado, então reiniciar não acelera o ritmo.

**Sem repetir.** A linha da cliente é reservada antes do envio. Se o servidor
cair entre reservar e confirmar, ela fica como "Não deu para confirmar" e não é
reenviada. Pausar ou cancelar vale a partir da próxima cliente.

**Falha do número não é falha da cliente** (proposta). Quando a recusa é do número
ou da conta (as que pausam e as que fazem esperar, abaixo), a cliente volta para a
fila, também quando a recusa chega depois, pelo aviso da Meta. Só volta quem
certamente não recebeu. A falha que é dela (não tem WhatsApp, a Meta segurou o
marketing) fica como falha. Nas cinco seguidas, as cinco voltam. A tentativa que
não saiu fica na conversa como "Não enviada".

## Pausar, continuar, cancelar

- A Admin da rede pausa, continua e cancela. Cancelar não volta: as que faltavam
  ficam como "Cancelada", e a campanha de uma vez só termina ali, sem novo
  disparo. Para mandar de novo, cria-se outra.
- **Com o envio pausado** dá para trocar o número, a mensagem ou o modelo, o
  ritmo, o horário e o máximo, e continuar com quem falta (proposta). Quem já
  recebeu não recebe outra vez. Público e canais não mudam no meio. Com o envio
  andando, nada se edita; andando ou pausado, a campanha não se exclui.
- **Na campanha de todo ano**, "Pausar envio" e "Cancelar envio" valem para a
  rodada do ano; ela sai de novo no ano seguinte. Para desligar a campanha,
  "Pausar campanha", como hoje. A agendada que ainda não saiu só tem este.
- **Pausa sozinha, com o motivo e aviso no sino da Admin da rede**: número
  desconectado, removido ou inativo; conexão expirada (190); conta da Meta sem
  forma de pagamento (131042); Meta segurando o número por reclamação (131048); o
  WhatsApp Web dizendo que o número não pode abrir conversas novas
  (`GET /instance/wa_messages_limits`); modelo que deixou de ser aprovado; e
  cinco falhas seguidas de qualquer outro motivo (proposta).
- **Espera sem pausar**, dizendo até quando: fora do horário, máximo do dia,
  limite da Meta, excesso de velocidade (130429) e rede bloqueada.

## O limite da Meta (oficial)

- O nível se lê no número: `GET /{phone-number-id}?fields=whatsapp_business_manager_messaging_limit`
  (`TIER_250`, `TIER_2K`, `TIER_10K`, `TIER_100K`, `TIER_UNLIMITED`; a leitura
  aceita também o número puro). É lido ao abrir o formulário, no disparo e de
  hora em hora enquanto envia, e guardado no número com a data.
- **O consumo a Meta não informa.** O sistema conta as pessoas diferentes a quem
  mandou modelo fora da janela de 24 horas, nas últimas 24 horas, por todos os
  números da rede na mesma conta: campanha, automação e inbox. O que saiu por
  outro sistema, ou por outra conta do mesmo portfólio, não entra, e por isso a
  tela diz "por este sistema".
- Chegando ao limite, a campanha espera a primeira das 24 horas vencer e segue.
- Cliente com a janela aberta não gasta o limite.
- Sem resposta da Meta, vale o último nível guardado; sem nenhum, 250, o menor.
  A tela diz que não conseguiu consultar.

## A conversa no inbox

- O envio usa a conversa da cliente naquele número, ou abre uma (a encerrada
  reabre, sem voltar para "aguardando resposta"), como o "Abrir pelo número padrão" já faz. Se aquele celular tem
  conversa ligada a outra ficha, não manda e diz por quê.
- Ela aparece na lista na hora do envio, com a mensagem como prévia e
  "Campanha · <nome>" no lugar de quem enviou.
- **A mensagem de campanha não conta como resposta da equipe** (proposta): não
  tira a conversa de "aguardando resposta" e não entra no tempo de primeira
  resposta. Hoje toda mensagem enviada faz as duas coisas.
- Ela não cria oportunidade no funil e não dispara automação. A resposta da
  cliente é uma mensagem recebida comum.

## O consentimento

Aprovado: **não precisa consentir para receber, e a rede pode exigir.**

- Cada celular tem uma de três situações na rede: **aceitou**, **pediu para sair**
  ou **sem registro**. Quem pediu para sair nunca recebe campanha.
- Na campanha, "Quem recebe" é "Quem não pediu para sair" (o padrão) ou "Só quem
  aceitou". Exigir de todas deixaria a base de hoje sem receber, porque ninguém
  tem registro.
- **Como se registra que aceitou**: na ficha e no cadastro (quem tem Clientes em
  Gerenciar), no perfil do portal pela própria cliente, na importação de clientes
  (coluna "Aceita campanhas por WhatsApp") e respondendo "quero receber" a uma
  campanha. Fica quando, como e quem registrou.
- Quem pediu para sair só volta pela própria cliente (portal ou "quero receber")
  ou à mão na ficha. A importação não desfaz a saída.
- A Meta exige que a empresa tenha a permissão da pessoa antes de escrever. O
  aviso da tela diz isso na oficial, sem bloquear.

## O descadastro

- É do **celular**, por rede (proposta): vale para todas as fichas com aquele
  número, inclusive a cadastrada ou importada depois. Trocar o telefone da ficha
  a leva para a situação do número novo. Vale para campanha de WhatsApp;
  automação, conversa e aviso no celular continuam.
- **Como entra**: a cliente que já recebeu campanha responde só "parar", "pare",
  "sair", "stop" ou "descadastrar" (sem diferença de maiúscula, acento ou
  pontuação). "Cancelar" fica de fora, porque pode ser o horário dela. O mesmo
  efeito tem parar o marketing pelo próprio WhatsApp (erro 131050 e o aviso
  `user_preferences` da Meta; retomar por lá desfaz só o que veio de lá).
- O sistema responde uma vez: "Pronto, você não recebe mais as nossas campanhas
  por aqui." (proposta). O "PARAR" fica na conversa, mas não põe em "aguardando
  resposta" nem dispara automação, e a confirmação não conta como resposta da
  equipe. Se ela já aguardava resposta antes, continua aguardando.
- **Na ficha**: "Campanhas por WhatsApp: recebe / não recebe", com quando e como.
  Quem tem Clientes em Gerenciar muda (vale para o celular), e a Auditoria registra.
- O texto do Web não ganha rodapé sozinho. A tela sugere "Responda PARAR para não
  receber mais." com um clique para incluir (princípio 1).

## Enviar de novo para as que falharam

- No detalhe, com a rodada terminada: "Enviar de novo para 12". As escolhidas
  voltam para a fila da mesma rodada, no mesmo ritmo, e quem recebeu não entra.
- Não entram: a "Não deu para confirmar" (pode ter recebido), a que pediu para
  sair, a sem WhatsApp cujo telefone não mudou, e a que a Meta segurou há menos
  de 24 horas. A tela diz quantas ficaram e por quê.
- Vale por 7 dias depois do disparo (proposta), e não na campanha cancelada.

## O resultado

No detalhe da campanha, por rodada: enviadas, entregues, lidas, respondidas,
pediram para sair, falharam, puladas e faltando; o andamento ("120 de 980, termina por volta de
amanhã às 15:00"); e a lista de clientes com a situação, o motivo e o link para a
conversa. No oficial, o custo estimado do que a Meta marcou como cobrado.

- Entregue, lida e falha vêm da própria mensagem. A falha que chega depois tira a
  cliente das enviadas.
- **Respondida** (proposta): escreveu na conversa em até 7 dias do envio.
- O erro 131049 (a Meta segurou o marketing) é falha, sem nova tentativa sozinha.
- Os números vêm de `lib/metrics/`, e a tela se atualiza pelo sinal das campanhas.

## Quem pode

O de hoje: criar, disparar, pausar e cancelar é da Admin da rede; Marketing em Ver
acompanha. O link para a conversa só aparece a quem tem o CRM e alcança aquele
número. A sessão de suporte não dispara nem continua; pode pausar (como nas
automações). Vale o recurso "campanhas" do plano.

## O que muda no banco

- Na campanha: os canais e a configuração do WhatsApp.
- `campanha_rodadas` e `campanha_destinatarios`, com um registro por rodada e
  cliente e um envio por rodada e celular. Sem política para a sessão, com as
  restritivas do suporte.
- Nas mensagens: a ligação com o destinatário da campanha, usada pelos gatilhos
  para não mexer no "aguardando".
- A situação de cada celular por rede (aceitou ou saiu): quando, como e quem. No
  template, a imagem. No número: o nível da Meta com a
  data, e a reserva da vez.

As campanhas atuais ficam só com o aviso no celular, sem mudar nada.

## Provas

Contra a Meta e o WhatsApp Web falsos, com o relógio na mão do teste: o ritmo fixo
e o sorteado dentro da faixa; duas passagens juntas sem repetir; queda no meio;
a recusa do número que devolve a cliente à fila; a troca de número com o envio
pausado; horário, máximo e virada do dia; limite da Meta com janela aberta e fechada;
pausar, continuar e cancelar no meio; cada pausa automática; "PARAR" durante o
envio; celular repetido; "aguardando resposta" intacto; e quem não tem permissão.
O texto do aviso no celular e as campanhas atuais seguem iguais.

O envio real pela Meta não se prova aqui: na produção não há número oficial.

## O que fica com quem constrói

Nomes de arquivos e funções, a divisão das telas, o tamanho da reserva da vez e a
forma da consulta. O envio reaproveita `conversaNoNumero`, `enviarNaConversa` e
`enviarModeloNaConversa`, sem segunda cópia.
