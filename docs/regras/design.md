# Design system — "Rosé Vivo"

> Regras do BellarisOS para esta área, tiradas do `CLAUDE.md` em 2026-10-06
> para ele caber no contexto (o índice está no §9 de lá). As regras gerais —
> rede e RLS, permissões, `gravar`/`ler`/`tentar`, portais — continuam no
> `CLAUDE.md` e valem aqui. Os números de seção são os de sempre.

## 13. Design System — BellarisOS ("Rosé Vivo")

> **OBRIGATÓRIO:** Antes de construir qualquer componente visual, invoque a skill `/lumiere-design`.
> Ela contém tokens, componentes primitivos e guidelines completos da linguagem visual do projeto.
> Nunca introduza cores, tipografia ou sombras fora do que está definido nos tokens da skill.

A linguagem visual é **"Rosé Vivo"**: fundo off-white neutro (`#f8f8f8`), cards brancos com borda (sem sombra), cantos arredondados contidos (card 12px, campo 10px) e rosé saturado (`#c34d6b`) como único acento de marca. O fundo era nude rosado até 2026-09-24 — o rosa ali competia com o acento; o calor ficou nas bordas e divisórias, que seguem nude.

Princípios inegociáveis:
- **Hierarquia por preenchimento** — o elemento mais importante de um grupo é preenchido em `--brand` (rosé). Todo o resto fica branco com borda. Vale em toda tela que mostra um grupo de números: seis KPIs iguais não têm hierarquia nenhuma, e o olho não sabe onde pousar.
- **Nada de cor, sombra, raio ou tamanho de fonte escrito à mão** — todo valor vem de `var(--token)`. A paleta fechou em 2026-09-24 com `--danger`, `--info`, a escala categórica `--cat-1…6`, `--shadow-overlay`, `--shadow-popover` e `--gradient-brand`: antes faltava como pintar um erro, e a falta produziu 143 tons inventados e 587 usos da paleta do Tailwind. Cor de marca de terceiro (Facebook, Instagram, WhatsApp, Google) é a única exceção.
- **Tipografia única** — Hanken Grotesk em todo o sistema. Títulos e números em `800` com tracking negativo; overlines em `700` uppercase.
  A classe `.overline` não tem traço: o Tailwind tem uma utilidade com o mesmo nome
  (`text-decoration-line: overline`) que vencia a nossa e riscava os rótulos ("E-MAIL",
  "SENHA") desde outubro. O `globals.css` do núcleo não a gera
  (`@source not inline("overline")`), nos três apps (o Heitor, 17/12, fora da lista:
  "Corrigir"). Prova: `apps/web/tests/plataforma-fora-da-lista.test.ts`.
- **Ícones** — Lucide, linha, `currentColor`. O `✦` é motivo de marca, não ícone funcional.
- **Sombras apenas em elementos de marca** — botão primário, KPI hero, nav ativo. Superfícies neutras usam borda, nunca sombra. O que **flutua** sobre a página é a exceção e tem token: `--shadow-overlay` (modal, drawer) e `--shadow-popover` (dropdown, tooltip).
- **Sem gradientes de fundo** — único gradiente permitido é o card "Pacote ativo" (`--brand` → `--brand-deep`).
- **Seletor: a forma vem da FUNÇÃO**, não do gosto de quem escreve a tela.
  - escolha exclusiva, 2 a 5 opções curtas e **fixas** → `<SegSelect>` (vira
    dropdown sozinho no celular);
  - opções vindas de **dados**, ou mais de 5, ou longas → `.filtro-select`;
  - **liga/desliga** de um filtro só → `.filtro-toggle` + `aria-pressed`;
  - filtro que **acumula** (tag, marcador) → `.chip-filtro` + `aria-pressed`.
    Se é exclusivo, não é chip: a pílula solta promete que dá para marcar duas.
  - **Filtro que abre uma lista** (unidade, tags, situação, responsável…) é o
    `<PickerCompacto>`, e duas coisas nele NÃO são escolha da tela (decisão
    do Heitor, 2026-10-14, depois de a barra de clientes misturar bolinha e
    quadrado): o marcador é **sempre quadrado**, no único e no múltiplo (a
    prop que escolhia saiu), e o painel **flutua por cima de tudo, inteiro na
    tela**: vai num portal (no `body`, ou no `<dialog>` aberto), em posição
    fixa medida do gatilho — para o lado e para cima/baixo que cabem —, e foca
    a busca sem rolar (`preventScroll`). Dentro da coluna, ele era cortado e a
    coluna vizinha era desenhada por cima. Inteiro na tela também quando o
    gatilho está em parte fora dela (o "Ações" do card na coluna que a borda
    da janela corta, o Heitor, 17/12, fora da lista): `posicaoDoPainel` prende
    o painel entre as bordas, e o menu do card se mede depois de abrir. E vai à camada de cima do navegador
    (`popover="manual"`, A17 da 27ª): o `transform` e o `overflow` do
    `dialog.modal` cortavam o painel das tags da oportunidade. Em teste, as opções se acham em
    `[data-painel-picker]`, não dentro da linha do gatilho.
    Painel escrito à mão para a mesma função é o defeito de volta.
  - **Seletor de texto não leva ícone** — o rótulo já diz, e o ícone repetido
    cinco vezes na mesma barra vira ruído. O toggle pode levar: ali o ícone é
    o assunto que se liga.
  - Lista mestre-detalhe — tela com a lista de um lado e o detalhe do item
    escolhido do outro, como o Inbox e Clientes — e passo de wizard **não são
    seletores** e seguem as próprias regras.
