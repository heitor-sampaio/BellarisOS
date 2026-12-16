# Conferência 2, etapa 5: CRM e Inbox (15/12/2026)

As 147 regras de `docs/catalogo/crm-inbox.md` foram executadas uma a uma por 8 agentes, em 8 redes de teste ("[sim] Conferência 2 CR1" a "CR8"), na homologação local (o build dos três apps contra o banco local). Cada "não cumpre" foi refeito por outro agente.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 132 (11 delas provadas por teste automático) |
| Não cumpria, corrigida | 12 (CL-01, CL-08, TG-07, TG-14, LG-11, LG-12, LG-15, IM-08, IM-20, IN-13, OP-26 e OP-37) |
| Texto do catálogo velho, corrigido | 2 (LG-05 e LG-14) |
| Duas regras se contradizem: pergunta ao Heitor | 1 (TG-11, só na Agenda) |

- **CL-01 e CL-08**: o "Unificar" punha um CPF na ficha que tinha passaporte ou RNE, e ela ficava com os dois. Agora recusa, e a pergunta diz isso antes do clique. Prova: `apps/web/tests/unificar-documento.test.ts`.
- **TG-07**: com a tag escrita em outra caixa no endereço, o Financeiro e os Tratamentos mostravam a lista vazia. Provas: `apps/web/tests/tags-o-nome-do-vocabulario-no-filtro.test.ts` e `apps/web/e2e/financeiro-filtro-de-tags.spec.ts`.
- **TG-14**: o filtro do inbox não oferecia a tag arquivada que alguém ainda tem.
- **LG-11**: o pacote da LGPD copiava os PDFs assinados, mas não dizia onde: a cliente não tinha como abrir. Agora o PDF e o JSON trazem o link de cada um. Prova: `apps/web/tests/lgpd-pacote-entrega-o-pdf-assinado.test.ts`.
- **LG-12**: a foto de um campo da ficha de atendimento ("Foto do antes") saía só como "Foto anexada". Agora vai com o link. O agente deu a regra como cumprida e anotou a dúvida fora da lista. Prova: `apps/web/tests/lgpd-foto-do-campo-com-link.test.ts`.
- **LG-15**: a aba Documentos da ficha arquivada ainda oferecia emitir, assinar e cancelar. Agora só "Ver" e "PDF". Prova: `apps/web/tests/ficha-arquivada-documentos-so-leitura.test.ts`.
- **IM-08**: com "Facebook" na Origem e "google" na UTM da mesma linha, a prévia dizia Meta Ads e a oportunidade gravava Google Ads. Vale a da linha.
- **OP-37**: na importação, o valor negativo e o acima do limite diziam "Valor ilegível". Agora dizem o motivo. Prova das duas: `apps/web/tests/importacao-origem-e-valor-da-linha.test.ts`.
- **IM-20**: o "Cliente desde" do pacote da LGPD era a data do cadastro, mesmo com a da planilha na ficha.
- **IN-13**: clicar numa conversa do "Também falou aqui" não abria a que estava fora das 30 primeiras da lista. Prova: `apps/web/e2e/inbox-paginado.spec.ts`.
- **OP-26**: a oportunidade perdida por uma automação ficava sem a data da perda. Prova: `apps/web/tests/automacao-perda-tem-a-data.test.ts`.
- **LG-05 e LG-14**: o sistema fazia o certo, e o texto estava velho (o prazo aparece também em preparo; a exclusão da conta entrou em 03/12).

## Fora da lista, corrigido por ferir regra escrita

- **A mensagem do número editado se perdia.** Com o telefone da pessoa trocado no card ou no painel, a mensagem que chegava do número novo não era gravada, e o webhook respondia que deu certo. Agora cai na conversa dela. Prova: `apps/web/e2e/contato-propaga.spec.ts`.
- **O "Agendar" do inbox** abria com o telefone cru ("5511991230001"). Prova: `apps/web/e2e/telefone-formatado.spec.ts`.

## Regras que uma rede só, ou a tela, não deixa montar

