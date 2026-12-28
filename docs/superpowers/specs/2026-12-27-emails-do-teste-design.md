# E-mails do teste grátis

Data: 2026-12-27. Para quem cria a conta no site e entra em teste.
Situação: aprovado pelo Heitor em 27/12 ("Aprovado, mas altere para começar a pedir nome no cadastro tambem").

## Por que

O Heitor, 27/12: "quero fazer uma sequencia de emails para ser enviada, um por
dia, para quem tiver no periodo de teste. Cada dia explicando e mostrando em
detalhes uma das principais funcionalidades." E, sobre a proposta: "mesma
sequencia, com o final conforme a rede, pode manter a ordem. pode usar o resend."

Das 5 redes em teste em 27/12, 3 não criaram a unidade, 4 não têm cliente e
nenhuma marcou horário. O e-mail alcança quem não voltou ao sistema.

## Os sete e-mails

| Dia | Assunto | O que mostra | Botão de quem já tem unidade |
|---|---|---|---|
| 1 | O dia da clínica numa tela só | marcar um horário; as cores da situação | Abrir a agenda |
| 2 | O WhatsApp da equipe num lugar só | conectar o número, responder, ver quem respondeu | Conectar meu WhatsApp |
| 3 | Do atendimento ao prontuário, sem papel | ficha de saúde, evolução, fotos e mapa de injetáveis | Abrir um atendimento |
| 4 | Vendeu, recebeu, está no caixa | PDV, pacotes, o caixa do dia e a comissão | Fazer uma venda |
| 5 | A mensagem certa, para o público certo | montar o público, a campanha e a automação | Criar meu primeiro público |
| 6 | O app da sua cliente | agendar, ver o histórico e os pontos pelo celular | Dar acesso a uma cliente |
| 7 | Peça ao Copilot | três pedidos para testar e quando o teste termina | Escolher meu plano |

- Todos têm o visual do exemplo do dia 1: uma tela grande, um passo a passo de
  três passos, um detalhe de perto, um botão, e uma linha com o assunto de amanhã.
- **O final muda conforme a rede.** Sem unidade, o botão dos dias 1 a 6 é "Criar
  minha unidade", com uma linha dizendo que falta isso para a tela do dia abrir.
  A funcionalidade do dia não muda.
- O dia 7 diz a data real do fim do teste e quantos dias faltam. O Copilot já
  está liberado no teste (27/12), e o e-mail diz que depois ele vem com um plano
  que o inclua. Sem unidade, o botão é o de criá-la: a tela do plano só abre
  depois dela (corrigido na construção).
- As telas são da clínica de demonstração, nunca dados de uma rede real.
- No e-mail se fala "clínica", como no site. A saudação usa o primeiro nome da
  pessoa, que o cadastro passa a pedir. Quem se cadastrou antes tem o e-mail no
  lugar do nome, e recebe só "Oi!".

## O nome no cadastro

O cadastro ganha "Seu nome", o primeiro campo, obrigatório. Ele fica gravado em
quem criou a conta e aparece na saudação do sistema, na Equipe e na aba "Em
teste", onde hoje aparece o e-mail.

## Quando sai

- O dia 1 sai logo após o cadastro. Os outros, a partir das 9h de Brasília, um por dia.
- Só para quem criou a conta. O resto da equipe não recebe.
- Para quando a rede assina, o teste acaba, a rede é desligada ou a pessoa sai
  da lista. A conferência é feita na hora de cada envio.
- Rede que já está em teste no dia de ligar começa pelo dia 1 e recebe os que
  couberem até o fim.
- Teste maior que 7 dias: a sequência acaba no sétimo e-mail. O prazo é o da
  configuração da plataforma, hoje 7 dias.
- Rede criada pelo "Nova rede" do Sistema não recebe (decisão do Claude: ela já
  está sendo acompanhada por alguém da equipe).
- Falhou o envio: tenta de novo na hora seguinte, no mesmo dia. Não saiu no dia,
  vai no dia seguinte, sem mandar dois juntos.

## Sair da lista

