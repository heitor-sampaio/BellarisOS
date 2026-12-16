# Convenções de código — os modelos

> Tirados do `CLAUDE.md` em 2026-10-06 (o §8 e o §4 apontam para cá). As
> regras continuam lá; aqui ficam os exemplos.

### Helper de contexto (web — Server Actions e Route Handlers)

```typescript
// apps/web/lib/auth.ts
export async function getTenantContext() {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthenticated')

  const claims = user.app_metadata as JwtClaims
  return {
    userId: user.id,
    tenantId: claims.tenant_id,
    branchId: claims.branch_id,
    role: claims.role,
    clientId: claims.client_id,
    isNetworkAdmin: claims.role === 'NETWORK_ADMIN',
    isClient: claims.role === 'CLIENT',
  }
}
```

> O helper real faz mais (membro no banco, rede bloqueada, sessão de suporte,
> permissões): o exemplo mostra só a origem dos claims.

### Estrutura de um Server Action (web)

```typescript
'use server'
import { getTenantContext, assertPermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar } from '@/lib/db'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

const EntradaDoAgendamento = z.object({ clientId: z.string().uuid(), /* … */ })

export async function createAppointment(input: unknown) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'agenda', 'MANAGE')
  const data = EntradaDoAgendamento.parse(input)

  const admin = createAdminClient()

  // branch_id SEMPRE vem do contexto — nunca do input do cliente.
  // `gravar` devolve a linha ou PARA o fluxo: não existe escrita que
  // falha em silêncio (ver §13.1).
  const appointment = await gravar(
    admin.from('appointments')
      .insert({ ...data, tenant_id: ctx.tenantId, branch_id: ctx.branchId })
      .select()
      .single(),
    'criar o agendamento',
  )

  revalidatePath(`/${ctx.branch?.slug}/agenda`)
  return appointment
}
```

### A sessão não grava nada e só lê sinais — o servidor lê e grava (2026-11-19)

