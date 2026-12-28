# A saúde e o gasto da conta oficial do WhatsApp

Data: 2026-12-28. Para o app da rede (`apps/web`) e o Início do Sistema (`apps/sistema`).
Situação: aprovado pelo Heitor em 28/12 ("aprovado, pode escrever o plano e começar a construir").

## Por que

O Heitor, 28/12: "quero desenvolver um sistema de monitoramento da saúde da conta do whatsapp
conectada na api oficial e saldo na conta pra monitorar se precisa adicionar saldo". Sem saldo para
ler, ele decidiu: "pode ser uma conferencia se tem forma de pagamento cadastradada e podemos fazer tb
um controle de custo baseado no que foi enviado".

A rede precisa saber que a conta não está em condição de enviar antes de a campanha ou o lembrete
falhar, e quanto as mensagens estão custando.

## O que a Meta deixa ler

- **Pode enviar?** `health_status` do número: `AVAILABLE`, `LIMITED` ou `BLOCKED`, com o motivo, para
  o número, a conta (WABA), a empresa e o app.
- **Qualidade** do número: `quality_rating` (verde, amarela, vermelha ou ainda sem nota).
- **Limite de pessoas por dia:** já lido em `lib/whatsapp/limite.ts`.
- **Forma de pagamento:** `primary_funding_id` da conta. Ausente, a conta não manda mensagem paga.
  Presente, diz que há uma cadastrada, e não que o cartão vai passar: a recusa continua vindo do
  código 131042, que o sistema já trata.
- **Saldo:** não existe API. O pré-pago só vale na Índia; no Brasil é cartão ou fatura com boleto.

## Fora do escopo

- Saldo, recarga e pagamento da conta pelo BellarisOS.
- Números do WhatsApp Web (não têm conta na Meta nem cobrança por mensagem).
- Bloquear envio por causa do gasto. O controle avisa.
- O gasto lido da Meta (`pricing_analytics`): vale o que foi enviado por aqui.

## A tela da rede

Configurações, Integrações, na linha de cada número oficial. Substitui o quadro "do mês" de hoje, sem
tirar nada dele.

    Recepção · (00) 00000-0000                       [ Tudo certo ]
    Qualidade        Alta
    Limite por dia   0 de 000 pessoas (por este sistema)
    Pagamento        Cadastrado
    Este mês         ≈ R$ 00,00 · marketing 0 · utilidade 0 · respostas 0
    Conferido às 00:00                               [ Conferir agora ]

A situação é uma das quatro, a pior que valer:

| Situação | Quando |
|---|---|
| Não está enviando | `BLOCKED`; sem forma de pagamento; pagamento recusado (131042) sem template entregue depois; a Meta recusou o token |
| Atenção | `LIMITED`; qualidade amarela ou vermelha |
| Tudo certo | nada acima |
| Não conferido | a Meta nunca respondeu |

- "Não está enviando" e "Atenção" dizem o motivo em português e levam ao lugar da Meta que resolve
  (pagamento, qualidade ou conta). Motivo que não conhecemos aparece como a Meta o escreveu.
- Sem forma de pagamento, o texto diz que os templates não saem e que a resposta dentro da janela
  de 24 horas continua.
- A Meta não respondeu agora: fica a última leitura, com a hora dela. Um campo que ela recusou
  mostrar fica "não conferido", e nunca vira problema.

## O controle do gasto

- O gasto é o que saiu pelo sistema e a Meta marcou como cobrado (`pricing.billable`), convertido
  pela `TABELA_DA_META`. É a conta de hoje (`metrics_whatsapp_cobranca`), e a tela mostra "≈".
- Acima dos números, um quadro da rede: gasto do mês (todos os números oficiais), o mês anterior
  inteiro e, por categoria, quantas foram cobradas e quanto deram.
- **Limite mensal de aviso**, opcional, em reais, um por rede. Avisa ao passar de 80% e de 100%, uma
  vez cada por mês. Mudar o valor no meio do mês recomeça os avisos.