Todo e-mail tem "Não quero mais receber estes e-mails" no rodapé. O link abre
uma página pública, sem login, e a saída vale com um clique no botão dela: abrir
o link não basta, porque programas de e-mail abrem links sozinhos. O botão de
cancelar inscrição do Gmail e de outros também funciona
(`List-Unsubscribe` e `List-Unsubscribe-Post`). Sair não afeta os e-mails de
acesso, como a troca de senha.

## O que o Heitor vê

Na aba "Em teste" do Sistema, a janela da rede ganha uma linha: "E-mails: 3 de 7,
o último hoje às 9h", com "saiu da lista" ou "o envio falhou" quando for o caso.

## Abordagens

1. **O próprio sistema envia pelo Resend (escolhida).** O agendamento que já
   roda de hora em hora decide quem recebe, porque o fim do e-mail e a parada
   dependem do estado da rede. Os textos ficam no código e mudam por entrega.
2. **Automação do próprio Resend.** Daria para editar os textos lá, mas o estado
   de cada rede (unidade criada, plano assinado) teria de ser copiado para
   fora, com os contatos.
3. **Uma ferramenta de marketing à parte.** Mais recursos, outra mensalidade e
   outra cópia dos contatos.

## Como funciona por dentro

- Tabela `platform_emails_do_teste`: a rede, o número do e-mail, a situação, a
  hora e o motivo da falha. Uma linha por rede e e-mail, reservada antes de
  enviar: duas execuções ao mesmo tempo não mandam o mesmo duas vezes.
- A saída da lista fica gravada por pessoa. O link leva um código assinado, sem
  e-mail nem nome no endereço.
- As tabelas têm RLS ligada e nenhuma política: só o servidor lê e grava.
- O dia 1 sai depois da resposta do cadastro. Se o envio falhar, o cadastro não
  é afetado, e o agendamento tenta de novo.
- Job `emails-do-teste` no agendamento de hora em hora (app da rede), protegido
  pelo `CRON_SECRET`. O contato com o Resend fica num arquivo só.
- Variáveis no serviço BellarisOS: `RESEND_API_KEY` (chave só de envio). Sem ela, nada sai. Os
  e-mails são do tipo "não responda" (o Heitor, 27/12, depois do desenho).
- As imagens ficam num endereço público do app, reduzidas para o celular.
- Hoje o login esquece a página pedida: quem abre o botão sem estar logado cai no
  painel. O botão passa a levar a página de destino pelo login, só para endereço
  do próprio sistema.

## Limites

- Plano grátis do Resend: 100 e-mails por dia e 3.000 por mês, na mesma conta
  dos e-mails de acesso. Para não travar a troca de senha, a sequência para em
  60 por dia (decisão do Claude), e o resto vai no dia seguinte. São até 60 redes
  em teste ao mesmo tempo.
- 2 das 5 redes não confirmaram o e-mail. Elas recebem também. Endereço que o
  Resend recusar aparece como falha e a sequência dela para.

## Fora do escopo

- Medir abertura e clique.
- E-mail para quem já saiu do teste ou já assinou.
- Editar os textos pela tela do Sistema.
- A mesma sequência pelo WhatsApp.

## Testes

- Contas (Vitest): qual e-mail sai em cada dia, as paradas, a rede que entrou no
  meio, o teto diário, o texto do fim com a data real, a saudação sem nome.
- Envio contra um Resend falso: sucesso, recusa, queda, duas execuções juntas.
  Nenhum teste fala com o Resend real.
- E2E: o cadastro dispara o dia 1; o final com e sem unidade; sair da lista pela
  página e pelo cabeçalho; abrir o link sem clicar não tira da lista; a aba "Em
  teste"; o botão que passa pelo login; a rota do cron sem o segredo é recusada.
- Os sete e-mails fotografados no computador e no celular, para o Heitor ver
  antes de ligar.

## O que depende do Heitor

- Aprovar os sete e-mails prontos.
- Na hora de ligar: criar no Resend uma chave só de envio e colar no serviço
  BellarisOS da Railway, e dizer qual endereço recebe as respostas.
- Dizer se o plano do Resend é o grátis. Se for outro, o teto diário sobe.
- Estar presente na migration.
