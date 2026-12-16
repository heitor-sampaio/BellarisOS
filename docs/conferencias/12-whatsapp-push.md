# Conferência 2, etapa 11: WhatsApp e avisos no celular (16/12/2026)

As 79 regras de `docs/catalogo/whatsapp-push.md` foram conferidas contra o build dos três apps e o banco local, com a Meta e o WhatsApp Web falsos. Nada foi enviado a número de verdade.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 76 |
| Não cumpria, corrigida | 2 (WL-07, NE-04) |
| Só em parte testada | 1 (NA-01) |

O que foi corrigido:

- **WL-07, editar mensagem.** Com o número que enviou fora do ar, a edição saía pelo número padrão, que não conhece a mensagem. Sem padrão, mudava só no sistema. Nos dois casos a tela dizia que editou, e a cliente continuava com o texto antigo. Agora a edição é recusada com o nome do número, e a conversa não muda.
- **NE-04, quem causou não recebe.** A pessoa que atende recebia no sino a chegada que ela mesma marcou, o horário que ela passou para si e o que repassou para si ao desativar um membro. Agora só a outra pessoa é avisada.

Onze textos velhos que o catálogo apontava foram resolvidos: o caminho da tela (Configurações → Integrações), o inbox vazio (é a Admin da rede quem conecta), o "só os meus" que ainda aparecia no levantamento e duas regras que citavam o Heitor sem a fala dele. O código e as telas já estavam certos.

Provas novas: `apps/web/e2e/whatsapp-editar-numero-fora-do-ar.spec.ts` e `apps/web/e2e/notificacoes-quem-causou-nao-recebe.spec.ts`, seis casos, vistos falhando antes da correção (menos o caso de controle). Nenhum teste existente mudou.

## O que ficou sem teste na tela

- **NA-01:** o sino foi conferido ao vivo. A chegada do aviso num celular ou num navegador de verdade não dá para testar aqui: pede um aparelho registrado e as chaves da produção. O registro do aparelho e o toque que abre a tela têm teste (`tests/push-da-equipe-no-app.test.ts`).
- **A janela da Meta** (WC-01) e o QR Code de um celular de verdade foram feitos com os provedores falsos.

## Regra por regra

"Ao vivo" é no build, pela tela ou pela ação do servidor, com o resultado lido no banco.

