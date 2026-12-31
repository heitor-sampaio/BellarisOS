# O Início do Sistema como painel

O Heitor, 31/12/2026: "na pagina de inicio, não to satisfeito com ela, ta estranho
uma lista grande, com blocos no final e acho que faltam informações importantes
também. O ideal dela é ser um dashboard de resumo geral do estado do sistema."
Ao desenho mostrado no chat: "aprovado, pode escrever o desenho e construir".

## O que estava errado

- A lista vinha inteira no topo e cresce com os cadastros; os números, no fim.
- "Em atraso" dizia 9 redes e nenhuma tinha fatura: eram testes que acabaram sem
  assinar (o banco guarda os dois casos como `past_due`). O funil do cadastro tinha o
  mesmo engano e contava essas redes como "Assinaram".

## Caminhos

1. Manter a lista e subir os números: a lista segue tomando a tela.
2. Painel com a atenção agrupada por motivo (escolhido pelo Heitor).

## A tela, de cima para baixo

1. **Quatro números**: receita recorrente, o MRR (em rosé) com as redes pagantes; em teste, com
   os que acabam em 7 dias; cadastros em 30 dias, com quem abriu e desistiu;
   acessaram em 7 dias, das que estão em teste ou saíram dele há até 30 dias.
2. **Precisam de atenção**: uma linha por motivo com a quantidade, que abre ali mesmo a
   lista das redes, cada uma com o link. Contato para hoje, teste acabando, teste que
   acabou sem assinar, fatura vencida e chamado esperando aparecem também zerados, no
   fim. Em atraso ou suspensa sem fatura, desligada à mão e WhatsApp parado, só quando há.
   A rede com dois motivos está nas duas linhas. Tudo zerado: "Nada pendente."
3. **Saúde do sistema**: e-mails do teste, WhatsApp oficial, webhooks e leitura dos custos.
4. **Do cadastro à assinatura, 30 dias**: quatro etapas do funil.
5. **Dinheiro do mês**: recebido, custos e resultado.

Cada bloco leva à aba dele. No celular, uma coluna, na mesma ordem.

## Regras

- **Teste que acabou sem assinar**: em teste vencido, em atraso ou suspensa, com data de
  fim do teste e nenhuma fatura (a removida não conta). **Fatura vencida**: em atraso ou
  suspensa com fatura `OVERDUE`.
- **Assinou** (funil): pagou uma fatura ou está em dia. Em atraso sem ter pago, não.
- As redes internas, `[sim]` e `[e2e]` ficam fora de todos os números. As internas saem
  também da Receita (regra do Claude: o MRR é um só, e não pode divergir entre as telas).
- Nenhuma conta nova sobre dinheiro: `plataforma_indicadores`, `plataforma_relatorio_comercial`,
  `funilDoCadastro` e `montarCustos`.
- Os custos dependem de serviços de fora: carregam à parte, e a falha deles não derruba o Início.

## Construção

1. `lista-de-trabalho.ts` ganha o tipo do motivo; `lib/inicio/` tem os grupos, a saúde e o
   resultado, puros e testados.
2. `lib/custos/ler.ts` sai da página de Custos e serve às duas.
3. Migration: as duas funções sem as redes internas.
4. A página, o estilo e os E2E.
