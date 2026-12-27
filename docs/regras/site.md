# O site — bellarisos.com

> Área nova (2026-10-17). O índice está no §9 do `CLAUDE.md`. As regras gerais
> continuam lá; as de design, em `design.md` (e a skill `/lumiere-design`).

A página de quem AINDA NÃO conhece o BellarisOS: quem tem uma clínica de
estética e chegou por um link, por uma busca ou por indicação. O trabalho dela
é um só — levar ao **teste grátis** (o `/register` do app da rede: a rede
criada por quem vai usar, com tudo liberado, inclusive o Copilot, sem cartão), com o
prazo do sistema. O teste tem o Copilot desde 27/12 (o Heitor: "o teste gratis é pra liberar o
copilot tb"), e a ressalva "menos o Copilot" saiu (ST-04;
`apps/site/tests/o-teste-e-o-copilot.test.ts`), e quem escolhe o plano é a rede,
dentro do sistema (a regra de 09/12, em `plataforma.md`).

## Decisões do Heitor (2026-10-16)

- **Mora em bellarisos.com**, num app próprio (`apps/site`), não no `/` do
  app da rede. O `/` de app.bellarisos.com só decide a porta: com sessão, o
  portal; sem sessão, o login (é o que o app Android abre).
- **A chamada é o teste grátis.**
- **Os preços aparecem, e são os do sistema** (`platform_plans`), não escritos
  na página.
- **O produto aparece em telas REAIS**, fotografadas de uma rede fictícia.

**O link do anúncio chega ao cadastro** (24/12): "Começar grátis" leva ao
`/register` as marcas da campanha com que a pessoa chegou ao site
(`linksDaClinica(origem)`), para o funil da aba "Em teste" (`plataforma.md`).
Prova: `apps/site/tests/origem-do-anuncio.test.ts`.

## O posicionamento (decisão do Heitor, 2026-10-18)

"Não somos sistemas separados, somos literalmente um sistema operacional para
clínicas." O site diz isso em três lugares:

- **O hero e o título da página**: "O sistema operacional da clínica de
  estética" — ERP e CRM num sistema só, do comercial ao financeiro e ao
  marketing, e o app da cliente.
- **"Não são sistemas separados. É um sistema só."** (`#um-sistema`): o núcleo
  em rosé e as frentes em volta — Comercial (CRM), Atendimento, Financeiro
  (ERP), Marketing — e o App da cliente ligado a elas.
- **Um sistema no lugar de vários** (pedido do Heitor, 2026-10-19): o hero diz
  que ele substitui vários sistemas que não conversam entre si, e a seção
  `#troca` mostra a troca linha a linha — o que a equipe faz hoje à mão entre
  um sistema e outro × a funcionalidade que existe no lugar. Cada "depois" é
  uma funcionalidade conferida; nenhum concorrente citado.
- **Fácil de usar** (`#facil`, 2026-10-19): sustentado só pelo que o sistema
  tem — busca universal (Ctrl+K), menu recortado pelas permissões, Copilot,
  app Android, o `/setup` com a importação, a Ajuda com chamados. Nada de "em
  5 minutos" ou número de adoção. O "Cada um vê o seu" diz também "e tudo o
  que se faz fica registrado" — a Auditoria (CF3; SI2, 2026-11-16).
- **O app da cliente é o diferencial**, com seção própria (`#app-da-cliente`,
  no menu do topo) e três telas do app em leque. O nome na página é sempre
  **"App da cliente"** (no sistema é o portal do cliente).
  - O app é UM só, para todos (o mesmo sistema, no navegador ou no app
    Android): quem decide o que se vê é o login. A cliente que entra vê só a
    visão dela — por isso "o app dela". Não é um aplicativo separado, nem um
    app de cada rede na loja (esclarecimento do Heitor, 2026-10-19).
  - O texto diz só o que o portal FAZ: agendar sozinha (o que a rede
    liberar), assinar com o dedo, pacotes/créditos/planos, pontos e
    recompensas, confirmar e avaliar, avisos no celular, LGPD, e — desde
    2026-10-21 — remarcar e cancelar até o prazo da rede (24h por padrão;
    depois, "fala com a clínica"). Desde a revisão (SI2, 2026-11-16): aceita
    o plano de tratamento pelo celular (PT1b), agenda as sessões do plano e
    do pacote (PT3/CA3) e assina todos os documentos abertos de uma vez (CA4).
    Ele NÃO cobra (o financeiro é consulta; o aceite do plano é um gesto, o
    pagamento é no PDV da unidade) e leva o nome da unidade — não a logo da
    rede.

