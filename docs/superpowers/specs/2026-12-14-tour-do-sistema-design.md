# O tour do sistema

Data: 2026-12-14. Para o app da rede (`apps/web`, app.bellarisos.com), nos dois
portais (`/admin` e `/[slug]`), na web e nos apps Android e iOS (a mesma tela).

## Por que

A campanha de marketing começou em 14/12, e vão entrar redes no teste grátis.
O Heitor: "o proximo passo é planejar um onboarding no sistema, guiando o novo
usuario pela configuração inicial e todas as funcionalidades do sistema". E, ao
desenhar: "Vamos manter a configuração da primeira unidade, mas depois, o
usuario precisa saber quais são as funcionalidades do sistema. O assistente de
configuração para na primeira unidade, o resto é um tour pelo sistema,
mostrando e explicando as funcionalides, mas sem configurar nada."

Sobre a forma: "Na verdade eu gostaria mesmo da A + B, o guia leva para pagina
e apresenta com highlights e cartoes." (A = destaques na tela de verdade;
B = cartões com imagem da tela em uso.) E "Blz pode seguir" à proposta das três
regras (abaixo) e do tamanho.

**Exceção ao princípio 7.** O CLAUDE.md §1 diz "intuitivo não é explicativo"
(o Heitor, 26/11). O tour explica de propósito, porque o Heitor pediu
("mostrando e explicando"). A exceção vale SÓ para o tour: as telas continuam
sem texto que explique como funcionam, e nada do tour fica na tela depois que
ele fecha.

## Objetivos

- Toda pessoa que entra no sistema pela primeira vez conhece o que ele tem e
  onde cada coisa fica, sem configurar nada.
- O guia leva de página em página. Em cada uma, destaca de um a três elementos
  de verdade e mostra um cartão: o nome, uma ou duas frases do que a
  funcionalidade faz, uma imagem da tela em uso (dados fictícios) e o caminho no
  menu.
- O tour inteiro dura uns cinco minutos para quem vê tudo.

## Fora do escopo (não fazer)

- Configurar qualquer coisa pelo tour (criar procedimento, cadastrar equipe…).
- Um checklist de configuração com progresso.
- Texto explicativo que fique nas telas fora do tour, ou um cartão que abre
  sozinho na primeira visita a cada página (cada página nova interromperia o
  trabalho durante semanas: foi descartado na conversa).
- O app da cliente final (o portal `/[slug]/cliente`).
- Mostrar no sistema da plataforma (a aba "Em teste") quem fez o tour.

## O que daria errado mesmo funcionando

- Um destaque apontando para o vazio, ou para um botão que a pessoa não pode
  usar.
- O tour levar a uma página que as permissões da pessoa não abrem, ou mostrar
  uma funcionalidade fora do plano da rede (pareceria defeito).
- O tour voltar sozinho para quem já o viu ou pulou.
- O tour abrir na sessão de suporte ("entrar como") ou para a cliente final.
- Uma tela mudar, a marca do destaque sumir, e o tour quebrar em silêncio.

## Abordagens consideradas

- **A. Só nas telas de verdade** (balões presos aos elementos): mostra onde
  fica, mas a rede nova está vazia, quebra quando a tela muda e o celular
  precisa de outra versão.
- **B. Só uma apresentação à parte** (um carrossel de cartões com a imagem da
  tela): mostra a funcionalidade em uso e é robusta, mas não mostra onde fica.
- **A + B (a escolhida pelo Heitor).** O guia navega até a página real, destaca
  o que existe mesmo vazia, e o cartão leva a imagem da tela em uso. As três
  regras abaixo tiram os contras da A.

## Como funciona

### Quem vê, e quando

- **Toda pessoa da equipe, uma vez.** "O tour mostra o que o menu dela mostra":
  as paradas saem da MESMA lista do menu (`ADMIN_MENU` ou `BRANCH_MENU`, em
  `lib/menu.ts`), filtrada pelo mesmo `visible` (as permissões da pessoa e as
  vistas pessoais) e pelo mesmo `noPlano` (o plano da rede). Quem não tem um
  módulo não vê a parada dele; o que está fora do plano não aparece.
