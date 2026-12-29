# O uso das funcionalidades

Data: 2026-12-29. Para o Sistema (`apps/sistema`), com o registro no app da rede (`apps/web`).
Situação: aprovado pelo Heitor em 29/12 ("aprovado, pode escrever o plano e começar a construir").

## Por que

O Heitor, 29/12: "saber quais funcionalidades do sistema são mais usadas pelos usuarios, pra saber o
que é bom e o que é ruim, onde investir em dev ou nao". E, à proposta: "pode escrever o desenho,
começando só pela medição".

Em 29/12 a produção tem 20 redes fora as simulações, e 13 tiveram alguma ação da equipe em 30 dias.
Com esse tamanho, o número diz onde olhar e com quem conversar. Não prova que algo é ruim.

## Caminhos considerados

1. **Só a Auditoria.** Tem o que se gravou desde 14/11, mas não quem abriu e desistiu, nem as telas
   de só ler (relatórios, painel).
2. **Registro próprio de aberturas, somado à Auditoria.** O escolhido.
3. **Ferramenta externa.** Dado de paciente poderia sair do sistema, e a política de privacidade diz
   que não há rastreamento de terceiros.

## A tela

Sistema → Redes ganha duas abas: Redes e **Uso** (`/redes/uso`). Vê quem entra no Sistema (ADMIN e
GERENTE). Período: 30 dias (o padrão) ou 90.

Uma linha por funcionalidade, na ordem do que pede atenção, com filtro por grupo:

| Coluna | O que conta |
|---|---|
| Têm | redes ativas que têm a funcionalidade no plano |
| Abriram | dessas, as que abriram a tela dela ou a usaram |
| Usaram | as que fizeram com ela o que ela existe para fazer |
| Voltaram | as que usaram em duas semanas diferentes do período |
| Pessoas | quantas pessoas usaram |
| Leitura | a frase abaixo |

**Rede ativa** é a que teve alguma abertura ou uso no período. A rede que parou de entrar é assunto
do Início, e aqui só diluiria a conta.

**A leitura**, a primeira que valer:

| Leitura | Quando |
|---|---|
| Poucas redes ainda | menos de 5 têm |
| Poucas abrem | abriram menos de 30% das que têm |
| Abrem e não usam | usaram menos da metade das que abriram |
| Usam e não voltam | voltaram menos da metade das que usaram |
| Em uso | o resto |

- A rede que usou pela primeira vez há menos de 14 dias não entra na conta de "não voltam": ainda não
  teve tempo.
- "Poucas abrem" e "Abrem e não usam" só aparecem depois de 14 dias de registro. Até lá, a coluna
  Abriram mostra desde quando conta.
- Funcionalidade sem tela própria (o pré-pago, que se vende no PDV) mostra "—" em Abriram, e a leitura
  compara Usaram com Têm.
- Funcionalidade só de ler (Dashboard, Relatórios) usa a abertura como uso.

**Clicando na linha:** as redes que têm a funcionalidade, cada uma com abriu, usou, voltou, quantas
pessoas e o último uso, e o link para a página da rede. Sem nome de pessoa.

## O que conta como funcionalidade

As 21 do catálogo dos planos que estão no ar (`FUNCIONALIDADES`), mais as que todo plano tem:
Dashboard, Clientes, PDV, Procedimentos, Equipe, Importações, LGPD e Auditoria.

Um catálogo só (`packages/nucleo/src/lib/uso/catalogo.ts`) diz, de cada uma: os endereços que a
abrem e o que conta como uso. Um teste recusa funcionalidade do plano ou entrada do menu fora dele.

## De onde vem cada número

**Abriram: registro novo.** Quando a pessoa abre uma tela, o app da rede acha a funcionalidade pelo
catálogo e manda só o nome dela ao servidor (`POST /api/uso`). O servidor confere a origem e a sessão e
grava uma linha por dia, pessoa e funcionalidade em `uso_do_sistema`. O endereço não é mandado nem
guardado, então o registro não diz qual cliente foi aberto.

- A tela não espera o registro, e a falha dele não aparece para ninguém.
- A mesma aba do navegador manda cada funcionalidade uma vez por dia.
- No portal da cliente, grava só que a rede teve abertura, sem dizer quem.
- A sessão de suporte não grava.

**Usaram: o que já se grava.** A Auditoria, desde 14/11, só com o que uma pessoa da equipe fez. O
Inbox e o Copilot não passam por ela e saem das mensagens que a pessoa mandou.

| Exemplo | Conta como uso | Não conta |
|---|---|---|
| Agenda | agendar, confirmar, marcar a chegada, remarcar | o agendamento que a cliente fez no portal |
| Estoque | entrada, perda, ajuste, transferência | a baixa automática do atendimento e da venda |
| Financeiro | lançamento feito à mão | o recebimento que nasce no PDV |
| Comissões | pagar a comissão, mudar a regra | a comissão que o sistema calcula |
| Campanhas | criar ou ativar | o envio em si |
| Portal da cliente | a cliente agendar, assinar, responder a ficha | a rede criar o acesso |

A regra geral: conta o gesto da pessoa, não o efeito. O que a automação grava já sai como "O sistema"
e fica fora. O que alguém faz pelo Copilot conta para o Copilot, não para a funcionalidade que ele
mexeu.

## O que fica fora das contas

- O suporte entrando na conta da rede.
- As redes `[sim]` e `[e2e]`.
- As redes **internas**: um botão novo na página da rede, "Rede interna (fora do Uso)", para as de
  teste e a de demonstração das lojas. Só o ADMIN muda, e fica na Auditoria da plataforma. Não mexe em
  cobrança nem nos outros números.

## Privacidade

- O registro guarda o dia, a rede, a pessoa e a funcionalidade. A pessoa serve só para contar quantas
  são, e o Sistema nunca mostra o nome.
- Apagado depois de 12 meses. Saindo a pessoa ou a rede, sai junto.
- A política de privacidade ganha uma frase no item "Uso" de quem trabalha com o sistema: "as partes
  do sistema que você abre, para sabermos o que melhorar".

## Desempenho

A Auditoria tem 190 mil linhas e cresce. O cálculo é uma função do banco, só para o servidor, e o
resultado fica guardado por uma hora. A tela diz a que horas foi calculado.

## Fora do escopo

- Perguntar a opinião da pessoa ("Isso te ajudou?"): a segunda etapa, depois de haver números.
- Gravação de tela, mapa de cliques e tempo em cada tela.
- O uso de cada pessoa e o uso visto pela própria rede.
- A aba de uso dentro da página da rede.

## O que é decisão do Claude

Os cortes da leitura (5 redes, 30%, metade), as duas semanas do "voltaram", os 12 meses, o lugar da
tela, o botão "Rede interna" e o uso pelo Copilot contar só para ele.

## Como se prova

- Cenário fechado de redes próprias, com cada número calculado à mão: têm, abriram, usaram, voltaram e
  a leitura.
- O que não pode contar: suporte, automação, baixa automática, simulação e rede interna.
- O registro: uma linha por dia por mais que se abra, nada do endereço guardado, origem errada
  recusada, e a sessão não lê nem grava a tabela.
- A tela no computador e a 375 px.