## Como é feito

- **`apps/site`**: Next 16.3.4 standalone, o Dockerfile de sempre com
  `BELLARIS_APP=site`. Sem sessão, sem Supabase Auth, sem SDK da Meta — e com
  CSP própria e curta (`lib/csp.ts`): nada carrega de fora além das fontes do
  Google. Os cabeçalhos de segurança são os do suporte, menos o `noindex` e o
  `no-store`: aqui o buscador é bem-vindo.
- **A página renderiza a cada pedido** (`connection()`): os links do app da rede
  (`CLINICA_URL`) e os planos vêm do ambiente e do banco, e o build do Docker
  não tem variável nenhuma.
- **Os planos**: `lerPlanos()` (`lib/planos.ts`) chama `planos_do_site()`
  (migration `20261017000001`) com a chave PÚBLICA — `security definer`, só os
  ativos, sem id, sem as cotas —, com cache de dados de 1 h. Se o banco falhar,
  o último valor bom do processo; se nunca houve, a seção diz que os planos
  aparecem em instantes, nunca R$ 0.
  - **O prazo do teste também é o do sistema** (o Heitor, 01/12: "não só o
    preço, mas o tempo de periodo de teste também"): `lerDiasDeTeste()`
    (`lib/teste-gratis.ts`) chama `teste_do_site()` (migration
    `20270105100001`), que devolve só `platform_settings.dias_de_teste`, o
    número que a administração grava em Configurações e com que a rede nova
    nasce (`fimDoTesteParaHoje`). Mesmo cache e mesma reserva dos planos; sem
    o número, a página diz "teste grátis" sem prazo. Vale no hero, nos preços,
    na calculadora, no fim, nas perguntas, no `/llms.txt`, na descrição e na
    imagem de compartilhamento. Trava: `apps/site/tests/teste-gratis.test.ts`.
  - O cartão (`cartaoDoPlano`) traduz limites e adicionais em frases; o
    destaque em rosé é o plano com o Copilot incluído — o que ele tem a mais,
    sem inventar "o mais vendido".
  - **A calculadora** (`#calculadora`, 2026-10-19, pedido do Heitor):
    unidades, pessoas na equipe, números de WhatsApp e o que muda de plano
    para plano (`escolhasDaCalculadora` — hoje, o Copilot) → o plano de
    MENOR TOTAL por mês que cabe, contando os adicionais que o plano vende
    (número extra sem teto, Copilot avulso); empate, menos
    adicionais. A conta é uma só (`lib/calculadora.ts`, pura) e lê os planos
    do sistema: preço ou plano novo entra sozinho. Cada plano que não cabe
    diz por quê. Nasce calculada (sem JS, a resposta já está lá).
  - O comparativo é o MESMO do sistema (`comparativoDosPlanos`, que subiu
    para `packages/nucleo/src/lib/planos/comparativo.ts`), com o selo "Em breve"
    no que ainda não está no ar, hoje os Anúncios
    (`apps/site/tests/comparativo-em-breve.test.ts`).
- **A escala do site**: a paleta, a fonte, os raios e as sombras são os do
  núcleo; o que é só do site são os TAMANHOS (`--site-h1`, `--site-lead`…), em
  `app/site.css`, como token. Moldura de tela flutua: `--shadow-overlay`.
- **As telas**: `lib/telas.ts` é o catálogo (arquivo, tamanho, texto
  alternativo). Quem as fotografa é `apps/web/e2e-capturas/telas-do-site.spec.ts`
  (`playwright.capturas.config.ts`, contra o build do app da rede): monta a
  "Clínica Aurora" numa rede `[e2e]` própria — agenda do dia, conversas, um
  pacote, o financeiro do mês, injetáveis, automação, termos, o portal da
  Mariana — e apaga tudo no fim. Nos destaques, a foto sai sem o menu lateral.
  Cada destaque mostra a tela DO QUE ele fala: o de "Agenda e atendimento" é
  a agenda do dia (`agenda-dia`, rolada até a manhã), não a ficha (2026-10-22).
  O app da cliente tem três fotos (início, agendar com os horários livres,
  pontos): a câmera marca procedimentos como `visible_on_client_app`, liga a
  fidelidade com recompensas e grava os pontos como GANHO (o extrato mostra
  "Ganho no pagamento", não "Ajuste da equipe"). O relógio do navegador fica
  parado às 10h20 de hoje, a hora da história: fotografada à noite, a agenda
  saía com "passou do horário" e a saudação, com "Boa noite".
  - A da campanha (`campanha`) sai de outra câmera: `capturar-tour.mjs --site`,
    na rede de demonstração do banco LOCAL (também "Clínica Aurora", dados
    fictícios), a única com uma campanha enviada, lida e respondida (fases
    `campanhas-whatsapp` e `respostas-da-campanha`). A tela é estreita e em
    densidade 2 (`dePerto`): na largura das outras, os números não se liam.
- **As campanhas têm destaque próprio** (o Heitor, 2026-12-23: "agora atualiza
  o site com a nova funcionalidade de campanhas de disparo"), entre Documentos e
  Automações: o público, o ritmo e o resultado por cliente, com a mensagem e a resposta da mesma campanha em
  movimento (`DemoCampanha`). A pergunta "Dá para
  fazer campanha pelo WhatsApp?" diz a tarifa e o limite da Meta e o PARAR.
  Nada de prometer entrega ou que o número não é bloqueado. Trava:
  `apps/site/tests/campanhas.test.ts`.
- **SEO e GEO** (revistos em 2026-10-20, pedido do Heitor):
  - os dados estruturados são UM grafo (`lib/dados-estruturados.ts`): a
    organização, o site, o produto (cada plano ativo como oferta MENSAL,
    `unitCode: MON`, e as funcionalidades do catálogo) e o `FAQPage` — as
    MESMAS perguntas da página, de `lib/perguntas.ts`. O JSON-LD sai por
    `jsonLd()` (escapa o `<`; o `.replace` antigo escrevia `<` por `<`);
  - as perguntas começam pelas que se fazem a um buscador ou a uma IA (o que
    é, para quem, o que substitui, quanto custa — o preço do sistema);
  - `/llms.txt` (`lib/llms.ts`): o resumo em Markdown para as IAs, com a
    definição, os planos e as perguntas da página — sem texto próprio;
  - `robots.txt` libera com todas as letras os robôs das IAs (GPTBot,
    ClaudeBot, PerplexityBot, Google-Extended…);
  - a descrição cabe no resultado (até 160) e diz "sistema para clínica de
    estética". Prova: o caso de SEO e o do `/llms.txt` em `e2e-site/site.spec.ts`.
- **SEO** (2026-10-17): metadata com canonical (`SITE_URL`), `robots.ts`, `sitemap.ts`,
  `opengraph-image` (gerada, com as cores dos tokens escritas — o ImageResponse
  não lê CSS), ícones a partir do logo do app, JSON-LD `SoftwareApplication`
  com uma oferta por plano ativo. `www` → domínio sem `www` (308) em `proxy.ts`.
- **O teste**: `apps/web/e2e-site/site.spec.ts` (`playwright.site.config.ts`)
  e o vitest de `apps/site/tests/`.

## O movimento (2026-10-18)

O Heitor pediu o site "mais atraente e dinâmico". O sistema proíbe animação de
entrada (o fade-up que prendia a opacidade, na skill `/lumiere-design`) e
gradiente de fundo; **o site é a exceção às duas**, só ele: é vitrine, não
ferramenta de uso o dia inteiro. O resto do design system vale igual (tokens,
fonte, raios, sombras de quem flutua).

- **A página nasce visível e parada.** Tudo que mexe vive sob a classe
  `site-movimento` no `<html>`, que o script do `<head>`
  (`lib/movimento.ts`, `SCRIPT_DO_MOVIMENTO`) liga antes de pintar — só para
  quem NÃO pediu menos movimento ao aparelho — e tira sozinho em 3,5 s se o
  JavaScript da página não marcar `data-movimento="vivo"`. Sem JS, com o
  script bloqueado ou com `prefers-reduced-motion`, a página é a de antes.
- **`data-revelar`** marca o que entra quando chega na tela (valor =
  direção: vazio, `esquerda`, `direita`, `zoom`; `--ordem` escalona). A
  entrada é ANIMAÇÃO, não transição: o que reage ao mouse usa a propriedade
  `translate`, que não briga com o `transform` da entrada.
- **As demonstrações** (`components/demos.tsx`: os avisos do hero, a conversa
  do WhatsApp, o Copilot) contam a mesma história das telas fotografadas da
  Clínica Aurora — Mariana Costa, Dra. Ana Lima, quinta às 10h. São
  `aria-hidden` (o texto alternativo das telas já diz o que mostram) e andam
  por `useSequencia` só enquanto estão na tela. Sem movimento, ficam paradas:
  as conversas no FIM (inteiras), os avisos no primeiro.
- **O destaque do título** ("num lugar só.") é a cor rosé, sem traço embaixo
  (cortava o "g" e parecia link). Com movimento, um brilho passa UMA vez
  pelas palavras quando o título entra, e elas terminam rosé sólido.
- O que é contínuo (a faixa, o brilho do hero, a vez dos passos, o celular
  flutuando) é `infinite` só sob a classe. Durações, curvas e tamanhos são
  token em `app/site.css` (`--site-mov-*`, `--site-curva*`, `--site-demo-*`).
- A prova é `e2e-site/movimento.spec.ts`: com movimento entra e anda; sem JS,
  com o script bloqueado e com movimento reduzido, nada fica invisível e
  nenhuma animação infinita roda.

## O texto

- **O texto fala o sistema ADAPTADO** (SI1, Bloco Site do plano de
  adaptação, 2026-11-16 — o Heitor: "Sim para o site"): "Documentos" (não
  "Termos e contratos"), "ficha de saúde" (não "anamnese"), o PDV (a venda e
  o recebimento: "Recebeu no PDV"), "oportunidade" (não "lead"), e NENHUM
  cargo como se fosse fixo — "a equipe", "quem atende", "as permissões dela",
  nunca "a recepção", "a gerente", "a profissional", "a contadora" (quem
  decide é a permissão; o cargo é um conjunto de permissões que a rede
  monta). "Termo de consentimento" segue: é um dos tipos de documento.
  "Clínica de estética" fica: é o MERCADO, o que se procura no buscador,
  não a rede dentro do sistema. Trava: `apps/site/tests/texto-adaptado.test.ts`
  (o texto dos arquivos, as perguntas, as telas e o catálogo do plano) e o
  caso "o texto fala o sistema adaptado" de `e2e-site/site.spec.ts`. Novo no
  `Termo`: "PDV" (a comanda, o recebimento).
- **Nada inventado**: sem depoimento, cliente, logo de parceiro ou número de
  uso enquanto não existirem de verdade. Cada promessa é uma funcionalidade
  conferida no DEVLOG e no código.
- **O que depende de terceiro fica de fora até valer em produção**: Instagram e
  Messenger no inbox esperam a análise do app na Meta.
- **Termo do sistema que não se explica sozinho** ganha a explicação no
  próprio texto: `Termo` e as explicações em `components/termo.tsx`
  (sublinhado pontilhado; abre no hover, no foco e no toque; só CSS), e
  `TermosNaTela` a mantém dentro da tela do celular. Hoje: ERP e CRM, WhatsApp
  oficial, modelos aprovados, tarifa da Meta, DRE, inbox, funil e horário de
  silêncio. Explicação só diz o que o sistema faz.
- Funcionalidade nova que muda o que a rede ganha → a página muda junto
  (texto e, se for o caso, uma tela no catálogo e na câmera).
- **"Em breve"** (`#em-breve`, pedido do Heitor, 2026-10-22): o que está
  chegando mora numa seção PRÓPRIA, depois de "E ainda" — cartão tracejado e o
  selo "Em breve" em cada item, sem data prometida. Hoje: emissor de NFS-e,
  integração com Open Banking e o receituário digital Memed. Só entra ali o
  que o Heitor pedir; quando ficar pronto, o item SAI daqui e vai para o
  lugar das funcionalidades. Não entra nos dados estruturados, no `/llms.txt`
  nem nas perguntas (lá só o que existe).
  - A exceção são os **Anúncios** (Meta e Google), que saíram do ar no sistema
    em 14/12: os cartões ficam onde estavam, com o selo (o Heitor, 14/12: "No
    site, adicione um 'Em breve' nos cartões que falam sobre os anúncios") — o
    item "Anúncio ligado à venda" da frente de Marketing e o cartão "Anúncios"
    de "E ainda". "De qual anúncio a cliente veio" fica sem selo: é o inbox,
    que lê o anúncio da mensagem sem a integração. Trava:
    `apps/site/tests/anuncios-em-breve.test.ts`.

## O que nunca fazer aqui

```
❌ Escrever preço na página (é planos_do_site; o sistema é a fonte)
❌ Dizer que o Copilot fica fora do teste (entra desde 27/12), ou que ele continua depois sem um plano que o inclua
❌ Escrever o prazo do teste grátis na página (é teste_do_site; a rede nasce com o da administração)
❌ Pergunta na página fora de lib/perguntas.ts (o FAQPage dos dados estruturados tem de ser a mesma, palavra por palavra)
❌ JSON-LD num <script> sem jsonLd() (o "<" sem escape fecha a tag)
❌ Indicar plano por outra conta que não lib/calculadora (o "mais adequado" é o menor total que cabe, com os adicionais)
❌ Mostrar R$ 0 quando o banco não respondeu (é o último valor bom, ou o aviso)
❌ Dar ao serviço Site a service role ou qualquer segredo (só a chave pública)
❌ Abrir platform_plans para anon em vez de passar pela função (a cota e o id não são vitrine)
❌ Script, pixel ou fonte de fora sem mexer na CSP do site — e sem o Heitor pedir
❌ Depoimento, cliente, logo ou número de uso inventado
❌ Misturar o que ainda não existe com as funcionalidades (é a seção "Em breve", com o selo) — ou pô-lo nos dados estruturados
❌ Prometer funcionalidade que ainda depende de aprovação de terceiro
❌ Foto de tela com dado de cliente real (é a Clínica Aurora, da câmera)
❌ Tamanho de fonte à mão no site (é token em app/site.css)
❌ Spec do site ou da câmera dentro de e2e/ (a completa não sobe o site)
❌ Esconder conteúdo (opacity 0) fora de .site-movimento — sem JS ou com o script bloqueado, ficaria invisível
❌ Animação infinita fora de .site-movimento (quem pede menos movimento a veria)
❌ Demonstração que conta o que as telas não mostram (é a história da Clínica Aurora, não promessa nova)
❌ Levar a exceção do movimento ou do gradiente de fundo para o app da rede (lá vale a skill /lumiere-design)
❌ Prometer no app da cliente pagar ou a logo da rede (o portal não faz) — ou cancelar/remarcar sem o prazo da rede
❌ Chamar o app da cliente de "portal" no texto da página (um nome por conceito: "App da cliente"; a exceção é o comparativo, que usa o nome da funcionalidade do plano)
❌ Nome velho do sistema ("Termos e contratos", "anamnese", "lead") ou cargo como se fosse fixo ("a recepção", "a profissional", "a gerente", "a contadora", "o cargo dela decide") — SI1; apps/site/tests/texto-adaptado.test.ts trava
❌ Dizer que a cliente baixa um app à parte ou "o app da sua clínica" (é o mesmo app; o login abre a visão dela)
```