- **Seletor tem UMA altura: `--altura-controle` (34px).** Vale para
  `<SegSelect>`, `.filtro-select`, `.filtro-toggle` e o campo de busca de uma
  barra de filtros, para que a barra feche numa linha só. O `<SegSelect>` tinha
  uma variante `compacto` que cada tela escolhia, e era por isso que o seletor
  de período do dashboard era mais alto que o de unidade da agenda. **A tela não
  escolhe tamanho de seletor** — se precisar de outro, o problema é a tela.
- **A aparência do seletor mora no CSS, não no `style` inline.** Foi o inline
  que permitiu quatro desenhos da mesma coisa: `style` vence classe, então um
  padding esquecido ali desfaz a padronização inteira sem erro nenhum.
- Em **painel estreito** (o de filtros do inbox tem 288px) o segmentado
  quebraria em duas linhas e deixaria de ler como um controle só: ali a escolha
  exclusiva vira `.filtro-select` de largura cheia (`.painel-de-filtros`).
- **Barra de rolagem em área de CONTEÚDO é ruído** — some, a rolagem fica
  (`scrollbar-width: none` mais `::-webkit-scrollbar`). O que avisa
  que há mais é o conteúdo cortado na borda: o card pela metade no fim da
  coluna, a aba cortada na lateral. Vale para as colunas do funil
  (`.crm-coluna-cards`), a rolagem lateral do quadro e as barras de aba.
  A exceção é o modal (`.modal-body`), onde a barra é fina e rosé.
- **O menu lateral que continua abaixo da dobra DIZ que continua** (A4 da
  14ª simulação, F74, 2026-11-13: a 900 px o menu da rede terminava em
  "GESTÃO E CONFIGURAÇÃO", e Equipe e Configurações ficavam abaixo, sem
  sinal). A lista dos dois menus é o `MenuComRolagem`
  (`components/shared/menu-com-rolagem.tsx`): com o fim fora da vista, um
  "Mais abaixo" preso no pé da lista (`.menu-continua`, `[data-menu-continua]`;
  recolhida, só a seta) rola até o fim e some. A barra de rolagem segue fina.
- **Liga/desliga que só vale depois do "Salvar" diz "Falta salvar"** (A3 da
  14ª): o `.filtro-toggle` ganha o `.interruptor` (o trilho com a bolinha,
  `[data-ligado]`) e, enquanto a tela difere do gravado, "Falta salvar: vale
  depois do “Salvar”". Não "Não salvo": o "Salvo" do rodapé é procurado pelo
  texto, e o "Não salvo" o achava antes da hora.
- **Sobreposição no celular começa EMBAIXO da topbar**, nunca em
  `inset: 0`: `top: calc(var(--topbar-h) + env(safe-area-inset-top, 0px))`.
  A topbar desenha por cima dos primeiros 68px do documento, e o que costuma
  ficar escondido ali é o cabeçalho da folha — que é onde mora o botão de
  fechar. Foi o que deixou o card do contato do inbox sem saída no celular.
  E a que vai até o FIM da tela sobe o rodapé com
  `env(safe-area-inset-bottom)`: no app Android a barra de navegação é
  transparente (com a faixa rosé por cima), e o campo e o botão do fim
  ficavam atrás dela — o Copilot, em 2026-10-08. Prova com a barra simulada
  pelo CDP (`Emulation.setSafeAreaInsetsOverride`): `e2e/copilot-celular.spec.ts`.
