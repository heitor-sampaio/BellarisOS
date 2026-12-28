# O Sistema (admin.bellarisos.com) mais simples

Pedido do Heitor, 28/12/2026: "to achando o sistema de admin do sistema, meio
bagunçado, como podemos melhorar a UX disso?". Aprovado no mesmo dia: "pode
esconder as simulações e seguir com o plano".

## O que atrapalhava

- Na produção, 295 redes `[sim]` e 19 das outras. No "Precisam de atenção"
  cabiam 30 linhas: 26 eram de simulação, e 4 das 14 outras apareciam.
- Doze abas no mesmo nível; no celular, 258 px de menu.
- O MRR em duas telas, o gasto com o Copilot em três (o estimado numa, o real
  noutra) e as anotações de contato só em "Em teste".

## Caminhos

1. Só agrupar o menu: rápido, mas o Início e a página da rede seguem confusos.
2. Cinco entradas com abas dentro, e refazer o Início e a página da rede
   (escolhido).

## O desenho

| Menu | Abas |
|---|---|
| Início | |
| Em teste | Acompanhamento, Funil, E-mails |
| Redes | |
| Financeiro | Receita, Custos, Copilot |
| Configurações | Geral, Planos, Equipe, Webhooks, Auditoria |

Os endereços não mudam. O funil ganha o seu, `/em-teste/funil`. Nenhuma função sai.

**Entrega 1: simulações e menu.** A rede `[sim]` some das listas (Início, Redes, Em
teste, Copilot). O botão "Mostrar simulações" (`?sim=1`) a traz de volta em Redes, Em
teste e Copilot; o Início é a lista de trabalho e não a mostra. Dos números ela já
ficava fora. As `[e2e]` seguem só por `?teste=1`, sem botão: na produção não há nenhuma.

**Entrega 2: Início e página da rede.** O Início abre pela lista de trabalho (contato de
hoje, teste acabando, atraso, suspensa, desligada), cada linha com o motivo, e quatro
números: MRR, recebido no mês, em teste, em atraso. A página da rede tem a situação, o
plano, o valor e o próximo vencimento no topo, e as abas Assinatura, Contato (anotações
e e-mails do teste), Equipe e Registro.

**Entrega 3: Financeiro e Auditoria.** Os números que saíram do Início ficam na Receita. O
gasto com o Copilot é um só, o real quando houver. A Auditoria ganha busca e filtro por rede.

Fora: o app do suporte, e mudar o que cada papel pode.
