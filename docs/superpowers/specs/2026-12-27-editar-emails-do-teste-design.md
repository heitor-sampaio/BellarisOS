# Editar os e-mails do teste no Sistema

O Heitor, 27/12/2026: "quero uma tela la no admin do sistema onde eu possa editar
esses templates de email". Aprovado por ele no mesmo dia ("sim"), como abaixo.

## O que mudou em 28/12: o editor é de HTML

O Heitor: "ele ta muito engessado, quero que ele seja um editor html"; e, à proposta,
"pode construir o editor de código assim". No lugar dos campos, o assunto e o HTML
inteiro num editor de código, com as marcações (`{{saudacao}}`, `{{link_sair}}`…), a
imagem posta onde está o cursor e a prévia ao lado. O Salvar recusa e-mail sem o link de
sair e marcação errada. O que segue vale no resto. A regra em vigor é a de
`docs/regras/plataforma.md`.

## O que é

Aba "E-mails" no app do Sistema, com os sete e-mails do teste e a chave Ligada /
Desligada da sequência, que nasce desligada.

- A lista mostra o assunto de cada um e "Original" ou "Editado em 27/12".
- Aberto um e-mail, os campos ficam à esquerda e o e-mail pronto à direita, mudando
  enquanto se digita. A prévia alterna entre computador e celular, e entre com e sem
  unidade.
- Edita-se: assunto, abertura, os três passos, o detalhe, o convite, o texto do
  botão, o final de quem não tem unidade e as duas imagens (com a descrição).
- Fixos: a tela que o botão abre e o link de sair da lista.
- "Salvar", "Enviar um teste para mim" (o que está na tela, sem precisar salvar) e
  "Voltar ao original".
- O ADMIN edita, o GERENTE só vê; tudo na Auditoria.
- Vale do próximo envio em diante. Quem já recebeu não recebe de novo.

## Como

- O texto original continua no código, agora no núcleo, porque os dois apps montam o
  e-mail. A edição é uma linha por e-mail (`platform_emails_textos`), só com o que se
  edita; a leitura confere o formato e, se não servir, usa o original.
- Imagem nova vai a um bucket público, com nome novo a cada troca: o e-mail já
  entregue continua mostrando a que tinha.
- O teste sai pelo app da rede, que tem a chave do Resend, por `/api/interno/`.
- Desligada, a sequência não envia nem reserva; o "Enviar um teste" funciona.

## Considerado e deixado

- Editor livre de HTML: um erro quebraria o e-mail no programa de quem recebe.
- Guardar os sete textos no banco desde o início: o original se perderia na primeira
  edição, e "Voltar ao original" precisaria de uma cópia.
