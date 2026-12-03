# Google Play: o material do app Android

Tudo o que o Play Console pede para publicar o BellarisOS (`com.archlabs.bellarisos`).
O texto segue a regra do site: nada inventado, cada promessa é uma funcionalidade que
existe e que funciona DENTRO do app (o Copilot por voz ficou de fora: a casca não pede o
microfone).

As imagens saem das telas reais do site (`apps/site/public/telas/`, da "Clínica Aurora"
fictícia). Mudou a tela, roda a câmera do site e gera estas de novo.

## Ficha principal (Presença na loja → Ficha principal da loja)

**Nome do app** (até 30 caracteres)

```
BellarisOS
```

**Descrição curta** (até 80)

```
Agenda, WhatsApp, prontuário e o app da cliente num sistema só para a clínica.
```

**Descrição completa** (até 4000)

```
O BellarisOS é o sistema da clínica de estética: agenda, conversas de WhatsApp, prontuário, vendas, financeiro e marketing num lugar só. Este app leva o sistema para o celular da equipe e das clientes da clínica.

Para entrar, você precisa do acesso que a clínica cria para você.

PARA A CLIENTE DA CLÍNICA
• Agende sozinha, nos horários livres dos procedimentos que a clínica libera no app
• Veja o próximo horário e o que falta confirmar
• Remarque ou cancele dentro do prazo da clínica
• Aceite o plano de tratamento e acompanhe as sessões feitas e as que faltam
• Assine termos e contratos pelo celular, todos de uma vez
• Acompanhe os pontos, as recompensas e os créditos
• Avalie o atendimento
• Receba um aviso a cada passo: horário confirmado, documento para assinar, pontos
• Peça uma cópia dos seus dados, como manda a LGPD

PARA A EQUIPE
• O WhatsApp da clínica numa caixa só, com a ficha da cliente ao lado
• Agenda por quem atende e por sala, com confirmação, chegada e falta
• Prontuário, ficha de saúde, fotos e o mapa de injetáveis
• PDV: cada venda numa comanda, à vista ou parcelada
• Financeiro, caixa e comissões
• Estoque com lotes e a baixa no próprio atendimento
• Automações, campanhas e fidelidade com pontos
• Copilot: peça por texto para agendar, consultar ou lançar, e confirme antes de gravar
• Notificações no celular

CUIDADO COM OS DADOS
• Cada pessoa vê só o que a permissão dela libera
• O prontuário é só de quem tem a permissão do clínico
• Os dados de uma clínica nunca aparecem para outra
• O suporte do BellarisOS só entra na conta quando a clínica libera

Ainda não usa o BellarisOS? Conheça e teste grátis em bellarisos.com.
```

**Imagens** (nesta pasta)

| Campo do Console | Arquivo | Tamanho |
|---|---|---|
| Ícone do app | `icone-512.png` | 512 × 512 |
| Gráfico de recursos | `grafico-de-recursos-1024x500.png` | 1024 × 500 |
| Capturas de tela do telefone | `capturas-celular/01…04` | 1080 × 1920 |
| Capturas de tablet de 7" e de 10" | `capturas-tablet/01…04` (as mesmas nos dois) | 1920 × 1080 |

As capturas de tablet são opcionais. Sem elas o app continua aparecendo em tablet, só
não ganha destaque ali.

## Detalhes do app

| Campo | Valor |
|---|---|
| Categoria | Empresas |
| Tags | Gestão de negócios, Agenda, Saúde e beleza (escolher na lista do Console) |
| Site | https://bellarisos.com |
| E-mail de contato | **o Heitor define** (aparece em público na ficha). O da política é hello@archlabs.com.br |
| Telefone | opcional |
| Política de privacidade | https://app.bellarisos.com/privacidade |

## Conteúdo do app (Política → Conteúdo do app)

**Política de privacidade.** A URL acima é pública (abre sem login) e diz o responsável
(ARCH, com CNPJ, endereço e o encarregado), como a Play exige. Ela aponta para a página de
exclusão de conta.

**Acesso ao app** (o Console chama de "Detalhes do login"). "Sim, parte do app é
restrita". O revisor entra na rede de revisão, a "Clínica Demonstração" (dados fictícios,
plano ULTRA em cortesia), criada em 2026-12-03 por `apps/web/scripts/rede-de-revisao.mjs`:

- `revisao.equipe@demo.bellarisos.com`: equipe, cargo Admin da rede (vê tudo, atende na
  unidade);
- `revisao.cliente@demo.bellarisos.com`: cliente com o app.

As senhas são definitivas (sem a marca de provisória, senão o revisor cairia na tela de
troca) e moram em `D:\ARCH\Chaves\BellarisOS\LEIA-revisao-das-lojas.md`. A loja entra de
novo a cada atualização: não apagar a rede nem trocar as senhas. Se o banco for limpo,
rodar o script de novo e pôr as senhas novas no Console.

No Console, um "Detalhes do login" para cada conta, em inglês (a Play pede). A instrução
da conta da equipe:

```
Tap "Entrar" (Sign in) and use this e-mail and password. This account opens the clinic team system (schedule, conversations, patient records, sales, finance) of a demonstration clinic with fictitious data. A second login, for the clinic's client app, is listed separately. No two-step verification is required. The app is in Brazilian Portuguese.
```

A da conta da cliente:

```
Tap "Entrar" (Sign in) and use this e-mail and password. This account opens the client app of the same demonstration clinic: book an appointment, see upcoming appointments, loyalty points and documents. All data is fictitious. The app is in Brazilian Portuguese.
```

**Anúncios.** Não, o app não tem anúncios.