| Regra | Situação | Como foi conferida |
|---|---|---|
| WN-01 | Cumpre | `e2e/whatsapp-numeros-tela.spec.ts`, `e2e/whatsapp-conexao-nao-sobrescreve.spec.ts` |
| WN-02 | Cumpre | `e2e/whatsapp-conexao-nao-sobrescreve.spec.ts`, `e2e/whatsapp-conexao-nova.spec.ts` |
| WN-03 | Cumpre | `e2e/whatsapp-modo-oficial.spec.ts`, `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WN-04 | Cumpre | `e2e/whatsapp-modo-oficial.spec.ts` e o vermelho, no código da tela |
| WN-05 | Cumpre | `e2e/whatsapp-numeros-modelagem.spec.ts`, `e2e/whatsapp-numeros-tela.spec.ts` |
| WN-06 | Cumpre | `e2e/whatsapp-nome-do-numero.spec.ts`, `tests/whatsapp-nome-ao-renomear.test.ts` |
| WN-07 | Cumpre | no código: a entrada, o alcance e o envio não leem a unidade do número |
| WN-08 | Cumpre | `e2e/planos-recursos.spec.ts` |
| WN-09 | Cumpre | `e2e/whatsapp-remover-numero.spec.ts` |
| WN-10 | Cumpre | `e2e/whatsapp-remover-numero.spec.ts` |
| WN-11 | Cumpre | `e2e/whatsapp-remover-numero.spec.ts` |
| WN-12 | Cumpre | `e2e/whatsapp-responder-por-outro-numero.spec.ts` |
| WN-13 | Cumpre | `e2e/whatsapp-responder-por-outro-numero.spec.ts` |
| WC-01 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts`, `e2e/whatsapp-credencial-manual.spec.ts` |
| WC-02 | Cumpre | `e2e/sdk-da-meta-so-onde-usa.spec.ts` |
| WC-03 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WC-04 | Cumpre | `e2e/whatsapp-conectar-pela-meta-falha.spec.ts` |
| WC-05 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WC-06 | Cumpre | `e2e/whatsapp-credencial-manual.spec.ts` |
| WC-07 | Cumpre | `e2e/whatsapp-credencial-manual.spec.ts` |
| WC-08 | Cumpre | `e2e/whatsapp-conexao-nova.spec.ts` |
| WC-09 | Cumpre | ao vivo e `e2e/whatsapp-sem-marca.spec.ts` |
| WL-01 | Cumpre | `e2e/whatsapp-numeros-modelagem.spec.ts`, `e2e/whatsapp-numeros-tela.spec.ts` |
| WL-02 | Cumpre | ao vivo e `tests/numero-de-saida.test.ts` |
| WL-03 | Cumpre | ao vivo |
| WL-04 | Cumpre | ao vivo |
| WL-05 | Cumpre | ao vivo, no banco: sem ficha, encerrada, removida e entre várias |
| WL-06 | Cumpre | ao vivo e `tests/inbox-numero-da-bolha.test.ts` |
| WL-07 | Não cumpria, corrigida | ver acima |
| WT-01 | Cumpre | no menu e na tela; só existe em `/admin` |
| WT-02 | Cumpre | `e2e/templates-por-waba.spec.ts` |
| WT-03 | Cumpre | `e2e/templates-por-numero.spec.ts` |
| WT-04 | Cumpre | `e2e/templates-por-numero.spec.ts`, `tests/templates-importar.test.ts` |
| WT-05 | Cumpre | `e2e/templates-por-numero.spec.ts` |
| WT-06 | Cumpre | `tests/templates-rascunho-fica-ao-desligar.test.ts` |
| WT-07 | Cumpre | `e2e/templates-por-numero.spec.ts` |
| WT-08 | Cumpre | `e2e/templates-por-numero.spec.ts`, `e2e/mensagens-meta.spec.ts` |
| WT-09 | Cumpre | `e2e/mensagens-meta.spec.ts`, `tests/templates-importar.test.ts` |
| WT-10 | Cumpre | ao vivo: rede com plano sem templates |
| WT-11 | Cumpre | ao vivo |
| WT-12 | Cumpre | ao vivo e `tests/inbox-janela-so-na-api-oficial.test.ts` |
| WH-01 | Cumpre | `e2e/whatsapp-caixa-na-entrada.spec.ts`, `e2e/api-sem-credencial.spec.ts` |
| WH-02 | Cumpre | `e2e/whatsapp-historico-sem-duplicar.spec.ts`, `e2e/whatsapp-duas-caixas-entrada.spec.ts` |
| WH-03 | Cumpre | `e2e/whatsapp-historico-uazapi.spec.ts`, `tests/uazapi-historico.test.ts` |
| WH-04 | Cumpre | `e2e/whatsapp-historico-uazapi.spec.ts`, `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WH-05 | Cumpre | `e2e/whatsapp-conexao-nova.spec.ts`, `e2e/whatsapp-historico-uazapi.spec.ts` |
| WH-06 | Cumpre | `e2e/acoes-em-lote.spec.ts` |
| WH-07 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WH-08 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WH-09 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts` |
| WM-01 | Cumpre | `e2e/whatsapp-cobranca.spec.ts` |
| WM-02 | Cumpre | `tests/whatsapp-cobranca.test.ts` |
| WM-03 | Cumpre | `e2e/whatsapp-cobranca.spec.ts` |
| WM-04 | Cumpre | `e2e/whatsapp-cobranca.spec.ts` |
| WM-05 | Cumpre | `e2e/whatsapp-cobranca.spec.ts` |
| WM-06 | Cumpre | `e2e/whatsapp-cobranca.spec.ts` |
| WE-01 | Cumpre | `e2e/suporte-credenciais.spec.ts` |
| WE-02 | Cumpre | ao vivo, com a rede suspensa; a fila das automações e a campanha, no código |
| NA-01 | Só em parte testada | o sino, ao vivo; o aparelho, só em teste (ver acima) |
| NA-02 | Cumpre | `e2e/campanha-defeitos-do-levantamento.spec.ts` |
| NA-03 | Cumpre | ao vivo |
| NA-04 | Cumpre | ao vivo |
| NE-01 | Cumpre | ao vivo e `e2e/notificacoes-interessados.spec.ts` |
| NE-02 | Cumpre | ao vivo e `e2e/notificacoes-interessados.spec.ts` |
| NE-03 | Cumpre | `e2e/notificacoes-so-os-meus.spec.ts` |
| NE-04 | Não cumpria, corrigida | ver acima |
| NE-05 | Cumpre | ao vivo |
| NE-06 | Cumpre | `e2e/estoque-minimo-no-sino.spec.ts`, `e2e/estoque-lote-vencendo-no-sino.spec.ts`, `e2e/notificacoes-interessados.spec.ts` |
| NC-01 | Cumpre | ao vivo: os cinco avisos |
| NC-02 | Cumpre | `tests/plano-proposto-avisa-a-cliente.test.ts` |
| NC-03 | Cumpre | ao vivo: os cinco avisos da NC-01 foram os únicos; os modelos desligados, na etapa das Automações |
| NC-04 | Cumpre | `e2e/portal-cliente-varias-redes.spec.ts`, `e2e/campanha-defeitos-do-levantamento.spec.ts` |
| NC-05 | Cumpre | ao vivo e `tests/plano-proposto-avisa-a-cliente.test.ts` |
| NC-06 | Cumpre | `e2e/campanha-aviso-no-celular.spec.ts`, `tests/automacoes-aviso-no-celular-sem-aparelho.test.ts` |
| IG-01 | Cumpre | ao vivo |
| IG-02 | Cumpre | `e2e/whatsapp-cadastro-incorporado.spec.ts`, `e2e/whatsapp-credencial-manual.spec.ts`, `e2e/templates-por-numero.spec.ts` |
| IG-03 | Cumpre | ao vivo, com a Admin da rede e com quem só tem o CRM |
| IG-04 | Cumpre | ao vivo e `e2e/credenciais-fora-da-sessao.spec.ts` |
| IG-05 | Cumpre | `e2e/mensagens-meta.spec.ts`, `tests/endereco-publico.test.ts` |
