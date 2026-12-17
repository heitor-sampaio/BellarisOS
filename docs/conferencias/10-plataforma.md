# Conferência 2, etapa 9: Plataforma e Sistema (16/12/2026)

As 195 regras de `docs/catalogo/plataforma.md` e `docs/catalogo/sistema.md` foram executadas uma a uma por 10 agentes, em redes de teste ("[sim] Conferência 2 PL1" a "PL9" e "SI1"), na homologação local. Cada "não cumpre" foi refeito por outro agente.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 165 |
| Não cumpria, corrigida | 16 (SI-07, PN-09, UN-07, CG-11, CG-17, CU-09, AD-18, AD-20, AD-21, XT-01, XT-05, XD-01, XF-01, XF-02, XF-03, XS-03) |
| Texto da regra errado, acertado | 3 (RB-04, UN-08, AD-05) |
| Não testada na tela | 11 |

Os agentes deixaram 17 sem teste. Seis eu testei depois, mexendo no relógio e no banco local: AS-09, AS-13, AS-14, AS-18, AS-20 e SI-05. As seis cumprem.

O que foi corrigido:

- **SI-07**: o suporte abria um chamado e nada ficava registrado; só a página da rede ficava. Agora cada chamado aberto fica na auditoria da plataforma, com o número, uma vez por meia hora para cada pessoa.
- **PN-09**: sem os injetáveis no plano, o campo do planejador ainda deixava criar e salvar um planejamento quando estava vazio. Agora só mostra.
- **UN-07**: na Nova unidade e na edição, faltava o aviso de que o bairro veio da busca do CEP.
- **CG-11**: na tela de Cargos, o PDV e as Automações estavam em grupos diferentes dos do menu.
- **CG-17**: no portal da rede, "configurações" na busca achava a aba Unidade para quem não tem Configurações no menu.
- **CU-09**: quem tem "A rede inteira" sem ser a Admin da rede não via a linha "Nas Configurações da rede".
- **AD-18**: tirado o item da comanda, a Auditoria passava a dizer "Pôs 1 produto", sem o nome. Vale para o que for gravado daqui para a frente: as linhas antigas não guardaram o produto.
- **AD-20**: o contrato colhido antes da venda do pacote saía "Criou 2 documentos e editou 1 documento". Agora "Gerou os documentos X e Y".
- **AD-21**: duplicar um cargo saía em duas linhas na Auditoria. Agora é uma gravação só, e uma falha no meio não deixa cargo sem acessos.
- **XT-01**: a busca da Equipe e a do Estoque tinham outra altura.
- **XT-05**: no celular, o botão de salvar ficava escondido no fim do Novo cliente, do Novo lançamento, da Nova unidade e dos Cargos. Agora fica preso no rodapé.
- **XD-01**: no Novo cliente, a explicação de onde a cliente aparece foi para a dica. À vista fica "A cliente é da rede".
- **XF-01**: no Agendar e no Novo lançamento, havia rótulo que não levava ao campo e grupo de opções sem nome.
- **XF-02**: o campo da cidade não tinha exemplo.
- **XF-03**: o Novo lançamento não mostrava os centavos ao sair do campo. E o valor que não se entende ("1,400.50") agora é recusado com aviso.
- **XS-03**: um link cortado no meio de um caractere dava erro 500 sem tela nenhuma, e um planejamento de injetáveis que não existe mostrava a lista. Os dois dão "Página não encontrada".

Também corrigido, fora da lista dos agentes ou parte de uma regra que no resto cumpre:

- O último dia do teste grátis: o sistema dizia um dia depois do que a rede via.
- A página da rede no suporte dizia "cadastro inicial não concluído" com a unidade já criada.
- Duas pessoas criando membro ao mesmo tempo na última vaga: a segunda lia "Erro ao salvar membro". Agora lê a frase do limite do plano (PN-11).
- Remarcar o vencimento de uma receita não dizia qual, na Auditoria (AD-13).

Três textos do catálogo mudaram sem mudar a tela: a RB-04 ainda descrevia a lista de próximos passos, que saiu com o tour em 14/12; a UN-08 e a AD-05 diziam a mais do que a tela diz. Acertei também uma frase da AS-13 e da CU-01.