- **PO-03, PO-04 e PO-05** pedem a mesma pessoa em duas redes: `apps/web/e2e/portal-cliente-varias-redes.spec.ts`.
- **PO-10** pede um número conectado de verdade: `apps/web/e2e/portal-cliente-a-unidade.spec.ts`.
- **LG-01 e LG-02**, a exclusão da conta: `apps/web/e2e/conta-exclusao.spec.ts` e `apps/web/tests/exclusao-de-conta.test.ts`.
- **LG-13** pede uma falha no meio do pacote: `apps/web/tests/lgpd-pacote-entrega-o-pdf-assinado.test.ts`.
- **IM-19** pede o banco fora do ar no meio da importação: `apps/web/tests/importacao-andamento.test.ts`.
- **CL-18** pede visitas de dias passados: `apps/web/tests/ultima-visita-da-lista-de-clientes.test.ts`.
- **PO-01 e OP-22**, na parte do Copilot: `apps/web/tests/copilot-documento-do-cadastro.test.ts` e `apps/web/tests/copilot-mover-pergunta-automacoes.test.ts`. A conversa com o Copilot de verdade fica para a etapa dele.

O que os agentes viram fora da lista, sem ferir regra escrita, está em `docs/para-o-heitor.md`, seção 76.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| CL-01 | CR1 | Não cumpria: corrigida |
| CL-02 | CR1 | Cumpre |
| CL-03 | CR1 | Cumpre |
| CL-04 | CR1 | Cumpre |
| CL-05 | CR1 | Cumpre |
| CL-06 | CR1 | Cumpre |
| CL-07 | CR1 | Cumpre |
| CL-08 | CR1 | Não cumpria: corrigida |
| CL-09 | CR1 | Cumpre |
| CL-10 | CR1 | Cumpre |
| CL-11 | CR1 | Cumpre |
| CL-12 | CR1 | Cumpre |
| CL-13 | CR1 | Cumpre |
| CL-14 | CR1 | Cumpre |
| CL-15 | CR1 | Cumpre |
| CL-16 | CR1 | Cumpre |
| CL-17 | CR1 | Cumpre |
| CL-18 | CR1 | Cumpre (provada por teste automático) |
| CL-19 | CR1 | Cumpre |
| CL-20 | CR1 | Cumpre |
| CL-21 | CR1 | Cumpre |
| CL-22 | CR1 | Cumpre |
| CL-23 | CR1 | Cumpre |
| CL-24 | CR1 | Cumpre |
| CL-25 | CR1 | Cumpre |
| CL-26 | CR1 | Cumpre |
| TG-01 | CR2 | Cumpre |
| TG-02 | CR2 | Cumpre |
| TG-03 | CR2 | Cumpre |
| TG-04 | CR2 | Cumpre |
| TG-05 | CR2 | Cumpre |
| TG-06 | CR2 | Cumpre |
| TG-07 | CR2 | Não cumpria: corrigida |
| TG-08 | CR2 | Cumpre |
| TG-09 | CR2 | Cumpre |
| TG-10 | CR2 | Cumpre |
| TG-11 | CR2 | Duas regras se contradizem na Agenda: pergunta ao Heitor |
| TG-12 | CR2 | Cumpre |
| TG-13 | CR2 | Cumpre |
| TG-14 | CR2 | Não cumpria: corrigida |
| PO-01 | CR3 | Cumpre (provada por teste automático) |
| PO-02 | CR3 | Cumpre |
| PO-03 | CR3 | Cumpre (provada por teste automático) |
| PO-04 | CR3 | Cumpre (provada por teste automático) |
| PO-05 | CR3 | Cumpre (provada por teste automático) |
| PO-06 | CR3 | Cumpre |
| PO-07 | CR3 | Cumpre |
| PO-08 | CR3 | Cumpre |
| PO-09 | CR3 | Cumpre |
| PO-10 | CR3 | Cumpre (provada por teste automático) |
| PO-11 | CR3 | Cumpre |
| PO-12 | CR3 | Cumpre |
| PO-13 | CR3 | Cumpre |
| PO-14 | CR3 | Cumpre |
| LG-01 | CR4 | Cumpre (provada por teste automático) |
| LG-02 | CR4 | Cumpre (provada por teste automático) |
| LG-03 | CR4 | Cumpre |
| LG-04 | CR4 | Cumpre |
| LG-05 | CR4 | Texto do catálogo velho, corrigido |
| LG-06 | CR4 | Cumpre |
| LG-07 | CR4 | Cumpre |
| LG-08 | CR4 | Cumpre |
| LG-09 | CR4 | Cumpre |
| LG-10 | CR4 | Cumpre |
| LG-11 | CR4 | Não cumpria: corrigida |
| LG-12 | CR4 | Não cumpria: corrigida |
| LG-13 | CR4 | Cumpre (provada por teste automático) |
| LG-14 | CR4 | Texto do catálogo velho, corrigido |
| LG-15 | CR4 | Não cumpria: corrigida |
| IM-01 | CR5 | Cumpre |
| IM-02 | CR5 | Cumpre |
| IM-03 | CR5 | Cumpre |
| IM-04 | CR5 | Cumpre |
| IM-05 | CR5 | Cumpre |
| IM-06 | CR5 | Cumpre |
| IM-07 | CR5 | Cumpre |
| IM-08 | CR5 | Não cumpria: corrigida |
| IM-09 | CR5 | Cumpre |
| IM-10 | CR5 | Cumpre |
| IM-11 | CR5 | Cumpre |
| IM-12 | CR5 | Cumpre |
| IM-13 | CR5 | Cumpre |
| IM-14 | CR5 | Cumpre |
| IM-15 | CR5 | Cumpre |
| IM-16 | CR5 | Cumpre |
| IM-17 | CR5 | Cumpre |
| IM-18 | CR5 | Cumpre |
| IM-19 | CR5 | Cumpre (provada por teste automático) |
| IM-20 | CR5 | Não cumpria: corrigida |
| IM-21 | CR5 | Cumpre |
| IM-22 | CR5 | Cumpre |
| IM-23 | CR5 | Cumpre |
| IN-01 | CR6 | Cumpre |
| IN-02 | CR6 | Cumpre |
| IN-03 | CR6 | Cumpre |
| IN-04 | CR6 | Cumpre |
| IN-05 | CR6 | Cumpre |
| IN-06 | CR6 | Cumpre |
| IN-07 | CR6 | Cumpre |
| IN-08 | CR6 | Cumpre |
| IN-09 | CR6 | Cumpre |
| IN-10 | CR6 | Cumpre |
| IN-11 | CR6 | Cumpre |
| IN-12 | CR6 | Cumpre |
| IN-13 | CR6 | Não cumpria: corrigida |
| IN-14 | CR6 | Cumpre |
| IN-15 | CR6 | Cumpre |
| IN-16 | CR6 | Cumpre |
| IN-17 | CR6 | Cumpre |
| IN-18 | CR6 | Cumpre |
| OP-01 | CR7 | Cumpre |
| OP-02 | CR7 | Cumpre |
| OP-03 | CR7 | Cumpre |
| OP-04 | CR7 | Cumpre |
| OP-05 | CR7 | Cumpre |
| OP-06 | CR7 | Cumpre |
| OP-07 | CR7 | Cumpre |
| OP-08 | CR7 | Cumpre |
| OP-09 | CR7 | Cumpre |
| OP-10 | CR7 | Cumpre |
| OP-11 | CR7 | Cumpre |
| OP-12 | CR7 | Cumpre |
| OP-13 | CR7 | Cumpre |
| OP-14 | CR7 | Cumpre |
| OP-15 | CR7 | Cumpre |
| OP-16 | CR7 | Cumpre |
| OP-17 | CR7 | Cumpre |
| OP-18 | CR7 | Cumpre |
| OP-19 | CR7 | Cumpre |
| OP-20 | CR8 | Cumpre |
| OP-21 | CR8 | Cumpre |
| OP-22 | CR8 | Cumpre (provada por teste automático) |
| OP-23 | CR8 | Cumpre |
| OP-24 | CR8 | Cumpre |
| OP-25 | CR8 | Cumpre |
| OP-26 | CR8 | Não cumpria: corrigida |
| OP-27 | CR8 | Cumpre |
| OP-28 | CR8 | Cumpre |
| OP-29 | CR8 | Cumpre |
| OP-30 | CR8 | Cumpre |
| OP-31 | CR8 | Cumpre |
| OP-32 | CR8 | Cumpre |
| OP-33 | CR8 | Cumpre |
| OP-34 | CR8 | Cumpre |
| OP-35 | CR8 | Cumpre |
| OP-36 | CR8 | Cumpre |
| OP-37 | CR8 | Não cumpria: corrigida |
