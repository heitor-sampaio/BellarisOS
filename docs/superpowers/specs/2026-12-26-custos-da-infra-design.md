# Custos da infra no Sistema

Data: 2026-12-26. Para o sistema da plataforma (`apps/sistema`, admin.bellarisos.com).
Situação: aprovado pelo Heitor em 26/12 ("aprovado, pode criar o serviço e seguir com o plano").

## Por que

O Heitor, 26/12: "la no admin do sistema, alem dos custos com o copilot, temos
como ter os custos da infra toda? com railway e supabase?". E, sobre a Railway:
"pode ser a railway digitada por mês, escreve o desenho". Depois de ver que a
chave pode ficar num serviço separado: "pode, muda o desenho para a railway
automática".

## O que a aba responde

- Quanto o BellarisOS custou no mês, somando todos os fornecedores.
- Quanto foi cada um, e como isso andou nos últimos 12 meses.
- Quanto isso dá por rede pagante.

## Fora do escopo

- Margem, lucro ou comparação com o MRR.
- Alerta de gasto e limite.
- Ratear Railway e Supabase por rede (o do Copilot continua na aba Copilot).

## A tela

Aba "Custos" (`/custos`), depois de "Copilot". ADMIN vê e lança; GERENTE só vê.

    Custos                                        [ Este mês v ]  [ Lançar custo ]

    TOTAL NO MÊS           POR REDE PAGANTE
    US$ 00,00              US$ 00,00
    ≈ R$ 00,00             0 redes pagantes

    Serviço           Valor                  Origem
    Supabase          US$ 00,00 ≈ R$ 00,00   até agora, fecha dia 00
    OpenAI (Copilot)  US$ 00,00 ≈ R$ 00,00   até agora
    Railway           US$ 00,00 ≈ R$ 00,00   até agora, fecha dia 00
    Domínio           R$ 00,00               digitado      [ Editar ]

    Últimos 12 meses
    Mês   Supabase   OpenAI   Railway   Outros   Total   Por rede

- O total é o cartão preenchido. Faltando algum dos três serviços fixos, ele
  soma os que existem e diz qual falta ("falta a Railway"). Sem nenhum valor, "—", nunca zero.
- "Lançar custo" abre um modal: serviço (Railway, Supabase, OpenAI, ou outro
  nome), mês, valor e moeda (US$ ou R$). Editar e apagar são pela linha.
- No celular, as tabelas viram cartões, como nas outras abas.

## De onde vem cada valor

**O mês do custo é o mês em que a fatura fecha** (decisão do Claude). A Railway
fecha no dia 27: o ciclo de 27/11 a 27/12 é o custo de dezembro. A OpenAI já vem
por mês do calendário.

**O valor digitado vale sobre o automático** (decisão do Claude). É a saída
quando a leitura falhar, e a tela mostra a origem "digitado".

### Railway: automática, por um serviço separado

A chave que lê o consumo também altera e apaga serviços, do BellarisOS e do
ExpeditionPRO (a Railway não tem chave só de leitura). Por isso ela nunca entra
no Sistema nem no app da rede:

1. Um serviço novo, "Custos Cron", sem endereço na internet, roda uma vez por dia
   com a mesma imagem dos outros dois agendamentos. Só ele tem `RAILWAY_API_TOKEN`.
2. Ele lê na API da Railway o consumo do ciclo atual e do último ciclo fechado,
   por projeto. Só faz consultas, nenhuma alteração.
3. Manda ao Sistema apenas o consumo e as datas do ciclo, em
   `/api/cron/custos-railway`, com o `CRON_SECRET`. Não tem a chave do banco.
4. O Sistema confere os números, calcula o valor e grava. Rodar de novo no mesmo
   dia atualiza a linha, sem duplicar.

**Mês corrente:** o consumo do projeto BellarisOS até agora, pela tabela de preços
que a Railway publica no CLI dela (processador, memória, disco, backup e tráfego).
A mensalidade de US$ 5 não soma: ela já vem descontada em consumo incluído, e a
conta passa disso. Origem "até agora", sem imposto.

**Ciclo fechado:** a fatura da conta, rateada pela parte do BellarisOS no consumo
(decisão do Claude, 26/12). Conferido no ciclo que fechou em 27/11: a tabela dá
US$ 11,01 para os dois projetos e a fatura foi US$ 10,86; o rateio tira a
diferença. Se a fatura passar 25% longe do consumo calculado, vale o calculado,
com a origem "calculado".

- Medida sem preço na tabela: "—" e o motivo, nunca um valor parcial.
- Última leitura com mais de dois dias: a tela mostra a data dela em destaque.
- O serviço falhou: a execução fica marcada como falha na Railway, e o último
  valor lido continua na tela com a data.
- Os ciclos anteriores à entrega entram na primeira execução, se a API os
  guardar; senão, "—", e podem ser digitados.