A chave pública está no navegador: o que uma política deixa a sessão
gravar ou ler, qualquer membro grava ou lê direto no PostgREST, sem o
`assertPermission` da action. Por isso (CLAUDE.md §4):
- **A sessão NUNCA grava** (o Heitor, 2026-11-19: "Qualquer gravação que não
  passa pela validação do backend ta errada e é uma brecha de segurança"):
  toda gravação passa pelo servidor, depois da trava (permissão e alcance, a
  recusa da configuração da rede, o `bloqueioDoSuporte`), pelo **cliente de
  serviço** (`createAdminClient`), sempre com o `.eq('tenant_id',
  ctx.tenantId)`. Nenhuma tabela tem política de INSERT/UPDATE/DELETE para a
  sessão — as 21 que sobravam saíram em `20261128100001` — e a trava é
  `e2e_gravacoes_pela_sessao()`, que `e2e/rls-sessao-nunca-grava.spec.ts`
  exige vazia.
- **A sessão só lê SINAIS** (o Heitor, 2026-11-19, "vai na 2"): toda
  leitura é do servidor, pelo cliente de serviço, depois da trava, com o
  filtro da rede explícito; o navegador só assina as tabelas `*_sinais` (sem
  conteúdo) e recarrega pelo servidor. Tabela nova nasce sem política
  nenhuma.
- **O sinal se marca no FIM da transação e sem esperar** (D5 da 56ª,
  decisão do Claude, 01/12; migration `20270104300001`). O sinal é uma linha
  por rede (e tópico): marcado por upsert no meio da transação, ele prendia a
  rede inteira até o commit, e duas gravações da mesma rede ao mesmo tempo
  davam "deadlock detected" (concluir, receber e vender juntos). Todo gatilho
  de sinal é `create constraint trigger … deferrable initially deferred for
  each row` e marca por `private.sinal_da_rede_sem_esperar` (as tabelas
  `*_sinais`) ou `private.sinal_do_topico_sem_esperar` (`sinais`), com `for
  update skip locked`: se outra transação está com a linha, ela está no
  próprio commit marcando o mesmo sinal. Gatilho de sinal novo segue o mesmo
  molde (`tests/sinais-marcam-no-fim-sem-esperar.test.ts` trava). Prova:
  `e2e/rls-sessao-so-le-sinais.spec.ts` (duas baixas de estoque juntas).
  As políticas de LEITURA de antes que ficaram (as automações e os eventos
  com `private.sessao_ve_o_modulo` — o cargo gravado e o plano —, CLAUDE.md
  §4) não são modelo: tela nova lê pelo servidor e assina um sinal.
- O caminho até aqui (histórico): a F63 (2026-11-12) tirou a escrita da
  sessão nas tabelas de configuração e de dado sensível (a migration
  `20261112006302`: cargos, campanhas, categorias do estoque, disponibilidade
  e preço por unidade, `lgpd_requests_insert`, `clients_delete`, o ALL de
  `stock_movements`), a F75 a dos lançamentos, e a varredura de 18/11 a
  leitura do prontuário e das automações pela sessão (migrations
  `20261124400001`/`002`). As provas de então seguem valendo:
  `e2e/rls-sessao-so-le.spec.ts` e
  `e2e/rls-sessao-so-le-prontuario-e-automacoes.spec.ts`, com o token de um
  membro (nunca `service_role`).

### Queries — filtro obrigatório

```typescript
// ✅ Usuário operacional — filtrar por branch_id
const clients = await ler(
  admin.from('clients').select('*').eq('branch_id', ctx.branchId),
  'listar os clientes da unidade',
)

// ✅ Network Admin — filtrar por tenant_id
const branches = await ler(
  admin.from('branches').select('*').eq('tenant_id', ctx.tenantId),
  'listar as unidades da rede',
)

// ✅ Cliente final — filtrar por client_id
const appointments = await ler(
  admin.from('appointments').select('*').eq('client_id', ctx.clientId),
  'listar os agendamentos do cliente',
)

// ❌ NUNCA — sem filtro
const clients = await admin.from('clients').select('*')
```

### Lista que cresce — em páginas (2026-10-22)

O PostgREST devolve no máximo **1000 linhas** por consulta, e o que passa disso
some sem erro nenhum. `.limit(2000)` (ou `limit 2000` dentro da função)
também vira 1000. A varredura de 2026-10-22 achou o corte na lista de
clientes, na "última visita", no público das campanhas, no quadro de
oportunidades, no relatório comercial, na agenda da rede, no financeiro, nas
comissões, no checkout, nas automações e nos injetáveis.

- **Lista que a tela mostra inteira**: `lerTodas` (`lib/db.ts`), com ORDEM
  estável — a coluna da tela e o `id` de desempate. Sem o desempate, as
  páginas se sobrepõem.
  ```typescript
  const leads = await lerTodas((de, ate) => admin
    .from('leads').select('id, name').eq('tenant_id', ctx.tenantId!)
    .order('created_at', { ascending: false }).order('id')
    .range(de, ate), 'carregar os leads')
  ```
  Função do banco que devolve linhas também: `admin.rpc(…).order(…).range(de, ate)`.
- **Conta sobre uma lista** (última visita, total por cliente, quantos por
  automação): agregada no banco, numa função — não lida e contada no app.
- **Filtro que o app aplicava depois de ler** (aniversário do dia, "sem
  retorno", "fez o procedimento"): vai para a consulta. Ler 1000 quaisquer e
  filtrar em JavaScript perde quem não veio no lote — e um teto (`limit`) só
  depois do filtro (`clientes_do_publico`, `lib/clientes/publico.ts`).
- **Lista de ids** grande não vai no `.in()` (vai na URL, e passa do limite
  dela): vai no corpo de uma função (`rpc`, que é POST).
- ⚠️ Função comum (sem `security definer`) que o SERVIDOR chama não usa
  `private.*`: o schema dá `usage` a `authenticated` (as políticas) e não a
  `service_role` — ela falha sempre com 42501. Foi a primeira versão de
  `clientes_do_publico` (consertada em `20261023000001`).
- Prova: `e2e/listas-sem-corte.spec.ts` (uma rede com mais de 1000 linhas em
  cada lista, e o alvo depois da linha 1000).

### A tela abre pela trava do portal (D1 da 63ª, 02/12)

Layout e página renderizam em PARALELO (CLAUDE.md §6): o `redirect` do layout
decide a resposta, mas o que a página leu ia serializado no CORPO do 307. Quem
só tinha a unidade A lia as comissões, o Financeiro e o estoque da B na resposta
crua de `/admin/financeiro/comissoes` e de `/<B>/estoque`.

- A abrangência do portal mora em `lib/abrangencia-do-portal.ts`, que os dois
  layouts usam: `portalDaRede()` (o `/admin`: "A rede inteira" ou a Admin da
  rede; a cliente volta à home dela, quem tem unidades vai à principal com o
  aviso) e `abrirPortalDaUnidade(slug)` (o `/[slug]`: o endereço reservado é
  404, a cliente só abre unidade ativa da rede da ficha, a equipe só as
  unidades dela, e fora delas vale `saidaDoEndereco`).
- Toda `page.tsx` de equipe e todo layout de dentro dos portais chamam a trava
  como PRIMEIRA espera, antes de qualquer leitura: `await portalDaRede()` ou
  `await portalDaUnidade(slug)`, que devolvem o contexto (no lugar do
  `getTenantContext()`). O `assertPermission` da tela continua depois dela.
- Fica de fora a página que só desvia: o corpo lê `params`/`searchParams` e
  chama `redirect(...)` ou `notFound()`, sem ler nada.
- Trava: `tests/paginas-conferem-a-abrangencia.test.ts`. Prova:
  `e2e/abrangencia-aviso-ao-redirecionar.spec.ts` (o corpo do 307 sem o dado
  da outra unidade).

### O id que vem da URL — conferido antes do banco (2026-10-29)

Toda rota `[id]` (`[planId]`, `[mapId]`) do app da rede chama `idOu404(id)`
(`lib/id-da-rota.ts`) logo depois de ler os `params`, ANTES de qualquer
consulta. As colunas são uuid: o id que não é uuid (`/agenda/comissoes`) fazia o
Postgres responder 22P02, e `ler` lançava — "A tela não conseguiu carregar" no
lugar do 404 (D15 da simulação de 2026-10-29). Prova:
`e2e/nao-encontrada.spec.ts` (todas as rotas `[id]` dos três portais),
`tests/id-da-rota.test.ts`.

### A recusa não apaga o formulário (2026-12-15)

O React 19 limpa o formulário enviado por `<form action={fn}>` depois de todo
envio, também quando a action devolve `{ error }`: o campo solto volta ao valor
do começo, e o `<select>`, à primeira opção, mesmo controlado. O envio seguinte
gravava isso sem aviso (o cargo do "Criar membro" virava Admin; a evolução
digitada no "Finalizar atendimento" não chegava ao prontuário). Pelo princípio 3:

- O formulário com campo manda por `enviarSemLimpar` (do núcleo,
  `packages/nucleo/src/lib/enviar-sem-limpar.ts`; no app da rede, pelo caminho
  `lib/enviar-sem-limpar.ts`): `<form action={action}
  onSubmit={enviarSemLimpar(action)}>`. Vale nos três apps (16/12). A conferência da tela vai no segundo
  argumento (devolve `false` e não envia).
- Quem precisa do formulário vazio para o próximo cadastro o limpa no sucesso
  (a chave do formulário, ou fechar a janela), nunca pela limpeza automática.
- `tests/formularios-nao-se-limpam-na-recusa.test.ts` trava, com as exceções e o
  motivo de cada uma. Prova na tela: `e2e/formularios-recusa-guarda-o-digitado.spec.ts`
  e `e2e/equipe-recusa-guarda-o-digitado.spec.ts`. No sistema e no suporte:
  `tests/formularios-da-plataforma-nao-se-limpam.test.ts` e
  `e2e/sistema-recusa-guarda-o-digitado.spec.ts`.

### O envio que chega duas vezes grava uma vez (2026-11-02)

D10 da 5ª simulação: um "Cadastrar cliente" criou duas fichas "Valdir
Duplicado" com 0,7 s de diferença — o botão só se desligava com o `pending`.
O Heitor: "se achar que precisa, use idempotência para todos os cadastros e
edições do sistema". O mecanismo é UM:

- A TELA pede a chave ao `useEnvioUnico()` (`lib/use-envio-unico.ts`) no
  envio — `dados.set('_envio', envio.chave())` no FormData, ou `envio:
  envio.chave()` no objeto — e chama `envio.renovar()` quando o envio GRAVOU
  (o próximo cadastro do mesmo formulário aberto é outro envio). A chave nasce
  no envio, não no render (hidratação).
- A ACTION embrulha a gravação em `umaVez(tenant, 'nomeDaAcao', chave, fazer,
  { gravou, ocupada })` (`lib/envio-unico.ts`), que reivindica a chave em
  `envios_unicos` (rede + ação + chave, só o servidor) ANTES de gravar. A
  segunda chegada espera a primeira e recebe o MESMO resultado; a que volta
  sem gravar (erro, aviso, pergunta) solta a chave, e a resposta da pessoa
  grava. Sem chave, só faz — o caminho antigo continua valendo.
- Sem a chave da tela (outra aba, o Copilot), a action pode travar pelo
  CONTEÚDO: `chaveDoConteudo(...)` + `validade`, ou só ENFILEIRAR as chegadas
  (`soEnfileirar`: a segunda espera a primeira e faz de novo). O cadastro da
  cliente enfileira: a segunda chegada acha a ficha que a primeira gravou e
  pergunta "Já existe a ficha de X" (r2-cli-01, 2026-11-03; até ali o mesmo
  nome com o mesmo telefone em 60 s era o mesmo cadastro, calado).
- Edição que regrava os mesmos valores já é idempotente; o que precisa disto é
  o que ACUMULA (criar, lançar, vender, mover estoque, dar pontos).
- Prova: `e2e/ficha-cadastro-uma-vez.spec.ts` (o mesmo envio ao mesmo tempo,
  sem chave, e a pergunta que não prende a chave) e
  `e2e/vendas-envio-unico.spec.ts` (dinheiro, estoque e pontos: o mesmo envio
  duas vezes ao mesmo tempo grava uma; um envio novo grava de novo).
- **Onde está** (F9, 2026-11-02): o cadastro da cliente (`addClient`, e o
  conteúdo enfileirado); o DINHEIRO — o lançamento manual
  (`createTransactionAdvanced`), o crédito interno (`grantInternalCredit`, nas
  duas telas), as vendas de pacote, de pré-pago e de produto (`venderPacote`,
  `venderProcedimento`, `venderProduto`, e o crédito interno vendido,
  `venderCredito`: a chave é o último argumento); o
  ESTOQUE — a entrada (`adminAddStock`, também a do leitor de código de
  barras), a transferência e a perda; os PONTOS — o ajuste e a troca por
  recompensa (`ajustarPontos`, `resgatarRecompensa`: `envio` no objeto);
  RECEBER no PDV — a comanda do atendimento (`confirmPayment`, `_envio` no
  formulário), a parcela e o a receber (`receberParcelaNoPdv`) e o plano
  (`checkoutTreatmentPlan`), a chave no último argumento: o clique duplo
  grava uma vez e as duas respostas dizem o recebido (o Heitor, 25/11: "As
  duas respostas dizem 'recebido'"; era o `receberDoPlano` do check-in, F11,
  que saiu na 28ª); a UNIDADE nova (`createBranch`, o "Nova
  unidade" e o `/setup` — F12, 2026-11-03).
- **Duas abas ao mesmo tempo (envios DIFERENTES) é outra coisa**: a chave não
  as junta. No dinheiro que lê um saldo, a função do banco TRAVA a linha e
  confere o saldo que o app leu: `plano_receber` (migration
  `20261101001101`) trava o plano, confere que os lançamentos a cobrar ainda
  estão em aberto com a soma mostrada, e só então quita ou troca o saldo por
  entrada + parcelas; a segunda chegada ouve "Este saldo já foi recebido ou
  mudou". Prova: `e2e/plano-recebimento-concorrente.spec.ts`.
- **Onde não precisou**: o que o ESTADO já barra — o ajuste de
  estoque (grava o saldo absoluto, repetir dá o mesmo saldo), o cancelamento
  do plano e do pacote (a situação muda na primeira), o estorno. (Receber no
  PDV também barrava pelo estado, mas a segunda resposta era um erro; desde
  25/11 o mesmo envio passa por `umaVez`, acima.) O checkout do
  plano TRAVA (C32, F67): `plano_checkout` pega o plano `for update` e confere
  que ainda é PROPOSED — a segunda chegada ouve "Este plano já foi fechado".
  Prova: `e2e/plano-checkout-uma-transacao.spec.ts`.
- **Fica para depois** (não acumulam dinheiro nem estoque; o duplo clique
  cria um segundo registro visível, que se arquiva): o agendamento (`addAppointment`: o choque
  de horário já recusa o segundo do mesmo profissional), a oportunidade e o
  contato que nasce com ela (`criarOportunidadeCore`; as tabelas `leads` e
  `contacts`), procedimento, produto e categoria do estoque, membro (o e-mail é
  único), tag, sala, cargo, ficha, funil e etapa, motivo de perda, campanha,
  automação, pacote e recompensa (o cadastro), plano do cliente.
- As chaves velhas não se apagam: a tabela ganha uma linha pequena por envio.
  Se crescer, a limpeza é um cron que apaga pelo cliente de serviço o que tem
  mais de 30 dias.
