# A rede assina, troca de plano e cancela sozinha (Asaas)

Desenho de 09/12/2026, combinado com o Heitor nesta data. Onde diz "decisão
do Claude", é escolha minha que o Heitor viu na conversa e pode mudar.

## Por quê

Hoje a rede não consegue pagar o BellarisOS sozinha. Ela nasce no teste
grátis, sem plano, e só a equipe do BellarisOS liga a cobrança (botão "Ativar
cobrança" na ficha da rede no sistema). Ninguém da equipe tem os dados de
cobrança de quem se cadastrou pelo site, então, na prática, ninguém do
autoatendimento vira pagante.

O Heitor (09/12): "a qualquer momento durante o teste, ou ao final, escolher
um plano e fazer uma assinatura, usando a integração com o asaas". E depois:
"a rede pode trocar plano, contratar ou descontratar adicionais e cancelar".

Isso também destrava o webhook da Escala SaaS (o marketing quer "quem
realmente contratou"): o evento é a primeira fatura paga, e sem autoatendimento
quase nenhuma rede chega lá. O webhook é o projeto seguinte, com desenho
próprio.

## Metas

1. A Admin da rede escolhe um plano e assina em Configurações → Assinatura, no
   teste ou depois dele.
2. Ela sobe ou desce de plano, contrata e descontrata adicionais e cancela,
   pela mesma aba.
3. Toda conta de dinheiro (proporcional, valor da fatura) sai de uma regra só,
   que a tela mostra antes de confirmar (princípio 3).
4. A equipe vê no sistema o que a rede fez e o que está agendado.

## Fora do escopo

- Capturar cartão na nossa tela. O pagamento é sempre na página da fatura do
  Asaas (Pix, boleto ou cartão), como hoje (`billingType: UNDEFINED`).
- Assinar, trocar ou cancelar pelo app Android/iOS (o Heitor, 03/12: só pela
  versão para computador). A regra que já existe vale para tudo o que é novo.
- Devolver dinheiro. Nenhuma ação da rede gera estorno.
- A rede cancelada voltar sozinha. Continua pelo sistema
  (`reabrirAssinatura`), pela Ajuda (decisão do Claude: o Heitor não falou de
  reassinar depois de cancelada; perguntar se aparecer o caso).
- Plano anual ou outro ciclo. A assinatura é mensal.

## Anti-metas (o que tornaria isto um fracasso mesmo funcionando)

- Cobrar em dobro: duas assinaturas no Asaas para a mesma rede, ou duas
  faturas proporcionais para a mesma troca.
- A tela mostrar um valor e o Asaas cobrar outro.
- A rede perder um recurso que pagou (descer antes do fim do ciclo pago, ou
  perder os dias de teste por assinar cedo).
- O app da rede falar direto com o Asaas (a chave do Asaas é só do sistema;
  `docs/regras/plataforma.md`, "O que fala com o Asaas NÃO é núcleo").

## As regras (do Heitor, salvo onde marcado)

**O ciclo.** Mensalidade paga adiantada, sempre (o Heitor, 09/12). O "mês
pago" é o ciclo cuja fatura foi paga: vai do vencimento dessa fatura até o
próximo vencimento.

**Assinar.**
- A qualquer momento do teste ou depois dele (em atraso por fim do teste,
  suspensa por isso; a suspensa assina em `/conta-suspensa`, abaixo). A rede cancelada não assina (fora do escopo, acima).
- A primeira fatura vence no último dia do teste (o Heitor: opção 1). Teste já
  vencido: vence no dia em que assina.
- Até o fim do teste vale o teste, com tudo menos o Copilot. O plano escolhido
  passa a valer no fim do teste ou quando ela paga a fatura adiantado, o que
  vier primeiro (o Heitor: opção 1).
- A tela diz "Plano Pro a partir de 18/12" enquanto o plano não vale.
- Sem CPF/CNPJ na rede, o formulário de assinar pede e grava na rede antes de
  criar o cliente no Asaas (decisão do Claude: o Asaas não cobra sem ele, e o
  `/setup` o deixa opcional).
- Os planos oferecidos são os ativos do catálogo, com o preço e os adicionais
  que o sistema define, os mesmos do site (decisão do Claude).
- As condições que o sistema deu à rede (desconto, cortesia) valem como hoje
  (`private.valor_com_condicao`, `lib/planos/condicoes.ts`).

**Subir de plano** (o total mensal novo é maior).
- Vale na hora (o Heitor: "faz cobrança proporcional do mês vigente e ajusta
  para os próximos").
- Com o mês pago: gera uma fatura avulsa com o proporcional dos dias que
  faltam, vencendo no dia. As próximas faturas vêm com o valor novo.
- Sem mês pago ainda (no teste, ou com a primeira fatura em aberto): só troca o
  plano escolhido e o valor da fatura em aberto. Não há proporcional, porque
  nada foi pago (decisão do Claude).

**Descer de plano** (o total mensal novo é menor).
- Vale no próximo ciclo; até lá ela segue com o plano que tinha (o Heitor,
  09/12: "passa a valer no proximo ciclo e até lá ela continua com o plano que
  tava").
- A próxima fatura já vem com o valor menor. A tela diz "Plano Essencial a
  partir de 18/01".
- Sem mês pago ainda: igual a subir, só troca o escolhido.

**Adicionais** (decisão do Claude, pela mesma lógica; o Heitor confirmou o
conjunto das regras em 09/12: "Tá certo").
- Contratar ou aumentar a quantidade é subir: na hora, com proporcional.
- Descontratar ou diminuir é descer: no próximo ciclo, segue com o que tinha
  até lá.
- Hoje `contratarAdicional` aplica tudo na hora e só muda a próxima fatura.
  Isso muda: ele passa a seguir a regra acima.

**Proporcional** (decisão do Claude, a conta).
- proporcional = (total mensal novo − total mensal atual) × dias que faltam no
  ciclo pago ÷ dias do ciclo pago, em centavos, arredondado para baixo.
- "Total mensal" é o que a fatura cobraria: plano + adicionais, com as
  condições (`valor_com_condicao`). A tela mostra o valor antes de confirmar.
- O dia da troca conta como dia que falta. Dias de Brasília.
- Abaixo do mínimo de cobrança do Asaas (R$ 5,00, o mesmo que
  `private.total_da_assinatura` já usa), o proporcional não é cobrado, e a tela
  mostra "Hoje: R$ 0,00". (Revisto no plano, 09/12: somar na próxima fatura
  brigaria com o `updatePendingPayments` que leva o valor da mensalidade ao
  Asaas. É decisão do Claude, e o Heitor foi avisado.)
- A fatura proporcional não paga segue as regras de atraso e carência de
  qualquer outra fatura (decisão do Claude).

**Cancelar.**
- Ela usa até o fim do mês pago; ao fim dele, fica cancelada, como quando o
  sistema cancela (o Heitor: "ainda tem acesso ao mes pago").
- No teste (ou com a primeira fatura em aberto): a fatura em aberto é apagada,
  e ela usa até o fim do teste; depois, cancelada (decisão do Claude).
- Pede o motivo (lista curta + campo livre), que vai à auditoria e à ficha da
  rede no sistema (decisão do Claude).

**A rede em atraso depois de ter pago** (a fatura do ciclo atual vencida:
`past_due`, ou `suspended` por isso). O Heitor, 09/12: "Pode ficar com a 1".
- Cancelar pode; trocar de plano e mexer em adicionais, não, até pagar a
  fatura vencida. Ninguém fica preso na assinatura.
- Ao cancelar em atraso, o acesso termina na hora (o mês não foi pago), e a
  fatura vencida continua sendo cobrada no Asaas: cancelar não apaga dívida.
- Cuidado: hoje remover a assinatura no Asaas apaga as cobranças em aberto, e
  o `PAYMENT_DELETED` leva `past_due`/`suspended` a `active` em
  `assinatura_aplicar_cobranca`. As duas coisas mudam: a fatura vencida
  sobrevive ao cancelamento (não pode sumir junto com a assinatura) e a
  exclusão feita pelo nosso cancelamento não reativa a rede.
- O que se usa sem pagar continua sendo os dias de carência
  (`platform_settings.dias_de_carencia`), como hoje.

**Desfazer** (decisão do Claude). Uma descida ou um cancelamento agendado pode
ser desfeito até a data. Desfazer o cancelamento religa a cobrança com o
vencimento no fim do mês pago.

**Condição, preço especial ou plano fora do catálogo** (decisão do Claude,
pelos princípios 2 e 3: avisar, não recusar; a tela mostra o que vale). A rede
de cortesia, com desconto, com preço negociado ou num plano que saiu do
catálogo pode trocar e cancelar como as outras. Antes de confirmar, a tela diz
o que ela perde ("O desconto de 20% dado pelo BellarisOS acaba com a troca.",
"O plano Pro antigo não volta a ser oferecido.") e compara os TOTAIS: se o
plano "menor" do catálogo der total maior que o preço negociado, é subida, com
proporcional.

**A rede suspensa assina em `/conta-suspensa`** (decisão do Claude). A rede
suspensa não chega a Configurações → Assinatura: o portão (`buildContext`) a
manda para `/conta-suspensa`, e abrir exceção no portão mexe no código mais
sensível do app. Por isso a escolha do plano (e o "Pagar") fica na própria
`/conta-suspensa`, só para a Admin da rede, com a action conferindo a sessão e
o cargo gravado sem passar pelo portão. A rede em atraso (`past_due`) não é
bloqueada e usa a aba Assinatura normalmente.

**Quem.** Só a Admin da rede (`recusaDaConfigDaRede`, o cargo gravado), só
pelo computador (`pedidoVemDoApp`), nunca a sessão de suporte
(`bloqueioDoSuporte`). Igual a `contratarAdicional` hoje.

## Caminhos considerados

1. **A tela no app da rede pede ao sistema, e o sistema fala com o Asaas
   (escolhido).** É como os adicionais já funcionam
   (`pedirAoSistemaLevarValor` → `/api/interno/levar-valor`, pelo
   `INTERNO_SECRET`). A chave do Asaas e o código da cobrança ficam só no
   sistema; o app da rede manda o pedido e o sistema decide tudo a partir do
   banco.
2. **Pôr o código do Asaas no núcleo e chamar do app da rede.** Recusado:
   contraria a regra de que o app da rede não carrega a cobrança, e a chave do
   Asaas iria para o serviço da rede.
3. **Usar o checkout pronto do Asaas.** Recusado: cobre só a primeira
   assinatura; troca de plano, proporcional, adicionais e cancelamento ficariam
   de fora do mesmo jeito.

## Como construir

**Uma porta de escrita no banco.** Cada ação (assinar, trocar o plano, mudar
um adicional, cancelar, desfazer) é uma função do banco, só para a service
role, que grava numa transação o que muda agora e o que fica agendado, e
devolve o que o sistema precisa levar ao Asaas. Segue o padrão de
`assinatura_adicional_definir`: o app calcula e mostra, uma função grava, e a
conta da função e a da tela batem (testes nas duas).

**O que fica agendado.** A assinatura da rede (`tenant_subscriptions`) ganha a
mudança agendada: o plano (e o retrato dele), os adicionais e o cancelamento
que valem a partir de uma data. Quem aplica é o cron `assinaturas`, que já
roda a cada hora, com a reivindicação da linha na condição do update (regra do
CLAUDE.md §14). O pagamento adiantado da primeira fatura também aplica o plano
escolhido no teste (dentro de `assinatura_aplicar_cobranca` ou logo depois
dela). Colunas e formato ficam com quem constrói.

**O valor no Asaas muda na hora; o retrato, na data.** Ao descer ou
descontratar, o valor da assinatura no Asaas muda já (para a próxima fatura
sair certa), mas o retrato da rede (`recursos`, `adicionais`) só muda na data.
Ao cancelar, a assinatura do Asaas é removida já (não gera a próxima fatura),
e a situação da rede vira `canceled` na data.

**O teste com plano escolhido.** A rede no teste com plano escolhido tem a
cobrança ligada (assinatura no Asaas vencendo no fim do teste) e continua sem
retrato, ou seja, com tudo. Atenção: hoje "sem retrato" é o mesmo que "sem
plano" em vários lugares (`lerRecursos`, `modulosForaDoPlano`,
`oQueSemPlanoLibera`, o texto da aba). A tela e o sistema precisam distinguir
"no teste, com o Pro escolhido".

**Pedidos do app da rede ao sistema.** Rotas novas em `apps/sistema/app/api/interno/`,
pelo `INTERNO_SECRET`, que recebem o id da rede e o pedido (plano escolhido,
adicional, motivo) e nunca um valor: o valor sai do banco. Se o Asaas falhar
depois de gravado, o cron leva depois, como `levarValoresPendentes` já faz. A
assinatura nova tem a trava que `ativarCobranca` já usa (`ativando_em`), para
dois cliques não criarem duas assinaturas.

**A fatura proporcional.** Uma cobrança avulsa no Asaas, ligada ao cliente da
rede e com a referência da rede (para o webhook achá-la, como já acha a
cobrança que chega antes do id da assinatura). Para a mesma troca, uma só: a
chave da troca fica gravada antes de chamar o Asaas.

**A tela (Configurações → Assinatura).**
- Sem plano: os planos lado a lado (o comparativo que o sistema e o site já
  têm), cada um com "Assinar".
- Com plano: o atual, "Trocar de plano" (o mesmo comparativo), os adicionais
  como hoje, "Cancelar assinatura" no fim.
- Antes de confirmar, o que muda e quanto: "Hoje: R$ 47,30 (proporcional de
  12 dias). A partir de 18/01: R$ 297,00/mês." ou "Plano Essencial a partir de
  18/01. Até lá, segue o Pro."
- A mudança agendada aparece com "Desfazer".
- Depois de assinar ou subir, o botão "Pagar" da fatura nova, como as faturas
  de hoje.
- Invocar `/lumiere-design` e ler `docs/regras/design.md` antes de desenhar.

**O sistema.** A ficha da rede mostra a mudança agendada e a origem ("pela
rede"). Toda ação da rede vai a `platform_audit_log` com a origem `clinica` e
quem fez, como `assinatura.adicional` já vai. As ações do sistema que já
existem (definir assinatura, ativar cobrança, cancelar) continuam valendo e,
se houver mudança agendada pela rede, a ação do sistema a apaga (decisão do
Claude: o que a equipe faz por último vale).

**Os avisos.** O sino da Admin da rede (`depoisDaMudanca`) avisa quando a
mudança agendada entra em vigor e quando o cancelamento chega ao fim.

## Testes

- Vitest: a conta do proporcional (dias, arredondamento, mínimo, condições),
  subir × descer, a decisão do que é agendado.
- E2E contra o build, com o Asaas falso (`e2e/apoio/`, o mesmo de
  `assinaturas-asaas.spec.ts`), como a Admin da rede e como um membro sem o
  cargo: assinar no teste, pagar adiantado, subir com proporcional, descer
  agendado e o cron aplicando, cancelar no teste e no mês pago, desfazer, dois
  cliques em "Assinar", o pedido pelo app recusado, o pedido sem segredo nas
  rotas internas (`e2e/api-sem-credencial.spec.ts`).
- Testes que existem e mudam de regra: os de `contratarAdicional` que esperam
  o adicional valer na hora ao descontratar. A regra que mudou é a do Heitor,
  09/12, citada acima, e a entrega lista cada teste alterado.

## O que fica com quem constrói

- Colunas, nomes de funções e o formato da mudança agendada.
- Se a fatura proporcional é avulsa pura ou uma cobrança extra dentro da
  assinatura do Asaas, desde que caia na fatura do mesmo jeito e o webhook a
  reconheça.
- O texto exato da tela, dentro do princípio 7 (sem texto explicando a tela).
- A ordem das entregas. Sugestão: assinar no teste (o que destrava o webhook),
  depois subir e descer, adicionais, cancelar.

## Depois deste

O webhook da Escala SaaS: aba "Webhooks" no sistema, evento "Rede assinou" =
a primeira fatura paga, payload `{name, email, phone, custom_fields}`. O
desenho dele vem num documento próprio.
