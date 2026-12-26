# Custos da infra no Sistema

Data: 2026-12-26. Para o sistema da plataforma (`apps/sistema`, admin.bellarisos.com).
Situação: aguardando a aprovação do Heitor.

## Por que

O Heitor, 26/12: "la no admin do sistema, alem dos custos com o copilot, temos
como ter os custos da infra toda? com railway e supabase?". E, sobre a Railway:
"pode ser a railway digitada por mês, escreve o desenho".

## O que a aba responde

- Quanto o BellarisOS custou no mês, somando todos os fornecedores.
- Quanto foi cada um, e como isso andou nos últimos 12 meses.
- Quanto isso dá por rede pagante.

## Fora do escopo

- Margem, lucro ou comparação com o MRR.
- Alerta de gasto e limite.
- Ratear Railway e Supabase por rede (o do Copilot continua na aba Copilot).
- Ler a Railway pela API: a chave que lê o consumo também altera e apaga serviços.

## A tela

Aba "Custos" (`/custos`), depois de "Copilot". ADMIN vê e lança; GERENTE só vê.

    Custos                                        [ Este mês v ]  [ Lançar custo ]

    TOTAL NO MÊS           POR REDE PAGANTE
    US$ 00,00              US$ 00,00
    ≈ R$ 00,00             0 redes pagantes
    falta a Railway

    Serviço           Valor                  Origem
    Supabase          US$ 00,00 ≈ R$ 00,00   estimado, fecha dia 00
    OpenAI (Copilot)  US$ 00,00 ≈ R$ 00,00   até agora
    Railway           falta lançar           [ Lançar ]
    Domínio           R$ 00,00               digitado      [ Editar ]

    Últimos 12 meses
    Mês   Supabase   OpenAI   Railway   Outros   Total   Por rede

- O total é o cartão preenchido. Faltando algum dos três serviços fixos, ele
  soma os que existem e diz qual falta. Sem nenhum valor, "—", nunca zero.
- "Lançar custo" abre um modal: serviço (Railway, Supabase, OpenAI, ou outro
  nome), mês, valor e moeda (US$ ou R$). Editar e apagar são pela linha.
- No celular, as tabelas viram cartões, como nas outras abas.

## De onde vem cada valor

**O mês do custo é o mês em que a fatura fecha** (decisão do Claude). A Railway
fecha no dia 27: o ciclo de 27/11 a 27/12 é o custo de dezembro. A OpenAI já vem
por mês do calendário.

**O valor digitado vale sobre o automático** (decisão do Claude). É a saída
quando a leitura falhar, e a tela mostra a origem "digitado".

### Railway: digitada

A conta também tem o ExpeditionPRO. O Heitor lança só o consumo do projeto
BellarisOS, que a página de uso da Railway mostra separado.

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
  crédito do plano, mais o que passou da franquia. Origem "estimado", com o dia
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
  valor por serviço e mês. RLS ligada e sem política de acesso, mais as
  restritivas do suporte: só o servidor lê e grava.
- Gravam só o ADMIN, com registro em `platform_audit_log`. Valor negativo e mês
  futuro são recusados.
- Duas variáveis no serviço Sistema: `SUPABASE_BILLING_TOKEN` (chave restrita à
  permissão `billing_read`) e `SUPABASE_ORG_SLUG`. A chave nunca vai ao navegador
  nem ao log. Sem ela, o Supabase fica "falta lançar" e aceita valor digitado.

## Abordagens

1. **Supabase automática e Railway digitada (escolhida).** Pouco trabalho por mês
   e nenhuma chave que altere serviços.
2. **Tudo automático.** Exigiria guardar no Sistema a chave da Railway que
   também apaga serviços.
3. **Tudo digitado.** Mais simples e sem API experimental, mas são dois
   lançamentos por mês e o mês corrente fica sem estimativa.

## Testes

- Contas (Vitest): parte do BellarisOS, estimativa do ciclo, digitado sobre
  automático, moedas, total incompleto, por rede sem pagante, preço desconhecido.
- Leitura do Supabase contra um servidor falso: fatura, estimativa, recusa e queda.
- E2E: ADMIN lança, edita e apaga; GERENTE vê e não grava, nem pela action
  direta; a sessão não lê nem grava a tabela.

## Primeiro passo da implementação

Com a chave criada pelo Heitor no serviço Sistema, conferir as respostas reais
contra uma fatura dele antes de escrever a conta. Se a separação por projeto não
bater com a fatura, o Supabase passa a ser digitado, como a Railway, e a aba não
muda.