- **Modal é o `<dialog className="modal">` aberto por `showModal()`**, com
  `.modal-flex` + `.modal-container` + `.modal-body` quando tem cabeçalho
  fixo. Ele vai para a camada de cima do navegador, acima de qualquer
  `z-index`, e cabe na tela. Um `div` fixo com `z-index` fica atrás da
  topbar e sai da tela quando o conteúdo é longo: era o cadastro de cliente
  pelo inbox, até 2026-09-30.
  - **Modal novo é `<JanelaModal>`** (`components/shared/janela-modal.tsx`):
    abre sozinho, Esc e o fundo fecham (`fechaNoFundo={false}` em formulário
    longo, `travado` enquanto grava), e o corpo rola. Os 27 modais em `div`
    fixo passaram para ela em 2026-09-30. O que sobra de `position: fixed;
    inset: 0` é só o fundo invisível que fecha um menu — não é modal.
  - Imprimir de dentro da janela (o termo no checkout) solta a altura dela no
    `@media print` de `globals.css`.
  - **No celular, a folha cabe na tela** (A1 da 10ª simulação, 2026-11-10):
    abaixo de 640 px o modal é uma folha presa no fim da tela (`92dvh`), e o
    cartão do `.modal-flex` tinha `100dvh − 48 px` — os últimos ~20 px do corpo
    (o botão do fim) ficavam abaixo da tela, onde nenhuma rolagem chega. O
    cartão tem a altura da folha e sobe a barra de navegação do Android. O que
    APARECE no fim de um formulário longo depois de um clique (a pergunta antes
    de gravar) rola até ficar à vista e leva o foco (`PerguntaDaVenda`).
    Prova: `e2e/vendas-pergunta-no-celular.spec.ts`.
- **O selo não se clica** (A1 e A13 da 35ª, decisão do Claude, 27/11; a pílula
  é a forma do selo, a curva de 10 px a do botão — skill `/lumiere-design`): o
  "Ativo" do modelo de documento é selo, e "Desativar"/"Ativar" são botões ao
  lado; o que abre a comissão na Equipe tem a curva do botão e o lápis.
- **O botão flutuante do Copilot não cobre o fim da página** (A4 da 10ª no
  celular; A38 da 12ª no computador, 2026-11-11: cobria o valor da última linha
  do "Fechar e pagar"): com o botão na tela, o `main` ganha embaixo a altura
  dele e a folga (`body:has(.copilot-botao…) main` em `globals.css`), fora do
  inbox, onde ele sobe. Prova: `e2e/financeiro-atritos-da-12.spec.ts` ("A38").
  E o que ganha o foco atrás dele, no meio da página, sobe acima dele (A16 da
  23ª: o "Confirmar estorno" da comissão; `useFocoAcimaDoBotao`, `copilot.md`).
  Fora do plano ele é um aviso, não uma ação: com uma ação embaixo dele (o
  lápis do canto de um cartão, no meio da página), ele SOBE até um lugar sem
  ação, e volta quando a página rola (A2 da 35ª, decisão do Claude, 27/11;
  `desvioDoBotao`, `copilot-fora-do-plano.tsx`). Prova:
  `tests/copilot-fora-do-plano-nao-cobre-acao.test.ts`.
- **A grade de cartões não deixa um sozinho na linha nem estica os vizinhos**
  (A37 da 12ª: no Financeiro da rede, o "A pagar" caía sozinho numa segunda
  linha, e o "Resultado líquido", com a conta embaixo, esticava os outros): os
  cartões do período numa `.kpi-grid` (4) e os do em aberto numa `.rg-3`, com
  `alignItems: 'start'`.
