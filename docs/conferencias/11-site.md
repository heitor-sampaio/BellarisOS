# Conferência 2, etapa 10: O site (16/12/2026)

As 43 regras de `docs/catalogo/site.md` foram conferidas contra o build do site e o banco local, com os planos e o prazo do teste mudados de propósito e devolvidos depois.

## Placar

| Situação | Regras |
|---|---|
| Cumpre | 39 |
| Não cumpria, corrigida | 4 (ST-04, PE-07, TX-02, TL-04) |

O que foi corrigido:

- **ST-04**: o site prometia o teste grátis "com tudo liberado" em seis lugares, e o teste não inclui o Copilot. Agora todos dizem "menos o Copilot".
- **TX-02**: a pergunta "Como funciona o teste grátis?" respondia "Antes de terminar, combinamos o plano". Desde 09/12 a rede escolhe o plano e assina sozinha, e o texto passou a dizer isso.
- **PE-07**: o comparativo mostrava "Anúncios (Meta e Google)" como incluído, sem o "em breve" que o comparativo do sistema tem.
- **TL-04**: as 13 fotos eram de antes da revisão de novembro. Foram refeitas com o sistema de hoje.

Achados pelas fotos, no app da rede:

- **A automação salva abria desenquadrada**, com passo cortado para fora do quadro. O defeito entrou em 27/11, numa correção minha do mesmo quadro.
- **O inbox e o quadro de oportunidades diziam "Última interação há agora"** no primeiro minuto. Agora dizem "há menos de 1min".

Também acertei a descrição de uma foto do app da cliente, que falava de coisas que a tela não mostra.

Provas novas: `apps/site/tests/o-teste-e-o-copilot.test.ts`, `apps/site/tests/comparativo-em-breve.test.ts`, `apps/web/tests/tempo-ha-quanto.test.ts` e um caso a mais em `apps/web/e2e/automacoes-quadro-encaixe.spec.ts`. Nenhum teste existente mudou.

## Regra por regra

| Regra | Situação | Como foi conferida |
|---|---|---|
| ST-01 | Cumpre | na página |
| ST-02 | Cumpre | `e2e/rotas-com-sessao-levam-ao-destino.spec.ts` |
| ST-03 | Cumpre | os botões levam ao `/register` |
| ST-04 | Não cumpria, corrigida | ver acima |
| ST-05 | Cumpre | `e2e-site/site.spec.ts` |
| PE-01 | Cumpre | preço, plano e prazo mudados no banco local |
| PE-02 | Cumpre | planos inativos no banco local |
| PE-03 | Cumpre | a leitura recusada no banco, antes e depois da primeira |
| PE-04 | Cumpre | os cartões de quatro planos |
| PE-05 | Cumpre | na calculadora |
| PE-06 | Cumpre | com plano barato, sem plano que caiba e sem JavaScript |
| PE-07 | Não cumpria, corrigida | ver acima |
| PS-01 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| PS-02 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| PS-03 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| PS-04 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| AQ-01 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| AQ-02 | Cumpre | o texto inteiro da página |
| AQ-03 | Cumpre | o texto inteiro da página |
| AQ-04 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| AQ-05 | Cumpre | o texto inteiro da página |
| TX-01 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| TX-02 | Não cumpria, corrigida | ver acima |
| TX-03 | Cumpre | o texto inteiro da página |
| TX-04 | Cumpre | as nove explicações; no celular, `e2e-site/site.spec.ts` |
| TX-05 | Cumpre | conferida no que mudou desde 16/11 |
| TX-06 | Cumpre | na página e em `e2e-site/site.spec.ts` |
| TX-07 | Cumpre | nos dados e no `/llms.txt` |
| TL-01 | Cumpre | as 13 fotos |
| TL-02 | Cumpre | as fotos |
| TL-03 | Cumpre | as fotos |
| TL-04 | Não cumpria, corrigida | ver acima |
| SE-01 | Cumpre | robots, mapa, www e descrição de 153 caracteres |
| SE-02 | Cumpre | as 11 perguntas comparadas nos três lugares |
| SE-03 | Cumpre | no `/llms.txt` |
| SE-04 | Cumpre | os oito robôs no `robots.txt` |
| SE-05 | Cumpre | os dados lidos da página |
| MV-01 | Cumpre | `e2e-site/movimento.spec.ts` |
| MV-02 | Cumpre | `e2e-site/movimento.spec.ts` |
| MV-03 | Cumpre | `e2e-site/movimento.spec.ts` |
| MV-04 | Cumpre | `e2e-site/movimento.spec.ts` e as fotos |
| MV-05 | Cumpre | na página |
| MV-06 | Cumpre | `e2e-site/movimento.spec.ts` |
