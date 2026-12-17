# Revisão do sistema, módulo por módulo

Aberta em 2026-11-13 pelo Heitor: "a gente vai ter que fazer uma revisão
completa desse sistema, tu inventou tanta coisa nessa merda que eu já perdi a
confiança que ainda é o sistema que eu desenhei" — "vamos ter que passar por
cada modulo do sistema, avaliar o que devia fazer e o que faz, e anotar se não
estiver anotado".

## Como funciona

Para cada módulo:

1. **O que devia fazer:** o Heitor diz, e se anota nas palavras dele.
2. **O que faz:** o Claude levanta pelo SISTEMA (telas, actions, banco), não
   pelas próprias anotações nem pelo DEVLOG.
3. **A diferença** vira item numerado do módulo (V1, A1…). O que não estava
   anotado em `docs/regras/` passa a estar.
4. O Heitor conduz e decide. O Claude não propõe regra, e nada se decide
   "pelos princípios".

Enquanto a revisão corre, nada é implementado: nenhuma frente, nenhum
workflow, nenhuma mudança de código. Cada módulo fechado vira um bloco do
**plano de adaptação** (mais abaixo), que só roda no fim, quando o Heitor
mandar.

**Estado:** ⬜ não começado · 🟡 em revisão · ✅ revisado

## Vocabulário (o primeiro item, 2026-11-13) ✅

O Heitor:
- "rede é o conjunto de unidades, unidade é uma unidade que pertence a rede"
- "Clinica é a mesma coisa que rede e não deve existir no sistema."
- "Filial sai de vez."

Anotado no CLAUDE.md, §1, em "Vocabulário".

| # | Diferença | Estado |
|---|---|---|
| V0 | Nome de cargo usado como cargo fixo ("a gerente", "a recepção"), nas regras e no CLAUDE.md — o Heitor, 13/11: "o que define quem gerencia é permissão, ponto" (anotado no CLAUDE.md §1) | decidido → "Bloco: Vocabulário" |
| V1 | "Clínica" aparece nas telas (inclusive no portal e no app da cliente: "Crédito na clínica", "Telefone da clínica"), na política de privacidade, nas regras (`docs/regras/`) e no CLAUDE.md | decidido → "Bloco: Vocabulário" |
| V2 | "Filial" aparece no CLAUDE.md ("Portal Web Filial"), nas regras e em nomes internos do código (`filial`, `trocarFilial…`). Nas telas, a palavra é "unidade" | decidido → "Bloco: Vocabulário" |

## Os módulos

A lista é a do próprio sistema: os 18 módulos da tela de Cargos e as
superfícies em volta. A ordem é do Heitor.

| Módulo | No sistema | Estado |
|---|---|---|
| Agenda | `agenda` | ✅ |
| Clientes (ficha, tags, LGPD) | `clients` | ✅ |
| Fidelidade | `loyalty` | ✅ |
| Prontuário | `medical_records` | ✅ |
| Documentos (termos e contratos) | `documents` | ✅ — 2026-11-16: o módulo virou "Modelos de documento" (criar, editar, desativar os modelos e dispensar); ver e colher a assinatura é de quem está com a cliente, sem permissão de documento (`docs/regras/documentos.md`) |
| CRM (inbox, oportunidades, funis) | `crm` | ✅ |
| Procedimentos | `procedures` | ✅ |
| Pacotes | `procedures` (pacotes) | ✅ |
| Plano de tratamento | `treatment_plans` | ✅ |
| Marketing (campanhas) | `marketing` | ✅ |
| Automações | `automations` | ✅ |
| Caixa (Vender, recebimentos, fechamento do dia) | `cashier` | ✅ (o PDV; recebimentos e fechamento do dia) |
| Financeiro (lançamentos, taxas, comissões) | `financial` | ✅ |
| Estoque | `stock` | ✅ (o que devia fazer; a correção vem depois) |
| Relatórios e indicadores | `reports` | ✅ |
| Equipe | `team` | ✅ |
| Fichas (formulários, pré-atendimento) | `forms` | ✅ — 2026-11-16: "Modelos de ficha", só as fichas (os modelos de documento saíram para `documents`) |
| Cargos e permissões | `roles` | ✅ |
| Configurações (rede e unidade) | `settings` | ✅ |
| Copilot | `copilot` | ✅ (acompanha as mudanças — o último bloco) |
| Portal da rede × portal da unidade | `/admin`, `/[slug]` | ✅ |
| Portal e app da cliente | `/[slug]/cliente`, `apps/native` | ✅ |
| WhatsApp e avisos (push) | `lib/whatsapp`, `lib/notifications` | ✅ (sem bloco: só o V1) |
| Busca | `busca_universal` | ✅ |
| Plataforma (sistema, suporte, assinaturas) | `apps/sistema`, `apps/suporte` | ✅ |
| Site | `apps/site` | ✅ |

## Estoque ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Deve ser possivel:
- Cadastrar categorias com texto livre
- Cadastrar marcas com texto livre
- Cadastrar fornecedor com texto livre
- Cadastrar produto, com nome, código de barras opcional com ou sem leitor de
  codigo de barras, categoria, formato da embalagem, conteúdo da embalagem,
  checkbox de onde o produto está disponivel(Insumo e Venda direta), marca e
  fornecedor com autocomplete, estoque minimo e possibilidade de já cadastrar
  um estoque inicial ao cadastrar o produto."

### O que faz (levantamento pelo sistema)

Levantado no código das telas e das actions (`app/*/estoque`,
`components/branch/stock-product-modal.tsx`, `product-category-modal.tsx`,
`fornecedores-modal.tsx`, `campo-fornecedor.tsx`, `actions/stock.ts`).

