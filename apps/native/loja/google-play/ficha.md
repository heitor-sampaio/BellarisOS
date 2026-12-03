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
| E-mail de contato | **falta: o Heitor define** (aparece em público na ficha) |
| Telefone | opcional |
| Política de privacidade | https://app.bellarisos.com/privacidade |

## Conteúdo do app (Política → Conteúdo do app)

**Política de privacidade.** A URL acima é pública (abre sem login). A Play exige que a
política identifique quem é o responsável e um contato. Hoje
`packages/nucleo/src/lib/privacidade/controlador.ts` está vazio (razão social, CNPJ,
endereço, encarregado e e-mail), e a página omite esses campos. Preencher antes de enviar.

**Acesso ao app.** "Todas ou algumas funcionalidades são restritas". O revisor precisa de
login. Criar numa rede de demonstração, com dados fictícios:

- um membro da equipe com o cargo de Admin da rede (vê tudo);
- uma cliente com acesso ao portal (o app da cliente).

As duas contas precisam já ter trocado a senha inicial: senha dada pela rede nasce
provisória, e o revisor cairia na tela de troca. Instrução para o revisor:

```
Entre com o e-mail e a senha abaixo em "Entrar". A primeira conta abre o sistema da equipe da clínica (agenda, conversas, prontuário). A segunda abre o app da cliente (agendar, pontos, documentos). Os dados são de uma clínica de demonstração.
```

**Anúncios.** Não, o app não tem anúncios.

**Classificação do conteúdo** (questionário IARC). Categoria: "Todos os outros tipos de
app". Violência, sexo, linguagem, drogas, jogos de azar: não. Os usuários interagem entre
si: sim (as conversas da clínica com a cliente). Compartilha a localização: não. Compras
digitais: ver "Pagamento dentro do app" abaixo. Resultado esperado: Livre.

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
- Forma de pedir a exclusão: **sim**, pelo contato da clínica ou do encarregado
  (a política descreve).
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

O que eu não consigo fazer daqui:

- **A chave de envio.** O app já está na Play (o Heitor, 25/11). O AAB novo precisa da
  MESMA chave de upload do primeiro envio (o arquivo `.jks` ou `.keystore` e as senhas).
  Ela não está no repositório (o `.gitignore` tira `*.jks` e `*.keystore`). Se a chave se
  perdeu, o Console tem o pedido de redefinição da chave de upload.
- **O versionCode.** Está em 1 (`apps/native/android/app/build.gradle`). Tem de passar o
  da última versão enviada, que só o Console mostra.
- **O `google-services.json`** tem de estar em `apps/native/android/app/` na máquina do
  build, senão o push não liga.

Gerar: Android Studio → Build → Generate Signed App Bundle → `release`, com a chave de
upload. O arquivo sai em `apps/native/android/app/release/app-release.aab`.

O app pede: internet e notificações (Android 13 em diante). Nenhuma permissão sensível.
O target está na API 35. Se a Play já exigir a 36 no envio, o Console avisa.

## Pontos que podem barrar a revisão

1. **Pagamento dentro do app.** A Admin da rede contrata adicionais do plano pela tela
   (`components/admin/adicionais-da-rede.tsx`, cobrado pelo Asaas). A Play exige o
   faturamento dela para serviço digital comprado dentro do app. Se o revisor achar essa
   tela, pode recusar. Saída possível: esconder a contratação dentro do app (decisão do
   Heitor).
2. **Exclusão de conta.** A Play exige pedido de exclusão no app e por uma URL quando o
   app deixa criar conta. A tela de login do app não leva ao cadastro (`/register` só
   abre pelo site), então a resposta é que a conta não se cria pelo app. Se o revisor
   achar o `/register`, vai pedir a exclusão.
3. **Política sem o responsável**, enquanto o `controlador.ts` estiver vazio.