- Quem vê e define o limite: a Admin da rede. A aba Integrações já é só dela (18/11).

## Os avisos

- Sino e celular das Admins da rede, com o link para a aba.
- Só quando a situação do número muda: parou, entrou em atenção, ou voltou ao normal. "Não
  conferido" não avisa, e a primeira leitura só avisa se já vier com problema.
- Duas leituras ao mesmo tempo não avisam duas vezes: quem troca a situação no banco é quem avisa.

## As campanhas

- Antes de iniciar o envio, e a cada passagem, a campanha por template confere a situação gravada. Se
  for "Não está enviando", o envio pausa com o motivo, no lugar de gastar a primeira pessoa para
  descobrir. É a pausa que já existe para o 131042 (`pausarSozinha`), e quem retoma é a pessoa.
- Leitura com mais de uma hora é refeita antes de pausar. "Atenção" e "Não conferido" não pausam.
- Automações e conversas não mudam: já mostram o motivo da falha pelo código.

## No Sistema

No Início, em "Precisam de atenção", a rede com número em "Não está enviando" ganha a linha "WhatsApp
oficial parado", com o motivo curto. A situação vem do banco: o Sistema não fala com a Meta.

## Como funciona

- **Tabela nova `whatsapp_saude`**, uma linha por número oficial: situação, motivos, qualidade, tem
  pagamento (sim, não ou não conferido), última leitura, última tentativa, desde quando está assim.
  RLS sem política e as restritivas do suporte. O limite do gasto fica em `whatsapp_gasto_limites`,
  uma linha por rede, com o mês e a faixa já avisados.
- **`lib/whatsapp/saude.ts`** lê a Meta e grava; **`saude-regras.ts`**, puro, decide a situação e o texto.
- **Quando lê:** um job novo de hora em hora (`whatsapp-saude`), ao conectar um número, no "Conferir
  agora" (no máximo um por minuto) e quando a Meta avisa.
- **O aviso da Meta** (`account_update`, `account_review_update`, `phone_number_quality_update`,
  `business_capability_update`) hoje é descartado por não trazer o número. Passa a achar os números
  pela conta (`entry.id`), conferir a assinatura com o segredo deles e refazer a leitura. O
  conteúdo do aviso não decide nada: ele só manda ler de novo.
- Rede bloqueada e número removido ou desligado ficam fora do job.

## Caminhos considerados

1. **Ler de hora em hora e também quando a Meta avisa (escolhido).** Não depende de o aviso chegar, e
   ele adianta a leitura quando chega.
2. Só os avisos da Meta: imediato, mas forma de pagamento não tem aviso, e um aviso perdido deixa a
   tela errada.
3. Só ler ao abrir a tela: simples, mas ninguém é avisado, e era o pedido.

Para o gasto, a alternativa era ler o da Meta (`COST`), que incluiria o enviado por fora do sistema. O
Heitor escolheu "baseado no que foi enviado".

## Decisões do Claude (o Heitor pode mudar)

- As faixas de 80% e 100%, e o gasto só avisar.
- Qualidade amarela já é "Atenção".
- A campanha pausa, e a pessoa a retoma, como já é no pagamento recusado.
- O aviso vai só às Admins da rede, que são quem resolve na Meta e na configuração.

## O que se prova e o que falta provar

- Testes antes do código, contra a Graph falsa (porta 3199): cada situação, a mudança que avisa uma vez
  só, a Meta fora do ar, o aviso com assinatura errada, a campanha que pausa sem mandar a ninguém, os
  80% e 100%, e quem não é Admin da rede não define o limite.
- Nenhuma rede tem número oficial em produção (28/12). Se o token da conexão enxerga o
  `primary_funding_id` só se confirma no primeiro número real; se não enxergar, o pagamento fica
  "não conferido" e a recusa 131042 continua valendo.

## O que fica com o Heitor

No painel do app na Meta, assinar os quatro campos de webhook acima. Sem isso, a leitura de hora em
hora continua valendo.
