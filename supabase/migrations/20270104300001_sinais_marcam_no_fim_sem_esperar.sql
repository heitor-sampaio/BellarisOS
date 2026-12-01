-- D5 da 56ª (achado ao montar a rede de demonstração na produção, 01/12):
-- duas pessoas da MESMA rede concluindo ou recebendo ao mesmo tempo levavam
-- "deadlock detected" (40P01). O sistema faz o que faz sem erro (CLAUDE.md §1,
-- escopo fechado), e a operação simultânea da mesma rede é o caso normal.
--
-- A causa (logs da produção de 01/12, 13:52–14:06): os gatilhos de sinal
-- (`private.marcar_sinal`, `private.sinal_da_linha_do_tempo`,
-- `on_crm_quadro_mudou`, `on_comissoes_mudaram`, `on_automacoes_mudaram`,
-- `on_prontuario_mudou` e os três do `financeiro_sinais`) marcavam UMA linha
-- por rede (e tópico) com um upsert NO MEIO da transação, e a linha ficava
-- presa até o commit. Viraram um cadeado da rede inteira, pego em ordens
-- diferentes:
-- - concluir dois atendimentos: A baixa o lote L1 e prende o sinal
--   `estoque`; B baixa o lote L2 e espera o sinal; A quer L2.
-- - receber dois atendimentos: o sinal de `automacoes_sinais` (o evento
--   "comissao.liberada") e o de `comissoes_sinais` presos em ordens trocadas.
-- - concluir um atendimento e vender produtos: um segura a numeração da
--   comanda (o cadeado da rede no gatilho da comanda) e espera o sinal
--   `estoque`; o outro segura o sinal e espera a comanda.
-- (Os nomes das funções ficam de fora deste texto: há testes que acham "a
-- última migration que cita a função" para ler o corpo vivo dela.)
--
-- A correção (decisão do Claude, 01/12, 56ª): o sinal só serve para a tela
-- recarregar pelo servidor. Ele passa a se marcar
-- 1. no FIM da transação: os gatilhos viram gatilhos de restrição adiados
--    (`deferrable initially deferred`), que rodam no commit, depois de toda a
--    gravação — a linha do sinal não fica presa enquanto a transação trabalha;
-- 2. SEM ESPERAR: `for update skip locked`. Se outra transação está com a
--    linha, ela está no próprio commit marcando o mesmo sinal da mesma rede —
--    a tela recebe o aviso dela e recarrega. Ninguém espera ninguém pelo sinal,
--    e nenhum ciclo passa por ele.
-- A linha que ainda não existe (o primeiro sinal da rede, ou da conversa)
-- nasce com `on conflict do nothing`; se duas nascerem cruzadas, a que perde
-- o desempate não marca (a outra marcou).
--
-- Nada muda na publicação do Realtime nem nas políticas `to authenticated`
-- dos sinais (CLAUDE.md §4): as tabelas, as linhas e as colunas são as
-- mesmas.

create or replace function pg_temp.trocar_no_corpo(p_fn regprocedure, p_de text[], p_para text[], p_vezes int[])
returns void language plpgsql as $f$
declare
  d text := pg_get_functiondef(p_fn);
  i int;
  n int;
begin
  for i in 1 .. array_length(p_de, 1) loop
    n := (length(d) - length(replace(d, p_de[i], ''))) / length(p_de[i]);
    if n <> p_vezes[i] then
      raise exception 'trecho % de %: achado % vez(es), esperado %', i, p_fn, n, p_vezes[i];
    end if;
    d := replace(d, p_de[i], p_para[i]);
  end loop;
  execute d;
end $f$;

-- 1. Marcar sem esperar --------------------------------------------------------

-- As tabelas de sinal de uma linha por rede.
create or replace function private.sinal_da_rede_sem_esperar(p_tabela text, p_tenant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_achou boolean;
begin
  if p_tabela not in ('comissoes_sinais', 'crm_quadro_sinais', 'automacoes_sinais', 'prontuario_sinais', 'financeiro_sinais') then
    raise exception 'sinal_da_rede_sem_esperar: % não é uma tabela de sinal', p_tabela;
  end if;
  -- A rede apagada (a cascata, na mesma transação) não ganha sinal: a chave
  -- estrangeira recusaria e derrubaria a exclusão da rede.
  if p_tenant is null or not exists (select 1 from public.tenants t where t.id = p_tenant) then
    return;
  end if;
  execute format('select true from public.%I s where s.tenant_id = $1 for update skip locked', p_tabela)
    into v_achou using p_tenant;
  if v_achou then
    execute format('update public.%I s set mudou_em = now() where s.tenant_id = $1 and s.mudou_em is distinct from now()', p_tabela)
      using p_tenant;
    return;
  end if;
  -- Presa por outra transação (no commit dela, marcando o mesmo sinal): não espera.
  execute format('select true from public.%I s where s.tenant_id = $1', p_tabela) into v_achou using p_tenant;
  if v_achou is null then
    begin
      execute format('insert into public.%I (tenant_id, mudou_em) values ($1, now()) on conflict (tenant_id) do nothing', p_tabela)
        using p_tenant;
    exception when deadlock_detected or lock_not_available then
      null;
    end;
  end if;
end
$$;

revoke all on function private.sinal_da_rede_sem_esperar(text, uuid) from public, anon, authenticated;
grant execute on function private.sinal_da_rede_sem_esperar(text, uuid) to service_role;

-- `public.sinais`: uma linha por rede, tópico e chave.
create or replace function private.sinal_do_topico_sem_esperar(p_tenant uuid, p_topico text, p_chave text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_tenant is null or p_topico is null or p_chave is null
     or not exists (select 1 from public.tenants t where t.id = p_tenant) then
    return;
  end if;
  perform 1 from public.sinais s
   where s.tenant_id = p_tenant and s.topico = p_topico and s.chave = p_chave
     for update skip locked;
  if found then
    update public.sinais s set mudou_em = now()
     where s.tenant_id = p_tenant and s.topico = p_topico and s.chave = p_chave
       and s.mudou_em is distinct from now();
    return;
  end if;
  -- Presa por outra transação (no commit dela, marcando o mesmo sinal): não espera.
  if not exists (select 1 from public.sinais s where s.tenant_id = p_tenant and s.topico = p_topico and s.chave = p_chave) then
    begin
      insert into public.sinais (tenant_id, topico, chave, mudou_em) values (p_tenant, p_topico, p_chave, now())
      on conflict (tenant_id, topico, chave) do nothing;
    exception when deadlock_detected or lock_not_available then
      null;
    end;
  end if;
end
$$;

revoke all on function private.sinal_do_topico_sem_esperar(uuid, text, text) from public, anon, authenticated;
grant execute on function private.sinal_do_topico_sem_esperar(uuid, text, text) to service_role;

-- 2. Os gatilhos marcam por elas (troca no corpo VIVO) ------------------------

select pg_temp.trocar_no_corpo(
  'private.marcar_sinal()'::regprocedure,
  array[$t$  insert into public.sinais (tenant_id, topico, chave, mudou_em) values (v_tenant, v_topico, v_chave, now())
  on conflict (tenant_id, topico, chave) do update set mudou_em = excluded.mudou_em
  where public.sinais.mudou_em is distinct from excluded.mudou_em;$t$],
  array[$t$  perform private.sinal_do_topico_sem_esperar(v_tenant, v_topico, v_chave);$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'private.sinal_da_linha_do_tempo()'::regprocedure,
  array[$t$  insert into public.sinais (tenant_id, topico, chave, mudou_em)
  select distinct cv.tenant_id, 'conversa', 'c:' || cv.id::text, now()
$t$,
        $t$
  on conflict (tenant_id, topico, chave) do update set mudou_em = excluded.mudou_em
  where public.sinais.mudou_em is distinct from excluded.mudou_em;$t$],
  array[$t$  perform private.sinal_do_topico_sem_esperar(x.tenant_id, 'conversa', x.chave)
    from (select distinct cv.tenant_id, 'c:' || cv.id::text as chave
$t$,
        $t$) x;$t$],
  array[1, 1]
);

select pg_temp.trocar_no_corpo(
  'public.on_crm_quadro_mudou()'::regprocedure,
  array[$t$  insert into public.crm_quadro_sinais (tenant_id, mudou_em) values (v_tenant, now())
  on conflict (tenant_id) do update set mudou_em = excluded.mudou_em;$t$],
  array[$t$  perform private.sinal_da_rede_sem_esperar('crm_quadro_sinais', v_tenant);$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.on_comissoes_mudaram()'::regprocedure,
  array[$t$  insert into public.comissoes_sinais (tenant_id, mudou_em) values (v_tenant, now())
  on conflict (tenant_id) do update set mudou_em = excluded.mudou_em
  where comissoes_sinais.mudou_em is distinct from excluded.mudou_em;$t$],
  array[$t$  perform private.sinal_da_rede_sem_esperar('comissoes_sinais', v_tenant);$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.on_automacoes_mudaram()'::regprocedure,
  array[$t$  insert into public.automacoes_sinais (tenant_id, mudou_em) values (v_tenant, now())
  on conflict (tenant_id) do update set mudou_em = excluded.mudou_em
  where automacoes_sinais.mudou_em is distinct from excluded.mudou_em;$t$],
  array[$t$  perform private.sinal_da_rede_sem_esperar('automacoes_sinais', v_tenant);$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.on_prontuario_mudou()'::regprocedure,
  array[$t$  insert into public.prontuario_sinais (tenant_id, mudou_em) values (v_tenant, now())
  on conflict (tenant_id) do update set mudou_em = excluded.mudou_em
  where prontuario_sinais.mudou_em is distinct from excluded.mudou_em;$t$],
  array[$t$  perform private.sinal_da_rede_sem_esperar('prontuario_sinais', v_tenant);$t$],
  array[1]
);

-- O dinheiro: os três gatilhos por comando (com as tabelas de transição) viram
-- um por linha, adiado — gatilho de restrição é sempre por linha.
create or replace function private.on_financeiro_mudou_linha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  if tg_op <> 'INSERT' then
    select b.tenant_id into v_tenant from public.branches b where b.id = old.branch_id;
    perform private.sinal_da_rede_sem_esperar('financeiro_sinais', v_tenant);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.branch_id is distinct from old.branch_id) then
    select b.tenant_id into v_tenant from public.branches b where b.id = new.branch_id;
    perform private.sinal_da_rede_sem_esperar('financeiro_sinais', v_tenant);
  end if;
  return null;
end
$$;

revoke all on function private.on_financeiro_mudou_linha() from public, anon, authenticated;

drop trigger if exists trg_sinal_financeiro_ins on public.financial_transactions;
drop trigger if exists trg_sinal_financeiro_upd on public.financial_transactions;
drop trigger if exists trg_sinal_financeiro_del on public.financial_transactions;
drop trigger if exists trg_sinal_financeiro on public.financial_transactions;
create constraint trigger trg_sinal_financeiro
  after insert or update or delete on public.financial_transactions
  deferrable initially deferred
  for each row execute function private.on_financeiro_mudou_linha();

drop function if exists private.on_financeiro_mudou();
drop function if exists private.on_financeiro_mudou_ins();
drop function if exists private.on_financeiro_mudou_del();

-- 3. Os gatilhos de sinal marcam no fim da transação -------------------------
--
-- Cada gatilho é recriado igual (nome, tabela, eventos, colunas, WHEN e
-- argumentos, pelo pg_get_triggerdef), só que de restrição e adiado. São
-- todos AFTER e por linha (37 em 01/12).

do $$
declare
  v_fns  oid[] := array[
    'private.marcar_sinal()'::regprocedure,
    'private.sinal_da_linha_do_tempo()'::regprocedure,
    'public.on_crm_quadro_mudou()'::regprocedure,
    'public.on_comissoes_mudaram()'::regprocedure,
    'public.on_automacoes_mudaram()'::regprocedure,
    'public.on_prontuario_mudou()'::regprocedure
  ]::oid[];
  v_trg  record;
  v_def  text;
  v_novo text;
begin
  for v_trg in
    select t.oid, t.tgname, t.tgrelid::regclass as tabela
      from pg_trigger t
     where t.tgfoid = any (v_fns) and not t.tgisinternal and t.tgconstraint = 0
     order by t.tgrelid::regclass::text, t.tgname
  loop
    v_def := pg_get_triggerdef(v_trg.oid);
    if v_def not like 'CREATE TRIGGER % AFTER %' or v_def not like '% FOR EACH ROW %' then
      raise exception 'gatilho de sinal % em % fora do padrão (AFTER, por linha): %', v_trg.tgname, v_trg.tabela, v_def;
    end if;
    v_novo := replace(replace(v_def, 'CREATE TRIGGER ', 'CREATE CONSTRAINT TRIGGER '),
                      ' FOR EACH ROW ', ' DEFERRABLE INITIALLY DEFERRED FOR EACH ROW ');
    execute format('drop trigger %I on %s', v_trg.tgname, v_trg.tabela);
    execute v_novo;
  end loop;

  -- A conferência: nenhum gatilho de sinal fica marcando na hora.
  if exists (select 1 from pg_trigger t
              where (t.tgfoid = any (v_fns) or t.tgfoid = 'private.on_financeiro_mudou_linha()'::regprocedure)
                and not t.tgisinternal
                and (t.tgconstraint = 0 or not t.tgdeferrable or not t.tginitdeferred)) then
    raise exception 'sobrou gatilho de sinal que marca no meio da transação';
  end if;
end
$$;

notify pgrst, 'reload schema';
