# Conferência 2, etapa 3: Busca (15/12/2026)

As 31 regras de `docs/catalogo/busca.md` (o que se acha, o alcance, o termo, as páginas, as ações e a lista de Planejamentos) foram executadas uma a uma por 2 agentes, em 2 redes de teste ("[sim] Conferência 2 BU1" e "BU2"). Cada "não cumpre" foi refeito por outro agente.

Esta etapa rodou na homologação local (o build dos três apps, servido como em produção, contra o banco local), e não em produção como as anteriores: a campanha está no ar e o banco de produção tem clientes. O código era o mesmo que estava no ar.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 29 |
| Não cumpria, corrigida | 2 (AL-03 e AO-10) |
| Não testada | 0 |

- **AL-03**: no portal da unidade, a busca achava a pessoa da equipe só na unidade principal dela. Quem tem duas unidades estava na lista da Equipe da segunda, e a busca do topo, na mesma página, não a achava. Pela EQ-02 (a EQ1, "Concord."), ela é membro de cada uma. Agora a busca a acha nas duas, e a linha diz as duas unidades (dizia só a principal). Migration `20270130200001`. Prova: `apps/web/e2e/busca-universal-membro-de-duas-unidades.spec.ts`.
- **AO-10**: com texto digitado, o primeiro Esc só esvaziava o campo, e o painel continuava aberto com "Esc para fechar" no rodapé. A regra é decisão do Claude, e a correção é pelo princípio 3 (o que a tela mostra é o que vale): agora um Esc limpa e fecha. Mesma prova.

## Fora da lista

- **Corrigido, porque fere uma regra escrita** (CLAUDE.md §11: o seletor de cargo nunca fica sozinho no primeiro da lista): na Equipe, a recusa do "Criar membro" apagava o e-mail, o registro no conselho e a senha, e o cargo voltava ao primeiro da lista. Nos dois portais. Prova: `apps/web/e2e/equipe-recusa-guarda-o-digitado.spec.ts`.
- **A mesma causa em outras telas, também corrigida.** O React limpa o formulário depois de todo envio, até na recusa. Reproduzi na tela em cinco: "Finalizar atendimento" (a evolução e as intercorrências sumiam, e a conclusão seguinte gravava o prontuário sem elas), Novo lançamento (a categoria sumia, a forma de pagamento voltava a "Não informado" e a data, a hoje), procedimento, unidade e dados da rede. Os outros formulários do app da rede com a mesma forma de envio foram trocados junto, sem reproduzir um a um: cancelar o atendimento, remarcar, receber, conceder crédito, anexar documento, cargos, perfil e pedido de dados da cliente, e chamados. Regra em `docs/regras/convencoes.md` ("A recusa não apaga o formulário"). Prova: `apps/web/e2e/formularios-recusa-guarda-o-digitado.spec.ts`.
- O app do sistema (`apps/sistema`) tem sete formulários com a mesma forma de envio. Ficam para a etapa dele.
- O resto do que os agentes viram está em `docs/para-o-heitor.md`, seção 74.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| BA-01 | BU1 | Cumpre |
| BA-02 | BU1 | Cumpre |
| BA-03 | BU1 | Cumpre |
| BA-04 | BU1 | Cumpre |
| BA-05 | BU1 | Cumpre |
| BA-06 | BU1 | Cumpre |
| BA-07 | BU1 | Cumpre |
| BA-08 | BU1 | Cumpre |
| AL-01 | BU1 | Cumpre |
| AL-02 | BU1 | Cumpre |
| AL-03 | BU1 | Não cumpria: corrigida |
| AL-04 | BU1 | Cumpre |
| TE-01 | BU1 | Cumpre |
| TE-02 | BU1 | Cumpre |
| TE-03 | BU1 | Cumpre |
| PB-01 | BU1 | Cumpre |
| PB-02 | BU1 | Cumpre |
| PB-03 | BU1 | Cumpre |
| PB-04 | BU1 | Cumpre |
| PB-05 | BU1 | Cumpre |
| AO-01 | BU2 | Cumpre |
| AO-02 | BU2 | Cumpre |
| AO-03 | BU2 | Cumpre |
| AO-04 | BU2 | Cumpre |
| AO-05 | BU2 | Cumpre |
| AO-06 | BU2 | Cumpre |
| AO-07 | BU2 | Cumpre |
| AO-08 | BU2 | Cumpre |
| AO-09 | BU2 | Cumpre |
| AO-10 | BU2 | Não cumpria: corrigida |
| LP-01 | BU2 | Cumpre |