Provas novas: em `apps/web/e2e/`, `suporte-chamado-aberto-fica-registrado`, `configuracoes-unidade-confira-o-bairro-do-cep`, `configuracoes-abas-da-rede-a-quem-e-da-rede`, `atendimento-planejador-fora-do-plano`, `financeiro-novo-lancamento-rotulos-e-centavos`, `celular-acao-a-vista-nas-telas-longas`, `rotas-endereco-que-nao-decodifica` e `sistema-fim-do-teste-no-relogio-de-brasilia`; em `apps/web/tests/`, `fim-do-teste-no-relogio-de-brasilia`, `auditoria-a-comanda-o-contrato-e-o-cargo-copiado`, `cargos-e-busca-nos-grupos-do-menu`, `novo-cliente-a-explicacao-mora-na-dica` e `conferencia-2-etapa-9-o-nome-e-o-limite`.

## O que ficou sem teste na tela

Dependem de e-mail de verdade, de uma falha provocada ou de algo que a homologação não tem.

- **SI-08**, o primeiro ADMIN: `apps/web/e2e/plataforma-primeiro-admin.spec.ts`.
- **SI-09**, o convite sem senha: `apps/web/e2e/plataforma-recuperar-senha.spec.ts` cobre a nova senha. Não achei teste do convite que não sai.
- **SU-08**, o suporte não muda a senha nem os fatores: `apps/web/e2e/suporte-credenciais.spec.ts`.
- **AS-04**, a mudança que não chega à cobrança na hora: `apps/web/e2e/assinatura-pela-rede.spec.ts`.
- **AS-11**, o atraso e o pagamento: `apps/web/e2e/assinaturas-asaas.spec.ts`. O corte do dia em São Paulo eu não achei testado.
- **PN-12**, os nomes das funcionalidades: conferidos no sistema, na aba Assinatura e no comparativo. O site entra na etapa dele.
- **LO-01**, o login sem vínculo: `apps/web/e2e/autenticacao-login-sem-vinculo.spec.ts` e `apps/web/tests/login-novo.test.ts`.
- **AD-06**, o que se fez pelo Copilot: `apps/web/e2e/copilot-auditoria-cp1.spec.ts`. Conferida depois com o modelo real (etapa 12, 16/12): o registro da Auditoria sai como "Fulana (pelo Copilot)".
- **AD-08**, a cliente anonimizada: os nomes lidos na hora cumprem. Nenhuma tela anonimiza, e não achei teste que o faça.
- **AD-10**, a Auditoria que falha não trava a venda: não achei teste. É para cobrir quando a Auditoria for mexida.
- **AD-29**, o CSV grande: `apps/web/tests/auditoria-o-csv-passa-de-mil-linhas.test.ts`.

O que os agentes viram fora da lista está em `docs/para-o-heitor.md`, seção 82.

## Regra por regra

