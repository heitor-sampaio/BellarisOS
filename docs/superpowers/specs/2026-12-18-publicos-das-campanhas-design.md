# Os públicos das campanhas

Data: 2026-12-18. Para o app da rede (`apps/web`), Marketing → Campanhas, nos
dois portais. Área: `docs/regras/automacoes.md` (as campanhas) e o recurso
`campanhas` do plano.

## Por que

O Heitor (18/12): "quero desenvolver um sistema de criação de publicos, para as
campanhas de notificações. Ele é basicamente a possibilidade de agrupar pessoas
que devem receber uma campanha, baseada nos criterios que o usuario definir e
usar esse publico para os disparos." Exemplos dele: quem já fez o procedimento
X, quem está a X dias da última visita, quem faz aniversário no mês X.

Hoje o público mora dentro de cada campanha (`audience_rules`, lido por
`filtrosDaCampanha` e `clientes_do_publico`), com sete filtros fixos (sexo, já
fez o procedimento, sem visita há N dias, ao menos N visitas, tags, só quem tem
o app, clientes escolhidas). Cada campanha nova recomeça do zero, e o que os
filtros fixos não cobrem não se faz.

## O que o Heitor decidiu (18/12)

- **Regra viva:** "pode seguir com a regra viva, a ideia é poder reaproveitar
  mesmo". O público guarda os critérios; quem entra é calculado a cada disparo
  e a cada prévia.
- **Datas montáveis:** "o ideia seria poder por dia especifico e por mês, assim
  poderia criar aniversariantes do dia e aniversariantes do mes. Mas isso não
  pode ser fixo, precisamos é dar meios que essa logica possa ser construida."
- **E/OU por público:** "pode ser E/OU por público, como nas automações".
- **Tudo da cliente:** "a logica das datas se aplica pra tudo, não criamos nada
  engessado, damos os meios para eles construam suas proprias logicas e
  filtros, de acordo com a necessidade, então podemos considerar todos os dados
  do cliente, procedimentos, pacotes, planos, tratamentos, em fim, quanto mais
  opções tiver, mais facil de chegar ao objetivo."
- **O caminho:** "pode seguir pelo catálogo de campos no banco".

## Objetivos

- A rede cria públicos com nome, reaproveitáveis em quantas campanhas quiser.
- Um construtor genérico: qualquer dado da cliente e dos registros dela vira
  critério, com as comparações do tipo do dado. Nada de filtro pronto com nome
  de caso ("aniversariantes", "sumidas"): os casos se montam.
- A prévia e o disparo contam pela MESMA conta, sempre no banco.
- Campo novo no construtor = uma linha no catálogo (migration), sem tela nova.

## Fora do escopo

- O passo "Buscar clientes" das Automações e os filtros da lista de Clientes
  continuam como estão. O motor serve a eles depois, se o Heitor quiser.
- Grupos dentro do público (E e OU misturados): um público é "todas as regras"
  ou "qualquer uma". O caso misto são dois públicos.
- Lista congelada, exportar o público, contato que ainda não é cliente.
- Canal novo: a campanha continua aviso no celular (D-3, 29/10).

## O que seria fracasso mesmo funcionando

- A prévia dizer um número e o disparo mandar para outro.
- Uma pessoa nova não conseguir montar "aniversariantes do mês" sem ajuda
  (princípio 7: a regra se lê como frase; os campos vêm agrupados por assunto).
- Um campo ou valor de fora do catálogo chegar ao SQL.
- As campanhas que já existem mudarem de público na migração.

## Abordagens

- **A. Catálogo de campos e o filtro montado no banco (escolhida).** Cada campo
  oferecido tem uma linha no catálogo, com nome, tipo e de onde vem. O público
  é uma regra gravada em jsonb; uma função no banco a confere contra o catálogo
  e a traduz em consulta. É a única que cumpre "não criamos nada engessado".
- **B. Perfil da cliente com colunas calculadas.** Não responde "fez o
  procedimento X há N dias" nem "pacote de Y vencendo": cada necessidade nova
  vira coluna nova.
- **C. Filtrar no app.** Descartada: o PostgREST corta em 1.000, e o CLAUDE.md
  §14 manda o filtro para o banco.

## O desenho

### O público

Tabela `publicos` (nome provisório): `tenant_id`, `nome`, `juncao`
(`e` | `ou`), `regras` jsonb, `arquivado_em`, `criado_por`, datas. Só o
servidor lê e grava (sem política nenhuma, CLAUDE.md §4), com os gatilhos de
auditoria e do sinal do tempo real, e as restritivas do suporte.

Toda cliente do público é **cliente ativa da rede** (`is_active`), como hoje.
Sem regra nenhuma, o público é "todas as clientes ativas".

### Os dois tipos de regra