- Custo do serviço: estimativa de menos de US$ 0,05 por mês.

### OpenAI: automática

Usa `custoRealDaOpenai`, como a aba Copilot, com o mesmo cache de 1 h. Sem a
chave de administração, usa o custo estimado do Copilot com a origem "estimado".
Nos dois casos entram todas as redes, as de teste também: é a fatura.

### Supabase: automática

A organização tem dois projetos ativos, BellarisOS e ExpeditionPRO, e a lista de
faturas da API traz só o total. Regra (decisão do Claude, o Heitor pode mudar):

    parte do BellarisOS = total da fatura − servidor dos outros projetos

O servidor dos outros projetos são as horas de compute da organização menos as
do BellarisOS, no mesmo ciclo, pelo preço que a API informa. A mensalidade do
plano, o crédito de compute e o consumo comum ficam com o BellarisOS.

- **Fatura fechada:** total menos os outros projetos. Origem "fatura".
- **Mês sem fatura ainda:** mensalidade, mais compute do BellarisOS, menos o
  crédito do plano, mais o que passou da franquia. Origem "até agora", com o dia
  em que o ciclo fecha.
- **Dado que falta** (preço em formato desconhecido, consumo antigo que a API
  não guarda, resposta recusada): "—" e o motivo. Nunca a fatura inteira no
  lugar da parte do BellarisOS.
- Cache de 1 h, sem guardar erro.

A API é experimental. Todo o contato com ela fica num arquivo só.

## Contas

- **Real:** pela `COTACAO_DOLAR`, também nos meses passados, como na aba
  Copilot. O lançado em real entra no total em dólar pela mesma cotação.
- **Por rede:** total do mês ÷ redes pagantes no fim do mês (`pagantes_fim` do
  relatório comercial, sem `[e2e]` nem `[sim]`). Sem pagante, "—".
- Mês com serviço fixo faltando mostra o total marcado como incompleto.

## Dados e segurança

- Tabela `platform_custos`: mês, serviço, valor, moeda, quem lançou e quando. Um
  valor digitado por serviço e mês.
- Tabela `platform_custos_railway`: o ciclo, o consumo por medida, o valor
  calculado e a hora da leitura. Uma linha por ciclo.
- As duas com RLS ligada e sem política de acesso, mais as
  restritivas do suporte: só o servidor lê e grava.
- Só o ADMIN lança, edita e apaga, com registro em `platform_audit_log`. Valor negativo e mês
  futuro são recusados.
- No serviço Custos Cron: `RAILWAY_API_TOKEN` (chave do workspace), o id do
  projeto, `SISTEMA_URL` e `CRON_SECRET`. A chave não aparece em log nem em
  mensagem de erro. Um teste trava o nome dela fora de `apps/` e `packages/`.
- Duas variáveis no serviço Sistema: `SUPABASE_BILLING_TOKEN` (chave restrita à
  permissão `billing_read`) e `SUPABASE_ORG_SLUG`. A chave nunca vai ao navegador
  nem ao log. Sem ela, o Supabase fica "falta lançar" e aceita valor digitado.

## Abordagens

1. **Tudo automático, com a chave da Railway num serviço separado (escolhida).**
   Nada a digitar todo mês. Quem entrar na conta da Railway ou nesse serviço
   ainda alcança a chave.
2. **Tudo automático, com a chave no Sistema.** Um serviço a menos, mas uma falha
   no Sistema, que é aberto na internet, exporia a chave.
3. **Railway digitada.** Nenhuma chave perigosa, um lançamento por mês e nenhum
   valor no mês corrente.

## Testes

- Contas (Vitest): parte do BellarisOS, estimativa do ciclo, digitado sobre
  automático, moedas, total incompleto, por rede sem pagante, preço desconhecido.
- Railway: valor por medida, medida sem preço, leitura repetida, leitura antiga; o
  serviço contra uma API falsa; a rota sem o segredo é recusada.
- Leitura do Supabase contra um servidor falso: fatura, estimativa, recusa e queda.
- E2E: ADMIN lança, edita e apaga; GERENTE vê e não grava, nem pela action
  direta; a sessão não lê nem grava a tabela.

## Primeiro passo da implementação

Antes de escrever as contas, conferir as respostas reais contra as faturas:

- **Railway:** a soma de todos os projetos num ciclo fechado tem de bater com a
  fatura daquele ciclo (US$ 10,86 no que fechou em 27/11).
- **Supabase:** o total e a separação por projeto têm de bater com a fatura.

O que não bater passa a ser digitado, e a aba não muda.

## O que depende do Heitor

- Criar e colar as duas chaves: a da Railway no serviço Custos Cron e a do
  Supabase no Sistema.
- Autorizar a criação do serviço Custos Cron na Railway.
- Estar presente na migration, que vai à produção na hora do merge.