**Classificação do conteúdo** (questionário IARC). Categoria: "Todos os outros tipos de
app". Violência, sexo, linguagem, drogas, jogos de azar: não. Os usuários interagem entre
si: sim (as conversas da clínica com a cliente). Compartilha a localização: não. Compras
digitais: não (pelo app não se contrata nada, ver abaixo). Resultado esperado: Livre.

**Público-alvo.** 18 anos ou mais. O app não é para crianças.

**App de notícias**: não. **App governamental**: não. **Recursos financeiros**: nenhum.
**Apps de saúde**: o Console tem uma declaração para apps com dados de saúde. O
BellarisOS guarda prontuário e ficha de saúde. Marcar a opção de registros de saúde
(gestão clínica) que o formulário oferecer; a lista exata de opções eu não consegui
conferir.

## Segurança dos dados (Política → Conteúdo do app → Segurança dos dados)

Conta o que o app inteiro coleta, inclusive pela tela web que ele abre.

- Coleta ou compartilha dados: **sim**.
- Criptografados em trânsito: **sim** (só HTTPS).
- Forma de pedir a exclusão: **sim**. No app, a cliente exclui a conta no Perfil e a
  equipe em Trocar senha.
- URL de exclusão da conta (o Console pede na seção "Exclusão de dados"):
  `https://app.bellarisos.com/excluir-conta` (pública, abre sem login).
- Compartilhamento com terceiros: **não**. Os provedores que processam em nome do
  BellarisOS (banco, hospedagem, WhatsApp, Firebase, o modelo do Copilot) não contam como
  compartilhamento na definição da Play.

| Tipo de dado (nome no Console) | Coletado | Obrigatório | Finalidade |
|---|---|---|---|
| Informações pessoais: nome, e-mail, telefone, endereço, IDs do usuário | sim | sim | Funcionalidade do app, gerenciamento da conta |
| Informações pessoais: outras (CPF, data de nascimento) | sim | sim | Funcionalidade do app, gerenciamento da conta |
| Saúde e condicionamento físico: informações de saúde | sim | não | Funcionalidade do app |
| Informações financeiras: histórico de compras | sim | não | Funcionalidade do app |
| Mensagens: outras mensagens no app | sim | não | Funcionalidade do app |
| Fotos e vídeos: fotos | sim | não | Funcionalidade do app |
| Arquivos e documentos | sim | não | Funcionalidade do app |
| Atividade no app: interações no app (o registro de quem fez o quê) | sim | sim | Segurança, prevenção de fraudes e conformidade |
| IDs do dispositivo ou outros (o token do aviso no celular) | sim | não | Funcionalidade do app |

Localização, contatos do aparelho, áudio, histórico de navegação e dados para anúncio: não.

## O pacote (AAB)

É o primeiro envio (o Heitor, 2026-12-03: "Não teve nenhum upload na playstore ainda").

- **A chave de envio nasce agora**, e é do Heitor: no Android Studio, Build → Generate
  Signed App Bundle → "Create new…". Ela não entra no repositório (o `.gitignore` tira
  `*.jks` e `*.keystore`); guardar o arquivo e as senhas fora do computador. No
  primeiro envio, a Play oferece guardar a chave que assina o app (Play App Signing): com
  ela, perder a chave de envio tem conserto pelo Console.
- **O versionCode** está em 2 (`apps/native/android/app/build.gradle`; o 1 subiu e foi
  trocado antes da revisão), e sobe a cada envio seguinte: a Play recusa um código que já
  recebeu, mesmo que nunca tenha sido publicado.
- **O `google-services.json`** tem de estar em `apps/native/android/app/` na máquina do
  build, senão o push não liga.
- **O nome do pacote** (`com.archlabs.bellarisos`) não muda depois do primeiro envio.

**Conta de desenvolvedor pessoal ou de organização.** Conta PESSOAL criada depois de
novembro de 2023 só publica em produção depois de um teste fechado com pelo menos 12
testadores por 14 dias seguidos. Conta de ORGANIZAÇÃO (a ARCH, pelo CNPJ) não tem essa
etapa. O Console mostra qual é a da conta.

Gerar: Android Studio → Build → Generate Signed App Bundle → `release`, com a chave de
upload. O arquivo sai em `apps/native/android/app/release/app-release.aab`.

A chave de envio foi criada em 2026-12-03 e mora em `D:\ARCH\Chaves\BellarisOS`
(`bellarisos-upload.jks`, alias `upload`, a senha no `LEIA-senha.txt` ao lado). O build
de loja passa a chave pela linha de comando, sem gravá-la no projeto:
`gradlew bundleRelease -Pandroid.injected.signing.store.file=… -Pandroid.injected.signing.store.password=… -Pandroid.injected.signing.key.alias=upload -Pandroid.injected.signing.key.password=…`.

O app pede: internet e notificações (Android 13 em diante). Nenhuma permissão sensível.
O target (e o compile) está na API 36 e o mínimo na 24: a Proteção Automática da Play
recusou o primeiro pacote com o mínimo em 23, e a confirmação da versão barrou o target 35
("precisa ser de pelo menos 36").

## Pontos de revisão já resolvidos (2026-12-03, na main)

- **Compra dentro do app.** Pelo app não se contrata adicional nem se muda de plano (o
  Heitor, 2026-12-03: "apenas pela versão desktop"), e os links de pagar o BellarisOS
  somem. O sistema reconhece o app pela marca `BellarisOSApp` no user-agent e por
  `Capacitor.isNativePlatform()`, que cobre também o app antigo da Play.
- **Exclusão de conta.** No app (Perfil para a cliente, Trocar senha para a equipe) e
  pela URL pública `/excluir-conta`.
- **A política diz o responsável.** O `controlador.ts` está preenchido.

Sobra o que é do Heitor: colar as senhas da rede de revisão no "Detalhes do login".