| Regra | Rede | Situação |
|---|---|---|
| SI-01 | PL1 | Cumpre |
| SI-02 | PL1 | Cumpre |
| SI-03 | PL1 | Cumpre |
| SI-04 | PL1 | Cumpre |
| SI-05 | PL1 | Cumpre (conferi depois dos agentes) |
| SI-06 | PL1 | Cumpre |
| SI-07 | PL1 | Não cumpria: corrigida |
| SI-08 | PL1 | Não testada na tela (ver acima) |
| SI-09 | PL1 | Não testada na tela (ver acima) |
| SU-01 | PL1 | Cumpre |
| SU-02 | PL1 | Cumpre |
| SU-03 | PL1 | Cumpre |
| SU-04 | PL1 | Cumpre |
| SU-05 | PL1 | Cumpre |
| SU-06 | PL1 | Cumpre |
| SU-07 | PL1 | Cumpre |
| SU-08 | PL1 | Não testada na tela (ver acima) |
| SU-09 | PL1 | Cumpre |
| SU-10 | PL1 | Cumpre |
| SU-11 | PL1 | Cumpre |
| SU-12 | PL1 | Cumpre |
| SU-13 | PL1 | Cumpre |
| SU-14 | PL1 | Cumpre |
| SU-15 | PL1 | Cumpre |
| SU-16 | PL1 | Cumpre |
| AS-01 | PL2 | Cumpre |
| AS-02 | PL2 | Cumpre |
| AS-03 | PL2 | Cumpre |
| AS-04 | PL2 | Não testada na tela (ver acima) |
| AS-05 | PL2 | Cumpre |
| AS-06 | PL2 | Cumpre |
| AS-07 | PL2 | Cumpre |
| AS-08 | PL2 | Cumpre |
| AS-09 | PL2 | Cumpre (conferi depois dos agentes) |
| AS-10 | PL2 | Cumpre |
| AS-11 | PL2 | Não testada na tela (ver acima) |
| AS-12 | PL2 | Cumpre |
| AS-13 | PL2 | Cumpre; o texto foi acertado (conferi depois dos agentes) |
| AS-14 | PL2 | Cumpre (conferi depois dos agentes) |
| AS-15 | PL2 | Cumpre |
| AS-16 | PL2 | Cumpre |
| AS-17 | PL2 | Cumpre |
| AS-18 | PL2 | Cumpre (conferi depois dos agentes) |
| AS-19 | PL2 | Cumpre |
| AS-20 | PL2 | Cumpre (conferi depois dos agentes) |
| PN-01 | PL3 | Cumpre |
| PN-02 | PL3 | Cumpre |
| PN-03 | PL3 | Cumpre |
| PN-04 | PL3 | Cumpre |
| PN-05 | PL3 | Cumpre |
| PN-06 | PL3 | Cumpre |
| PN-07 | PL3 | Cumpre |
| PN-08 | PL3 | Cumpre |
| PN-09 | PL3 | Não cumpria: corrigida |
| PN-10 | PL3 | Cumpre |
| PN-11 | PL3 | Cumpre |
| PN-12 | PL3 | Não testada na tela (ver acima) |
| PN-13 | PL3 | Cumpre |
| PN-14 | PL3 | Cumpre |
| PN-15 | PL3 | Cumpre |
| PN-16 | PL3 | Cumpre |
| PN-17 | PL3 | Cumpre |
| PN-18 | PL3 | Cumpre |
| PN-19 | PL3 | Cumpre |
| PN-20 | PL3 | Cumpre |
| PN-21 | PL3 | Cumpre |
| PN-22 | PL3 | Cumpre |
| RB-01 | PL3 | Cumpre |
| RB-02 | PL3 | Cumpre |
| RB-03 | PL3 | Cumpre |
| RB-04 | PL3 | Texto da regra errado: acertado |
| UN-01 | PL4 | Cumpre |
| UN-02 | PL4 | Cumpre |
| UN-03 | PL4 | Cumpre |
| UN-04 | PL4 | Cumpre |
| UN-05 | PL4 | Cumpre |
| UN-06 | PL4 | Cumpre |
| UN-07 | PL4 | Não cumpria: corrigida |
| UN-08 | PL4 | Texto da regra errado: acertado |
| UN-09 | PL4 | Cumpre |
| UN-10 | PL4 | Cumpre |
| UN-11 | PL4 | Cumpre |
| UN-12 | PL4 | Cumpre |
| UN-13 | PL4 | Cumpre |
| UN-14 | PL4 | Cumpre |
| UN-15 | PL4 | Cumpre |
| UN-16 | PL4 | Cumpre |
| LO-01 | PL4 | Não testada na tela (ver acima) |
| LO-02 | PL4 | Cumpre |
| LO-03 | PL4 | Cumpre |
| LO-04 | PL4 | Cumpre |
| LO-05 | PL4 | Cumpre |
| LO-06 | PL4 | Cumpre |
| EQ-01 | PL5 | Cumpre |
| EQ-02 | PL5 | Cumpre |
| EQ-03 | PL5 | Cumpre |
| EQ-04 | PL5 | Cumpre |
| EQ-05 | PL5 | Cumpre |
| EQ-06 | PL5 | Cumpre |
| EQ-07 | PL5 | Cumpre |
| EQ-08 | PL5 | Cumpre |
| EQ-09 | PL5 | Cumpre |
| EQ-10 | PL5 | Cumpre |
| EQ-11 | PL5 | Cumpre |
| EQ-12 | PL5 | Cumpre |
| EQ-13 | PL5 | Cumpre |
| EQ-14 | PL5 | Cumpre |
| EQ-15 | PL5 | Cumpre |
| EQ-16 | PL5 | Cumpre |
| EQ-17 | PL5 | Cumpre |
| EQ-18 | PL5 | Cumpre |
| CG-01 | PL6 | Cumpre |
| CG-02 | PL6 | Cumpre |
| CG-03 | PL6 | Cumpre |
| CG-04 | PL6 | Cumpre |
| CG-05 | PL6 | Cumpre |
| CG-06 | PL6 | Cumpre |
| CG-07 | PL6 | Cumpre |
| CG-08 | PL6 | Cumpre |
| CG-09 | PL6 | Cumpre |
| CG-10 | PL6 | Cumpre |
| CG-11 | PL6 | Não cumpria: corrigida |
| CG-12 | PL6 | Cumpre |
| CG-13 | PL6 | Cumpre |
| CG-14 | PL6 | Cumpre |
| CG-15 | PL7 | Cumpre |
| CG-16 | PL7 | Cumpre |
| CG-17 | PL7 | Não cumpria: corrigida |
| CG-18 | PL7 | Cumpre |
| CG-19 | PL7 | Cumpre |
| CG-20 | PL7 | Cumpre |
| CG-21 | PL7 | Cumpre |
| CG-22 | PL7 | Cumpre |
| CG-23 | PL7 | Cumpre |
| CG-24 | PL7 | Cumpre |
| CG-25 | PL7 | Cumpre |
| CG-26 | PL7 | Cumpre |
| CG-27 | PL7 | Cumpre |
| CG-28 | PL7 | Cumpre |
| CU-01 | PL7 | Cumpre |
| CU-02 | PL7 | Cumpre |
| CU-03 | PL7 | Cumpre |
| CU-04 | PL7 | Cumpre |
| CU-05 | PL7 | Cumpre |
| CU-06 | PL7 | Cumpre |
| CU-07 | PL7 | Cumpre |
| CU-08 | PL7 | Cumpre |
| CU-09 | PL7 | Não cumpria: corrigida |
| CU-10 | PL7 | Cumpre |
| CU-11 | PL7 | Cumpre |
| AD-01 | PL8 | Cumpre |
| AD-02 | PL8 | Cumpre |
| AD-03 | PL8 | Cumpre |
| AD-04 | PL8 | Cumpre |
| AD-05 | PL8 | Texto da regra errado: acertado |
| AD-06 | PL8 | Não testada na tela (ver acima) |
| AD-07 | PL8 | Cumpre |
| AD-08 | PL8 | Não testada na tela (ver acima) |
| AD-09 | PL8 | Cumpre |
| AD-10 | PL8 | Não testada na tela (ver acima) |
| AD-11 | PL8 | Cumpre |
| AD-12 | PL8 | Cumpre |
| AD-13 | PL8 | Cumpre |
| AD-14 | PL8 | Cumpre |
| AD-15 | PL8 | Cumpre |
| AD-16 | PL9 | Cumpre |
| AD-17 | PL9 | Cumpre |
| AD-18 | PL9 | Não cumpria: corrigida |
| AD-19 | PL9 | Cumpre |
| AD-20 | PL9 | Não cumpria: corrigida |
| AD-21 | PL9 | Não cumpria: corrigida |
| AD-22 | PL9 | Cumpre |
| AD-23 | PL9 | Cumpre |
| AD-24 | PL9 | Cumpre |
| AD-25 | PL9 | Cumpre |
| AD-26 | PL9 | Cumpre |
| AD-27 | PL9 | Cumpre |
| AD-28 | PL9 | Cumpre |
| AD-29 | PL9 | Não testada na tela (ver acima) |
| AD-30 | PL9 | Cumpre |
| XT-01 | SI1 | Não cumpria: corrigida |
| XT-02 | SI1 | Cumpre |
| XT-03 | SI1 | Cumpre |
| XT-04 | SI1 | Cumpre |
| XT-05 | SI1 | Não cumpria: corrigida |
| XD-01 | SI1 | Não cumpria: corrigida |
| XD-02 | SI1 | Cumpre |
| XF-01 | SI1 | Não cumpria: corrigida |
| XF-02 | SI1 | Não cumpria: corrigida |
| XF-03 | SI1 | Não cumpria: corrigida |
| XS-01 | SI1 | Cumpre |
| XS-02 | SI1 | Cumpre |
| XS-03 | SI1 | Não cumpria: corrigida |
| XS-04 | SI1 | Cumpre |
| XM-01 | SI1 | Cumpre |