- **Tabela com coluna de ações cabe no cartão** (A36 da 12ª: a 1440 px, as
  Movimentações da rede passavam do cartão e cortavam "Remarcar vencimento" e
  "Estornar"): o texto longo (descrição, nome) QUEBRA — até duas linhas, com
  `-webkit-line-clamp` —, nunca `nowrap`, que faz dele a largura mínima da
  coluna; e o limite de largura mora num `span` de dentro, porque o `maxWidth`
  de um `td` a tabela ignora. Prova: `e2e/financeiro-atritos-da-12.spec.ts`
  ("A36"), medido depois de um estorno (a linha mais longa).
  Vale também na lista de lançamentos da UNIDADE (A2 da 48ª: a correção da 12ª
  foi só na da rede): o nome da cliente quebra em até duas linhas, o limite da
  descrição mora dentro da célula e as ações quebram a linha
  (`financial-table.tsx`). Teste:
  `tests/financeiro-lista-da-unidade-cabe-no-cartao.test.ts`; E2E: o mesmo spec
  ("A2 da 48ª").
  A palavra não se parte (A8 da 62ª: "Drenage m"): a descrição quebra com
  `overflowWrap: 'break-word'`, nunca `'anywhere'` (que deixa a coluna
  encolher até uma letra), com largura mínima na caixa de dentro e até duas
  linhas (`line-clamp`, o texto inteiro no `title`). Teste:
  `tests/financeiro-descricao-em-ate-duas-linhas.test.ts`; E2E: o mesmo spec
  ("A8 da 62ª").
- **A ação que fecha o trabalho de uma tela longa fica à vista no celular**
  (D1 da 10ª): a barra presa no rodapé, com o `safe-area`, abaixo da topbar e
  do Copilot na ordem das camadas, e um espaço no fim da página — como a
  `.sessao-acao-principal` do atendimento. Linha de ações que não quebra é o
  defeito de volta. Nas outras telas e folhas, a barra é o
  `<div className="acao-presa">` em volta dos botões finais (D4 da 39ª,
  `globals.css`): no computador não existe (`display: contents`), no celular
  é a barra, com o espaço no fim da página ou do corpo da folha, e o Copilot
  sobe acima dela. Vale no PDV (Receber, Fechar a comanda), no Fechamento do
  dia, na ficha (Salvar dados), no procedimento, no Agendar e na janela do
  agendamento (Confirmar cancelamento, Reagendar); e, desde 16/12 (XT-05), no
  Novo cliente, no Novo lançamento, na Nova unidade e nos Cargos (Salvar
  acessos). Prova: `tests/celular-cabe-e-se-le.test.ts`,
  `e2e/celular-acao-a-vista-nas-telas-longas.spec.ts`.
- **A grade de cartões começa a trilha em zero** (D6 da 39ª): `.rg-2`,
  `.rg-3`, `.form-2col` e `.form-3col` são `minmax(0, 1fr)` com os filhos em
  `min-width: 0` — `1fr` é `minmax(auto, 1fr)`, e o filho largo (o gráfico, a
  rosca) empurrava a trilha além da tela no celular.
- **No celular, as abas em grupos de Configurações são uma linha que rola de
  lado** (A2 da 39ª), sem barra à mostra, com a aba aberta à vista
  (`AtivoAVista`): empilhados, os grupos tomavam três quartos da tela.
- **Popover ancorado num gatilho que fica à direita vira o lado no celular.**
  `left: 0` de um gatilho encostado na borda direita nasce metade fora da
  tela, e o que fica de fora não tem rolagem que o alcance. O `<SegSelect>`
  já decide o lado sozinho (mede o gatilho); painel escrito à mão precisa de
  `left: auto; right: 0` e um teto de largura em `vw`.