- **No portal em que a pessoa está.** Quem entra em `/admin` faz o tour do
  portal da rede; quem entra numa unidade, o do portal da unidade. As paradas
  são as do menu que ela vê ali (`menuDaRedeFor` / `menuDaUnidadeFor`, sem
  refazer o filtro), e as rotas vêm do `href` da entrada (no portal da
  unidade, com o `/[slug]` na frente). **O tour não troca de portal**
  (decisão do Claude): no portal da unidade, as entradas que levam ao
  `/admin` (as de `SO_NO_MENU_DA_REDE`: Notificações, Anúncios, Templates e
  Automações, para quem tem "A rede inteira") entram só como cartão, sem
  navegar e sem destaque; o cartão diz que ficam no portal da rede.
- **Quem criou a conta**: o "Tudo pronto!" do `/setup` troca a lista de
  próximos passos pelo botão principal "Conhecer o sistema" (começa o tour no
  Dashboard) e o "Acessar o painel →" que já existe, agora secundário (pula o
  tour; o nome fica para não mexer em teste sem regra nova). A lista
  `PROXIMOS_PASSOS` sai: ela levava às telas de configuração, e o Heitor
  disse que o assistente "para na primeira unidade, o resto é um tour". Os
  testes da lista (`e2e/setup-retoma.spec.ts` "A3/A1", o "A10" de
  `tests/catalogo-plano-e-equipe-o-que-a-tela-mostra.test.ts` e os que mais
  citarem `PROXIMOS_PASSOS` ou `[data-proximos-passos]`) mudam com a fala de
  14/12 citada acima, e a entrega lista cada um ao Heitor.
- **As outras pessoas**: na primeira entrada (depois da troca da senha
  provisória, se houver), o tour abre no Dashboard com o primeiro cartão,
  "Conheça o BellarisOS", com "Começar" e "Agora não". Esse primeiro cartão
  não bloqueia a tela (decisão do Claude): fica num canto, e a pessoa pode
  trabalhar com ele aberto. Só depois de "Começar" o tour escurece a tela e
  destaca.
