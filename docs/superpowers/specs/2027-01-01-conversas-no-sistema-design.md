# Conversas: o WhatsApp dentro do Sistema

O Heitor, 01/01/2027: "eu quero ter um chat whatsapp web no admin do sistema também, vou
conectar um numero só pra isso". À proposta no chat (caminho 1, com as telas): "Sim". O que
está marcado com (C) é decisão do Claude, para ele conferir.

## Para quê

Falar com quem está testando e com quem já assina sem sair do Sistema, sabendo de que rede é
cada conversa. A finalidade é leitura do Claude; o Heitor não a corrigiu.

## Caminhos

1. Chat próprio no Sistema (escolhido): tela e tabelas próprias, com o cliente do WhatsApp Web
   que já existe. Liga a conversa à rede e não mistura contatos com os dados das clínicas.
2. Uma rede interna usando o inbox da clínica: quase nada a construir, mas em outro app e
   login, sem saber quem está em teste.

## As telas

**Menu**: "Conversas" entre Redes e Financeiro, sem abas, com o número de conversas não lidas.

**Conversas** (`/conversas`):
- À esquerda, a lista: nome, rede (ou "sem rede"), começo da última mensagem, hora e não
  lidas. Da mais recente para a mais antiga, com busca por nome, telefone e rede.
- No meio, a conversa por dia, com entregue e lido, quem respondeu e o campo de escrever.
  Enter envia, Shift+Enter quebra linha. Anexo de até 20 MB e gravação de voz.
- À direita, a rede: situação, dias de teste, último acesso, "Abrir a rede" e "Trocar rede".
  Sem rede: "Ligar a uma rede", com busca.
- No celular, uma coluna por vez: a lista, a conversa e o painel por um botão.
- Sem número conectado, a tela tem só "Conectar o WhatsApp", que leva às Configurações.
- Número caído: um aviso no topo, o histórico legível e o envio travado.

**Configurações → Geral → WhatsApp**: conectar por QR code, o telefone conectado, desconectar,
conectar de novo, trazer o histórico e remover.

**Botão "Conversar"** em Em teste e na página da rede: abre a conversa da rede; sem nenhuma,
abre uma vazia com o telefone do responsável (sem ele, o da rede). Nada sai até alguém
escrever. Sem telefone, o botão não aparece.

## Regras

- **Um número só.** Trocar de número mantém as conversas, e as respostas saem pelo novo. (C)
- **Entrou ou saiu, aparece**: o que chega, o que se envia daqui e o que se responde pelo
  celular. A mesma mensagem nunca aparece duas vezes. Grupo, lista e canal ficam de fora. (C)
- **Rede**: o telefone é comparado com o da rede e o de toda a equipe ativa dela, com e sem o
  9. Bateu com uma só, liga sozinha; com nenhuma ou com mais de uma, fica "sem rede". A
  ligação feita à mão nunca é trocada pelo sistema. As redes [sim] e [e2e] não ligam
  sozinhas. (C)
- **Não lidas** são da equipe toda. Zeram quando um ADMIN abre a conversa ou quando alguém
  responde, inclusive pelo celular; o GERENTE abrir não zera. Ler aqui não manda o "lido" ao
  contato. (C)
- **Envio que falha** fica na conversa com o motivo e "Tentar de novo".
- **Histórico**: ao conectar, o que o WhatsApp liberar, até 180 dias. Entra lido e sem as
  mídias, com a marca do tipo. Trazer de novo não duplica.
- **Acesso**: ADMIN lê, responde, liga a rede e conecta o número; GERENTE só lê; SUPORTE não
  entra. Conectar, desconectar, remover e ligar a rede vão à Auditoria da plataforma, sem o
  texto das mensagens.
- Remover o número apaga a conexão na uazapi e mantém as conversas. (C)

## Por dentro

- **Núcleo**: o cliente da uazapi, a administração da instância, a identidade do contato e o
  cofre saem de `apps/web/lib` para `packages/nucleo`, com os shims no lugar. Mudança sem
  comportamento novo para a clínica; os testes de lá provam.
- **Novo no cliente**: ler ao vivo a mensagem `fromMe`, que `parseInbound` descarta. É um
  método à parte, e o inbox da clínica continua como está.
- **Tabelas**: `platform_chat_numero` (uma linha, credencial cifrada),
  `platform_chat_conversas`, `platform_chat_mensagens` e `platform_chat_sinais` (uma linha sem
  dado, a única que a sessão da plataforma lê). As outras, sem política de acesso nenhuma.
  Índice único pelo id da mensagem. Gravar a mensagem e atualizar a conversa é uma função só
  no banco. Rede apagada deixa a conversa "sem rede".
- **Mídia**: bucket privado `platform-chat`, com link assinado de uma hora.
- **Entrada**: `POST /api/webhooks/uazapi` no Sistema. Só aceita o token da instância
  conectada, comparado em tempo constante; o resto responde 200 e não grava nada.
- **Tempo real**: o sinal avisa e a tela recarrega pelo servidor.
- **Cabeçalhos do Sistema**: o microfone passa a ser permitido só para ele mesmo.
- **Variáveis novas no serviço Sistema**: `UAZAPI_BASE_URL`, `UAZAPI_ADMIN_TOKEN` e
  `CHAVE_DOS_TOKENS_DE_INTEGRACAO`, por referência ao BellarisOS.

## Testes

Com a uazapi falsa, nunca a real: conectar, receber, enviar, responder pelo celular, repetir
a entrega, falha e nova tentativa, mídia, histórico, ligação à rede (uma, nenhuma, várias, à
mão), botão "Conversar", número caído, GERENTE sem gravar, SUPORTE sem entrar, token errado
e a sessão sem ler as tabelas. Os testes do inbox da clínica rodam pela mudança do núcleo.

## Limites

- Puxar conversa com muita gente que nunca falou com o número pode levar o WhatsApp a
  bloqueá-lo. O Sistema só envia uma mensagem por vez, escrita por alguém.
- O número ocupa uma conexão da conta da uazapi.

## Fora

Disparo em massa, resposta automática, Copilot, modelos de mensagem, editar e apagar
mensagem, grupos, vários números, conversa nova com telefone avulso (pelo celular dá, e ela
aparece aqui) e aviso fora da tela.
