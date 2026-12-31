# O monitoramento da infra

O Heitor, 31/12/2026: "eu quero um monitoramento de infra, com status dos serviços,
conferidos a cada 5 minutos". À proposta no chat (caminho 1, com e-mail): "pode".

## Caminhos

1. O Automations Cron, que já roda a cada 5 minutos (escolhido): sem serviço novo, e avisa
   mesmo com o Sistema ou o banco fora. Se a Railway inteira cair, ele cai junto.
2. O Supabase conferindo (pg_cron): fora da Railway, mas para se o Supabase cair.
3. Só um serviço externo: independente, mas vê só o endereço, e o histórico fica fora.

O limite do 1 se cobre depois com um monitor externo no app, se o Heitor quiser.

## O que se confere

- **Nossos**: app da rede, Sistema, Suporte (`/api/health`), site (`/robots.txt`) e as
  tarefas agendadas.
- **De que dependemos**: banco (uma função pública, que lê uma tabela), login, arquivos,
  tempo real (abre a conexão e fecha), WhatsApp Web, Meta, Asaas, OpenAI e Resend.
- Os de fora são chamados sem chave: responder qualquer coisa abaixo de 500 é estar no ar.
  Nada gasta, grava nem envia. Dez segundos sem resposta é falha.

## Quem faz o quê

- `scripts/infra.mjs`, dentro do Automations Cron: mede tudo ao mesmo tempo, entrega ao
  Sistema e manda o e-mail que ele devolver.
- `POST /api/cron/infra` do Sistema: grava a rodada, decide o que caiu e o que voltou, e
  monta o aviso. O estado mora no banco.
- **Cai** na segunda falha seguida. A primeira aparece como "instável". Um e-mail na queda,
  outro na volta. Só marca como avisado depois que o Resend aceita, e a chave de repetição
  dele impede o e-mail dobrado.
- **O Sistema ou o banco fora**: não há onde gravar. O script espera 30 s, mede de novo e, se
  segue sem registrar, manda o e-mail direto, um por hora enquanto durar.
- **Mais de 15 minutos sem rodada** vira a queda "Conferência", com o período, e avisa na volta.
- **Tarefas**: cada execução do cron diz ao Sistema o que rodou e se deu certo. Atrasada é a
  que não dá certo há mais que o limite dela (20 min, 2h15 ou 27 h).
- As rodadas ficam 31 dias; as quedas ficam.

## A tela

Configurações → Infra: a situação geral, uma linha por serviço (agora, tempo de resposta,
24 horas em barras, no ar em 30 dias), as tarefas e as quedas de 30 dias. Relê sozinha a
cada minuto. O Início ganha a linha "Infra" na saúde. Lento é acima de 3 s, e não avisa.

## Fora

Página pública de status, avisar por WhatsApp e acompanhar memória e CPU.