- **A tela de erro (e a de "sem acesso") fica DENTRO do portal** (A32 da 11ª
  simulação, 2026-11-10: vinha sem menu e sem topbar, só com "Ir para o
  início"): `app/admin/error.tsx` e `app/[slug]/error.tsx` desenham a mesma
  `TelaDeErro` (`components/shared/tela-de-erro.tsx`) no lugar da página, com
  o layout do portal em volta; o `app/error.tsx` da raiz fica para o que quebra
  fora dos portais (e num layout). Prova: `e2e/agenda-atritos-da-11.spec.ts` ("A32").
- **Campo de busca tem fundo branco** (`.campo-busca`), diferente dos demais
  campos, que usam `--bg-app`. A busca vive numa barra de filtros sobre o fundo
  do app; com o mesmo tom do fundo ela sumia na superfície em vez de convidar
  a digitar. O critério do que é busca é o ÍCONE DE LUPA, não o placeholder.
- **Copy em pt-BR**, sentence case, moeda no formato `R$ 1.240`, percentuais com vírgula (`12,4%`), por `formatPercent`
  (`@estetica-os/utils`) — também nos Relatórios: os gráficos e o "% do Total" da tabela por
  procedimento (o Heitor, 28/11, à R52: "Com vírgula, e o teste confere "100,0%" (a proposta)").
  Prova: `tests/relatorios-percentual-com-virgula.test.ts`.
- **A saudação da topbar segue a hora de Brasília** (`saudacao`, `lib/saudacao.ts`):
  "Bom dia" das 05:00 às 11:59, "Boa tarde" até as 17:59, "Boa noite" até as
  23:59 e, de madrugada (00:00–04:59), "Olá" — A55 da 7ª simulação
  (2026-11-05): "Boa noite" às 04h30 numa unidade 24 h. Prova:
  `tests/saudacao-e-iniciais.test.ts`. **E não dá erro de hidratação** (D18 da
  9ª simulação, 2026-11-07): o servidor e o navegador calculavam cada um, e na
  virada das faixas (ou com o relógio do aparelho adiantado) o React #418
  aparecia ("Boa noite" virando "Olá"). O layout passa a do servidor
  (`saudacaoInicial`), a hidratação a usa e o navegador troca pela dele em
  seguida e a cada minuto (`useSyncExternalStore` na topbar). Texto que depende
  da HORA num componente de cliente segue o mesmo caminho. Prova:
  `e2e/atendimento-atritos-da-9.spec.ts` ("D18", o navegador 12 h à frente).
- **A rede de UMA unidade fala o nome dela no rótulo que é só a rede** (F8
  da 5ª simulação, 2026-11-02, levando o D-19 de `docs/regras/indicadores.md`
  a toda tela; PO2, 2026-11-16). A régua é a mesma, `redeTemUmaUnidade`; o
  texto passa por `lib/unidades/vocabulario.ts` (`falaDeUmaUnidade`): o
  rótulo que é SÓ a rede ("Rede", "A rede", "Da rede", "Toda a rede", o grupo
  das Configurações) vira o NOME dela, a frase continua dizendo "rede" ("A
  rede inteira" fica: é o nome da abrangência), e o cargo de sistema se chama
  **"Admin da rede" em todo lugar**, também com uma unidade (o Heitor, 17/12,
  fora da lista da Conferência 2, etapa 4: "Corrigir"; até ali a rede de uma
  unidade dizia "Admin", e outras telas "a Admin" ou "a administradora").
  A trava é `tests/vocabulario-no-texto.test.ts` ("Admin" sozinho no texto
  da tela é recusado; a plataforma, que tem o seu ADMIN, fica nas exceções).
  Até o PO2 a frase trocava "rede" por outra palavra. Com a segunda unidade, o
  texto volta como foi escrito.
  - No servidor: `(await falaDaTela(ctx.tenantId))(texto)` (`lib/unidades/uma-so.ts`).
    No navegador: `useFala()` ou `<Fala>{texto}</Fala>`
    (`components/shared/uma-unidade.tsx`); os layouts dos dois portais põem a
    régua no `UmaUnidadeProvider`.
  - **"Filial" não existe mais na tela**: a palavra é "unidade", com uma ou
    com dez — também nos quadros que só aparecem com duas ou mais ("Ranking
    de unidades", "Por unidade", "Aproveitamento por unidade", "ESTOQUE POR
    UNIDADE", "Todas as unidades"; r2-cfg-01, revisão do Heitor de 2026-11-03).
  - **A recusa que nasce no servidor e a dica (`title`) também falam assim**
    (r2-cfg-02, revisão do Heitor de 2026-11-03: "Só quem é Admin da rede…" e
    "Nunca ocorreu nesta rede" escapavam). A recusa passa por `falaDaRede(ctx.tenantId,
    texto)` (`lib/unidades/uma-so.ts`) — as de mexer na Admin
    (`recusaDeMexerNaAdmin`, a comissão da Admin, a Equipe) e as de abrangência
    ("vale para a rede inteira: quem muda é quem administra a rede", nas
    comissões, taxas, pacotes, fidelidade, documentos e planos); a dica, por
    `fala()`. Na rede de uma unidade: "Só quem é Admin da rede altera uma Admin da rede." (17/12).
    Ficaram como estão as recusas de id que não é da rede ("…não encontrada
    nesta rede"), que a tela não oferece. Prova: `e2e/rede-de-uma-unidade.spec.ts`
    (as dicas de cada tela, a recusa da Admin e, com duas unidades, nenhum
    "filial").
  - **Select de unidade obrigatório com UMA opção vem preenchido** (Estoque,
    Equipe, lançamento); a pergunta que não tem o que perguntar some (crédito
    para cliente, "Disponível nas unidades" e o preço por unidade do
    procedimento, a unidade do checkout).
  - **A rede de uma opção só** (A2 da 10ª simulação, 2026-11-10; CLAUDE.md
    §1): com UMA profissional, UMA sala livre, UMA unidade, ela vem
    escolhida — a regra é UMA, `unicaOpcao`/`aUnica` (`lib/uma-opcao.ts`;
    `unidadeInicial` passa por ela): o Agendar (unidade, profissional, sala —
    a sugestão do procedimento ligado a salas vem antes), o checkout do plano
    (a profissional), a importação e o Novo cliente (a unidade, que vira
    texto: a pergunta some) e o agendar do app (o passo "Tem preferência de
    profissional?" não existe com uma só: o procedimento leva à data, "Com
    X", e o Voltar volta ao procedimento). Com duas ou mais, nenhuma (A14 da
    8ª). Os próximos passos do setup terminam pela outra unidade, não começam
    (`lib/setup/proximos-passos.ts`). "Quem vendeu" fica fora: nasce sempre
    vazio (r2-ven-12, `comissoes.md`). Prova:
    `e2e/agenda-rede-de-uma-opcao.spec.ts`, `tests/setup-proximos-passos.test.ts`.
  - Texto novo com "rede" na tela passa pela fala. Prova:
    `e2e/rede-de-uma-unidade.spec.ts` percorre as telas dos dois portais e os
    modais atrás das palavras que saíram do sistema, confere o nome da rede
    no grupo das Configurações e na Equipe, e, com a segunda unidade, "A
    rede" de volta (o controle). `tests/vocabulario-de-uma-unidade.test.ts`.

### A explicação mora na dica (2026-11-16)

O Heitor, sobre o Resumo do Financeiro: "pode tirar esse monte de aviso e
explicação, se quiser manter bota em um tooltipzinho que só aparece se passar o
mouse em cima. Aproveita e faz esse ajuste pra todo sistema. Não dá pra ficar
poluindo tela com um monte de explicaçãozinha."

- **À vista fica**: o dado (número, nome, data), o estado ("Vencida", "Em
  aberto: R$ …"), o caminho para agir (botão, "Ver a lista"), o vazio de uma
  linha ("Nenhum lançamento no período"), o erro, o aviso CONDICIONAL que pede
  uma ação ou trava a tela (a venda sem taxa, a assinatura que falta), e a
  consequência no modal de confirmação do que não se desfaz ("O estorno não
  volta atrás").
- **Vai para a dica** (`components/shared/dica.tsx`, o "i" ao lado do rótulo):
  o "como se calcula", o "por que", o "o que esta lista mostra", a legenda de
  uso, o "isto é de quem tem tal permissão" e o parágrafo de apresentação
  embaixo de um título. Simplificar não é tirar: o texto continua, só sai da
  frente.
- A dica abre ao passar o mouse, no toque (celular) e no teclado (foco + Enter
  ou espaço; Esc fecha). O conteúdo só entra no documento com ela aberta:
  fechada, não muda o texto do rótulo (o leitor de tela, o `getByText` exato).
  O rótulo vai num `<span>` próprio, com a dica ao lado — e FORA do `<label>`
  que envolve um campo (dentro, ela vira o controle do rótulo e o
  `getByLabel` perde o campo): `htmlFor`/`id`.
- **O painel da dica não corta** (A5 da 29ª: o do "Cancelar", na janela do
  agendamento, saía pela metade no `overflow` do modal): como o do
  `PickerCompacto`, sobe à camada de cima (`popover="manual"`), em posição
  fixa medida do "i" (`posicaoDaDica`: embaixo, ou em cima sem espaço; a 16 px
  das bordas), e continua no mesmo lugar do DOM. Prova: `tests/dica-nao-corta.test.ts`.
- Mora no núcleo (`packages/nucleo/src/components/dica.tsx`; o app da rede
  reexporta em `components/shared/dica.tsx`, e o sistema e o suporte importam
  de `@estetica-os/nucleo/components/dica`). O gatilho é um `span
  role="button"`, não um `<button>`: dentro de um `<fieldset disabled>` (a tela
  só de leitura) o `<button>` desliga e a dica não abria
  (`tests/dica-abre-em-tela-so-de-leitura.test.ts`).
- Link não vai dentro da dica (ela fecha ao sair do "i", e o mouse não chega
  ao link): explicação que leva o único caminho para agir fica à vista.
- O `rotulo` da dica é o nome acessível do botão e diz do que ela fala ("Sobre
  as contas a receber", "Como se lê o fluxo de caixa", "Sobre: Fuso horário").
  Ele NÃO é `aria-label` (2026-11-17): vem do `::after` de `.dica-nome`
  (`globals.css` do núcleo). O conteúdo gerado entra no nome acessível (o
  leitor de tela lê, o `getByRole('button', { name })` acha), mas não casa com
  o `getByLabel` do campo vizinho — com o `aria-label`, "Sobre: Fuso horário"
  fazia o `getByLabel('Fuso horário')` achar o seletor E a dica — nem entra no
  texto do rótulo em que a dica mora. Por isso o nome pode citar o campo.
- Num título (`<h1>`–`<h3>`), a dica vai AO LADO do elemento do título, não
  dentro: dentro, o nome do título vira "Tratamentos Quem monta o plano" e o
  `getByRole('heading', { name, exact: true })` o perde.
- O nome da dica ainda casa por pedaço com o `getByRole('button', { name })`
  sem `exact`: dica "Sobre trazer pacote de fora" num modal com o botão
  "Trazer pacote" — o spec do botão usa `exact: true`.
- **Spec que lê texto que mora na dica abre a dica antes** (`hover()` no
  `[data-dica-botao]` ou no botão pelo nome); sem isso o `not.toContainText`
  passa à toa. Prova: `e2e/financeiro-dicas.spec.ts` e os
  `e2e/dicas-*.spec.ts` de cada área.

### Formulários (2026-10-21)

- **O rótulo é LIGADO ao campo**: envolvendo-o (`<label>texto + campo</label>`) ou
  com `htmlFor`/`id`. Rótulo solto não chega ao leitor de tela nem ao clique.
  Grupo de botões/opções não vai dentro de `<label>` (o clique apertaria o
  primeiro): `role="group"` com `aria-label`/`aria-labelledby`.
- **O rótulo do campo é `.field-label`** (A39 da 6ª simulação, 2026-11-04):
  `--text-xs-sz`, bold, `--text-muted`, em bloco — a classe era usada nos
  formulários e não existia no CSS, e "Bandeira (opcional)" saía maior que os
  rótulos em volta. Rótulo novo usa a classe, não um tamanho escrito à mão.
- **A validação do navegador fala português** (`ValidacaoEmPortugues`, no
  layout raiz): o navegador escreve na língua DELE.
- **Telefone com máscara enquanto se digita**: `maskPhoneDigitando`
  (@estetica-os/utils); para mostrar, `maskPhone`.
- **O exemplo do campo não é de uma cidade** (A21 da 5ª simulação, uma
  rede de SC e outra do RS liam "(11) 99999-9999" e "SP"): telefone
  "(00) 00000-0000", CEP "00000-000", UF "UF", cidade "Nome da cidade".
- **Dinheiro no campo é texto com centavos** ("380,00"), nunca
  `type="number"` (A11: o insumo de R$ 380 aparecia "380").
- Aviso de "deu certo" é o `toast` do sonner (abaixo) — não um componente novo.
- No celular (< 640px), a linha da ficha (`.anamnesis-row`) vira UMA coluna.

### Bibliotecas de UI (integração com o design system)

#### Web
- Componentes: shadcn/ui + Tailwind — estilizar com os tokens da skill `/lumiere-design`
- Formulários: `react-hook-form` + schemas do `@estetica-os/validators`
- Toasts: `sonner`
- Tabelas: `@tanstack/react-table`
- Calendário: `@fullcalendar/react`
- Datas: `date-fns` com locale `pt-BR`
- Moeda: `formatBRL` de `@estetica-os/utils`

#### App
- É o web: as mesmas telas e bibliotecas. Plugins do Capacitor só para o que é
  nativo (push, preferências, barra de status).