- **Uma vez só** (decisão do Claude sobre os estados): o tour só abre sozinho
  para quem está em "não visto". Abriu, passa a "em andamento", e daí não abre
  sozinho nunca mais, por nenhum caminho: concluir ("Pronto"), pular ("Agora
  não"), fechar (✕, Esc), clicar num item do menu no meio (o tour fecha), ou
  fechar a aba ou o app. "Em andamento" e "concluído" diferem só na Ajuda: o
  primeiro retoma da parada guardada, o segundo recomeça do início.
- **Reabrir**: a Ajuda da topbar ganha "Conhecer o sistema". Retoma da parada
  em que parou; quem concluiu recomeça do início.
- **Nunca** na sessão de suporte (nem abre sozinho, nem grava o estado) nem
  para a cliente final.
- **Quem já existia antes do tour** (decisão do Claude): o tour não abre
  sozinho para os membros das redes que já usam o sistema de verdade (as que
  NÃO estão no teste grátis quando ele for ao ar); a Ajuda o oferece. Eles já
  trabalham no sistema, e um tour no meio do dia seria interrupção. A
  migration marca como "já viu" só esses membros. Os das redes em teste
  (`plan_status = 'trial'`, as que entraram com a campanha de 14/12) veem o
  tour na próxima entrada: são o público dele.

### As paradas

Uma parada por entrada do menu que a pessoa vê, na ordem do menu, mais duas:

1. **Boas-vindas** (no Dashboard): "Conheça o BellarisOS", o que o tour faz e
   quanto dura, com "Começar" e "Agora não".
2. **Uma por item do menu**, na ordem: Dashboard, Agenda (ou Minha agenda),
   Clientes, Documentos, Tratamentos, Injetáveis, PDV (o Fechamento do dia é
   uma vista do PDV: entra no cartão do PDV, sem parada própria; quem vê o
   Fechamento sem o PDV ganha a parada dele, na mesma tela), Inbox,
   Oportunidades, Procedimentos, Pacotes, Notificações, Anúncios, Templates,
   Financeiro (ou Minhas comissões), Estoque, Relatórios, Auditoria, Equipe,
   Automações, Configurações (ou "Tags e importações", o rótulo que o menu der).
3. **O topo** (de volta ao Dashboard): a busca (Ctrl K), o Copilot (se estiver
   no plano e a pessoa o tiver), os avisos e a Ajuda, de onde o tour reabre.
   Fecha com "Pronto" e leva ao Dashboard.

O atendimento e o prontuário não são item de menu (abrem pela agenda e pela
ficha): o cartão da Agenda e o de Clientes dizem isso.

**Toda entrada do menu tem a sua parada**: um teste falha quando uma entrada de
`ADMIN_MENU` ou `BRANCH_MENU` não tem parada (quem acrescentar um item ao menu
acrescenta a parada).

### Cada parada

- **O destaque**: de um a três elementos, cada um preso a uma marca fixa
  `data-tour="<parada>-<elemento>"` (ex.: `data-tour="agenda-agendar"`). Só o
  que existe com a tela VAZIA e que a pessoa pode usar: botões, abas, a troca
  de vista, os filtros, o campo de busca. Nunca uma linha de dado.
- **O cartão**: o nome (o rótulo do menu), uma ou duas frases do que a
  funcionalidade faz, a imagem da tela em uso e "Fica em: <grupo> → <item>".
  Os botões: "Anterior", "Próximo" (no último, "Pronto") e o ✕. O contador
  "3 de 14" conta só as paradas da pessoa.
- **Sem a marca na tela** (um botão que a permissão esconde, uma tela que
  mudou): a parada mostra só o cartão, no centro, e o tour segue.
- **Um teste trava as marcas**: para cada parada, as marcas que ela declara
  existem no código da tela dela (um teste que procura o `data-tour` nos
  arquivos da página e dos componentes). E um E2E percorre o tour inteiro como
  a Admin da rede, numa rede recém-criada (vazia), conferindo que cada
  destaque aparece.

### O celular (web estreita e apps)

O cartão vira uma folha que sobe de baixo (as regras de folha de
`docs/regras/design.md`: nunca em `inset: 0`, nunca atrás da topbar). Os
destaques valem para o que aparece na tela do celular; o menu lateral não é
aberto, e o caminho fica escrito no cartão.

### As imagens

Uma imagem por parada, da tela em uso com os dados fictícios da Clínica Aurora
(a rede de demonstração, `scripts/rede-de-demonstracao.mjs`), capturada na
homologação local (`scripts/homologacao.mjs`) por um script de captura, e
guardada em `apps/web/public/tour/`. As do site (`apps/site/public/telas/`)
servem de partida para as que já existem. Nenhum dado de cliente de verdade.

### O estado da pessoa

- Por membro: não visto, em andamento (com a parada em que parou), concluído
  ou pulado. Grava pelo servidor (uma action, pelo cliente de serviço, depois
  de conferir que é a própria pessoa e que não é sessão de suporte); a sessão
  nunca grava (CLAUDE.md §4).
- Muda de portal (a mesma pessoa no `/admin` e numa unidade): o estado é um só.
  Quem concluiu num portal não vê o tour sozinho no outro.

## O texto

Cada cartão em pt-BR, curto, com o vocabulário do sistema: "rede" e "unidade",
nunca "clínica" nem "filial"; permissão, nunca nome de cargo
(`tests/vocabulario-no-texto.test.ts`). O texto dos cartões vai ao Heitor
junto da entrega, para ele ler.

## O que fica com quem constrói

- O componente do destaque e do cartão (próprio, nos tokens do Rosé Vivo, com
  a skill `/lumiere-design` antes) ou uma biblioteca pequena com o tema do
  sistema; se for biblioteca, nada de script de fora (CSP).
- Onde guardar o estado (coluna em `users` ou tabela própria; se for tabela,
  com as restritivas do suporte e sem política para a sessão).
- Como esperar a página carregar antes de destacar.
- O teclado e a leitura de tela: Esc fecha, setas passam, o foco fica no
  cartão.
- O texto de cada cartão e as marcas de cada parada, dentro das regras acima.
