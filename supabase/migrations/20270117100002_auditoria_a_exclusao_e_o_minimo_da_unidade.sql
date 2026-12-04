-- A Auditoria da 68ª simulação (decisão do Claude, 03/12; plataforma AD-04,
-- AD-05 e AD-13).
--
-- D5: a cliente que exclui a própria conta aparecia como "O sistema". O gatilho
-- acha a ficha de quem agiu pelo login (`clients.auth_id = v_auth`), e
-- `conta_excluir` (20270116500001) apaga esse login da ficha na mesma
-- gravação: quando o gatilho roda, a ficha já não o tem. Na ficha que a
-- própria gravação muda, vale também o login de ANTES (`z.o`). São dois joins,
-- cada um por chave com índice (clients(tenant_id, auth_id) único; a chave
-- primária), e o coalesce: um OR no join tiraria a garantia de
-- 20261116300002 (toda busca do gatilho por índice, no plano genérico). A
-- frase ("Excluiu a própria conta") é de `lib/auditoria/frase.ts`.
--
-- A7: a mudança do estoque mínimo pela aba da unidade não entrava na
-- Auditoria (AD-04: mudar configuração entra). `branch_product_stock` ficou de
-- fora de propósito em 20261116000001: o saldo é derivado e muda a cada
-- movimento, e um gatilho de comando com tabelas de transição ali as montaria
-- em todo movimento de estoque. O mínimo passa por dois gatilhos de LINHA,
-- sem tabela de transição:
--   - a edição, só com `min_stock` no SET e o valor mudado (`update of` e
--     `when`): o movimento de estoque não o dispara;
--   - a criação da linha (a unidade sem a linha do produto: o `upsert` do
--     "Salvar mínimo" insere), só quando o mínimo não é o herdado do cadastro
--     (`trg_bps_minimo_do_produto`): o marcador que o movimento cria não é
--     gravação de ninguém. O "de" é o mínimo do cadastro, o que a unidade
--     usava até ali.
-- Eles gravam o fato em `private.minimos_do_estoque` (fora do PostgREST: a
-- sessão não alcança), e a Auditoria é dessa tabela, pelo gatilho de sempre.
-- Na mesma requisição, o cabeçalho de quem agiu vale (o ator é o de quem
-- salvou).
--
-- Troca de trecho no corpo VIVO de private.auditar(), com a conferência da
-- contagem (o padrão de 20270109400001); o alter do fim reafirma o plano
-- genérico (tests/auditoria-plano-generico.test.ts).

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

select pg_temp.trocar_no_corpo(
  'private.auditar()'::regprocedure,
  array[
    $t$left join public.clients ca on v_membro is null and v_staff_nome is null and v_auth is not null
                                  and ca.tenant_id = tn.id and ca.auth_id = v_auth$t$
  ],
  array[
    $t$left join public.clients ca_login on v_membro is null and v_staff_nome is null and v_auth is not null
                                  and ca_login.tenant_id = tn.id and ca_login.auth_id = v_auth
      left join public.clients ca_antes on v_membro is null and v_staff_nome is null and v_auth is not null
                                  and v_tab = 'clients' and ca_antes.id = z.c and ca_antes.tenant_id = tn.id and z.o ->> 'auth_id' = v_auth
      cross join lateral (select coalesce(ca_login.id, ca_antes.id) as id) ca$t$
  ],
  array[1]
);

alter function private.auditar() set plan_cache_mode = force_generic_plan;

-- O mínimo da unidade ------------------------------------------------------

create table if not exists private.minimos_do_estoque (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  branch_id    uuid not null references public.branches(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete cascade,
  minimo_antes numeric,
  minimo       numeric not null,
  criado_em    timestamptz not null default now()
);

revoke all on table private.minimos_do_estoque from public, anon, authenticated;

create or replace function private.minimo_da_unidade_mudou()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_antes numeric;
begin
  if tg_op = 'INSERT' then
    select coalesce(p.min_stock, 0) into v_antes from public.products p where p.id = new.product_id;
    -- O mínimo herdado do cadastro (o marcador do movimento, a linha nova sem mínimo próprio).
    if coalesce(new.min_stock, 0) = coalesce(v_antes, 0) then
      return null;
    end if;
  else
    v_antes := old.min_stock;
  end if;
  insert into private.minimos_do_estoque (tenant_id, branch_id, product_id, minimo_antes, minimo)
  select b.tenant_id, new.branch_id, new.product_id, v_antes, coalesce(new.min_stock, 0)
    from public.branches b
   where b.id = new.branch_id;
  return null;
end $fn$;

revoke execute on function private.minimo_da_unidade_mudou() from public, anon, authenticated;

drop trigger if exists minimo_da_unidade_criado on public.branch_product_stock;
create trigger minimo_da_unidade_criado after insert on public.branch_product_stock
  for each row
  execute function private.minimo_da_unidade_mudou();

drop trigger if exists minimo_da_unidade_editado on public.branch_product_stock;
create trigger minimo_da_unidade_editado after update of min_stock on public.branch_product_stock
  for each row
  when (old.min_stock is distinct from new.min_stock)
  execute function private.minimo_da_unidade_mudou();

drop trigger if exists auditoria_ins on private.minimos_do_estoque;
create trigger auditoria_ins after insert on private.minimos_do_estoque
  referencing new table as novas
  for each statement execute function private.auditar('normal', 'product_id', 'minimo_antes,minimo', '', '');

notify pgrst, 'reload schema';