1. **Dado da cliente** (um valor por cliente): `{ campo, operador, valor }`.
2. **Tem registro que...**: `{ registro, quantos, condicoes: [regra...] }`.
   - `registro`: atendimentos, pacotes, pré-pagos, planos de tratamento,
     vendas de produto.
   - `quantos`: ao menos um, nenhum, pelo menos N, no máximo N.
   - As condições dentro do registro são todas E (uma lista curta: é o "em
     que" da frase), com os campos do registro.

```
Entra quem atende [todas] as regras:
  Data de nascimento   mês igual ao do disparo
  Tem [ao menos um] Atendimento em que:
      Procedimento   é um de     [Botox]
      Situação       é           [Concluído]
      Data           há mais de  [120] dias
```

### O catálogo

Uma tabela no banco (`private`, só migration escreve), uma linha por campo:
chave, assunto (Cliente, Visitas, Dinheiro, Fidelidade; ou o registro:
Atendimento, Pacote, Pré-pago, Plano, Venda de produto), rótulo, tipo
(`texto`, `numero`, `dinheiro`, `data`, `sim_nao`, `escolha`, `lista`), de onde
vem o valor (a expressão SQL fixa da linha) e, para `escolha`, de onde vêm as
opções (procedimentos, pacotes, profissionais, unidades, situações, tags).
A tela lê o catálogo pelo servidor; o rótulo e o tipo vêm dele.

Campos da primeira leva (quem constrói pode acrescentar o que a ficha e os
registros têm, no mesmo padrão):

- **Cliente:** a própria cliente ("é uma de [busca]", as "Clientes
  específicas" de hoje, sem teto), nome, sexo, data de nascimento, idade,
  cidade, bairro, estado, quem indicou, tags, cliente desde, cadastrada em,
  tem o app, último acesso ao app, tem e-mail, tem telefone.
- **Visitas:** última visita, primeira visita, número de visitas (concluídas),
  faltas, cancelamentos.
- **Dinheiro:** total pago, saldo de crédito interno.
- **Fidelidade:** pontos.
- **Atendimento:** procedimento, categoria do procedimento, profissional,
  unidade, situação, data, valor, nota da avaliação.
- **Pacote:** pacote, comprado em, vence em, sessões restantes, situação
  (ativo, vencido, esgotado, cancelado).
- **Pré-pago:** procedimento, comprado em, vence em, sessões restantes.
- **Plano de tratamento:** situação, criado em, aceito em, valor.
- **Venda de produto:** produto, data, valor.

**O valor vazio.** Toda comparação com o campo vazio dá falso; só "está
vazio" e "não tem nenhuma" (tags) o pegam. "Não é", "diferente" e "não é
nenhum de" também deixam de fora quem não tem o dado. (Decisão do Claude: é a
leitura de quem monta "sexo não é F", e a cliente sem o dado não aparece por
acaso num público.)

**"Cliente desde"** vale a data gravada e, sem ela, a do cadastro, como hoje
(`coalesce(cliente_desde, created_at)`). (Decisão do Claude: é a régua do
"Reativar clientes".)

**"Há N dias" conta dias do relógio da rede** (`fuso_do_recorte`), como o
resto das datas do sistema: "há mais de 60 dias" é antes do início do dia de
60 dias atrás. Hoje o filtro corta em 60×24h a partir do instante. (Decisão do
Claude: o dia da rede é o que a tela diz; a diferença só alcança quem teve a
última visita no próprio dia do corte.)

**"Última visita" nunca fica vazia.** O Heitor (18/12): "Como que alguem vai
ser cliente sem ter ido a uma clinica?". A ficha existe porque ela passou
pela clínica, então a última visita é o último atendimento concluído; sem
ele, a última visita de antes do sistema (`ultima_visita_antes`); sem ela, o
dia em que virou cliente ("Cliente desde"). É a régua de hoje do "sem visita
há N dias" e do "Reativar clientes", num campo só: "Última visita há mais de
60 dias" pega também quem não tem atendimento no sistema.

Os números calculados (última visita, total pago…) seguem as definições de
`docs/regras/indicadores.md` (a visita é o atendimento concluído, e a última
visita considera `ultima_visita_antes`, como o "Reativar clientes").

### As comparações por tipo

- **texto:** é, não é, contém, começa com, está vazio, está preenchido.
- **numero / dinheiro:** igual, diferente, maior que, menor que, entre, vazio.
- **sim_nao:** é sim, é não.
- **escolha:** é um de, não é nenhum de.
- **lista** (tags): tem todas, tem alguma, não tem nenhuma. As tags oferecidas
  são as do filtro (`useTagsDaRede(true, 'filtro')`, TG-14: as ativas e as
  arquivadas que alguém tem).
- **data:** as mesmas em todo campo de data, da cliente ou do registro:
  - dia e mês iguais ao do disparo; mês igual ao do disparo;
  - dia e mês daqui a N dias; mês daqui a N meses;
  - dia e mês iguais a [dd/mm]; mês igual a [mês]; dia do mês igual a [N];
  - há mais de N dias; há menos de N dias; daqui a N dias (o futuro: o
    vencimento); antes de [data]; depois de [data]; entre [data] e [data];
  - está vazio; está preenchido.

"O disparo" é o dia em que a campanha sai, no relógio da rede
(`fuso_do_recorte`); na prévia, hoje. A função recebe esse instante por
parâmetro (`p_agora`), para a prévia, o disparo e o cron usarem a mesma conta e
o teste poder fixar o dia.

### O motor

Uma função `security definer` em `public`, só `service_role`
(`revoke … from public, anon, authenticated`), que recebe a rede, o público
(junção e regras) e o instante do disparo e devolve as clientes, nas mesmas
colunas de `clientes_do_publico` (id, nome, telefone, auth_id), para
`lerPublico`/`contarPublico`/`publico_com_aparelho` lerem em páginas.

- Confere cada regra contra o catálogo: campo que não existe, operador que o
  tipo não aceita ou valor do tipo errado recusam o público inteiro com a
  mensagem (o impossível recusa, princípio 2). Nada entra no SQL sem passar por
  `format('%L')` ou ser a expressão fixa do catálogo.
- O "tem registro" vira `exists`/contagem sobre a tabela do registro, sempre
  presa à cliente (e o registro de unidade, à rede).
- A mesma conferência roda no servidor antes de gravar (a action devolve
  `{ error }` com o motivo) e na tela, enquanto a pessoa monta.

### As telas

- **Marketing → Públicos** (ao lado de Campanhas): a lista com nome, "Hoje, N
  clientes · M recebem" (M = com aparelho, a régua do disparo) e as campanhas
  que usam cada um.
- **O editor:** nome; "Entra quem atende [todas | qualquer uma] das regras";
  a lista de regras, cada uma uma linha que se lê como frase; "+ Regra" abre
  os campos agrupados por assunto, com "Tem registro…" como um dos assuntos. Ao
  lado, ao vivo, "Hoje, N clientes · M recebem".
- **A campanha:** a seção Público passa a ser uma escolha: "Todas as clientes
  ativas" ou um público salvo, com "Novo público". O "Revisar" e o detalhe
  dizem o nome do público e as regras dele por extenso. Os filtros soltos
  saem da campanha.

### Editar, arquivar, apagar

- Editar vale para as campanhas que usam o público a partir do próximo disparo;
  o editor diz quais campanhas usam.
- **O envio grava a cópia das regras com que saiu** (decisão do Claude,
  princípio 3: o que a tela mostra é o que valeu). O detalhe de uma campanha
  que já saiu mostra as regras do dia do envio; a que ainda vai sair, as de
  hoje do público.
- O público sem campanha se apaga. O que alguma campanha usa, ou que tem
  envio, só se arquiva: some da escolha de campanha nova, e a campanha que já o usa segue
  disparando com ele (decisão do Claude pela mesma lógica da R126: "Arquivar
  uma tag só impede de colocar ela em alguem.").

### Quem mexe

- Ver os públicos: quem tem o Marketing em Ver.
- Criar, editar, arquivar, apagar: a Admin da rede com o Marketing em
  Gerenciar, como as campanhas (`recusaDaConfigDaRede`, CLAUDE.md §11: a
  configuração da rede toda é só da Admin da rede).
- Tudo atrás do recurso `campanhas` do plano (`assertRecurso`).

### A migração das campanhas que existem

Cada campanha com `audience_rules` não vazio ganha um público com o nome dela
("Público de <nome>") e as mesmas regras traduzidas para o formato novo, e
passa a apontar para ele. A sem regra fica em "Todas as clientes ativas".
"Clientes específicas" vira a regra "Cliente é uma de". A prova é que, para
cada campanha, o público de antes e o de depois têm as mesmas clientes num
instante fixo do teste (às 12h no fuso da rede, longe da virada do dia, por
causa da troca de 24h corridas por dias da rede). `audience_rules` deixa de
ser lida.

## Testes (TDD, CLAUDE.md §15)

- Cada tipo de campo e cada comparação de data, um caso com cliente que entra e
  cliente que não entra, pela prévia E pelo disparo.
- O "tem registro" com ao menos um, nenhum e pelo menos N.
- Campo, operador ou valor fora do catálogo recusados; texto com aspas e
  ponto e vírgula vira valor, nunca SQL.
- Outra rede: o público de uma rede nunca traz cliente de outra.
- `publicos` sem política: a sessão não lê nem grava
  (`e2e_gravacoes_pela_sessao()` vazia).
- A migração: o mesmo público antes e depois, campanha por campanha.
- Permissão: membro sem o Marketing, com o Marketing em Ver, e quem não é a
  Admin da rede, pela action direta, com a Admin como controle.

## O que fica com quem constrói

O nome das tabelas e da função, o formato exato do jsonb, os índices que a
consulta pedir, como a tela reaproveita o construtor da condição "Se" das
Automações e a ordem das entregas.

## Decisões do Claude (para o Heitor conferir)

- "Clientes específicas" viram o campo "Cliente é uma de [busca]", sem teto.
- O campo vazio fica de fora de toda comparação, inclusive "não é" e
  "diferente"; só "está vazio" e "não tem nenhuma" o pegam.
- "Cliente desde" sem a data gravada vale a do cadastro.
- "Há N dias" conta dias do relógio da rede.
- O envio guarda as regras com que a campanha saiu.
- O público que alguma campanha usa ou usou só se arquiva.