- **Categorias:** botão "Categorias", com nome livre (Ex.: "Cosméticos,
  Descartáveis…"). Cria e exclui; não renomeia. Nome repetido na rede é
  recusado. Só quem é da rede vê o botão e grava; quem tem unidade fixa é
  recusado (H7).
- **Marcas:** não existem. Nenhum campo, lista ou tabela.
- **Fornecedores:** botão "Fornecedores", com nome livre: novo, renomear,
  arquivar, trazer de volta. O botão é só de quem é da rede, mas o
  "+ Novo fornecedor" dentro do produto e da Entrada cria um fornecedor para
  qualquer pessoa com Estoque em Gerenciar, inclusive de unidade fixa.
- **Novo produto**, campos na ordem da tela:
  - **Nome** *, obrigatório. Nome igual a um existente avisa, com
    "Cadastrar mesmo assim".
  - **SKU**, gerado sozinho (prefixo pela categoria e pelo uso + número). Não
    se edita.
  - **Código de barras**, opcional. Digita ou lê com leitor que funciona como
    teclado (o Enter do leitor fecha o campo). Câmera não há.
  - **Categoria**, opcional, numa lista suspensa das categorias.
  - **Embalagem** *, obrigatória, numa lista fixa: un, U, UI, ml, L, g, kg,
    cx, par, rolo, ampola, frasco, seringa.
  - **Conteúdo da embalagem**, opcional: quantidade + medida (a mesma lista).
  - **Uso do produto** *, três opções: Insumo / Revenda / Os dois. Revenda e
    Os dois pedem **Preço de venda** * e mostram a **comissão de venda do
    produto**.
  - **Fornecedor de costume**, numa lista suspensa da rede, com
    "+ Novo fornecedor".
  - **Estoque mínimo**.
  - **Adicionar estoque inicial**, chave opcional. Ligada, pede: a unidade
    que recebe (só no portal da rede), quantidade *, custo por embalagem,
    número do lote, validade, **Fornecedor desta entrada** (um segundo
    fornecedor), nota fiscal, observações. Diz que não gera despesa.
- **Quem cadastra produto:** existe a regra "catálogo de produtos" da rede
  (só a rede, ou as unidades também; o padrão é a unidade cadastrar).
- **Leitor na lista do estoque:** um botão lê o código, acha o produto e abre
  a Entrada. Se não achar, deixa ligar o código a um produto existente.

### Diferenças

| # | Diferença | Estado |
|---|---|---|
| E1 | **Marca não existe**: nem o cadastro de marcas com texto livre, nem o campo marca no produto | **Decidido:** cadastro de marcas com texto livre (lista do Heitor); a marca se escolhe na ENTRADA, não no produto (E10) |
| E2 | **Onde está disponível**: o Heitor diz checkbox (Insumo e Venda direta); o sistema tem três opções "Insumo / Revenda / Os dois", e chama de "Revenda" | **Decidido:** "checkbox" — Insumo e Venda direta |
| E3 | **Fornecedor sem autocomplete**: é lista suspensa com "+ Novo fornecedor" | **Decidido** no E6 |

### O sistema faz e não está na lista do Heitor (ele decide se fica)

| # | O quê | Estado |
|---|---|---|
| E4 | Categoria: só quem é da rede cria e exclui. Não há renomear | **Decidido:** "Precisa poder renomear, só quem tem permissão de gerenciar/rede pode criar/deletar/editar categoria." ("gerenciar/rede": ver a pergunta P1) |
| E5 | Fornecedor: "+ Novo" no produto/Entrada por quem tem unidade fixa; renomear e arquivar só a rede | **Decidido:** "Botão de novo fornecedor só aparece para quem tem permissão gerenciar. Hoje o que é chamado de fornecedor vira marca. Adiciona cadastro de fornecedor, igual ao de marca." |
| E6 | Categoria é lista suspensa (a lista do Heitor pede autocomplete só para marca e fornecedor) | **Decidido:** "Categoria, marca e fornecedor com lista e campo de busca com autocomplete." (resolve também o E3) |
| E7 | Formato da embalagem é lista FIXA de 13 medidas, não texto livre | **Decidido:** mantém |
| E8 | SKU gerado sozinho | **Decidido:** mantém |
| E9 | Preço de venda e comissão de venda no cadastro do produto | **Decidido:** mantém |
| E10 | Dois fornecedores no cadastro com estoque inicial: o "de costume" e o "desta entrada" | **Decidido:** "Não existe fornecedor de costume. Na entrada no estoque, escolhe fornecedor e marca." (ver a pergunta P2) |
| E11 | Estoque inicial com lote, validade, nota fiscal, custo e observações | **Decidido:** "ok, mantem como está, mas com possibilidade de dividir a entrada entre as unidades." |
| E12 | Nome repetido avisa e pede confirmação | **Decidido:** ok, mantém |
| E13 | A regra "quem cadastra produto" (só a rede × as unidades também) | **Decidido:** "Quem cadastra é só quem tem permissão de gerenciar. Se for pessoa de uma unidade especifica, unidade vem pré-preenchida e não pode ser mudada. Se a pessoa tiver mais de uma unidade, a lista mostra apenas as unidades dela." (ver a pergunta P3) |

### Perguntas respondidas (13/11)

- **P1 (E4):** "quer dizer que só pode alterar quem tem permissão de
  gerenciar". **P1 (E5):** "ta bem claro, é só quem tem permissão de
  gerenciar, mesma regra para categoria, marca e fornecedor". Ou seja: ser
  da rede NÃO conta. Hoje conta (H7): quem tem unidade fixa, mesmo com
  Gerenciar, é recusado em categoria e em renomear/arquivar fornecedor.
- **P2 (E10):** "marca e fornecedor só na entrada". O cadastro do PRODUTO
  não tem marca nem fornecedor. Isto corrige a lista do começo, que os punha
  no produto.
- **P3 (E13):** "No cadastro da equipe, permitir linkar a pessoa em mais de
  uma unidade, \"atende\" é um checkbox que permite que ela faça
  atendimentos". Vai para a revisão da **Equipe**: hoje a pessoa é da rede ou
  de UMA unidade, e o "Atende" é uma lista de unidades (decisão 2 da 8ª
  simulação: "o atende vira um checklist com todas as unidades").
- **E2:** "checkbox".

### O resto do Estoque (o Heitor, 13/11)

"Até aqui falamos sobre a criaçao de produtos no estoque, a tela geral do
estoque esta boa. A entrada adapta para o novo formato de informar marca e
fornecedor. Garanta que existam os 3 filtros: categorias, marca,
fornecedores. Mantem saída no atendimento, transferencia entre unidades,
perda, ajuste, lotes, validade e aviso de mínimo."

| # | Diferença | Estado |
|---|---|---|
| E14 | A Entrada pede o fornecedor da lista de hoje (a que vira marca, E5), com "+ Novo"; não pede marca | **Decidido:** a Entrada passa a pedir marca e fornecedor |
| E15 | Filtros da tela hoje: busca, categoria, unidade, situação. Não há filtro de marca nem de fornecedor | **Decidido:** os 3 filtros, categorias, marca e fornecedores (ver P4) |

- **P4 (E15), respondida:** "o filtro de marca ou fornecedor mostra os
  produtos que tem alguma entrada dessa marca/fornecedor".

## Procedimentos ✅

### O que devia fazer (o Heitor, 2026-11-13)

"A tela de procedimentos esta boa. Para as categorias, vale a mesma regra do
estoque, só quem tem permissão de gerenciar procedimentos. No cadastro do
procedimento, troque \"Visivel no app do cliente\" por \"Permitir auto
agendamento\". Em \"Ficha\" mude para \"Ficha de atendimento\" mantem o padrão
lista. Agora vamos mudar a parte de termo de consentimento e contrato.
Transforme em uma seção \"Documentos\" onde é possível linkar todos os
documentos que precisam de assinatura do cliente. Deve ser possível adicionar
quantos documentos quiser. Depois vamos modificar os documentos para se
comportarem dessa forma, eles não terão mais categorias, todos serão apenas
documentos que poderão ser linkados a um procedimento. Parte de descrição,
disponivel nas unidades, salas, insumos e o resto pode manter."

### O que faz (levantamento pelo sistema)

Levantado em `components/admin/procedure-form.tsx`,
`actions/procedures.ts`, `actions/categorias-de-procedimento.ts` e
`docs/regras/documentos.md`.

- **Categorias de procedimento:** criar, renomear (junta, se o nome já
  existe) e arquivar. Quem pode: Procedimentos em Gerenciar **e** ser da
  rede (`ctx.branchId === null`).
- **Criar e editar procedimento** também exige ser da rede (`assertRede`:
  "Procedimentos são do catálogo da rede").
- **Cadastro:** nome, categoria *, duração *, a caixa "Visível no app do
  cliente" ("A cliente vê o procedimento no app e agenda sozinha"), "Ficha"
  (lista suspensa, uma só), "Termo de consentimento" (UM) e "Contrato" (UM),
  pontos de fidelidade (só no modo por procedimento), descrição, e o resto
  (unidades, salas, insumos, quem realiza, comissão).
- **Termo e contrato:** cada um é uma lista suspensa com um modelo. Embaixo,
  a dica diz quando o documento nasce (ao agendar / no início do atendimento)
  e se ele bloqueia o início sem assinatura ou só avisa.
- **Os documentos têm hoje três categorias** (`kind`): TERMO, CONTRATO e
  CONTRATO_PLANO. Cada uma tem as suas variáveis (o termo não usa
  `agendamento.*`, porque também serve ao plano; só o contrato de plano usa
  `plano.*` e `pagamento.*`). O CONTRATO_PLANO não se liga a procedimento:
  é UM ativo por rede e vale no checkout do plano.

### Diferenças

| # | Diferença | Estado |
|---|---|---|
| PR1 | Categorias: hoje Gerenciar **e** ser da rede | **Decidido:** só quem tem Procedimentos em Gerenciar (a regra do Estoque) |
| PR2 | A caixa se chama "Visível no app do cliente" | **Decidido:** "Permitir auto agendamento" |
| PR3 | O campo se chama "Ficha" | **Decidido:** "Ficha de atendimento", mantém a lista |
| PR4 | UM termo e UM contrato por procedimento, em dois campos | ~~seção "Documentos" com quantos quiser~~ **Revisto no PC7 (Pacotes):** campo "Termo de consentimento", campo "Contrato" (só no avulso) e "outros documentos", quantos quiser |
| PR5 | Os documentos têm categorias (termo, contrato, contrato de plano) | ~~sem categorias~~ **Revisto no PC7 (Pacotes):** termo e contrato voltam a ser papéis específicos; o resto para a revisão de Documentos |

### Perguntas

- **PR6, respondida:** "sim, só quem tem permissão de gerenciar". Criar e
  editar procedimento: quem tem Procedimentos em Gerenciar, e só isso.
- **Para a revisão de Documentos** (não agora; anotado para não se perder):
  sem categorias, (a) o que acontece com o contrato de plano, que hoje não é
  de procedimento e vale no checkout do plano? (b) As variáveis, hoje
  separadas por categoria, ficam todas valendo em todo documento? (c) "Quando
  nasce" e "bloqueia ou avisa" continuam de cada documento?

## Pacotes ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Pacote é um tipo de produto que é um conjunto de procedimentos pre
estabelecidos. Por exemplo, 4 sessoes de botox + 4 massagens, valor x. Então
para montar um pacote, escolhe um nome, procedimentos, sessões de cada
procedimento e valor. O valor base do pacote já puxa a soma dos valores dos
procedimentos adicionados, mas com opção de alterar o valor. Precisamos achar
uma solução de documentos para esse caso."

### O que faz (levantamento pelo sistema)

Levantado em `components/admin/pacotes-catalogo.tsx`, `app/_shared/pacotes.tsx`,
`docs/regras/vendas-financeiro.md` §9.3.1 e `docs/regras/documentos.md`.

- **Onde:** Vendas → Pacotes, nos dois portais. Ver pede Procedimentos em
  Ver; criar e editar, Procedimentos em Gerenciar **e** ser da rede.
- **Cadastro:** Nome; Procedimentos (cada linha: procedimento + sessões;
  "+ Adicionar procedimento"); **Preço do pacote**, que nasce VAZIO, com a
  frase "N sessões no pacote · avulsas sairiam por R$ X" embaixo; Validade em
  dias (vazio = sem validade); "À venda"; comissão de venda e de execução.
- **Na venda,** o preço se reparte entre as sessões pelo preço de tabela de
  cada procedimento (é a base da comissão de cada sessão).
- **Documentos hoje:** vender o pacote não emite documento nenhum. Cada
  SESSÃO agendada emite os documentos do procedimento dela, como um
  atendimento avulso (o termo e o contrato do procedimento), a cada sessão.
  Um pacote de 4 botox pede o termo do botox 4 vezes, e o contrato avulso 4
  vezes. Para comparar: o plano fechado pede um termo por procedimento
  distinto e UM contrato de plano, no checkout.

### Diferenças

| # | Diferença | Estado |
|---|---|---|
| PC1 | O preço nasce vazio; a soma aparece só como frase ("avulsas sairiam por") | **Decidido:** o valor base já vem com a soma dos procedimentos adicionados, e pode ser alterado |
| PC2 | Documentos: nada na venda; os do procedimento a cada sessão | **Decidido (ver PC7):** "como o cliente comprou um pacote, nao faz sentido ele precisar assinar todas as vezes, ele assina pelo pacote. o ideal era funcionar como no plano de tratamento, mas removemos os documentos especificos antes né, talvez tenha que voltar naquele formato de linkar termo e contrato, especificamente, para facilitar essa parte." Assina UMA vez, pelo pacote. Em aberto: o formato (ver PC7) |

### O sistema faz e não está na lista do Heitor (ele decide se fica)

| # | O quê | Estado |
|---|---|---|
| PC3 | Validade em dias (vazio = sem validade) | **Decidido:** ok, mantém |
| PC4 | "À venda" (tirar o pacote da venda sem apagar) | **Decidido:** ok, mantém |
| PC5 | Comissão de venda e de execução no cadastro do pacote | **Decidido:** ok, mantém |
| PC6 | Criar e editar exige ser da rede (além de Procedimentos em Gerenciar) | **Decidido:** "apenas gerenciar" |

- **"Tipo de produto"** (o Heitor): "Pacote tipo um produto que se vende,
  não aparece no estoque pq é um conjunto de procedimentos, não de itens."
  Fica em Vendas → Pacotes, como hoje.
- **PC7, decidido (o Heitor, 13/11)** — vale para Procedimentos, Pacotes e o
  plano de tratamento:

  "O seguinte, vai ser assim, o procedimento, a gente vai poder listar um termo
  de consentimento do procedimento e vai poder adicionar um contrato para quando
  esse procedimento for realizado avulso. Então, esses dois documentos que vão
  no cadastro do procedimento, que são obrigatórios, que estão ali já
  especificados, que é o termo de consentimento, e o contrato, sendo que o
  contrato só vale para quando ele for um procedimento avulso, tá? Por quê?
  Porque num plano de tratamento ou num pacote, esse contrato vai precisar
  englobar os outros procedimentos também. E também nos procedimentos aí
  permite adicionar outros documentos que a rede queira que seja assinado, e aí
  qualquer documento que tenha sido criado ou anexado no sistema, tá? E aí para
  o pacote, e aí vale a mesma coisa para o plano de tratamento, ele vai puxar
  automaticamente um termo de consentimento de cada procedimento diferente, e o
  contrato daí vai ser o contrato do pacote ou o contrato do plano de
  tratamento."

  Em resumo:
  - **No procedimento:** um campo "Termo de consentimento", um campo
    "Contrato" (só vale no atendimento AVULSO) e "outros documentos" que a
    rede queira, quantos quiser, de qualquer documento criado ou anexado no
    sistema.
  - **No pacote e no plano:** puxa sozinho UM termo de cada procedimento
    diferente; o contrato é o do pacote (ou o do plano), não o dos
    procedimentos.
  - Isto substitui o PR4 e o PR5 de Procedimentos.
- **PC8, respondido (o Heitor, 13/11):** "Eu me expressei errado ali, tá?
  Não é obrigatório que aparece na tela do cadastro. Tá? Pode incluir ou pode
  não incluir. Tá? Não é obrigatório. O contrato do pacote e do plano, sim,
  cada um vai ter o seu específico daí, porque é um contrato, né? Então ele
  precisa conter todos os procedimentos, as sessões e tudo mais. Então a
  gente precisa construir um contrato específico por pacote e por plano. Tá?
  E os outros documentos do procedimento, aí faz o seguinte: quando tiver
  outros documentos, ele puxa essa lista dos documentos e mostra ali na tela
  e ver se quer manter ou quer excluir aqueles outros documentos."
  - (a) Termo e contrato no procedimento são **opcionais**.
  - (b) **Um contrato específico por pacote e por plano**, com todos os
    procedimentos, as sessões "e tudo mais".
  - (c) Os **outros documentos** dos procedimentos: a tela do pacote (e a do
    plano) puxa a lista e deixa manter ou excluir cada um.
- **PC9 (a), respondido (o Heitor, 13/11):** "vamos manter esse contrato do
  plano, tá? Ele é bom, ele já funciona bem. E vamos estender isso pro pacote
  também. Estender não, vamos criar um equivalente disso pro pacote. Tá?
  Então vai ter o contrato do plano, o contrato do pacote e os contratos
  avulsos dos procedimentos, tá? Porque esse contrato do plano ali já
  funcionava bem, a gente só cria uma versão adaptada dele pro pacote, né?
  Para caso tenha alguma diferença de contrato entre um plano e um pacote,
  que queira fazer alguma diferenciação, a gente consegue permitir isso."
  - O **contrato de plano** fica como está: um modelo da rede, preenchido
    com os procedimentos, as sessões e o pagamento de cada plano.
  - Nasce o **contrato de pacote**, o equivalente: um modelo da rede, à
    parte do de plano, preenchido com os procedimentos, as sessões e o
    pagamento de cada pacote vendido.
  - Três contratos: o de plano, o de pacote e o avulso de cada procedimento.
- **PC9 (b), respondido (o Heitor, 13/11):** "Isso aí aparece na hora de
  criar um plano e um pacote, tá? Naquele mesmo pop-up da criação ali, ele
  aparece ali logo abaixo da seleção do termo e do contrato, tá? Isso vale
  para os dois, tanto para o plano quanto para o pacote."

- **PC10, esclarecimento (o Heitor, 13/11):** "quando for montar um plano ou
  um pacote, quando puxar os documentos, ele vai puxar os termos dos
  procedimentos e vai puxar também os outros documentos que tiver. Ele só não
  puxa o contrato. Tá? E aí esses documentos que ele vai puxar todos, deve dar
  para poder excluir o qual quiser, né? Então digamos que ele vai fazer aí 2
  sessões de botox e 2 de massagem. Vai puxar o termo do botox e o termo da
  massagem e os outros documentos que tiverem cadastrados nesses 2
  procedimentos, com a possibilidade de excluir eles, tá? Do pacote, excluir
  esses outros documentos do pacote ou do plano, porque depois a gente vai
  enviar isso tudo para o cliente por um link só, onde o cliente com uma
  assinatura já dá o assinado ali em todos os documentos de uma vez só."
  - Puxa os TERMOS e os OUTROS documentos dos procedimentos; o contrato do
    procedimento não (vale o de pacote / de plano).
  - Qualquer documento puxado pode ser excluído (leitura do Claude: o termo
    também; a corrigir se não for).
  - **Um link só** para a cliente, e **uma assinatura** assina todos de uma
    vez. Hoje é um link por documento (`gerarLinkDeAssinatura`: uso único, 7
    dias, um ativo por documento) e cada documento se assina à parte.

## Tags (regra do sistema inteiro) ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Tag é uma coisa que serve para criar filtros personalizados. Isso em
qualquer lugar do sistema, tá? O sistema não coloca tag nenhuma
automaticamente em ninguém por nenhum motivo, tá? As tags são uma maneira
para a clínica criar filtros personalizados. Então ela cria uma tag com o que
ela quiser e depois, onde tiver for passível de filtro, um dos filtros que
ela pode usar são as tags. Tá? Com isso, a clínica tem flexibilidade para
filtrar o que ela quiser do jeito que ela quiser, além dos filtros que a
gente já apresenta ali fixos em cada página."

Substitui as leituras do Claude sobre a H16 (o bloco "Não existe tag de
unidade" em `docs/regras/crm-inbox.md`). Anotado no CLAUDE.md §1, "Tags".

### O que faz (levantamento pelo sistema)

Onde o sistema põe tag sozinho hoje:
- **T1.** A cada agendamento, o gatilho `trg_appointment_unit_tag` põe
  "Unidade: X" na cliente (migration `20260721140001`). E há leituras que
  tomam essa tag como "a unidade da cliente": público das campanhas e
  "Buscar clientes" das automações por unidade, novas clientes por unidade,
  "Reativar", a lista de Clientes do portal da unidade, o Agendar escolhendo
  a unidade pela tag (A25 da F73, `unidadeDaTag`).
- **T2.** A conversa nova que vem de anúncio nasce com a ORIGEM como tag
  (`deriveLeadSource` → `conversations.tags`, que o gatilho leva para a
  pessoa).
- **T3.** Na Importação, a coluna "Origem" de cada linha vira tag da pessoa
  ("Origem (vira tag da pessoa)").
- **T4.** As automações têm a ação "Tag do cliente" (adicionar/remover): é a
  rede que monta a automação, mas quem grava a tag é o sistema, sozinho,
  quando ela dispara.
- **T5.** Onde a tag é filtro hoje: na pessoa (`contacts.tags`) — ficha,
  inbox, oportunidades, campanhas, automações. Produto, procedimento,
  agendamento etc. não têm tag.

### Diferenças

| # | Diferença | Estado |
|---|---|---|
| T1 | O gatilho da "Unidade: X" e as leituras da tag como unidade | **Decidido:** sai. O sistema não põe tag |
| T2 | A origem do anúncio vira tag | **Decidido:** sai |
| T3 | A origem da Importação vira tag | **Decidido:** sai |
| T4 | A ação "Tag do cliente" das automações | **Decidido:** "Adicionar tag", com qualquer tag registrada |
| T5 | A rede nova nascia com 8 tags que ninguém dela criou (VIP, Indicação, Retorno, Alergias, Gestante, Idoso, Plano, Desconto — `private.tags_padrao()`) | **Decidido (16/11):** "Sim" — a rede nova nasce sem tag nenhuma; nas redes que existem, saem as dessas oito que ninguém usa ✅ 16/11 (migration `20261121500001`: 104 tags em 13 redes; nenhuma estava em uso) |

### Respostas (o Heitor, 13/11)

"sobre a ação tag do cliente, essa ação ela deve se chamar só adicionar tag,
tá? E aí ela permite que se adicione qualquer tag que tenha sido registrada
no sistema, tá? Básico. Sobre a origem sem virar tag, como eu já falei, o
sistema não atribui tag automaticamente a nada nem ninguém em momento algum.
Essa é a regra e ponto. Não existe porque tem outras perguntas nesse
sentido, certo?"

- **T4:** a ação das automações se chama **"Adicionar tag"** e oferece
  qualquer tag registrada no sistema. (Leitura do Claude: a ação só
  adiciona; o modo "remover" sai.)
- **T2/T3:** a regra basta — nenhuma origem vira tag. Não perguntar de novo
  nada que a regra já responde.
- Ficam para a revisão de **Clientes**, sem pergunta nova agora: onde mais a
  tag pode ser marcada além da pessoa, e as "Unidade: X" já gravadas não importam (o banco
  será zerado antes do lançamento).

### Bloco no plano: Tags

Está no PLANO DE ADAPTAÇÃO, "Bloco: Tags".

## Agenda ✅

### O que devia fazer (o Heitor, 2026-11-13)

"a pagina da agenda ta boa e as funcoes me parecem boas"

### O que fica pelas regras que já existem (sem pergunta)

- **D20** (aberta desde a F65): quem tem a Agenda em Gerenciar com "só os
  meus" remarca o PRÓPRIO atendimento. A regra das permissões responde:
  Gerenciar nos próprios registros. A F75 já mostra o "Remarcar".
- **Sessão de pacote e de plano** não emite documento (PC2/PC7: assina-se na
  venda).
- **A pessoa em mais de uma unidade** (P3, Equipe) vê e agenda nas unidades
  dela; o "Atende" é por unidade (`atende_em`), como já é.
- **Remarcar e a confirmação:** H3 decidida (a cliente pelo app nasce
  Confirmada; a equipe e o Copilot voltam a Agendado).

### Respostas (o Heitor, 13/11)

- **AG-P1, documentos:** "vai sempre tudo no mesmo link, tá? Todos os
  documentos em um link único, a pessoa visualiza e assina uma vez só, a
  assinatura dela vale para todos os documentos do link." Vale para o
  atendimento avulso e para todo envio de documentos (é a regra do PC10,
  agora geral). Hoje: um link e uma assinatura por documento.
- **AG-P2, agendar pelo inbox:** "coloca uma caixa de seleção para a unidade,
  simples." Sai a escolha pela tag "Unidade: X" (T1).

### Bloco no plano: Agenda

Está no PLANO DE ADAPTAÇÃO, "Bloco: Agenda".

## Clientes ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Em clientes, pagina esta boa, mas o cliente não pertence a unidade,
pertence a rede, então nao faz sentido aparecer a unidade na coluna
esquerda."

### O que faz (levantamento pelo sistema)

- **A coluna esquerda** (`clients-sidebar.tsx`), no portal da rede, mostra em
  cada cliente a unidade em que ela foi cadastrada (`clients.branch_id`).
- **O filtro "Unidade"** da lista (portal da rede) recorta pela tag
  "Unidade: X" (quem frequenta a unidade), e o contador de ativas acompanha.
- **No portal da unidade,** a lista é só de quem tem a tag "Unidade: X" dela
  (`getCachedBranchClients`); a busca acha também as clientes da rede fora
  dessa lista (A17 da 8ª).
- A tag "Unidade: X" sai (T1, Tags).

### Diferenças

- **CL1.** Sai a unidade da coluna esquerda.

### Respostas (o Heitor, 13/11)

- **CL-P1:** "Não deve ter um filtro de unidade nem na lista nem no portal da
  unidade. Como o cliente pertence à clínica, a unidade, o portal da unidade
  vê todos os clientes."

### Bloco no plano: Clientes

Está no PLANO DE ADAPTAÇÃO, "Bloco: Clientes".

## Vendas: o PDV e as comandas ✅

### O que devia fazer (o Heitor, 2026-11-13)

Começou pelo "Vender" da ficha: "Esse \"Vender\" dentro de cliente me
incomoda, alias, me incomoda a maneira como uma venda acontece no geral.
Precisamos melhorar isso." Depois:

"vamos fazer um PDV. E aí tudo que foi relacionado a alguma coisa que tenha
cobrança vira uma comanda. E aí o pagamento acontece por dentro desse PDV,
seja do que for. É todo que for pacote, procedimento avulso, qualquer coisa
que for ser cobrança, aí por exemplo, um agendamento gera uma comanda num PDV
quando ele tiver algum procedimento já especificado, né? E aí a gente tem o
controle desses pagamentos e um lugar para realmente vender. Fazer a venda,
né? Controlar essa venda. E pelo PDV daí também dá para vender o que tiver de
produto marcado como coisa que pode ser vendida."

Em resumo:
- **Um PDV**: o lugar de vender e de controlar as vendas e os pagamentos.
- **Tudo que tem cobrança vira COMANDA**: pacote, procedimento avulso, plano,
  produto, qualquer coisa.
- **O pagamento acontece só pelo PDV**, seja do que for.
- **O agendamento com procedimento especificado gera uma comanda** no PDV.
- **O PDV vende produto** marcado como vendável (a "Venda direta" do E2).

### O que faz hoje (levantamento pelo sistema)

A venda tem cinco portas, cada uma com o seu fluxo:
- **Agendar (avulso):** o preço entra no agendamento; a cobrança é a da
  conclusão do atendimento.
- **"Vender" da ficha e do painel do inbox** (`components/shared/vender.tsx`):
  abas Procedimento (pré-pago), Pacote, Produto e Crédito na clínica;
  pergunta a unidade; depois oferece "Agendar a 1ª sessão".
- **Fim do atendimento:** a cobrança da conclusão, que pode abrir o "Vender"
  dentro dela (`checkout-wizard.tsx`).
- **Plano de tratamento:** nasce no planejamento e se vende no "Fechar
  checkout" (`checkout-de-plano.tsx`), que também agenda as sessões.
- **Produto:** a aba do "Vender", com estoque e devolução próprios.
Não existe tela de comandas nem lista do que está aberto para cobrar; o que
mais se aproxima é o "A receber" do Financeiro e o Fechamento do dia.

### Perguntas

- **PDV-P1, respondida (o Heitor, 13/11):** "Uma comanda para cada coisa que
  vai ser vendido, né? Se foi um agendamento isolado para um atendimento, um
  procedimento qualquer, é uma comanda para isso. Se foi, se está sendo
  vendido um pacote ou está sendo vendido um plano, é uma comanda para um
  pacote ou para um plano. Tudo que for uma venda gera uma comanda."
  Uma VENDA = uma comanda: o agendamento avulso, o pacote, o plano, cada um
  na sua.
- **PDV-P2, respondida (o Heitor, 13/11):** "A comanda ela aparece no PDV
  quando o agendamento é confirmado. Aí ela aparece lá no PDV. Se o
  agendamento for cancelado, aí sem ter sido realizado, aí automaticamente
  exclui essa comanda aí."
- **PDV-P3, respondida (o Heitor, 13/11):** "O vender da ficha sai e o do
  inbox ele pode sair, ele pode levar pro PDV, tá? Porque só vende pelo PDV."
  O "Vender" da ficha sai; o do inbox vira o caminho para o PDV.
- **PDV-P4, respondida (o Heitor, 13/11) — e ela REVÊ a P2:** "quando a
  cliente chega na unidade, qualquer pessoa que seja de recepção ou o
  profissional que vai atender, clica no horário dela na agenda e inicia o
  atendimento. Quando inicia o atendimento, gera a comanda. Aí fica a
  critério da clínica se precisa pagar primeiro ou se paga depois, que daí é
  só a ordem que eles vão fazer qualquer coisa. E aí também já cria o
  atendimento para profissional que vai realmente atender. A cliente que não
  veio e ninguém cancelou, a comanda sai como no cancelamento. A remarcação
  não faz diferença, porque daí ninguém efetivamente iniciou o atendimento,
  só gera comanda quando inicia o atendimento. E no plano de tratamento e no
  pacote, a comanda do plano aparece quando o cliente... Não, vai ter que ser
  diferente. No plano de tratamento pode ser quando o cliente... Quando
  inicia o primeiro atendimento do plano. E o pacote, ele vai ser vendido
  como se fosse um produto. Então já faz ali na hora, porque normalmente isso
  aí vai ser vendido até online."

  Em resumo:
  - **A comanda do atendimento nasce quando o atendimento é INICIADO** (não
    na confirmação, como a P2 dizia): quem tem a permissão clica no horário
    na agenda e inicia; nasce a comanda e o atendimento de quem vai atender.
  - **Pagar antes ou depois** é só a ordem em que a unidade faz as coisas:
    nada a configurar.
  - **Falta e cancelamento:** nunca chegaram a iniciar, então não há comanda.
    A remarcação não muda nada.
  - **Plano de tratamento:** a comanda nasce ao iniciar o PRIMEIRO
    atendimento do plano.
  - **Pacote:** vendido como um produto, na hora, pelo PDV (e um dia online).

### Bloco no plano: Vendas e PDV

Está no PLANO DE ADAPTAÇÃO, "Bloco: Vendas e PDV".

## Caixa: recebimentos e fechamento do dia ✅

### Como se decidiu (o Heitor, 2026-11-13)

O Heitor: "o problema é que eu não entendo nada disso daí, dessa parte aí de
fechamento, de financeiro, de contabilidade, então tu tem que me ajudar com
isso aí. Como é que o pessoal usa normalmente, qual que é a regra geral, qual
que é o modo mais fácil e intuitivo disso acontecer." O Claude explicou o uso
comum (o caixa do balcão × o financeiro da gestão; "o que a cliente paga na
sua frente passa pelo caixa, o resto é do financeiro") e propôs o desenho
abaixo. O Heitor: "Blz pode ser assim".

### O que faz hoje (levantamento)

- **Recebimentos** (permissão `cashier`): recebe o atendimento na conclusão,
  o plano no check-in, dá baixa nas parcelas e no "a receber", vê os
  "Concluídos a receber" (agenda, Fechamento, ficha); é dele o "Vender".
- **Fechamento do dia** (por unidade, sem caixa de abrir): por forma de
  pagamento, entradas, saídas e saldo; o dinheiro esperado × contado, com
  fundo de troco opcional; "Por quem recebeu"; os estornos do dia; seis
  avisos (a receber, lançamento depois do fechamento, espécie negativa, taxas
  da maquininha estimadas, venda sem taxa, o que a operadora vai depositar);
  cada fechamento registrado, "Ainda não fechado", a rede vê todas as
  unidades; CSV.

### Bloco no plano: Caixa

Está no PLANO DE ADAPTAÇÃO, "Bloco: Caixa (recebimentos e fechamento do dia)".

## Financeiro ✅

### Como se decidiu (o Heitor, 2026-11-13)

Como no Caixa, o Claude explicou o uso comum (as cinco perguntas de quem
cuida do dinheiro: como foi o mês, quem me deve, o que eu devo, o extrato,
as comissões) e propôs organizar o que já existe em abas. Sobre o "Conceder
crédito", o Heitor perguntou "Pq precisaria do conceder credito?"; o Claude
explicou (o saldo que a cliente trouxe de fora, e a cortesia ou compensação,
sem dinheiro) e sugeriu levá-lo à ficha. O Heitor: "Blz pode manter e anotar
no plano como voce sugeriu".

### O que faz hoje (levantamento)

Uma página só (`admin-financial-view.tsx`): o período e a unidade; sete
cartões de números; a conta do resultado (competência); o fluxo de caixa dos
próximos meses; as parcelas da operadora; uma lista única de lançamentos com
as ações (marcar pago, receber no cartão, pagar despesa, estornar, cancelar e
devolver parte da venda, recibo, remarcar vencimento); "Novo lançamento"
(receita ou despesa, parcelada, recorrente, com "Contas"); "Conceder
crédito"; o CSV. As comissões em página própria (Financeiro → Comissões).

### Bloco no plano: Financeiro

Está no PLANO DE ADAPTAÇÃO, "Bloco: Financeiro".

## Fidelidade ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Eu acho que ta boa, mas aceito recomendação".

### O que faz hoje (levantamento)

O programa é da rede, nasce desligado e se monta em Configurações →
Fidelidade (`fidelidade-config.tsx`, o catálogo em `fidelidade-catalogo.tsx`).
- **Ganho**: por real pago ou por procedimento (`procedures.loyalty_points`).
  O ponto nasce no PAGAMENTO (`trg_fidelidade_ganho`), e o estorno tira
  exatamente o que aquele pagamento deu.
- **Uso**: desconto no pagamento (valor do ponto, mínimo, teto em %) ou troca
  por recompensa do catálogo (procedimento grátis, desconto em R$ ou %,
  produto, brinde), que vira voucher com validade. A troca é feita pela equipe,
  na ficha.
- **Opcionais, todos desligados**: validade em N meses (com aviso no celular);
  pontos só na unidade em que foram ganhos; bônus de aniversário e de
  primeiro acesso; venda de produto pontuar; a cliente trocar pelo app; o
  prêmio de quem indicou.
- **Na ficha**: o saldo, o extrato, o que vence e os vouchers. Quem tem a
  Fidelidade em Gerenciar ajusta à mão, com motivo.

### Recomendações do Claude (o Heitor, 13/11: "concordo")

- **FD1 — fica como está.** Ganhar por real gasto e trocar por desconto ou
  recompensa é o modelo que as clínicas usam e que a cliente entende sem
  explicação. Os opcionais nascem desligados (princípio 6) e não atrapalham
  quem não usa.
- **FD2 — o uso dos pontos passa pelo PDV** (decorre do PDV1–PDV7, sem
  pergunta): o desconto em pontos e o voucher se aplicam na comanda; o ponto
  nasce quando a comanda é paga; o pacote vendido como produto pontua na
  venda. A tela deixa de dizer "Na recepção, ao confirmar o pagamento" (nome
  de cargo, e o lugar mudou) e passa a dizer "No PDV, ao receber".
- **FD3 — "pontos só na unidade" sai.** A cliente é da rede e qualquer
  unidade a atende (CL3); um saldo separado por unidade contraria isso e
  confunde a cliente ("tenho pontos, mas não aqui"). Com a opção fora, o saldo
  é sempre um só, da rede. Junto sai o que só existia por causa dela: o
  "Onde o bônus pode ser usado" (H10) e a correção pendente C64 (o bônus em
  várias unidades) — com um saldo só, não há o que escolher.

### Bloco no plano: Fidelidade

Está no PLANO DE ADAPTAÇÃO, "Bloco: Fidelidade".

## Prontuário ✅

### O que devia fazer (o Heitor, 2026-11-13)

"pode trazer as fotos pro prontuário e aceito outras recomendações".

### O que faz hoje (levantamento)

Regras em `docs/regras/atendimento.md` §9.4. Onde aparece: a ficha da cliente
(aba Prontuário), a tela do atendimento e, no menu, Planejamento →
Injetáveis.
- **O registro de cada atendimento**: a evolução (texto), a intercorrência e a
  ficha do procedimento (o formulário montado em Configurações → Fichas e
  ligado ao procedimento; a obrigatória barra o Finalizar). Cada atendimento
  da aba diz o dia, o lote que a baixa tirou ("ver em quem o lote foi
  aplicado") e quantas fotos há. Atendimento concluído sem nada escrito
  entra assim mesmo ("Sem evolução registrada").
- **A ficha de saúde (pré-atendimento)**: uma por rede, perguntas sobre a
  pessoa (alergia Sim/Não com detalhe, gestação, medicamentos…), editável em
  Configurações → Fichas. A cliente responde pelo app ou por um link (com CPF
  ou nascimento antes), ou a equipe na clínica. Vale 6 meses (depois, "algo
  mudou?"). O envio ao agendar é da rede e nasce desligado; o "Enviar a
  ficha" está sempre na janela do agendamento. A alergia vira faixa de alerta
  no atendimento, e quem atende é avisada quando a cliente responde.
- **Fotos e anexos clínicos** (exame, laudo, foto, receita): a foto entra pela
  tela do atendimento (antes, durante, depois) e fica na ficha da cliente,
  aba Documentos → Foto clínica. Apagar só marca (fica o rastro). Nada vai ao
  app da cliente sem "Enviar à cliente".
- **Injetáveis**: o mapa do rosto com os pontos e os produtos do estoque; o
  planejamento se faz antes, e a aplicação só se registra dentro do
  atendimento (uma por mapa), ligada à baixa e ao lote.
- **Quem vê**: só quem tem o Prontuário (Ver ou Gerenciar); com "só os
  meus", só as clientes que a pessoa atende, e a tela diz que há o que ela
  não vê. Todo acesso fica registrado, e a lista de quem abriu aparece a quem
  tem o Prontuário em Gerenciar sem unidade fixa. A cliente não vê o
  prontuário no app (só a ficha de saúde pendente e o que a clínica enviar).

### Recomendações do Claude (o Heitor, 13/11: "Concordo com tudo")

- **PR1 — as fotos e os anexos clínicos moram no Prontuário** (o Heitor já
  aprovou as fotos). A foto aparece no atendimento dela, na aba Prontuário; o
  exame, o laudo e a receita sem atendimento ficam numa parte "Anexos
  clínicos" da mesma aba. A aba Documentos fica com o que não é clínico (RG,
  comprovante, "outro"). Quem vê e quem anexa não muda (já é o Prontuário).
- **PR2 — o registro concluído não se reescreve sem rastro.** Hoje o "Editar
  registro" troca o texto da evolução e da ficha, e o de antes some. O que se
  escreve depois vira uma ANOTAÇÃO datada, com o nome de quem escreveu (a
  cliente ligou três dias depois com vermelhidão), e a correção guarda a
  versão de antes, à vista ("editado por X em dd/mm — ver a anterior"). É o
  que os conselhos de saúde pedem do prontuário e o que protege a rede numa
  reclamação.
- **PR3 — um nome só para a ficha de saúde.** A mesma coisa aparece como
  "ficha de pré-atendimento", "ficha de saúde" e "anamnese". Fica "Ficha de
  saúde", que a cliente entende (é ela quem responde).

### Bloco no plano: Prontuário

Está no PLANO DE ADAPTAÇÃO, "Bloco: Prontuário".

## Documentos (termos e contratos) ✅

### O que devia fazer (o Heitor, 2026-11-13)

Já decidido nos outros módulos (PR4/PR5 de Procedimentos, PC2 e PC7–PC10 de
Pacotes, AG1 da Agenda):
- **No procedimento**: "Termo de consentimento" (opcional), "Contrato"
  (opcional, só vale no atendimento AVULSO) e "outros documentos", quantos a
  rede quiser, de qualquer documento criado ou anexado no sistema.
- **No pacote e no plano**: puxam os termos e os outros documentos dos
  procedimentos (não o contrato deles), e cada um pode ser excluído ali na
  criação; o contrato é o do pacote ou o do plano. O contrato de plano fica
  como está, e nasce o **contrato de pacote**, o equivalente.
- **A sessão de pacote e de plano não pede documento** (assina-se uma vez,
  pelo pacote ou pelo plano).
- **Um link só**: todos os documentos vão à cliente num link único; ela vê
  todos e assina UMA vez, e a assinatura vale para todos.

### O que faz hoje (levantamento)

Regras em `docs/regras/documentos.md` §9.4.1.
- **Modelos** (Configurações → Documentos, quem tem as Fichas em Gerenciar e é
  da rede): três tipos — termo, contrato (do procedimento) e contrato de
  plano (um ativo por rede, trocado por "Tornar ativo") —, cada um com as
  suas variáveis (catálogo fechado). Montado no editor (fontes, tabelas,
  imagens, cabeçalho e rodapé) ou enviado em PDF pronto. Cada mudança no
  texto vira uma versão nova; o modelo não se apaga, desativa.
- **Emissão**: o procedimento liga UM termo e UM contrato. Cada documento
  nasce "ao agendar" ou "no início do atendimento", e "bloqueia o início" sem
  assinatura ou só avisa. Cancelar ou faltar cancela os abertos; trocar o
  procedimento troca os documentos. O contrato que cita o pagamento pede o
  "pagamento combinado" antes de assinar. Faltou dado obrigatório (CPF, o
  responsável da menor): "faltam dados", não assina.
- **Assinatura**: na clínica (o aparelho entregue à cliente, em tela cheia),
  no papel, no app (para quem tem acesso) ou por link (CPF ou nascimento
  antes, uso único, 7 dias, um link por documento; pelo WhatsApp do aparelho
  ou, se a rede ligou, pela conversa). Cada documento se assina à parte. A
  menor de idade: assina o responsável. Dispensar, com motivo, cumpre.
- **Depois**: o PDF assinado com a página de evidências e o QR para conferir
  (`/verificar`, público); no app da cliente, os assinados.
- **A tela Documentos** (menu Atendimento): só leitura, todo documento do
  período com a situação (faltam dados, a enviar, enviado, assinado,
  dispensado, cancelado) e a trilha. Com o Prontuário "só os meus", só os das
  clientes que a pessoa atende.

### Recomendações do Claude (o Heitor, 13/11: "concordo")

Fecham as três perguntas que ficaram de Procedimentos (o que é do contrato de
plano, as variáveis, "quando nasce" e "bloqueia").
- **DC1 — os tipos de documento**: Termo de consentimento, Contrato do
  procedimento (avulso), Contrato de plano, Contrato de pacote (novo) e
  **Documento** (novo: o "outro documento" — uma autorização de uso de
  imagem, um regulamento —, no editor ou em PDF). O tipo diz em que campo o
  documento se liga e quais variáveis ele usa; o "Documento" usa as do termo
  (cliente, responsável, procedimento, rede e unidade, data).
- **DC2 — toda rede nasce com um contrato de pacote padrão**, como já nasce
  com o de plano.
- **DC3 — uma assinatura para todos, em todo canal.** O link único (AG1) e
  também o aparelho entregue na clínica e o app: a cliente vê a lista, abre
  cada um, marca "li e concordo" e assina uma vez. Cada documento continua
  com o seu PDF, a sua evidência e o seu QR — a mesma assinatura em todos.
- **DC4 — "quando nasce" sai: todo documento do atendimento nasce ao
  agendar** (o do pacote e o do plano, na venda/na criação). Com um link só,
  um documento que nascesse depois, no início, pediria outro link e outra
  assinatura; nascendo ao agendar, o link pode ir antes de a cliente chegar.
  "Bloqueia o início ou só avisa" fica, por documento (princípio 1). O
  contrato que cita o pagamento continua pedindo o "pagamento combinado"
  antes (até lá, "faltam dados", e a tela diz).

### Bloco no plano: Documentos

Está no PLANO DE ADAPTAÇÃO, "Bloco: Documentos".

## CRM (inbox, oportunidades, funis) ✅

### O que devia fazer (o Heitor, 2026-11-13)

Sobre o "lead" na tela: "leads e oportunidades sao entidades diferentes, pq
lead é a pessoa, a pessoa pode ao longo da vida ter varias oportunidades
ligadas ela, não?" — é assim que o sistema já funciona por dentro (o contato
e as oportunidades dele); o que estava errado era a tela chamar o card de
"lead", porque a tabela das oportunidades se chama `leads`. Escolha do nome:
"contato e oportunidade".

### O que faz hoje (levantamento)

Regras em `docs/regras/crm-inbox.md` §9.2.1. No menu, Vendas → Inbox e
Oportunidades; o funil e as origens se montam em Configurações.
- **Quem é quem**: a PESSOA (contato, uma por rede), as CONVERSAS dela (uma
  por canal e número), as OPORTUNIDADES dela no funil e, se virar, a FICHA de
  cliente. Contato não vira cliente sozinho.
- **Inbox**: as conversas de WhatsApp (os números da rede), Instagram e
  Messenger numa fila só, de 30 em 30, com filtros (número, responsável,
  etapa, tags, não lidas…). Responder com texto, anexo, resposta rápida (de
  cada pessoa) e modelo do WhatsApp oficial (fora das 24 h). Ao lado, o painel
  da pessoa: nome, telefone, e-mail, rede social, tags, as outras conversas
  dela, as oportunidades, "Agendar", "Cadastrar como cliente", "Nova
  conversa".
- **Oportunidades**: o quadro por funil (etapas em colunas), o card arrasta
  de etapa, o menu "…" move de etapa ou de funil. O card tem responsável,
  origem (lista da rede), valor, procedimentos, "Retornar em" com o que
  fazer, observações, a linha do tempo (inclusive o que a cliente ligada fez),
  "Agendar", "Ir para a conversa", ganho e perdido (motivo da lista da rede).
  O card não anda sozinho: nenhum fato o move. Oportunidade não se apaga (fica
  perdida). Resumo do quadro e filtro "já é cliente / ainda não é".
- **Quem vê**: quem tem o CRM. Com "só os meus", a rede escolhe se segue a
  PESSOA ou a CONVERSA; e o cargo escolhe se vê todos os números de WhatsApp
  ou só os ligados à pessoa. Trocar o responsável é de quem tem o CRM em
  Gerenciar com "todos".
- **Já decidido em outros módulos**: o "Agendar" do inbox com a caixa de
  unidade (AG2), o "Vender" do inbox leva ao PDV (PDV), e as tags que o
  sistema põe sozinho saem (bloco Tags).

### Diferenças

| # | Diferença | Estado |
|---|---|---|
| CR1 | A tela chama o card de "lead" ("Nenhum lead disponível", "Nenhum lead perdido com motivo", "LEAD", a atribuição de anúncio…) e também de "oportunidade" | **Decidido:** a PESSOA é "Contato", o card é "Oportunidade"; "lead" sai de todo texto que se lê (tela, aviso, Copilot, relatórios). O nome da tabela no código fica |
| CR2 | O mesmo gesto tem dois nomes: "Cadastrar como cliente" (inbox) e "Converter em cliente" (quadro) | **Decidido** ("pode ser"): "Cadastrar como cliente" nos dois |

O resto, o Heitor: "o resto fica como está".

### Bloco no plano: CRM

Está no PLANO DE ADAPTAÇÃO, "Bloco: CRM".

## Plano de tratamento ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Tá, isso aí a gente vai precisar reavaliar. Porque um plano de tratamento,
ele deve poder ser feito por qualquer pessoa que atende, né? Quem vai montar o
plano vai ser a profissional que vai estar fazendo a avaliação,
provavelmente, que vai estar atendendo aquela pessoa efetivamente, é ela que
monta o plano, então não necessariamente ela vai gerenciar em prontuário,
então não dá para linkar isso. E um plano é feito de sessões, cada um com seu
procedimento, preço, duração, isso aí tudo certo. O a proposta ali de aceitar
plano ah, acho que ok, talvez dê para melhorar. E essa questão do checkout,
aí a gente precisa melhorar também, porque o plano foi aceito, a partir do
momento que a cliente aceita o plano, ela precisa daí pagar e agendar as
sessões, ou todas, ou uma de cada vez, como ela preferir, né? Mas fica o
plano registrado lá no portal da cliente para ela acessar. E na hora do
pagamento, o plano ele o pagamento fica a critério da clínica, né? Como todo
outro produto, pode ser pago à vista, pode ser pago parcelado, mas o valor do
plano é a soma do valor dos procedimentos, né? E vezes a quantidade de
sessões. Então, ele é pago como esse valor, não por sessão individual. Tá?
Então, ele vai ser pago integralmente, podendo ser parcelado pela clínica
como qualquer outro produto. E essa parte ali da tua recomendação, do fechar
o checkout vira o aceito do plano sem dinheiro, acho que tu pode me explicar
um pouco"

Em resumo:
- Montar o plano NÃO pede o Prontuário em Gerenciar (a permissão que decide
  está em aberto — PT2).
- Sessões com procedimento, preço e duração: fica.
- Aceitar: fica, "talvez dê para melhorar".
- **Aceito, a cliente PAGA o plano inteiro** (o valor é a soma das sessões),
  à vista ou parcelado, como qualquer venda. Isto REVÊ o PDV4 (a comanda
  nascia no 1º atendimento): ela nasce no aceite.
- **As sessões se agendam todas de uma vez ou uma por vez**, como a cliente
  preferir; o plano fica no portal da cliente.

Já decidido em outros módulos:
- **PDV4**: a comanda do plano nasce ao iniciar o PRIMEIRO atendimento do
  plano; sai o "Fechar checkout" como porta de pagamento.
- **PC7–PC10 e DC1–DC4**: na criação, o plano puxa os termos e os outros
  documentos dos procedimentos (cada um com excluir) e usa o contrato de
  plano; os documentos nascem na criação e se assinam de uma vez; a sessão
  do plano não pede documento.

### O que faz hoje (levantamento)

Regras em `docs/regras/atendimento.md` §9.4 e §10 e
`docs/regras/vendas-financeiro.md`. No menu, Planejamento → Tratamentos; na
ficha, Planejamento → Tratamentos.
- **Quem monta**: quem tem o Prontuário em Gerenciar — na avaliação (o editor
  "Tratamento" na tela do atendimento, "Gerar plano e enviar à recepção") ou
  pelo "Novo plano" (ficha, Tratamentos). Nasce no primeiro "Salvar plano".
- **O plano**: sessões, cada uma com os procedimentos, o preço e a duração;
  observações; a anotação da profissional (clínica). Sugere o pacote
  equivalente, se houver.
- **Proposto**: "Aceitar plano" ou "Cliente vai pensar". A cliente vê o
  proposto no app, com o valor e a validade (30 dias, da rede — só
  informação), e "o aceite é feito na clínica". O agendar avisa quando o mesmo
  procedimento está num plano ("Agendar pelo plano? Avulso, ele é cobrado à
  parte.").
- **Fechar checkout** (quem recebe): Plano → Pagamento (à vista, entrada +
  parcelas, "atendimento de hoje", desconto, "Quem vendeu") → Documentação
  (contrato de plano e termos) → Agendamento das sessões. Fechado, a tela do
  plano mostra o dinheiro e as sessões; o check-in cobra só a parcela que
  venceu. Cancelar o plano fechado é do Financeiro em Gerenciar (como o
  pacote).
- **Quem vê**: os planos seguem a Agenda (sem ela, não há plano) e o "só os
  meus" dela: o plano das clientes que a pessoa atende e os que ela montou.

### Recomendação do Claude

- ~~**PT1 — o "Fechar checkout" vira o ACEITE do plano, sem dinheiro**: "Aceitar
  plano" pergunta o pagamento COMBINADO (à vista, entrada + parcelas — o
  contrato de plano o cita), manda os documentos (um link, uma assinatura) e
  agenda as sessões. O dinheiro é no PDV: a comanda do plano nasce ao iniciar
  o 1º atendimento, já com o combinado, e as parcelas seguem como hoje (o
  check-in/PDV cobra a que venceu). "Quem vendeu" e o desconto ficam no
  aceite.~~ **Revisto pela fala do Heitor** (o dinheiro vem no aceite): ver
  PT1 revisto, abaixo.

### Perguntas (13/11)

- **PT1 revisto (a confirmar)**: "Aceitar plano" faz nascer a comanda do
  plano no PDV, com o valor inteiro, como a venda do pacote; ali se paga à
  vista ou parcelado. O "Fechar checkout" (os quatro passos) sai. As sessões
  se agendam depois, todas ou uma por vez, pelo plano. O contrato de plano
  cita a forma de pagamento: fica pronto para assinar quando a forma é
  escolhida no PDV, e trava o início da 1ª sessão se não for assinado.
- **PT2**: qual PERMISSÃO monta o plano (não o Prontuário em Gerenciar)?
- **PT3**: no portal, a cliente só vê o plano, ou também agenda as sessões
  dele por lá?

Respostas (o Heitor, 13/11): "pt1 acho que ok mas nao tenho ctz se entendi.
pt2 quem monta o plano é quem atende, nem precisa de permissão pra isso pq
isso é proprio atendimento, faz parte. pt3, a cliente ve tudo sobre o plano,
o plano em si, pagamentos, sessoes abertas e realizadas, documentos assinados
e também pode agendar sessões em aberto."
- **PT1**: "acho que ok", com dúvida — o Claude explicou com um exemplo
  passo a passo (a confirmar).
- **PT2, decidido**: monta o plano QUEM ATENDE, como parte do atendimento —
  sem permissão própria. Leitura do Claude, a confirmar: o plano se monta na
  tela do atendimento, por quem o está fazendo; o "Novo plano" fora de um
  atendimento (ficha, Tratamentos) sai.
- **PT3, decidido**: no portal, a cliente vê TUDO do plano — o plano, os
  pagamentos, as sessões abertas e realizadas, os documentos assinados — e
  AGENDA as sessões em aberto. Leitura do Claude: a sessão do plano se agenda
  pelo app mesmo com o procedimento sem "Permitir auto agendamento" (ele já
  foi avaliado e comprado).

Mais respostas (o Heitor, 13/11): "Ta, se essa tela deixa de existir, como vai
ficar esse fluxo na pratica dentro do sistema? Ta, sobre PT2, acho que podemos
criar um lugar para se criar um novo plano de tratamento. A situação que eu
pensei é que a dra pode realizar a avaliação e depois com calma montar o
plano, mesmo com o atendimento de avaliação tendo sido concluido, o que acha?
PT3 isso, se for uma sessão de plano ou pacote, pode agendar."
- **PT2, revisto**: o plano se monta NA avaliação ou DEPOIS, com calma, num
  lugar próprio de "Novo plano" — mesmo com a avaliação já concluída. Monta
  quem atende (sem permissão própria).
- **PT3, confirmado**: a sessão de plano OU de pacote a cliente agenda pelo
  app (mesmo sem "Permitir auto agendamento").
- **PT1**: o Heitor pediu o fluxo na prática, tela por tela — o Claude
  propôs a TELA DO PLANO como o centro.

Fechamento (o Heitor, 13/11): "faz sentido, pode fechar o plano de
tratamento, só inverte uma ordem, primeiro colhe assinatura, depois paga".
- **A ordem é: aceitar → assinar → pagar → agendar** (agendar pode vir a
  qualquer momento depois do aceite). Como o contrato de plano cita a forma de
  pagamento (decisão de 2026-09-30), o "Aceitar plano" pergunta a forma
  COMBINADA (à vista, entrada + parcelas…) — é o que vai no contrato e o que a
  comanda do PDV traz pronto. Pela regra (princípio 2), o PDV que recebe o
  plano sem o contrato assinado AVISA ("Falta assinar o contrato do plano",
  com "Colher as assinaturas"), não recusa.

Revisão do aceite (o Heitor, 13/11, depois do fechamento): "essa parte de
perguntar forma de pagamento no aceite não sei se é o ideal, pq esse aceite
pode vir em outro momento, cliente em casa sozinha avaliando se faz ou não e ai
já perguntar forma de pagamento pode ser intimidador e levar a desistencia,
não acha?"
- Proposta do Claude, **aprovada** ("SIm, pode liberar o aceite pelo app. A
  cliente recebe o plano no app, analisa e aceita."): o aceite é só "quero fazer", sem pergunta
  de dinheiro — na clínica ou pelo app, em casa. Os termos e os outros
  documentos se assinam quando a cliente quiser (até em casa, pelo app). O
  CONTRATO e o pagamento andam juntos, no PDV: escolhe-se a forma → a cliente
  assina o contrato, já com ela → recebe-se. A assinatura continua antes do
  dinheiro.

### Bloco no plano: Plano de tratamento

Está no PLANO DE ADAPTAÇÃO, "Bloco: Plano de tratamento".

## Marketing (campanhas) ✅

### O que devia fazer (o Heitor, 2026-11-13)

"mk1 ok. mk2 remove filtro de unidade, as tags e filtro de tag já cobrem o
caso." O resto fica como está.

### O que faz hoje (levantamento)

Regras em `docs/regras/automacoes.md` (campanhas) e `whatsapp-push.md`
(anúncios e modelos). Só no portal da rede; no menu, o grupo Marketing:
- **Notificações (as campanhas)**: um aviso no CELULAR (push no app e no
  navegador, e o sino do portal) — o WhatsApp ficou para o futuro (D-3, o
  Heitor, 2026-10-29). Três tipos: Imediata, Agendada (data e hora, ou data
  anual) e **Automática** (com "Gatilho da automação": aniversário, lembrete de
  agenda N horas antes, pós-visita, vencimento de pacote, confirmação,
  cancelamento, pontos…). Público: unidades, gênero, "Tags do CRM",
  procedimentos que já fez, "sem visita há mais de N dias". "Revisar" mostra o
  filtro, quantas no público e quantas RECEBEM (têm aparelho). Ativar,
  pausar, arquivar.
- **Anúncios**: de onde veio cada contato (Meta e Google — a campanha, o
  click ID) e os sinais de compra devolvidos à Meta (API de Conversões).
- **Templates**: os modelos do WhatsApp oficial (escrever, mandar à Meta
  para aprovação), usados no inbox fora das 24 h e nas automações.

### Diferenças e recomendações do Claude

- **MK1 — a campanha "Automática" é uma automação com outro nome.** A regra
  escrita diz "Campanha ≠ automação: campanha é disparo em massa por
  público; automação é reação a um fato" — e a campanha automática reage a
  um fato de cada cliente (o agendamento de amanhã, a visita de ontem, o
  aniversário dela). São dois lugares para a mesma coisa. Recomendação:
  campanha fica Imediata ou Agendada (inclusive a data anual — Dia das
  Mães); os gatilhos da Automática viram MODELOS desligados nas Automações
  (princípio 6), onde já se reage a fatos. Nada se perde, muda de lugar.
- **MK1 — aprovado** ("mk1 ok").
- **MK2 — "Tags do CRM" vira "Tags"** (a tag é da rede e filtra em todo
  lugar). ~~O filtro "Unidades" passa a ser "atendidas na unidade".~~
  **Revisto pelo Heitor: o filtro "Unidades" SAI** — "as tags e filtro de
  tag já cobrem o caso".

### Bloco no plano: Marketing

Está no PLANO DE ADAPTAÇÃO, "Bloco: Marketing".

## Automações ✅

### O que devia fazer (o Heitor, 2026-11-13)

"concordo, o resto fica como está" (o AU1).

### O que faz hoje (levantamento)

Regras em `docs/regras/automacoes.md` §9.9. Só no portal da rede (Gestão →
Automações), com o módulo Automações.
- **O fluxo**: um GATILHO — um dos 47 fatos do sistema (agendou, não
  compareceu, pagamento recebido, ficha respondida…) ou o tempo (de N em N
  minutos/horas, todo dia, semana ou mês num horário, "N horas antes de cada
  agendamento") — e os PASSOS: "Se" (condições), mandar mensagem (WhatsApp
  numa conversa já aberta, ou aviso no celular), avisar a equipe, adicionar
  tag, mudar a etapa da oportunidade, definir responsável, anotar, buscar
  clientes, esperar.
- **Modelos prontos**, ao lado do "Nova automação" (que começa vazia):
  aniversário, retorno depois do atendimento, lembrete antes do agendamento,
  "Agendou: o card muda de etapa". Nascem em rascunho, para a rede revisar.
- **Antes de ligar**, a tela diz quantas clientes receberiam e quantas
  realmente recebem. **Limites**: silêncio noturno (21h–8h: a mensagem
  espera) e teto (3 por cliente por dia), os dois desligáveis. Ensaio, as
  execuções e as últimas 30 versões. O suporte não liga.
- **Já decidido em outros módulos**: a ação vira "Adicionar tag", com
  qualquer tag (T4); saem as automações por unidade lidas pela tag (T1); os
  gatilhos da campanha automática viram modelos aqui (MK1).

### Recomendação do Claude (aprovada)

- **AU1 — os modelos que chegam da campanha automática** (MK1): vencimento de
  pacote, confirmação do agendamento, cancelamento, pontos de fidelidade (o
  aniversário, o lembrete e o pós-visita já existem como modelo). Todos
  nascem em rascunho, desligados (princípio 6), e mandam pelo canal que a rede
  tem (WhatsApp na conversa aberta ou aviso no celular, como os de hoje).

### Bloco no plano: Automações

Está no PLANO DE ADAPTAÇÃO, "Bloco: Automações".

## Relatórios e indicadores ✅

### O que devia fazer (o Heitor, 2026-11-13)

"rl1 ok, rl2 apenas \"Oportunidades\"". O resto fica como está.

### O que faz hoje (levantamento)

Regras em `docs/regras/indicadores.md` §13.1 (todo número vem de
`lib/metrics/`). Gestão → Relatórios, e o Dashboard de cada portal.
- **Relatórios**: nove abas — Visão geral (faturamento, lucro), Financeiro
  (receita, despesa, DRE, formas de pagamento, parcelas a vencer), Vendas
  (cada venda do período, com cliente, profissional e valor), Agenda
  (volume, cancelamentos, faltas, horários), Clientes (novos, retorno, gasto
  médio, perfil), Procedimentos (execuções, margem, custo), Profissionais
  (produção e comissões), Estoque (valor parado, giro, críticos, vencimentos)
  e Funil comercial (conversão, ranking por vendedor). O período, a unidade
  (na rede) e o CSV (as vendas, o DRE).
- **Quem vê**: Relatórios em Ver abre a tela; o cargo marca QUAIS abas vê
  (o time comercial vê o funil sem ver o faturamento); o escopo é "só a
  minha unidade" ou "a rede inteira".
- **Dashboard**: os números do dia e do período (receita, atendimentos,
  novos clientes, ticket médio…) conforme as permissões; na rede, um cartão
  por unidade com "Abrir unidade".
- **As regras dos números**: o atendimento conta no dia em que foi feito, o
  dinheiro no dia em que entrou (princípio 5); período comparado com o mesmo
  pedaço do anterior; o fuso de Brasília.

### Recomendações do Claude

- **RL1 — a aba Vendas lista as COMANDAS do PDV**: cada venda, do que for
  (atendimento avulso, pacote, plano, produto, crédito), com um filtro por
  tipo. Decorre do PDV (uma venda = uma comanda).
- **RL2 — "Funil comercial" fala em oportunidades** (CR1). **Decidido:** a
  aba se chama só **"Oportunidades"**.

### Bloco no plano: Relatórios

Está no PLANO DE ADAPTAÇÃO, "Bloco: Relatórios".

## Equipe ✅

### O que devia fazer (o Heitor, 2026-11-13)

Já dito no Estoque (P3): "No cadastro da equipe, permitir linkar a pessoa em
mais de uma unidade, \"atende\" é um checkbox que permite que ela faça
atendimentos". Sobre a comissão na Equipe: "esquece, deixa como está".

### O que faz hoje (levantamento)

Regras no CLAUDE.md §11 e em `docs/regras/plataforma.md`. Gestão → Equipe.
- **A lista**: nome, cargo, abrangência, a pílula da comissão, ativo ou
  inativo; filtros por unidade, cargo e situação.
- **O cadastro**: nome completo, e-mail, cargo, **abrangência** (a rede
  inteira OU UMA unidade), **"Atende"** (a lista das unidades em que ela
  atende — `atende_em`), horário de atendimento, registro no conselho
  (opcional), a senha temporária (troca no primeiro acesso), a comissão
  (padrão, de venda, exceções por procedimento).
- **Regras**: ninguém dá um cargo com mais acesso que o próprio; só a Admin da
  rede dá e mexe no cargo de Admin da rede (e a última não sai); desativar
  oferece repassar os agendamentos futuros e as oportunidades abertas;
  ninguém desativa a si mesmo; o login desativado é barrado.

### Recomendação do Claude (o Heitor: "Concord.")

- **EQ1 — a pessoa ligada a VÁRIAS unidades (P3)**: no lugar da abrangência
  (rede OU uma unidade) e do "Atende" por unidade, o cadastro tem
  **"Unidades"** — "A rede inteira" (todas, inclusive as que vierem) ou as
  unidades marcadas, uma ou mais — e **"Atende"**, UMA caixa: marcada, ela
  atende nas unidades dela (aparece na agenda, no agendar, na comissão). Ela
  vê e opera só nas unidades dela; quem tem "A rede inteira" é "da rede"
  (a configuração da rede toda continua só dela — H7).

Sobre a pessoa de duas unidades que atende só numa: "Eu não sei se pode
acontecer, poder eu acho que pode, mas deve ser raro né." Pelo princípio 7
(o caso comum aparece; o raro fica guardado), decidido pelo Claude: o
"Atende" é UMA caixa; com mais de uma unidade marcada, um "Escolher em quais
unidades atende" discreto abre a lista — fechado, vale em todas.

### Bloco no plano: Equipe

Está no PLANO DE ADAPTAÇÃO, "Bloco: Equipe".

## Fichas (formulários, ficha de saúde) ✅

### O que devia fazer (o Heitor, 2026-11-13)

Já decidido: no procedimento, o campo "Ficha" se chama "Ficha de
atendimento" (Procedimentos); a ficha de pré-atendimento/anamnese se chama
"Ficha de saúde" em todo lugar (Prontuário).

### O que faz hoje (levantamento)

Configurações → Fichas, para quem tem as Fichas em Gerenciar e é da rede.
- **O construtor**: campos de texto curto e longo, número, data, seleção,
  escolha única, múltipla escolha, foto, planejador de injetáveis e
  título/seção; obrigatório; "Mostrar só quando (opcional)" — o campo que só
  aparece com uma resposta.
- **As fichas de procedimento**: quantas a rede quiser; cada procedimento
  liga UMA. Preenchida no atendimento; a obrigatória barra o Finalizar.
- **A ficha de saúde**: UMA por rede, nasce com a rede (alergia Sim/Não com o
  detalhe, gestação com "Não se aplica", medicamentos, condições de saúde),
  sem foto nem injetáveis (a cliente responde pelo celular); "Acrescentar as
  perguntas de injetáveis" põe um bloco pronto para a rede revisar. A
  validade (6 meses) e o envio ao agendar (desligado) ficam aqui também.

### Recomendação do Claude (o Heitor: "concordo, o resto fica como está")

- **FC1 — os nomes da tela seguem os decididos**: "Fichas de atendimento" (as
  dos procedimentos) e "Ficha de saúde" (a da cliente), nas abas, nos botões e
  nas dicas. O resto fica.

### Bloco no plano: Fichas

Está no PLANO DE ADAPTAÇÃO, "Bloco: Fichas".

## Cargos e permissões ✅

### O que devia fazer (o Heitor, 2026-11-13)

A regra (CLAUDE.md §1): "o que define quem gerencia é permissão, ponto … a aba
cargos é apenas para definir um conjunto de permissões para aplicar a um
usuário".

### O que faz hoje (levantamento)

Configurações → Cargos (CLAUDE.md §11). A rede cria os cargos que quiser;
nasce com quatro modelos editáveis e os de sistema "Admin da rede" e "Não
definido".
- **A matriz**: 18 linhas (os módulos), em seis grupos, cada uma com Nenhum /
  Ver / Gerenciar (só os níveis que o módulo aceita) e o texto do que cada
  nível libera.
- **"Só os meus" × "todos"** em Agenda, Prontuário, Financeiro, CRM e
  Relatórios (neste, "a minha unidade" × "a rede"). Desligar o módulo guarda o
  escopo.
- **Relatórios**: as abas que o cargo vê. **CRM**: o refino do inbox (pela
  pessoa ou pela conversa, da rede) e as caixas de WhatsApp (todas ou só as
  minhas, do cargo).
- **"O que essa pessoa vai ver"**: o resumo do cargo. As notas "só funciona
  para quem é da rede" em Marketing, Automações, Cargos e Configurações.
- Ninguém dá um cargo acima do próprio; a Admin da rede é a exceção da regra.

### Recomendações do Claude (o Heitor: "concordo, o resto fica como está")

- **CG1 — "Recebimentos" vira "PDV"**: a linha de quem vende e recebe no PDV
  (as comandas, as parcelas que a cliente veio pagar, fechar o dia).
- **CG2 — "Termos e contratos" vira "Documentos"**, o nome do menu e dos cinco
  tipos (DC1).
- **CG3 — o texto de cada linha segue o que a revisão decidiu**: a venda no
  PDV (sai o "Vender" da ficha), "oportunidade" no lugar de "lead" (CRM,
  Marketing), a aba "Oportunidades" (Relatórios), "Ficha de saúde" e as fotos
  no Prontuário (e montar o plano não pede o Prontuário), as unidades da
  pessoa (Equipe, "unidade fixa" → "as unidades dela"). Nenhuma permissão
  muda — só o que a tela diz.

### Bloco no plano: Cargos

Está no PLANO DE ADAPTAÇÃO, "Bloco: Cargos".

### Sai o "só os meus" (o Heitor, 2026-11-23) ✅ decidido

Respondendo as perguntas do catálogo do atendimento, o Heitor: "to achando
que nosso sistema de permissões está complexo demais". E, em seguida: "E se
tirar o 'só os meus'?".

O Claude levantou o que se perde e propôs as **vistas pessoais**: o que é da
pessoa (a Minha agenda, as Minhas comissões, os atendimentos dela) fica aberto
a quem atende, sem o módulo; o módulo dá TUDO (Ver vê, Gerenciar mexe). Os
dois casos que perdiam eram quem aluga sala na unidade e a equipe comercial
que disputa oportunidades.

O Heitor, 2026-11-23: "pode tirar, as vistas pessoais resolvem, no crm acho
que não se aplica diretamente e talvez o melhor caminho seja pelo filtro de
dono da oportunidade, quem quer ver só as oportunidades que é dono, aplica o
filtro".

Isto troca o "Mantém … os escopos … o refino do inbox" do Bloco: Cargos e o
"Mantém … o 'só os meus' pela pessoa ou pela conversa" do Bloco: CRM, e a
D20 do Bloco: Agenda. O plano está no "Bloco: Sem o 'só os meus'".

### Cada passo do atendimento, um módulo (o Heitor, 2026-11-23) ✅ decidido

O Heitor, 2026-11-23: "a questão do atendimento é que um atendimento pode
passar por diferentes pessoas. pode ter uma recepcionista que faz o checkin e
recebe, a pessoa que de fato faz o atendimento, e por ai vai. como podemos
resolver isso com baixa complexidade?"

A proposta do Claude: cada passo pertence a UM módulo, e nenhuma ação pede dois.
- **Agenda**: agendar, confirmar, marcar a chegada, remarcar, cancelar, marcar
  a falta.
- **Atendimento**: abrir a tela do atendimento (Ver), iniciar, concluir,
  desistir no meio, os insumos, montar o plano — na avaliação ou depois
  (Gerenciar).
- **Prontuário**: a evolução, as fotos, a ficha de saúde, os injetáveis — sem
  precisar atender.
- **PDV**: receber, a comanda.

"De quem é o atendimento" não é permissão: é o profissional do agendamento
(a comissão, as vistas pessoais, os números "Meus"). Quem fez cada passo fica
no histórico e na Auditoria. O "Atende" diz em que unidades a pessoa aparece
como profissional; não dá permissão nenhuma.

Visto no Clínica Experts (23/11, a pedido do Heitor): o agendamento deles tem
"Iniciar atendimento" e "Finalizar comanda" separados, a mesma divisão; e o
"próprio / de outros" deles em cada ação dá ~200 caixas por pessoa — o que o
"só os meus" evitou ao sair.

O Heitor, 2026-11-23: "concordo, pode anotar, marcar as questões e ajustar o
codigo".

Isto revê a **PT2** ("quem monta o plano é quem atende, nem precisa de
permissão"): montar o plano pede o Atendimento em Gerenciar. Responde as
perguntas Q13 (a tela abre com o Atendimento, não com a Agenda em Ver), Q16,
Q17 (desistir é do Atendimento) e Q18 (a ficha de saúde pede só o Prontuário
em Gerenciar) do catálogo do atendimento. O plano está no "Bloco: Cada passo,
um módulo".

## Configurações (rede e unidade) ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Concordo [CF1 e CF2] e queria um lugar para auditoria, acho que como dos
eventos, onde o admin pudesse ver tudo o que aconteceu".

Hoje o rastro existe espalhado e não há uma tela que junte: os fatos do
sistema (`domain_events`, 30 dias, para as automações — o pagamento e o
estoque sem quem fez), quem abriu o prontuário (fim da aba Prontuário), a
trilha de cada documento, o histórico do agendamento, a linha do tempo da
oportunidade e da ficha, o que o suporte fez (aba Suporte). A plataforma tem a
sua auditoria (`apps/sistema`), que não é da rede.

Proposta do Claude — o Heitor: "Pode ser no menu" (a Auditoria é uma
entrada do menu, em Gestão, ao lado de Relatórios; a permissão proposta não
foi contestada):
- **CF3 — "Auditoria"**, uma tela só de leitura: quando, QUEM (o nome, com a
  marca "via suporte"), o QUÊ (em português: "Cancelou o agendamento de Ana,
  dia 14 às 10h"), em qual registro (com o link), a unidade. Filtros: período,
  pessoa, tipo de ação, unidade, cliente; o CSV.
- **O que entra**: toda gravação que muda algo (criar, editar, cancelar,
  estornar, apagar/arquivar, mudar permissão ou configuração), quem abriu o
  prontuário, entradas no sistema (login) e o que o suporte fez. Nunca o
  conteúdo clínico (só "abriu o prontuário de X").
- **Guarda**: não se apaga nem se altera, enquanto a rede existir (os 30 dias
  dos eventos são das automações).
- **Quem vê**: ~~uma linha nova em Cargos, **"Auditoria"** (Ver), que nasce
  ligada só no Admin da rede; a rede dá a outro cargo se quiser.~~ **Só a
  Admin da rede** (o Heitor, 16/11: "Auditoria é só admin"): não é linha de
  Cargos e não se dá a outro cargo.

### O que faz hoje (levantamento)

Uma tela com abas (`lib/configuracoes/abas.ts`); cada aba pede o módulo
dela em Gerenciar. Na rede, 15 abas, numa lista só: Unidades, Cargos, Fichas,
Documentos, Integrações, Fidelidade, Comissões e taxas, LGPD, Assinatura,
Suporte, Eventos, Ações em lote, Tags, Importações, Geral. Na unidade, a aba
Unidade (os dados, o horário e as salas dela) e as que o cargo alcança; a
configuração da rede toda é de quem é da rede (H7).
- **Eventos**: o painel de conferência dos fatos do sistema — existe para
  quem monta automação ver se o gatilho já disparou.
- **Ações em lote**: o que roda em segundo plano e demora (o histórico do
  WhatsApp…).

### Recomendações do Claude (o Heitor: "Concordo")

- **CF1 — as abas em grupos** (princípio 7: nada sai, muda a organização):
  **A rede** (Geral, Unidades, Assinatura) · **Equipe e acesso** (Cargos,
  Suporte) · **Atendimento** (Fichas, Documentos) · **Clientes** (Tags,
  Fidelidade, Importações, LGPD) · **Dinheiro** (Comissões e taxas) ·
  **Conexões** (Integrações) · **Avançado** (Ações em lote).
- **CF2 — "Eventos" vai para as Automações** ("O que já aconteceu", ao lado
  das execuções): é de quem monta automação, e em Configurações ninguém o
  procura.

### Bloco no plano: Configurações

Está no PLANO DE ADAPTAÇÃO, "Bloco: Configurações".

## Copilot ✅ (o último bloco)

### O que devia fazer (o Heitor, 2026-11-13)

"Sim, copilot acompanha tudo e como ainda podemos precisar mudar outras coisas
nessa revisão, melhor deixar copilot por último, mas a orientação é a mesma,
acompanha as mudanças". A regra está decidida (CP1); a conferência das
ferramentas fica para o fim da revisão, depois do último módulo.

No fim da revisão (13/11): "o copilot é só acompanhar as mudanças". Nada
novo além do CP1.

### O que faz hoje (levantamento)

Regras em `docs/regras/copilot.md`. Um chat da equipe, flutuando sobre todas
as telas da rede e da unidade (nunca no portal da cliente), por texto, voz,
imagem e documento.
- **Consulta e grava**: agenda, clientes, catálogo, indicadores, financeiro,
  estoque e CRM. Toda gravação passa por um cartão com Confirmar/Cancelar;
  consulta é livre.
- **Nada clínico vai ao modelo** (prontuário, evolução, ficha de saúde, foto,
  anotação clínica do plano).
- **Quem usa**: o Copilot no plano da rede (sem plano não libera — custa por
  uso; fora do plano, quem administra vê o aviso e o link para a Assinatura) e
  no cargo: Ver (só consultas) ou Gerenciar (também gravações, e cada uma
  ainda pede o módulo dela). Cota mensal por rede.

### Recomendação do Claude (aprovada)

- **CP1 — as ferramentas acompanham o sistema adaptado**: vender e receber
  é na comanda do PDV (o Copilot lê as comandas e manda ao PDV; não vende nem
  recebe, 17/11), o plano com o aceite (sem o checkout), "contato" e
  "oportunidade", a "Ficha de saúde", as unidades da pessoa, os documentos
  num link só. A gravação do Copilot entra na Auditoria como a de quem pediu,
  com a marca "pelo Copilot".

### Bloco no plano: Copilot

Está no PLANO DE ADAPTAÇÃO, "Bloco: Copilot" — o último, depois do de Cargos.

## Portal da rede × portal da unidade ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Sim" (PO1 e PO2; o resto fica como está).

### O que faz hoje (levantamento)

CLAUDE.md §6 ("Portal não é filial").
- **Dois portais**: o da REDE (`/admin`), que consolida todas as unidades, e o
  da UNIDADE (`/<endereço da unidade>`). Quem é da rede entra no da rede; quem
  é de uma unidade, no dela.
- **As mesmas telas, o mesmo nome** nos dois (agenda, clientes, estoque…); na
  rede, um filtro de unidade, e "ver esta unidade" é um filtro, não uma
  troca de portal (a exceção: o cartão "Abrir unidade" do Dashboard).
- **Só na rede**: Automações, Marketing (Notificações, Anúncios, Templates),
  Unidades e Produtos. **Na unidade**: a aba Unidade das Configurações.
- **A rede de UMA unidade** (o caso comum) esconde o que só faz sentido com
  duas — e a tela troca "rede" por "clínica" (D-19, `useFala`).

### Recomendações do Claude (aprovadas)

- **PO1 — a pessoa de várias unidades** (EQ1) entra no portal da UNIDADE, com
  um seletor no topo ("Unidade: Centro ▾") com as unidades dela; trocar leva à
  mesma tela na outra unidade. Quem tem "A rede inteira" segue no da rede.
- **PO2 — a rede de uma unidade não diz "clínica"** (Vocabulário V1): onde a
  tela hoje troca "rede" por "clínica", ela usa o NOME da rede ("Estética
  Bella") ou não precisa de palavra nenhuma (os filtros e seletores de
  unidade já somem). O resto do "clínica" nas telas segue o V1.

### Bloco no plano: Portais

Está no PLANO DE ADAPTAÇÃO, "Bloco: Portais".

## Portal e app da cliente ✅

### O que devia fazer (o Heitor, 2026-11-13)

Já decidido em outros módulos: o plano no app (ver tudo, ACEITAR, agendar as
sessões — PT1/PT3), a sessão de plano ou de pacote se agenda pelo app (PT3),
assinar todos os documentos de uma vez (DC3), "Ficha de saúde" (PR3).

### O que faz hoje (levantamento)

`/<unidade>/cliente` no navegador e o MESMO portal no app Android (Capacitor,
com o aviso no celular). Só a rede cria o acesso (e-mail + a senha inicial do
CPF, passaporte ou RNE, trocada no primeiro acesso); um login para a mesma
pessoa em várias redes, com o seletor na entrada.
- **Início**: os próximos agendamentos, a ficha de saúde pendente, o plano
  proposto.
- **Agendar**: só os procedimentos com "Permitir auto agendamento", na unidade
  do endereço (pergunta qual, havendo mais de uma).
- **Agendamentos**, **Histórico** (procedimentos feitos, "Confirmar e
  avaliar" — estrelas e comentário, o que se avalia é escolha da rede — e os
  arquivos que a rede ENVIOU), **Documentos** (assinar e os assinados),
  **Financeiro** (pagamentos, parcelas, o crédito), **Fidelidade** (saldo,
  extrato, recompensas e a troca, se a rede ligou), **Perfil** (dados,
  senha, LGPD).
- O que ela nunca vê: o prontuário, a anotação da equipe.

### Recomendação do Claude (o Heitor: "Concordo")

- **CA1 — sem "clínica" no portal** (V1, como o PO2): "Crédito na clínica",
  "Telefone da clínica", "A clínica enviou um documento" passam a usar o NOME
  da rede ("Crédito na Estética Bella").
- O resto, como está, com o que já foi decidido acima.

### Bloco no plano: Portal da cliente

Está no PLANO DE ADAPTAÇÃO, "Bloco: Portal da cliente".

## WhatsApp e avisos (push) ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Pode fechar" — fica como está.

### O que faz hoje (levantamento)

Regras em `docs/regras/whatsapp-push.md`. Os números se ligam em
Configurações → Integrações.
- **Os números de WhatsApp da rede**: quantos a rede quiser, cada um com um
  nome e as pessoas que falam por ele. Dois tipos convivendo: o **não
  oficial** (uazapi, pelo QR Code) e o **oficial** da Meta — em
  **coexistência** (o aplicativo WhatsApp Business continua funcionando) ou
  **Cloud API** (o número passa só para o sistema). A unidade no número é só
  um rótulo. Remover um número não junta as conversas. Ao ligar, puxa o
  histórico (Ações em lote) e os modelos aprovados da conta. O custo da Meta
  aparece antes de mandar um modelo e no mês de cada número.
- **Os avisos no celular** (app e navegador, e o sino): à EQUIPE vai o que é
  dela — quem atende (o agendamento dela) e quem tem o módulo em Gerenciar
  na unidade (não quem só vê, nem quem fez a
  ação): novo agendamento, cancelamento, remarcação, chegada (só a quem
  atende), estoque no mínimo. À CLIENTE só vai o que a rede liga
  (automações, campanhas, o documento enviado, os bônus da fidelidade) —
  nada sai sozinho.

### Recomendação do Claude

Nada a mudar além do vocabulário (sem "clínica" nos avisos — V1, CA1).

## Busca ✅

### O que devia fazer (o Heitor, 2026-11-13)

"Ok" (BU1; o resto fica como está).

### O que faz hoje (levantamento)

Regras em `docs/regras/busca.md`. O campo no meio da barra do topo dos dois
portais da equipe (Ctrl+K ou "/"; no celular, a lupa).
- **Acha**: cliente (por nome, telefone, CPF — sem acento, palavras em
  qualquer ordem, também a arquivada), conversa, oportunidade, contato sem
  oportunidade, o próximo agendamento, membro, procedimento, pacote, produto
  e as páginas e abas de Configurações pelo nome que as pessoas usam.
- **Ações**: Novo agendamento, Cadastrar cliente; na linha da cliente,
  Agendar, Vender e Reativar; no fim, "Cadastrar «termo» como cliente".
- **Não abre exceção**: quem não acha um registro na tela dele não o acha
  aqui; cada ação só aparece a quem a tela de destino libera.

### Recomendação do Claude (aprovada)

- **BU1 — "Vender" na linha da cliente leva ao PDV** com ela escolhida (o
  "Vender" da ficha sai — PDV7). As páginas novas (PDV, Auditoria) e os nomes
  novos entram sozinhos, porque a busca lê o menu e as abas.

### Bloco no plano: Busca

Está no PLANO DE ADAPTAÇÃO, "Bloco: Busca".

## Plataforma (sistema, suporte, assinaturas) ✅

### O que devia fazer (o Heitor, 2026-11-13)

Fica como está, com o que nasceu na revisão em todo plano (PL1: "Sim").

### O que faz hoje (levantamento)

Regras em `docs/regras/plataforma.md`. A equipe do BellarisOS, fora da rede,
em dois apps com endereço próprio.
- **O sistema** (admin.bellarisos.com): o painel, as redes (criar, ver,
  bloquear), os planos, a cobrança pelo Asaas (assinaturas, faturas), a
  equipe da plataforma, a auditoria da plataforma e as configurações. Quem
  administra grava; quem só vê, vê.
- **O suporte** (suporte.bellarisos.com): os chamados (a rede abre pela
  Ajuda), a consulta e o diagnóstico de cada rede, reenviar o acesso,
  reativar um membro e o "entrar como" — só com a rede autorizando
  (Configurações → Suporte), sem ver o clínico e sem mandar nada à cliente;
  o que ele faz fica registrado e a rede vê.
- **As assinaturas**: o plano diz o que a rede USA (as funcionalidades, ligadas
  ou não: agenda, prontuário, injetáveis, fichas, documentos, estoque, portal
  da cliente, fidelidade, pacotes, pré-pago, planos de tratamento, inbox,
  oportunidades, campanhas, templates, anúncios, automações, financeiro,
  comissões, relatórios, cargos, Copilot) e os limites (unidades, membros,
  números de WhatsApp, a cota do Copilot); o teste grátis ("tudo, menos o
  Copilot"); os adicionais; a rede sem pagamento fica bloqueada (a tela
  "conta suspensa").

### Recomendação do Claude (o Heitor: "Sim")

- **PL1 — o que nasceu na revisão entra nos planos**: o **PDV** é de todo
  plano (é por ele que entra o dinheiro, como Clientes, que não é opção); a
  **Auditoria** também (é segurança da rede, não um extra). O resto fica.

### Bloco no plano: Plataforma

Está no PLANO DE ADAPTAÇÃO, "Bloco: Plataforma".

## Site (bellarisos.com) ✅

### O que devia fazer (o Heitor, 2026-11-13)

Fica como está, falando o sistema adaptado (SI1–SI3: "Sim para o site").

### O que faz hoje (levantamento)

Regras em `docs/regras/site.md`. A página de quem ainda não conhece o
sistema; a chamada é o teste grátis de 14 dias. Os preços são os do sistema
(`planos_do_site()`), com a calculadora e o comparativo; o produto aparece em
telas REAIS, fotografadas de uma rede fictícia (`e2e-capturas/`); SEO, GEO e
`/llms.txt`; o movimento só no site.

O texto (`components/conteudo.tsx`, `lib/telas.ts`) ainda fala o sistema de
antes da revisão:
- **nomes velhos**: "Termos e contratos" e "Termos assinados sem papel"
  (DC1: Documentos), "anamnese" (PR3: Ficha de saúde), "Recebeu na recepção,
  entrou no caixa" (o PDV);
- **cargo como se fosse fixo**: "a recepção encontra o horário", "a agenda
  que a recepção entende", "a recepção não tropeça no financeiro", "o que a
  recepção faria de cabeça";
- **o app da cliente** não diz o que a revisão deu a ele: aceitar o plano de
  tratamento (PT1b), agendar as sessões do plano e do pacote (PT3/CA3),
  assinar todos os documentos de uma vez (CA4);
- **as telas fotografadas** mostram as telas de hoje — saem velhas depois do
  plano.

"Clínica de estética" no site é o MERCADO (é o que a dona procura no
buscador), não a rede dentro do sistema.

### Recomendação do Claude (o Heitor: "Sim para o site")

- **SI1 — o texto fala o sistema adaptado**: Documentos, Ficha de saúde, PDV,
  Oportunidades; nenhum cargo como se fosse fixo ("a recepção" vira "a
  equipe", "quem atende"). "Clínica de estética" fica: é o mercado, não a
  rede.
- **SI2 — o app da cliente diz o que ganhou**: aceita o plano de tratamento
  pelo celular, agenda as sessões do plano e do pacote, assina tudo de uma
  vez. Continua sem prometer o que ele não faz (pagar). A Auditoria entra no
  "Cada um vê o seu": "e tudo o que se faz fica registrado".
- **SI3 — as telas são fotografadas de novo** no fim do plano, com o sistema
  adaptado (a câmera da Aurora monta o que for preciso: PDV, plano aceito).

### Bloco no plano: Site

Está no PLANO DE ADAPTAÇÃO, "Bloco: Site".

## O PLANO DE ADAPTAÇÃO

O Heitor, 13/11: "eu quero que os resultados da revisão de cada modulo
constituam um plano de revisão e adaptação do sistema pra se adequar ao que
for revisado aqui. No final da revisão, você vai rodar esse plano e GARANTIR
que o sistema todo funcione."

**Como se monta:** ao fechar cada módulo, o que foi decidido vira um bloco
aqui, com itens numerados (o mesmo número da diferença: E1, E2…). Durante a
revisão, só se escreve o plano. Nada se implementa.

**Como se executa (só no FIM da revisão, quando o Heitor mandar):**
1. Item por item, na ordem dos blocos, respeitando as dependências marcadas.
2. Cada item segue o TDD: o teste nasce antes, é visto falhando, depois vem o
   código. A regra do módulo em `docs/regras/` é reescrita com as palavras do
   Heitor anotadas aqui. Teste que existe e contraria a decisão muda, porque a
   regra mudou; ele é citado no commit.
3. **O dado gravado não importa** (o Heitor, 13/11: "Não se preocupa com o
   que já está gravado, porque a gente vai fazer um wipe total do banco de
   dados antes do lançamento"). Nada de migrar, converter ou preservar dado
   antigo (os fornecedores que viram marcas, as "Unidade: X" gravadas…): o
   plano muda o esquema e o código, sem backfill. A mudança destrutiva no
   banco continua avisada ao Heitor antes de aplicar.
4. **"O sistema todo funciona"** quer dizer, no fim, tudo verde:
   - typecheck e lint;
   - o vitest inteiro;
   - a suíte E2E completa contra o build (GitHub Actions);
   - um passeio pelas telas de cada módulo revisado, conferindo o que o
     Heitor disse que devia fazer.
   Falha não fica para trás: corrige-se e roda-se de novo até passar.

**Andamento** (o plano começou em 13/11, pelo PDV — o Heitor aprovou o desenho:
"implementa lá e se eu achar que precisa mudar algo te aviso"):
- ✅ PDV fase 1 — PDV1, PDV2 e PDV3 para o atendimento; CX1 só para a comanda
  (a parcela do crediário ainda não); CX3.
- ✅ PDV fase 2 — a venda nova no PDV (PDV5, PDV6), o "Vender" da ficha sai e o
  do inbox leva ao PDV (PDV7).
- ✅ PDV fase 3 — a comanda do plano no aceite (PDV4 / PT1a–PT1c); sai o "Fechar
  checkout"; o plano é venda quando é recebido.
  Do PT1 ficam para o bloco do Plano de tratamento: o aceite pelo app e o
  aviso à equipe (PT1b), a página do plano com os quatro passos (PT1a), o
  [Agendar] em cada sessão e o "Agendar todas" (PT1d — hoje as sessões do
  plano aceito se agendam pelo "+ Agendar" da agenda, que as oferece), PT1e,
  PT1f e PT3.
- ✅ PDV fase 4 — o Fechamento do dia no PDV (CX4–CX6): a conferência por
  forma (Registrado × Conferido × Diferença), dois avisos, os detalhes
  recolhidos; as taxas, a venda sem taxa e o CSV do fechamento no
  Financeiro; os textos da fila do checkout ("Planos propostos").
  Fica: o item "Fechamento do dia" do menu não se acende sozinho (o menu
  compara só o caminho, e o PDV acende no lugar).
- ✅ PDV fase 5a (14/11) — o crediário como forma (PDV8) e a parcela no PDV
  (o resto do CX1): as formas em blocos em toda tela que vende ou recebe, o
  Crediário e o A receber ao lado dos meios, a entrada com a forma dela, a
  comanda que diz "Crediário"; o PDV mostra o que a cliente tem em aberto e
  recebe a parcela pedindo a forma; a baixa da receita no Financeiro pede a
  forma sempre (a parte da forma do CX2). Fica: o crediário no recebimento
  do atendimento avulso (ele grava um lançamento só).
- ✅ PDV fase 5b (14/11) — vários itens numa comanda e os pontos dentro dela
  (FD2a–FD2c): na comanda do atendimento se acrescenta o produto de Venda
  direta com a quantidade (e se tira antes de receber); ele entra no total,
  sai do estoque da unidade pelos lotes ao receber, junto do atendimento e
  na mesma forma, e o estorno o devolve como a venda de produto já fazia. Os
  pontos e o voucher valem sobre o total da comanda do atendimento e também
  na "Nova venda" (produto, pacote, procedimento), à vista; o ponto nasce
  quando a comanda é paga, pelo valor pago, e o estorno tira o que aquela
  comanda deu. A ficha diz que o voucher se usa no PDV; a Fidelidade diz "No
  PDV, ao receber". Fica: os pontos na comanda do PLANO (o receber do plano
  é outra tela, e "sem forçar" não coube) e o crediário no recebimento do
  atendimento avulso (ele grava um lançamento só).
- ✅ Bloco Procedimentos (14/11) — PR1/PR6, PR2, PR3; e do bloco Pacotes,
  PC1 e PC6: o catálogo, as categorias e os pacotes são de quem tem
  Procedimentos em Gerenciar, e só isso (o portal da unidade gerencia o
  catálogo; quem só vê consulta); "Permitir auto agendamento" e "Ficha de
  atendimento"; o preço do pacote nasce com a soma e se altera. PR4/PR5 e o
  resto do Pacotes (PC2, PC7–PC10) esperam a revisão de Documentos. A
  comissão do procedimento segue com quem é da rede (é do financeiro).
- ✅ Bloco Estoque (14/11) — E1/E5, E4/E5, E6/E3, E2, E10, E14 e E15:
  Categorias, Marcas e Fornecedores (criar, renomear, excluir; quem tem o
  Estoque em Gerenciar), o campo com busca e "+ Nova …", Insumo e Venda
  direta em checkbox (o `products.uso` de antes, que o PDV lê), a marca e o
  fornecedor na entrada (não no produto) e os três filtros. Ficaram de fora
  **E11 e E13**: dependem do bloco Equipe (a pessoa em mais de uma unidade) — entraram em 15/11 (abaixo).
  Regra em `docs/regras/atendimento.md` §9.5.
- ✅ Bloco Tags (14/11) — T1–T4, CL1–CL3, AG2 e MK2: a tag de unidade sai do
  sistema. Saíram o gatilho da "Unidade: X" e toda leitura dela como "a
  unidade da cliente"; onde a unidade importa (as novas clientes por unidade,
  o "Por filial", o "Reativar" da unidade) vale a cliente ATENDIDA nela
  (agendamento não cancelado), e a clínica inteira conta todas (A26 junto).
  A origem não vira tag (conversa de anúncio, oportunidade, importação); a
  ação da automação é "Adicionar tag", só adiciona, com as tags da rede. A
  lista de Clientes é a da rede nos dois portais (sem unidade na linha, sem
  filtro nem contador por unidade, a última visita na rede; a busca "fora da
  unidade" saiu); o Agendar do card e do inbox escolhe a unidade numa caixa
  que só aparece com mais de uma; o público da campanha e o "Buscar
  clientes" não têm unidade, e "Tags do CRM" virou "Tags". A trava:
  `tests/tags-so-quem-marca.test.ts`. Fica: MK1/AU1 (outro bloco); as
  "Unidade: …" já gravadas ficam como tags comuns (o banco é zerado antes do
  lançamento). Regras em `crm-inbox.md`, `automacoes.md`, `indicadores.md`.
- ✅ Bloco Fidelidade, FD3 (14/11) — "pontos só na unidade" saiu: o saldo é
  um só, da rede, e o ponto ganho numa unidade se usa em todas (desconto no
  pagamento e no PDV, troca pela equipe e pelo app, ajuste, voucher trocado
  em outra unidade). Saíram a escolha "Onde os pontos valem"
  (`loyalty_configs.scope_per_branch`, dropada), o saldo por unidade
  (`saldos_por_unidade`, e a linha por unidade da ficha e do app) e a unidade
  das contas do saldo (`saldo_de_pontos`, `pontos_expirando`,
  `fidelidade_a_expirar`); com eles, o "Onde o bônus pode ser usado" (H10) e
  a C64. O `branch_id` do lançamento fica, como o fato de onde aconteceu.
  Migration `20261114900001` (destrutiva, "aplica e anota"). A trava:
  `tests/fidelidade-saldo-da-rede.test.ts`. Regra em `fidelidade.md`.
- ✅ Bloco Financeiro (14/11) — FI1–FI8: o Financeiro dos dois portais virou
  cinco abas (`?aba=`), abrindo no Resumo — o que entrou, o que saiu, o
  resultado e "O que vem pela frente" (a receber da cliente e da operadora, a
  pagar, o fluxo de caixa); A receber (todo o em aberto, as vencidas
  primeiro, "Pagar", "Remarcar vencimento", "Só as vencidas" e as parcelas da
  operadora); A pagar (toda conta em aberto); Movimentações (o extrato, o
  estorno, o recibo, a devolução, o CSV, o CSV do fechamento e os avisos das
  taxas); Comissões com a mesma barra. O "Crédito para cliente" saiu do topo
  (o "Conceder crédito" da ficha, aba Financeiro, já existia); os links
  antigos (`?aberto=`) levam à aba nova. Saiu a política "Operacional acessa
  financeiro da filial" (migration `20261115000001`, destrutiva, "aplica e
  anota"). Nada de recurso novo. Regra em `vendas-financeiro.md` §9.6.
- ✅ Bloco Prontuário (14/11) — PR1a, PR1b, PR2a, PR2b, PR2c e PR3: a foto do
  atendimento aparece no registro dele, na aba Prontuário (abre grande, o
  momento — que agora se grava —, "Enviar à cliente"/"Tirar do app",
  excluir só marca); "Anexos clínicos" no Prontuário (exame, laudo,
  receita, foto, termo), e a aba Documentos com o comum; o aviso dos anexos
  que a permissão não abre foi junto. "Acrescentar anotação" no concluído
  (texto datado, com o nome, que não se edita nem se apaga) e a correção
  que guarda a versão de antes ("Editado por X em dd/mm — ver a anterior");
  as duas no pacote LGPD. "Ficha de saúde" em todo texto que se lê (e no
  nome da ficha da rede). Migrations `20261115100001` (as tabelas
  `prontuario_anotacoes` e `prontuario_versoes`, o gatilho que as tranca, a
  função da correção, `client_documents.momento`), `20261115100002` (o nome
  "Ficha de saúde") e `20261115100003` (a ficha só muda com a resposta).
  Regra em `atendimento.md` §9.4.
- ✅ Bloco Documentos, leva 1 (14/11) — DC1, DC1b, DC2 e DC4 (com PR4/PR5,
  PC7/PC8 e PC9a): os cinco tipos (Termo, Contrato do procedimento, Contrato
  de plano, Contrato de pacote e o novo Documento) em Configurações →
  Documentos; o contrato de pacote, um só ativo, com "Tornar ativo" e as
  variáveis `pacote.*`; toda rede com o contrato de pacote padrão; no
  procedimento, "Termo de consentimento", "Contrato" (só do avulso) e "Outros
  documentos" (quantos quiser: Documento, Termo ou Contrato do procedimento
  da rede); sai o "quando nasce" — todo documento do atendimento avulso nasce
  ao agendar, e o check-in e o início não emitem mais; a sessão de pacote
  não pede documento (os abertos dela saem ao ligar ao pacote). Migration
  `20261115200001` (destrutiva: sai `document_templates.moment`). Regra em
  `documentos.md`. **Fica para a leva 2:** DC3/AG1/PC10 (o link único e uma
  assinatura para todos), DC1c/PC9b (o pop-up do pacote e do plano puxando os
  documentos dos procedimentos) e PC2 (a venda do pacote emitir o contrato de
  pacote e os documentos dele — e com isso `pacote.*` ganha valor ao montar);
  e, do DC4, "o do pacote, na venda" e "o do plano, na criação" (hoje os do
  plano seguem nascendo no checkout).
- ✅ Bloco Documentos, leva 2 (14/11) — DC3/AG1/PC10/CA4, DC1c/PC9b (o
  pacote) e PC2: um link por cliente e momento (o agendamento, o pacote
  vendido, o plano) com todos os abertos prontos dele; a cliente vê a lista,
  abre cada um, marca o aceite que diz os títulos e assina UMA vez — no link,
  no aparelho entregue na clínica e no app ("Assinar todos"); cada documento
  com a sua evidência, o seu hash, o seu PDF e o seu QR; o de "faltam dados"
  fica de fora e a tela diz o que falta. A segurança do link vale para o
  grupo (CPF ou nascimento, tentativas, uso único, 7 dias). No pop-up do
  pacote, o contrato de pacote e os documentos puxados dos procedimentos,
  cada um com "Excluir". A venda do pacote emite o contrato de pacote
  (`pacote.*` e `pagamento.*`) e os puxados que ficaram, e NÃO espera a
  assinatura (princípios 2 e 6 — o "assinatura antes do dinheiro" foi dito do
  plano); o "Bloqueia" do documento do pacote trava o início de cada sessão
  dele; cancelar o pacote cancela os abertos. Migrations `20261115300001`
  (destrutiva: sai a UNIQUE de `document_sign_links.token_hash`, e
  `pacote_salvar` é recriada com um parâmetro a mais) e `20261115300002`.
  Regra em `documentos.md` e `vendas-financeiro.md`. **Fica para o bloco
  Plano:** o pop-up do PLANO com os documentos puxados (PC9b no plano) e, do
  DC4, "o do plano, na criação" — os do plano seguem nascendo no checkout
  (o link e a assinatura juntos já valem para eles).
- ✅ Bloco CRM (14/11) — CR1, CR2; e do bloco Relatórios, RL2: "Contato" (a
  pessoa) e "Oportunidade" (o card) em todo texto que se lê — o quadro ("Nova
  oportunidade", "Editar oportunidade", "N oportunidades no funil"), o inbox,
  a atribuição de anúncio do Marketing, os Relatórios e o dashboard, a
  importação, o escopo do CRM no cargo, os avisos e erros das actions (e o
  "Não consegui ___" do `ler`/`gravar`), a pergunta do cadastro ("É a mesma
  pessoa do contato X?"), a descrição da ferramenta do Copilot e o prompt
  dele (usa só os dois nomes). O card do quadro diz "Cadastrar cliente" e
  abre "Cadastrar como cliente", como o inbox. A aba "Funil comercial" virou
  "Oportunidades" (a tela e os relatórios liberados do cargo); a chave
  `comercial` ficou (só o rótulo muda: sem migrar dado nem quebrar link). O
  nome no código e no banco (`leads`, `lead_events`) ficou; nenhuma função
  do banco devolvia texto com "lead" (conferido no `pg_proc`), então não há
  migration. A trava: `tests/oportunidade-no-texto.test.ts`. Regras em
  `crm-inbox.md` §9.2.1 e `indicadores.md`.
- ✅ Bloco Plano de tratamento, leva 1 (14/11) — PT2 (monta quem ATENDE na
  unidade, sem o Prontuário; a anotação clínica segue dele; "Novo plano" na
  ficha e em Tratamentos, "Montar plano desta avaliação" na concluída), PT1a
  (a página do plano com os quatro passos), PT1d ([Agendar] em cada sessão e
  "Agendar todas"), PT1e (conferido e provado: a sessão não cobra, a parcela
  vencida no PDV) e PT1f (Tratamentos filtra pela situação). Ficam para a
  leva 2: PT1b (o aceite pelo app e o aviso à equipe), PT1c (o contrato com o
  pagamento no PDV, a assinatura antes do dinheiro), PT3, os documentos do
  plano no pop-up e nascendo na criação, os pontos na comanda do plano.
- ✅ Bloco Plano de tratamento, leva 2 (14/11) — PT1b (a cliente aceita pelo
  app, na página do plano; a equipe é avisada pela permissão: Agenda, Caixa
  ou Financeiro em Gerenciar na unidade, e quem atende o plano), PT1c (o
  contrato de plano nasce no PDV com a forma escolhida; o PDV não recebe sem
  ele assinado ou dispensado), DC1c/PC9b no plano (os documentos puxados na
  página do plano, cada um com "Excluir", guardados no plano), DC4 do plano
  (os termos e os outros nascem no ACEITE — decisão pelos princípios, ver o
  DEVLOG; o contrato, com o pagamento), PT3/CA2/CA3 (a página do plano no
  app: as sessões, os pagamentos, os documentos e o "Agendar"; a sessão de
  plano ou de pacote se agenda pelo app sem o "Permitir auto agendamento") e
  FD2a/FD2b na comanda do plano (os pontos e o voucher no à vista; o ponto
  nasce do que foi pago).
- ✅ MK1, AU1 e RL1 (14/11) — a campanha é Imediata ou Agendada (numa data e
  hora, ou todo ano numa data, que sai no dia a partir das 09:00 e segue
  ativa); o tipo "Automática" saiu, e a tela da campanha diz que os gatilhos
  de cada cliente são modelos nas Automações (o banco não aceita mais o tipo
  nem o gatilho; nenhuma campanha existia para converter). Os modelos novos:
  vencimento de pacote ("Buscar clientes" com o pacote vencendo daqui a N
  dias), confirmação, cancelamento e pontos de fidelidade — em rascunho, no
  canal que a rede tem. A aba Vendas lista as comandas (a coluna "Comanda", o
  "Atendimento avulso", o crédito na clínica como linha e fora do "Total
  vendido"; o filtro "Créditos"; o CSV com a comanda).
- ✅ Bloco Estoque, E11 e E13, com o EQ1d da Equipe (15/11) — quem cadastra
  produto é quem tem o Estoque em Gerenciar, e só isso: a configuração "Quem
  cadastra e edita os produtos" (A unidade × Só a rede, a C63) saiu, com a
  coluna `tenants.catalogo_de_produtos` (nenhuma rede tinha "Só a rede"). A
  unidade do estoque inicial segue as unidades da pessoa: uma só, escrita e
  travada; mais de uma, a lista só com as dela (a do endereço já escolhida);
  a rede inteira, todas. O estoque inicial (lote, validade, nota, custo,
  observações, marca e fornecedor, como estava) se divide entre as unidades
  ("Dividir com outra unidade"), e o produto com as linhas nasce numa
  transação só (`produto_cadastrar`): uma linha recusada e nada fica. Regra em
  `atendimento.md` §9.5.
- ✅ Bloco Fichas, FC1 (15/11) — Configurações → Fichas diz "Fichas de
  atendimento" (o título da seção, "Nova ficha de atendimento", o vazio, as
  dicas de editar e excluir, o construtor: "Nome da ficha de atendimento",
  "Criar/Salvar ficha de atendimento") e "Ficha de saúde" (o construtor dela
  diz "Salvar ficha de saúde"). O resto ficou. A trava:
  `tests/ficha-de-saude-no-texto.test.ts` ("FC1").
- ✅ Bloco Vocabulário (as telas) e Bloco Cargos (16/11) — PO2, CA1, CG1–CG3,
  e V0/V1/V2 nas telas: "clínica" e "filial" saíram de toda tela, aviso,
  e-mail, mensagem de erro e da política de privacidade (é "a rede", o nome
  dela, "a equipe" ou "a unidade"); nenhum cargo como se fosse fixo ("a
  recepção", "a gerente" → quem tem o módulo); "Recebimentos" é "PDV" e
  "Termos e contratos" é "Documentos"; "ficha do procedimento" fora das
  Configurações é "ficha de atendimento"; o "Crédito na clínica" da equipe é
  "Crédito interno" (no app, "Seu crédito"); o crediário é "Crediário" / "no
  crediário". A rede de uma unidade não troca mais "rede" por "clínica": o
  rótulo que é só a rede é o nome dela. Os textos das funções do banco, pela
  migrations `20261116200001` e `20261116200002` (só o corpo das funções). As travas:
  `tests/vocabulario-no-texto.test.ts` e `tests/vocabulario-de-uma-unidade.test.ts`.
  Fica para a próxima: as regras (`docs/regras/`), o CLAUDE.md e os nomes
  internos do código (`filial`, `falaDaRede`, `recusaDaConfigDaClinica`,
  `aClinicaDoEndereco`, `/auth/clinicas`…).

### Bloco: Estoque

| # | O que muda | Depende de |
|---|---|---|
| E1/E5 | A lista que hoje se chama "Fornecedores" vira **Marcas**. Cadastro de **Fornecedores** novo, igual ao de marcas (texto livre) | — (sem migrar dado: o banco será zerado antes do lançamento) |
| E4/E5 | Categorias, marcas e fornecedores: criar, renomear, excluir. Quem pode: quem tem o Estoque em **Gerenciar**, e só isso (ser da rede deixa de contar). Hoje categoria não renomeia | — |
| E6/E3 | Categoria, marca e fornecedor escolhidos numa lista **com campo de busca e autocomplete** | — |
| E2 | "Onde está disponível": **checkbox** Insumo e Venda direta, no lugar de Insumo / Revenda / Os dois | — |
| E10 | O cadastro do produto **não tem** marca nem fornecedor. Sai o "fornecedor de costume" e sai o segundo fornecedor do estoque inicial | E1/E5 |
| E11 | Estoque inicial como está (lote, validade, nota, custo, observações), **dividido entre as unidades** ✅ 15/11 | E13 |
| E14 | A **Entrada** (e o estoque inicial) pede **marca e fornecedor** | E1/E5 |
| E15 | Filtros da tela: **categorias, marca, fornecedores**. Marca e fornecedor mostram os produtos que têm alguma entrada daquela marca ou fornecedor | E14 |
| E13 | **Quem cadastra produto:** quem tem o Estoque em Gerenciar. Sai a regra "catálogo só da rede × as unidades também". Quem é de uma unidade só: a unidade vem preenchida e travada. Quem é de mais de uma: a lista mostra só as unidades dela ✅ 15/11 | **Equipe** (a pessoa em mais de uma unidade) |
| — | Mantém: nome, SKU automático, código de barras (digitado ou leitor), categoria, embalagem (lista fixa), conteúdo da embalagem, preço e comissão de venda, estoque mínimo, aviso de nome repetido. A tela geral do estoque, a saída no atendimento, a transferência entre unidades, a perda, o ajuste, os lotes, a validade e o aviso de mínimo | — |

### Bloco: Procedimentos

| # | O que muda | Depende de |
|---|---|---|
| PR1/PR6 | Categorias de procedimento (criar, renomear, arquivar) **e** o próprio procedimento (criar, editar, ativar/desativar): quem tem Procedimentos em **Gerenciar**, e só isso. Sai a exigência de ser da rede (`assertRede`, `quemGerencia`) | — |
| PR2 | "Visível no app do cliente" → **"Permitir auto agendamento"** (o rótulo e a dica) | — |
| PR3 | "Ficha" → **"Ficha de atendimento"**, a mesma lista | — |
| PR4 | (Revisto no PC7) Mantém o campo **"Termo de consentimento"** e o campo **"Contrato"** (este só no atendimento avulso) e acrescenta **"outros documentos"**: quantos quiser, de qualquer documento criado ou anexado no sistema ✅ 14/11 (Documentos, leva 1) | PC8; a revisão de **Documentos** |
| PR5 | (Revisto no PC7) Termo e contrato continuam papéis específicos; o que muda nos documentos fica para a revisão de Documentos ✅ 14/11 (Documentos, leva 1) | a revisão de **Documentos** |
| — | Mantém: a tela, nome, categoria, duração, pontos de fidelidade, descrição, unidades, salas, insumos, quem realiza, comissão | — |

### Bloco: Pacotes (e os documentos de procedimento, pacote e plano)

| # | O que muda | Depende de |
|---|---|---|
| PC1 | O preço do pacote **já vem com a soma** dos procedimentos adicionados (sessões × preço de tabela) e pode ser alterado. Hoje nasce vazio | — |
| PC6 | Criar e editar pacote: quem tem Procedimentos em **Gerenciar**, e só isso (sai a exigência de ser da rede) | — |
| PC7/PC8 | **No procedimento:** "Termo de consentimento" (opcional), "Contrato" (opcional, só no atendimento AVULSO) e "Outros documentos" (opcional, quantos quiser, qualquer documento criado ou anexado no sistema) ✅ 14/11 (Documentos, leva 1) | a revisão de **Documentos** |
| PC9a | **Contrato de pacote**, novo: o equivalente do contrato de plano, um modelo da rede à parte, preenchido com os procedimentos, as sessões e o pagamento de cada pacote vendido. O contrato de plano fica como está ✅ 14/11 (o modelo, as variáveis e o padrão; preencher na venda é a leva 2) | a revisão de **Documentos** (as variáveis do pacote) |
| PC2/PC7 | **Na venda do pacote,** a cliente assina UMA vez: o contrato de pacote e os documentos puxados que ficaram (PC9b/PC10). As sessões do pacote não emitem documento de novo. Hoje cada sessão emite o termo e o contrato do procedimento — a sessão de pacote já não pede documento ✅ 14/11; a venda emite ✅ 14/11 (leva 2; não espera a assinatura — o "Bloqueia" trava a sessão) | PC7, PC9a |
| PC9b/PC10 | **No pop-up de criação do pacote e do plano,** logo abaixo da parte do termo e do contrato: os documentos puxados dos procedimentos (o termo de cada procedimento diferente e os outros documentos deles; o contrato do procedimento NÃO), cada um com excluir — ✅ 14/11 no pacote (leva 2); no plano ✅ 14/11 (Plano, leva 2) | PC7; **Plano de tratamento** |
| PC10 | **Um link só, uma assinatura:** os documentos do pacote ou do plano vão à cliente num link único, e uma assinatura assina todos de uma vez. Hoje é um link por documento e uma assinatura por documento — ✅ 14/11 (leva 2) | a revisão de **Documentos** |
| — | Mantém: nome, procedimentos e sessões de cada um, validade em dias, "À venda", comissões de venda e de execução, Vendas → Pacotes (não aparece no Estoque) | — |

### Bloco: Tags (o sistema inteiro)

| # | O que muda | Depende de |
|---|---|---|
| T1 | Sai o gatilho `trg_appointment_unit_tag` ("Unidade: X" a cada agendamento) e toda leitura da tag como unidade: campanhas e automações por unidade, novas clientes por unidade, "Reativar", a lista de Clientes da unidade, o Agendar (`unidadeDaTag`) | o que entra no lugar de "a unidade" nessas telas: revisão de **Clientes**, **Agenda**, **Marketing**, **Automações**, **Relatórios** |
| T2 | A conversa nascida de anúncio não ganha tag da origem | — |
| T3 | A Importação não transforma a coluna "Origem" em tag | — |
| T4 | A ação de automação vira **"Adicionar tag"**, com qualquer tag registrada no sistema | **Automações** |
| — | Uma trava (teste) de que nenhum caminho do sistema grava tag sem ser a pessoa ou a ação "Adicionar tag" que a rede montou | — |

### Bloco: Agenda

| # | O que muda | Depende de |
|---|---|---|
| AG1 | **Documentos sempre num link só:** todo envio de documentos à cliente (o atendimento avulso, o pacote, o plano) vai num link único; ela visualiza todos e assina UMA vez, e a assinatura vale para todos os documentos do link. Hoje: um link e uma assinatura por documento — ✅ 14/11 (leva 2) | PC10; a revisão de **Documentos** |
| AG2 | **O "Agendar" do inbox** tem uma caixa de seleção da unidade, simples. Sai a unidade escolhida pela tag "Unidade: X" (`unidadeDaTag`, `inbox-lead-panel.tsx`) | T1 |
| — | Mantém: a tela da agenda e as funções. Ficam como estão, pelas regras já existentes: D20 (Gerenciar com "só os meus" remarca o próprio), H3 (a remarcação e a confirmação), a sessão de pacote e de plano sem documento (PC2), o "Atende" por unidade | **Equipe** (a pessoa em mais de uma unidade) |

### Bloco: Clientes

| # | O que muda | Depende de |
|---|---|---|
| CL1 | Sai a unidade da coluna esquerda (a cliente é da rede) | — |
| CL2 | Sai o filtro "Unidade" da lista e o contador de ativas por unidade | T1 |
| CL3 | **O portal da unidade vê todas as clientes da rede** (sai `getCachedBranchClients` pela tag; a busca "fora da unidade", A17 da 8ª, deixa de existir). Pela mesma regra, a "última visita" da lista é a da cliente na rede, não só naquela unidade | T1 |
| — | Mantém: a página, a ficha e as abas | — |

### Bloco: Vendas e PDV

| # | O que muda | Depende de |
|---|---|---|
| PDV1 | **O PDV**: a tela de vender e de controlar as vendas e os pagamentos. Todo pagamento de venda passa por ele, seja do que for | o desenho da tela, mostrado ao Heitor antes de implementar |
| PDV2 | **Uma venda, uma comanda**: o atendimento avulso, o pacote, o plano, a venda de produto — cada um na sua comanda. Na comanda do atendimento se acrescenta o produto de Venda direta que a cliente leva ("na saída ela levou um sérum") ✅ fase 5b (14/11) | PDV1 |
| PDV3 | **Iniciar o atendimento** (clicar no horário na agenda e iniciar, por quem tem a permissão) gera a comanda e o atendimento de quem vai atender. Pagar antes ou depois é só a ordem do trabalho. Agendar, confirmar e remarcar não geram comanda; falta e cancelamento não têm comanda | PDV2 |
| PDV4 | ~~**Plano de tratamento**: a comanda nasce ao iniciar o PRIMEIRO atendimento do plano.~~ **Revisto no Plano de tratamento (PT1):** a comanda do plano nasce no ACEITE, com o valor inteiro. Sai o "Fechar checkout" | PDV2; **Bloco: Plano de tratamento** |
| PDV5 | **Pacote**: vendido como um produto, na hora, pelo PDV | PDV2 |
| PDV6 | **Produto**: o PDV vende o que está marcado como Venda direta | E2 |
| PDV7 | Sai o **"Vender" da ficha**; o do **inbox** leva ao PDV. Sai a cobrança da conclusão do atendimento como porta própria (vira a comanda). ✅ a janela de pagamento da tela do atendimento e o `?receber=1` saíram 16/11: o "Receber no PDV" leva à comanda | PDV1–PDV3 |
| PDV8 | **Não existe pagamento sem forma de pagamento** (o Heitor, 13/11: "sempre tem que ter forma de pagamento, o crediario é uma forma de pagamento, não existe pagamento sem forma de pagamento"). O **Crediário** é uma das formas, ao lado de Pix, Dinheiro, Débito, Crédito e Crédito na rede: escolhido, a venda fica registrada como Crediário. Se houver entrada, ela pede a forma dela. Sai o "sem entrada, não precisa" (`rotuloDoMeioNoCrediario`, o `metodo: ''` de `EntradaDoPagamento`, o `pagamento.metodo` vazio nos documentos, que passa a dizer "Crediário"), e sai o "Meio de pagamento (opcional)" do "a receber". Quando o dinheiro entra (a parcela no PDV, CX1, ou a baixa no Financeiro, CX2), a forma é pedida, sempre. ✅ fase 5a (14/11) | PDV1, CX1, CX2 |
| — | Mantém, dentro da comanda: o crediário (entrada + parcelas), o "a receber", o cartão em N vezes, o desconto, "Quem vendeu", o estorno e a devolução, as comissões | — |

### Bloco: Caixa (recebimentos e fechamento do dia)

A regra: **o que a cliente paga na frente de quem está no balcão passa pelo
PDV; o resto é do Financeiro.**

| # | O que muda | Depende de |
|---|---|---|
| CX1 | **O PDV recebe** toda comanda e também a **parcela do crediário** que a cliente veio pagar: abrir a cliente no PDV mostra as parcelas em aberto dela, e recebe-se ali. ✅ a comanda na fase 1, a parcela na fase 5a (14/11) | PDV1–PDV3 |
| CX2 | **O Financeiro** tem a lista de tudo que falta receber, de todas as clientes, e dá baixa só no que entra sem passar pelo balcão (a transferência que caiu na conta). A baixa pedindo a forma sempre: ✅ fase 5a (14/11); a lista: ✅ FI3 (14/11) | — |
| CX3 | Os **"Concluídos a receber"** viram as **comandas abertas** do PDV (sai a lista à parte na agenda, no Fechamento e na ficha). ✅ 16/11: a folha da agenda e a ficha levam à comanda no PDV (a ficha mostra só o resumo das comandas abertas) | PDV3 |
| CX4 | **O Fechamento do dia mora no PDV** ("Fechar o dia"): uma linha por forma de pagamento, **o que o sistema registrou × o que foi conferido**; o fundo de troco segue opcional na linha do dinheiro | PDV1 |
| CX5 | **Os avisos do Fechamento** ficam dois: **"há comanda aberta"** e **"entrou dinheiro depois do fechamento"**. "Por quem recebeu" e os estornos do dia ficam como detalhe recolhido | CX4 |
| CX6 | **Vão para o Financeiro:** as taxas da maquininha estimadas, o que a operadora ainda vai depositar, a venda sem taxa cadastrada e a planilha da contadora (o CSV) | CX4 |
| — | Mantém: cada fechamento registrado (vale o mais recente), "Ainda não fechado", a rede vendo o dia de todas as unidades. Sem "abrir caixa" e sem sangria (se um dia a unidade trabalhar com muito dinheiro vivo, entra como opção) | — |

### Bloco: Financeiro

Nada de recurso novo: o que já existe, organizado pelas cinco perguntas de
quem cuida do dinheiro.

| # | O que muda | Depende de |
|---|---|---|
| FI1 | **Abas**: Resumo · A receber · A pagar · Movimentações · Comissões. Abre no Resumo. ✅ 14/11 | — |
| FI2 | **Resumo**: o período escolhido — entrou, saiu, resultado; embaixo, o que vem pela frente (a receber e a pagar dos próximos meses, o fluxo de caixa). ✅ 14/11 | FI1 |
| FI3 | **A receber**: das clientes (as atrasadas primeiro, com "remarcar vencimento") e da operadora do cartão (o que ela ainda vai depositar, vindo do Fechamento — CX6). A baixa do que entrou sem passar pelo balcão (CX2). ✅ 14/11 | FI1, CX2 |
| FI4 | **A pagar**: as despesas — lançar (avulsa, parcelada, recorrente, com as Contas), pagar, o que vence. ✅ 14/11 | FI1 |
| FI5 | **Movimentações**: o extrato com filtro; o estorno, o recibo, a devolução e o cancelamento de venda, o CSV da contadora; como aviso, as taxas da maquininha estimadas e a venda sem taxa cadastrada (vindos do Fechamento — CX6). ✅ 14/11 | FI1, CX6 |
| FI6 | **Comissões**: como hoje, como aba. ✅ 14/11 | FI1 |
| FI7 | **"Conceder crédito" vai para a ficha da cliente**, aba Financeiro, para quem tem o Financeiro em Gerenciar (como o "Trazer pacote de fora"). No topo do Financeiro fica só o "Novo lançamento". ✅ 14/11 | — |
| FI8 | **Sai a política antiga "Operacional acessa financeiro da filial"**: já não tem efeito (o Heitor, 13/11: "ok"). ✅ 14/11 (migration `20261115000001`) | — |
| — | Mantém: o período, o filtro de unidade na rede, quem vê o quê pelas permissões. Fora, por ser mais do que uma clínica pequena precisa: conciliação com o extrato do banco e plano de contas contábil completo | — |

### Bloco: Fidelidade

O programa fica como está (FD1); muda onde o ponto se usa e sai o saldo por
unidade.

| # | O que muda | Depende de |
|---|---|---|
| FD2a | **O desconto em pontos e o voucher se aplicam na comanda do PDV** — os dois caminhos que hoje existem fora dele (o pagamento do atendimento, a troca na ficha que vira desconto) passam a ser o PDV. ✅ fase 5b (14/11): na comanda do atendimento (sobre o total, com os produtos) e na "Nova venda" à vista; a comanda do plano ✅ 14/11 (Plano, leva 2) | PDV1–PDV7 |
| FD2b | **O ponto nasce quando a comanda é paga**, pela regra que já existe (por real ou por procedimento; o pacote vendido como produto pontua na venda; o produto pontua se a rede ligou). O estorno da comanda tira o que ela deu. ✅ fase 5b (14/11) | PDV1 |
| FD2c | **A tela de Configurações → Fidelidade** diz "No PDV, ao receber" no lugar de "Na recepção, ao confirmar o pagamento". ✅ fase 5b (14/11) | — |
| FD3 | **Sai "pontos só na unidade"**: o saldo é sempre um, da rede. Saem junto a escolha "Onde o bônus pode ser usado" e a C64. A coluna e o saldo por unidade no razão dos pontos saem das funções e da tela (banco zerado: não há saldo a migrar). ✅ 14/11 (migration `20261114900001`; o `branch_id` do lançamento fica como o fato de onde aconteceu) | — |
| — | Mantém: ganho por real ou por procedimento, o catálogo e os vouchers, o ajuste com motivo, a validade, os bônus, o prêmio da indicação, a troca pelo app — todos opcionais e desligados ao nascer | — |

### Bloco: Prontuário

| # | O que muda | Depende de |
|---|---|---|
| PR1a | **A foto do atendimento aparece no atendimento dela, na aba Prontuário** (miniatura que abre grande, o momento — antes/durante/depois —, "Enviar à cliente"/"Tirar do app"). Sai o "2 fotos em Documentos → Foto clínica"; o cartão vazio da tela do atendimento diz que a foto fica no prontuário ✅ 14/11 | — |
| PR1b | **"Anexos clínicos" na aba Prontuário**: exame, laudo, receita, foto e termo anexado sem atendimento — anexar, ver, apagar (só marca), enviar à cliente. A aba Documentos fica com o anexo comum (RG, comprovante, "outro"); o aviso de "anexos clínicos que o seu cargo não abre" vai junto ✅ 14/11 | — |
| PR2a | **Anotação depois do atendimento**: no atendimento concluído, "Acrescentar anotação" (quem tem o Prontuário em Gerenciar, com o alcance de hoje) grava um texto datado com o nome de quem escreveu (o do ctx, com a marca "via suporte"), que não se edita nem se apaga. Aparece no atendimento, na aba Prontuário, na ordem do tempo ✅ 14/11 | — |
| PR2b | **A correção guarda a versão de antes**: o "Editar registro" grava, antes de trocar, o que estava (evolução, intercorrência, ficha do procedimento), com quem e quando; o atendimento diz "editado por X em dd/mm — ver a anterior". Só o servidor grava; a versão não se altera (gatilho), como os acessos ✅ 14/11 | — |
| PR2c | **O pacote LGPD leva as anotações e as versões** ✅ 14/11 | PR2a, PR2b |
| PR3 | **"Ficha de saúde" em toda tela, mensagem e aviso** (a equipe, o app, o link, Configurações → Fichas, o Copilot): sai "pré-atendimento" e "anamnese" do texto que se lê. O nome no código e no banco fica ✅ 14/11 | — |
| — | Mantém: o registro de cada atendimento (evolução, intercorrência, ficha do procedimento, o lote), a ficha de saúde e o envio dela, os injetáveis, quem vê e o registro de quem abriu | — |

### Bloco: Documentos

Junta o que foi decidido em Procedimentos (PR4, PR5), Pacotes (PC2, PC7–PC10)
e Agenda (AG1) com o DC1–DC4.

| # | O que muda | Depende de |
|---|---|---|
| DC1 | **Os tipos**: Termo de consentimento, Contrato do procedimento, Contrato de plano, Contrato de pacote e Documento. O tipo novo "Documento" (editor ou PDF) usa as variáveis do termo; o Contrato de pacote, as do de plano trocando `plano.*` por `pacote.*` (procedimentos, sessões, validade) mais `pagamento.*`. Um contrato de pacote ativo por rede, trocado por "Tornar ativo", como o de plano ✅ 14/11 | — |
| DC1b | **O procedimento liga**: "Termo de consentimento" (opcional), "Contrato" (opcional, só no avulso) e "Outros documentos" (quantos quiser, do tipo Documento — ou termo/contrato já criados, a decidir na implementação pela regra do PC7: "qualquer documento criado ou anexado") ✅ 14/11 — decidido: Documento, Termo ou Contrato do procedimento da rede (os contratos de plano e de pacote não) | PR4, PC7 |
| DC1c | **O pacote e o plano**: ao criar, puxam os termos e os outros documentos dos procedimentos distintos (não o contrato deles), listados logo abaixo da seleção do termo e do contrato, cada um com "excluir"; o contrato é o de pacote / de plano. A venda do pacote (no PDV) emite os dele; a sessão de pacote e a de plano não emitem — a sessão de pacote e a de plano não emitem ✅ 14/11; o pacote (o pop-up e a venda) ✅ 14/11 na leva 2; o pop-up do plano ✅ 14/11 (Plano, leva 2: na página do plano, "Excluir" guardado em `treatment_plans.documentos_excluidos`) | PC8–PC10, PDV |
| DC2 | **Toda rede nasce com o contrato de pacote padrão** (`documentos_modelos_padrao`), ao lado do de plano ✅ 14/11 (semeado também nas redes que já existiam) | DC1 |
| DC3 | **Uma assinatura para todos, em todo canal**: o link único (um link por cliente e momento — o agendamento, o pacote, o plano —, com todos os documentos abertos dele), o aparelho entregue na clínica e o app. A cliente vê a lista, abre cada um, marca "li e concordo" (um aceite que diz os títulos) e assina uma vez. Cada documento ganha a sua evidência (a mesma imagem da assinatura, o hash DELE), o seu PDF e o seu QR. Documento com "faltam dados" não entra e a tela diz qual. O papel e o dispensar seguem por documento — ✅ 14/11 (leva 2) | AG1 |
| DC4 | **Sai "quando nasce"**: todo documento do atendimento nasce ao agendar (o gatilho no INSERT; sai o do check-in e a emissão do início); o do pacote, na venda; o do plano, na criação. "Bloqueia o início ou só avisa" fica, por documento. O contrato com `pagamento.*` segue pedindo o "pagamento combinado" antes ✅ 14/11 para o atendimento; "o do pacote, na venda" ✅ 14/11 (leva 2); "o do plano, na criação" ✅ 14/11 (Plano, leva 2): os termos e os outros nascem no ACEITE do plano, o contrato de plano no PDV com o pagamento (decisão pelos princípios — DEVLOG) | — |
| — | Mantém: o editor e as versões, o PDF pronto, "faltam dados", o responsável da menor, o papel, o dispensar com motivo, o PDF assinado com evidências e o `/verificar`, a segurança do link (CPF ou nascimento, tentativas, uso único, 7 dias), o envio pela conversa (opção da rede), a tela Documentos só de leitura e o "só os meus" | — |

### Bloco: CRM

| # | O que muda | Depende de |
|---|---|---|
| CR1 | **"Contato" e "Oportunidade" em todo texto que se lê**: sai "lead" das telas (inbox, quadro, atribuição de anúncio, relatórios, importações), dos avisos e das respostas do Copilot. Um teste varre os textos da tela atrás de "lead" ✅ 14/11 | — |
| CR2 | **"Cadastrar como cliente"** no quadro também (era "Converter em cliente") ✅ 14/11 | — |
| — | Mantém: o inbox, o quadro, o funil e as origens, o "só os meus" pela pessoa ou pela conversa, os números por cargo. Já entram por outros blocos: o "Agendar" com a caixa de unidade (AG2), o "Vender" levando ao PDV, as tags que o sistema punha sozinho (Tags) | AG2, PDV, Tags |

### Bloco: Plano de tratamento

| # | O que muda | Depende de |
|---|---|---|
| PT2 | **Monta quem atende, sem permissão própria** (sai a exigência do Prontuário em Gerenciar): na avaliação (o editor na tela do atendimento) ou DEPOIS, com calma — "Novo plano" na ficha (Planejamento → Tratamentos) e no menu Tratamentos, e "Montar plano desta avaliação" na avaliação concluída (o plano fica ligado a ela). A anotação clínica dentro do plano continua pedindo o Prontuário ✅ 14/11. Revisto em 23/11: montar pede o Atendimento em Gerenciar (UM3) | — |
| PT1a | **A página do plano é o centro**, com os passos à vista: ① Aceite ② Documentos ③ Contrato e pagamento ④ Sessões (X de N agendadas/realizadas). Sai o "Fechar checkout" (os quatro passos numa tela só) ✅ 14/11 | — |
| PT1b | **"Aceitar plano" é só "quero fazer"**, sem pergunta de dinheiro — na clínica ou **pelo app** (a cliente recebe o plano, analisa e aceita; sai o "O aceite é feito na clínica"). Aceito, os documentos ficam prontos e a comanda do plano nasce no PDV com o valor INTEIRO (a soma das sessões). A equipe é avisada do aceite pelo app ✅ 14/11 (leva 2) | DC1–DC4, PDV |
| PT1c | **Os termos e os outros documentos** se assinam quando a cliente quiser — no app (até em casa), por link ou no aparelho da clínica. **O CONTRATO e o pagamento andam juntos, no PDV**: escolhe-se a forma (à vista, entrada + parcelas, cartão em N vezes; o desconto e "Quem vendeu") → o contrato sai com ela e a cliente assina → recebe-se. A assinatura vem antes do dinheiro; o PDV não confirma o recebimento do plano sem o contrato assinado ou dispensado (é a ordem do Heitor; o dispensar com motivo segue valendo) ✅ 14/11 (leva 2: o contrato nasce no PDV, com a forma) | PT1b |
| PT1d | **Agendar as sessões** a qualquer momento depois do aceite: [Agendar] em cada sessão e "Agendar todas" na página do plano (a janela da agenda já com a cliente, o procedimento e a duração), o "+ Agendar" da agenda (já oferece as sessões do plano) e o app ✅ 14/11 (o app fica no PT3) | — |
| PT1e | **A sessão não cobra nada**; a parcela com a clínica que venceu aparece no PDV (CX) ✅ 14/11 | CX |
| PT1f | **Tratamentos** (menu) filtra por situação: Proposto, Aceito (falta assinar), Falta pagar, Em andamento, Concluído, Cancelado ✅ 14/11 | PT1a |
| PT3 | **No app, a cliente vê TUDO do plano** — o plano, os pagamentos, as sessões abertas e realizadas, os documentos assinados — e **agenda as sessões em aberto**. A sessão de plano OU de pacote se agenda pelo app mesmo com o procedimento sem "Permitir auto agendamento" ✅ 14/11 (leva 2) | — |
| — | Mantém: as sessões com procedimento, preço e duração; "Cliente vai pensar"; a validade da proposta (só informação); o aviso de plano × avulso do mesmo procedimento; a sugestão do pacote equivalente; o cancelamento do plano por quem tem o Financeiro em Gerenciar; o "só os meus" | — |

### Bloco: Marketing

| # | O que muda | Depende de |
|---|---|---|
| MK1 | **A campanha é Imediata ou Agendada** (data e hora, ou a data de todo ano). Sai o tipo "Automática": cada gatilho dela (aniversário, lembrete de agenda N horas antes, pós-visita, vencimento de pacote, confirmação, cancelamento, pontos) vira um MODELO desligado nas Automações, com o mesmo aviso no celular — nada se perde. A frase "campanha × automação" das duas telas fica ✅ 14/11 | **Automações** |
| MK2 | **"Tags"** no público (era "Tags do CRM"); **sai o filtro "Unidades"** do público (as tags cobrem) | Tags |
| — | Mantém: o aviso no celular (o WhatsApp fica para o futuro), o público por gênero, tags, procedimentos já feitos e "sem visita há N dias", o "Revisar" com quantas recebem, ativar/pausar/arquivar, os Anúncios e os Templates, só no portal da rede | — |

### Bloco: Automações

| # | O que muda | Depende de |
|---|---|---|
| AU1 | **Modelos novos** em "Usar um modelo": vencimento de pacote, confirmação do agendamento, cancelamento, pontos de fidelidade (os gatilhos da campanha automática que sai — MK1). Nascem em rascunho; o canal é o que a rede tem. Cada um usa só fatos e passos do catálogo (`tests/automacoes-modelos.test.ts`) ✅ 14/11 | MK1 |
| T4 | A ação vira **"Adicionar tag"**, com qualquer tag registrada | Tags |
| — | Mantém: o editor de fluxo, os gatilhos e os passos, os modelos de hoje, o "antes de ligar", o silêncio e o teto, o ensaio, as execuções e as versões, só no portal da rede | — |

### Bloco: Relatórios

| # | O que muda | Depende de |
|---|---|---|
| RL1 | **A aba Vendas lista as comandas do PDV**: cada venda, do que for (atendimento avulso, pacote, plano, produto, crédito), com filtro por tipo; o CSV junto. O número continua vindo de `lib/metrics/` ✅ 14/11 | PDV |
| RL2 | **A aba "Funil comercial" se chama "Oportunidades"** (a aba, a dica na tela de Cargos, o texto da tela; sem "leads") ✅ 14/11 (só o rótulo: a chave `comercial` fica) | CR1 |
| — | Mantém: as outras abas, o período e a unidade, as abas por cargo, o escopo de unidade × rede, o Dashboard, as regras dos números | — |

### Bloco: Equipe

Mexe no coração da autorização (a abrangência de hoje é `users.branch_id`,
uma só, e `ctx.branchId`): pede o cuidado de arquivo compartilhado e AVISO ao
Heitor de que vale uma completa.

| # | O que muda | Depende de |
|---|---|---|
| EQ1a | **"Unidades"** no cadastro: "A rede inteira" (todas, inclusive as futuras) ou as marcadas, uma ou mais. Sai a abrangência rede OU uma unidade. A pessoa vê e opera só nas unidades dela (`alcancaUnidade`, os filtros das listas, a agenda, o PDV, as telas da unidade); com uma só, a tela se comporta como hoje ✅ 14/11 | — |
| EQ1b | **"Da rede" é quem tem "A rede inteira"**: a configuração da rede toda (H7), o portal da rede, a lista de quem abriu o prontuário. Quem tem duas unidades marcadas NÃO é da rede ✅ 14/11 | EQ1a |
| EQ1c | **"Atende" é uma caixa**: marcada, atende em todas as unidades dela (agenda, agendar, repasse, comissão, relatórios). Com mais de uma unidade, "Escolher em quais unidades atende" (fechado por padrão) abre a lista ✅ 14/11 | EQ1a |
| EQ1d | **A unidade pré-preenchida** dos cadastros (o produto do Estoque, E13: "Se a pessoa tiver mais de uma unidade, a lista mostra apenas as unidades dela") segue as unidades da pessoa ✅ 15/11 | EQ1a, E13 |
| — | Mantém: a lista e os filtros, o cargo, o horário, o registro no conselho, a senha temporária, a comissão, as regras da Admin da rede e do "cargo acima", o desativar com repasse | — |

### Bloco: Fichas

| # | O que muda | Depende de |
|---|---|---|
| FC1 | **"Fichas de atendimento"** (as dos procedimentos) e **"Ficha de saúde"** (a da cliente) em Configurações → Fichas: abas, botões, dicas. Junto com o PR3 (Prontuário) e o "Ficha de atendimento" do procedimento ✅ 15/11 | PR3 |
| — | Mantém: o construtor, os tipos de campo, o obrigatório, o "Mostrar só quando", uma ficha por procedimento, a ficha de saúde da rede (e o bloco de injetáveis), a validade e o envio | — |

### Bloco: Configurações

| # | O que muda | Depende de |
|---|---|---|
| CF1 | **As abas em grupos**: A rede (Geral, Unidades, Assinatura) · Equipe e acesso (Cargos, Suporte) · Atendimento (Fichas, Documentos) · Clientes (Tags, Fidelidade, Importações, LGPD) · Dinheiro (Comissões e taxas) · Conexões (Integrações) · Avançado (Ações em lote). Nada sai; a busca universal acompanha (`ABAS_DE_CONFIGURACAO`) ✅ 16/11 (`GRUPOS_DE_ABAS`; no portal da unidade, a aba Unidade fica em "A rede", ao lado de Geral) | — |
| CF2 | **"Eventos" vai para as Automações**, como "O que já aconteceu", ao lado das execuções (o mesmo módulo das Automações) ✅ 16/11 (`/admin/automacoes/eventos`; o caminho antigo leva lá) | — |
| CF3a | **Auditoria no menu** (Gestão, ao lado de Relatórios), só de leitura: quando, quem (com "via suporte"), o quê em português, o link do registro, a unidade; filtros por período, pessoa, tipo, unidade e cliente; CSV. Paginada no banco ✅ 16/11 (`/admin/auditoria` e `/[slug]/auditoria`, `/api/auditoria/csv`) | CF3b |
| CF3b | **O registro da auditoria**: uma tabela própria, que não se altera nem se apaga (gatilho, como os acessos ao prontuário), gravada pelo servidor; entra toda gravação que muda algo (criar, editar, cancelar, estornar, arquivar, mudar permissão ou configuração), a abertura do prontuário (os acessos de hoje), a entrada no sistema e o que o suporte fez. Nunca o conteúdo clínico. Guardada enquanto a rede existir. O nome de quem agiu sai do ctx ✅ 16/11 (`public.auditoria`, gatilhos por comando em 88 tabelas, `x-bellaris-ator` no cliente de serviço — migration `20261116000001`) | — |
| CF3c | **A Auditoria é só da Admin da rede** (o Heitor, 16/11: "Auditoria é só admin"; era "a 19ª linha da matriz de Cargos, ligada ao nascer só no Admin da rede; a rede dá a outro cargo se quiser") ✅ 16/11 (módulo `audit` fora da matriz e de `MODULE_GROUPS` — `MODULOS_SO_DA_ADMIN`; `assertAuditoria`; as linhas `audit` dos cargos saíram, migration `20261121500002`; o "Abriu o prontuário" volta ao filtro em todo portal) | EQ1 |
| — | Mantém: cada aba como está, a aba Unidade no portal da unidade, a configuração da rede toda só de quem é da rede (H7) | — |

### Bloco: Portais

| # | O que muda | Depende de |
|---|---|---|
| PO1 | **A pessoa de várias unidades** entra no portal da unidade (a primeira das dela, ou a última usada), com o seletor "Unidade: X ▾" no topo; trocar leva à MESMA tela na outra unidade (`lib/rotas`). O layout da unidade aceita qualquer unidade dela (hoje confere UMA). Quem tem "A rede inteira" segue no portal da rede ✅ 14/11 | EQ1 |
| PO2 | **Sai o "clínica" da rede de uma unidade** (`useFala`, `lib/unidades/vocabulario.ts`): onde a palavra é necessária, o NOME da rede; onde não é, nenhuma ✅ 16/11 (o rótulo que é só a rede — "Rede", "Da rede", "Toda a rede", o grupo "A rede" das Configurações — é o nome dela; a frase diz "rede"; "A rede inteira", o nome da abrangência, fica) | V1 |
| — | Mantém: os dois portais, as mesmas telas com o mesmo sufixo, o filtro de unidade na rede, o que é só da rede, o "Abrir unidade" do Dashboard, o esconder do que só serve com duas unidades | — |

### Bloco: Portal da cliente

| # | O que muda | Depende de |
|---|---|---|
| CA1 | **Sem "clínica" no portal e no app**: "Crédito na clínica", "Telefone da clínica", "A clínica enviou um documento", os avisos no celular — o NOME da rede no lugar ✅ 16/11 (o portal fala da equipe e da unidade: "Seu crédito", "fale com a equipe", "Telefone: …", "A equipe enviou um documento") | V1 |
| CA2 | **O plano no app** (PT1/PT3): ver tudo — o plano, os pagamentos, as sessões abertas e realizadas, os documentos assinados —, ACEITAR e agendar as sessões ✅ 14/11 (Plano, leva 2) | Plano de tratamento |
| CA3 | **Agendar a sessão de plano ou de pacote** pelo app, mesmo com o procedimento sem "Permitir auto agendamento" ✅ 14/11 (Plano, leva 2) | PT3 |
| CA4 | **Assinar todos os documentos abertos de uma vez** (DC3) e "Ficha de saúde" (PR3) — assinar todos ✅ 14/11 (leva 2 de Documentos) | DC3, PR3 |
| — | Mantém: o acesso criado pela rede, o login único em várias redes, o início, o agendar, o histórico com "Confirmar e avaliar", o financeiro, a fidelidade, o perfil e a LGPD, o app Android como casca do portal | — |

### Bloco: Busca

| # | O que muda | Depende de |
|---|---|---|
| BU1 | **"Vender" na linha da cliente leva ao PDV** com ela escolhida (`lib/busca/acoes.ts`; era `…/clients/<id>?acao=vender`). Aparece a quem vende no PDV (CG1). As páginas novas (PDV, Auditoria) e os nomes novos vêm do menu e das abas ✅ 16/11 (o atalho veio com o PDV7; a página do PDV passou a conferir o id por `ehUuid`, e `e2e/busca-vender-no-pdv.spec.ts` prova os dois portais e quem não vende) | PDV, CG1 |
| — | Mantém: o que se acha, as outras ações, a regra de não abrir exceção | — |

### Bloco: Plataforma

| # | O que muda | Depende de |
|---|---|---|
| PL1 | **O PDV e a Auditoria são de todo plano**: nenhuma funcionalidade do catálogo (`packages/nucleo/src/lib/planos/recursos.ts`) cobre o `cashier` nem o módulo novo da Auditoria (CF3c), e um teste trava que nenhuma passe a cobrir — plano nenhum, nem o teste grátis, nem a rede bloqueada que volta, os tira. Os rótulos do catálogo (que o sistema, a tela de assinatura e o site mostram) seguem os nomes da revisão: "Documentos" (era "Termos e contratos"), "Fichas de atendimento", "Portal e app da cliente" ✅ 16/11 (`tests/planos-pdv-e-auditoria.test.ts`; os rótulos moram no código, sem migration) | PDV, CF3c, DC1 |
| — | Mantém: os dois apps, os planos e os limites, o teste grátis sem o Copilot, a cobrança pelo Asaas, o bloqueio, o suporte e o "entrar como" | — |

### Bloco: Site

| # | O que muda | Depende de |
|---|---|---|
| SI1 | **O texto fala o sistema adaptado** (`components/conteudo.tsx`, `lib/telas.ts`, `lib/perguntas.ts`, `/llms.txt`): Documentos, Ficha de saúde, PDV, Oportunidades; nenhum cargo como fixo ("a recepção" → "a equipe", "quem atende"). "Clínica de estética" fica: é o mercado ✅ 16/11 (`apps/site/tests/texto-adaptado.test.ts`) | DC1, PR3, PDV, CR1 |
| SI2 | **O app da cliente diz o que ganhou**: aceita o plano pelo celular, agenda as sessões do plano e do pacote, assina tudo de uma vez — sem prometer pagar. A Auditoria no "Cada um vê o seu" ✅ 16/11 | PT1b, CA3, CA4, CF3 |
| SI3 | **As telas fotografadas de novo** (`e2e-capturas/telas-do-site.spec.ts`), com o sistema adaptado, no fim do plano ✅ 16/12 | todos os blocos |
| — | Mantém: o teste grátis como chamada, os preços do sistema, a calculadora, o SEO/GEO, o movimento | — |

### Bloco: Vocabulário (o sistema inteiro)

Vai junto do de Cargos, no fim: os textos dos outros blocos já nascem certos,
e este passa a limpo o que sobrou.

| # | O que muda | Depende de |
|---|---|---|
| V0 | **Nenhum cargo como se fosse fixo** em tela, regra (`docs/regras/`), teste e CLAUDE.md: fala-se em permissão ("quem tem o Estoque em Gerenciar"). Os nomes dos cargos-modelo continuam nomes de cargos editáveis telas ✅ 16/11, docs ✅ 16/11, código ✅ 16/11 (os títulos dos testes e o `permissoes-gerente-de-unidade.spec.ts` → `permissoes-config-de-quem-tem-uma-unidade.spec.ts`; a trava em `tests/vocabulario-no-texto.test.ts`) | — |
| V1 | **"Clínica" sai** das telas (o portal e o app da cliente inclusive), dos avisos, da política de privacidade, das regras e do CLAUDE.md: é "a rede" ou o nome dela (PO2/CA1). Fica só no site, como mercado (SI1) ✅ 16/11 (telas, docs e código — ficam a rota `/auth/clinicas`, as chaves do banco, a `CLINICA_URL` e os nomes SQL) | PO2, CA1 |
| V2 | **"Filial" sai de vez**: do CLAUDE.md, das regras e dos nomes internos do código (`filial`, `trocarFilial…` → unidade) ✅ 16/11 (telas, docs e código) | — |

### Bloco: Cargos

Vai por ÚLTIMO entre os blocos: os textos descrevem o sistema já adaptado.

| # | O que muda | Depende de |
|---|---|---|
| CG1 | **"Recebimentos" → "PDV"** (`MODULE_LABELS.cashier`, o texto do nível, o resumo do cargo, o menu onde aparecer) ✅ 16/11 | PDV |
| CG2 | **"Termos e contratos" → "Documentos"** ✅ 16/11 | DC1 |
| CG3 | **Os textos de cada linha** (`LEVEL_COPY`, `SCOPE_NOTE`, as notas de abrangência, o resumo "O que essa pessoa vai ver") dizem o sistema adaptado: o PDV, "oportunidade", a aba "Oportunidades", a "Ficha de saúde" e as fotos no Prontuário, o plano montado por quem atende, "as unidades dela". Nenhum nível nem escopo muda ✅ 16/11 | todos os blocos |
| — | Mantém: os cargos da rede, os modelos e os de sistema, a matriz, os escopos, as abas de relatório, o refino do inbox, as caixas por cargo, o "cargo acima" | — |

### Bloco: Copilot (o último)

| # | O que muda | Depende de |
|---|---|---|
| CP1 | **As ferramentas acompanham o sistema adaptado**: cada mudança da revisão que mexe no que o Copilot lê ou grava (o PDV e as comandas, o aceite do plano, contato e oportunidade, a ficha de saúde, as unidades da pessoa, o link único dos documentos, a Auditoria…) muda a ferramenta junto. A gravação dele entra na Auditoria em nome de quem pediu, com "pelo Copilot". Conferido ferramenta por ferramenta no fim ✅ 16/11 (`via = 'copilot'` e "Nome (pelo Copilot)" na `auditoria`, migration `20261116300001`; o check-in do confirmado, o boleto da despesa, a unidade entre as da pessoa, a comanda nas vendas, a permissão no lugar do cargo — a tabela no DEVLOG) | todos os blocos |

### Bloco: Sem o "só os meus" (2026-11-23)

Decidido em "Cargos e permissões" → "Sai o 'só os meus'". Implementado em
23/11 (o DEVLOG, "Sai o só os meus"). Os cargos que já existiam: o Financeiro e a
Agenda "só os meus" viraram Sem acesso (a vista pessoal mostra o que a pessoa via), o
resto ficou com o nível (o Heitor, 23/11, à pergunta do Claude; migration
`20261129000001`).

| # | O que muda | Depende de |
|---|---|---|
| SM1 | **Sai o escopo** ("só os meus" × "todos") de todos os módulos que o têm: Agenda, Atendimento, Prontuário, Financeiro, CRM e Relatórios. O cargo fica com módulo × nível: Ver vê tudo, Gerenciar mexe em tudo, nas unidades ao alcance da pessoa (a abrangência continua). Sai da tela de Cargos, do resumo "O que essa pessoa vai ver", do contexto e das consultas ✅ 23/11 | — |
| SM2 | **As vistas pessoais**: a Minha agenda, as Minhas comissões e os atendimentos da pessoa abrem a quem atende (o "Atende" marcado), sem o módulo. Elas só MOSTRAM: o que se faz (iniciar, remarcar, receber…) continua pedindo a permissão do módulo ✅ 23/11 | SM1 |
| SM3 | **CRM e inbox**: sai o "só os meus" e o refino dele (pela pessoa ou pela conversa). Quem quer ver só as suas usa o filtro de responsável, que o quadro ("Responsável") e o inbox (dono) já têm ✅ 23/11 | SM1 |
| SM4 | **Relatórios**: sai o "a minha unidade × a rede inteira" do cargo; o que a pessoa vê é o das unidades ao alcance dela (a abrangência). As abas por cargo continuam ✅ 23/11 | SM1 |
| SM5 | **O Copilot** segue: sem o "só os meus" nas ferramentas ✅ 23/11 | SM1 |
| SM6 | **As regras e os testes**: CLAUDE.md §11 (os três eixos viram dois), `docs/regras/` e o catálogo. Os testes do "só os meus" mudam ou saem com esta decisão como motivo, listados ao Heitor um por um ✅ 23/11 | SM1–SM5 |

### Bloco: Cada passo, um módulo (2026-11-23)

Decidido em "Cargos e permissões" → "Cada passo do atendimento, um módulo".
Junto do Bloco: Sem o "só os meus".

| # | O que muda | Depende de |
|---|---|---|
| UM1 | **A tela do atendimento abre com o Atendimento** (Ver), não com a Agenda em Ver (Q13) ✅ 23/11 | — |
| UM2 | **Iniciar, concluir e desistir no meio** pedem o Atendimento em Gerenciar, e só ele (Q17) ✅ 23/11 | — |
| UM3 | **Montar o plano** — na avaliação aberta, na concluída ou pelo "Novo plano" — pede o Atendimento em Gerenciar, nas unidades ao alcance; o "Atende" deixa de ser a trava (revê a PT2, Q16) ✅ 23/11 | SM1 |
| UM4 | **A parte clínica no atendimento** (ficha de saúde, evolução, fotos; os injetáveis foram revistos abaixo) pede o Prontuário em Gerenciar, sem precisar atender (Q18) ✅ 23/11 | — |
| UM5 | **O "Atende" não dá permissão**: diz só em que unidades a pessoa aparece como profissional (agenda, repasse, comissão, as vistas pessoais) ✅ 23/11 | UM3 |

**As respostas finais (o Heitor, 23/11), feitas no mesmo dia:**
- UM4 revista nos injetáveis: planejar, editar e registrar a aplicação pedem o **Atendimento em Gerenciar** ("o mapa de injetaveis é pra quem realiza atendimento"; "injetaveis ok faz sentido"); ver continua com o Prontuário em Ver. ✅
- O "Atende" só nas unidades da pessoa ("uma pessoa só pode atender nas unidades que faz parte, isso é obvio"): a Equipe só oferece e o servidor recusa fora delas; o AG-30 saiu. ✅
- Relatórios: a aba Financeiro pede o Financeiro, a de Vendas é independente, e os cartões de dinheiro da Visão geral só com o Financeiro ("financeiro é uma coisa, vendas é outra. financeiro ve entrada/saida/lucro, tudo. vendas é sobre performance de vendas"). ✅
- As Minhas comissões para quem tem comissão no nome dela, não só o percentual próprio (recomendação do Claude; "vamos pela sua recomendação"). ✅
- A Minha agenda fica ("acho que sim"); corrigir o concluído é só do Prontuário em Gerenciar ("3 - ok"); a Agenda em Gerenciar cancela, remarca e desfaz o bloqueio de qualquer pessoa ("4 - ok") e troca o profissional ("7 - ok"). ✅

**As três que sobraram (o Heitor, 23/11):**
- Gravar injetáveis pede também o **Prontuário em Ver** (proposta do Claude; "3 - ok"): quem planeja ou registra a aplicação vê as anteriores, e a action passa a dizer o mesmo que a tela. ✅
- O **Ticket médio** continua para quem não tem o Financeiro ("ticket médio é parametro/metrica, não é algo/operação financeira") — a proposta do Claude era levá-lo ao Financeiro; não mudou nada. ✅
- A **receita dos atendimentos** e o Top 5 por receita sem o Financeiro ficam como estão ("acho que ok, ainda nao sei"): em aberto, se o Heitor quiser rever.

## O que já estava pendente, para entrar no módulo dele

**Onde cada item foi parar (fim da revisão, 13/11):**
- H16 e a F77 → a regra das Tags (CLAUDE.md §1) e o "Bloco: Tags": sai o
  gatilho da "Unidade: X" e toda leitura da tag como unidade (A26 junto).
  ✅ Feito em 14/11 (ver "Andamento").
- D7 e o CSV do Fechamento → CX6: as taxas da maquininha e a planilha vão ao
  Financeiro.
- D20 → mantido no "Bloco: Agenda" ("só os meus" + Gerenciar remarca o próprio). Revisto em 23/11: sai com o "só os meus" (Bloco: Sem o "só os meus").
- C64 → sai com o FD3. ✅ Saiu em 14/11 (ver "Andamento").
- A F76 e o teste "dois cliques fecham uma vez" → o "tudo verde" do fim do plano.
- A política antiga "Operacional acessa financeiro da filial" sai (o Heitor:
  "ok") → FI8. ✅ Saiu em 14/11 (ver "Andamento").
- O crediário sem entrada sem forma de pagamento → PDV8 (o Heitor: "não existe
  pagamento sem forma de pagamento", e o crediário é uma delas).

O texto abaixo é o de antes da revisão.

**Da F75 (Agenda, Caixa, Financeiro)**, decidido pela frente e não pelo Heitor:
- D7 vale na tela do Fechamento? Hoje a recepção vê "Taxas da maquininha no dia".
- D20: quem tem "só os meus" e Gerenciar remarca o próprio atendimento? A F75
  pôs o "Remarcar", e a regra escrita fala só de cancelar e marcar falta.
- A política antiga "Operacional acessa financeiro da filial" ficou sem efeito.
  Apagar ou não é decisão do Heitor.
- O CSV do Fechamento põe a maquininha na coluna "Forma".
- O crediário sem entrada não pede o meio de pagamento.
- A frase "o fechamento é por unidade" aparece só com mais de uma unidade.
- ~~C64: o bônus da fidelidade usado em várias unidades~~ — sai com o FD3 (o saldo é um só, da rede).

**Parado, esperando a revisão:**
- a F76, as falhas da completa (execução 43326349069 do GitHub Actions);
- o teste "dois cliques fecham uma vez" (comissões), que falha no `next dev` e
  passa no build.
