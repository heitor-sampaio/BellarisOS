-- O resto do D5 da 56ª (01/12): o cadeado da numeração da comanda contra o
-- lote do estoque.
--
-- A comanda nova se numera por um cadeado da rede (`pg_advisory_xact_lock(
-- hashtext('comanda:' || rede))`, no gatilho BEFORE INSERT de `comandas`, que
-- corre também quando o insert acaba em `on conflict do nothing`). Ele era
-- pego no MEIO da transação, e as funções que abrem comanda e mexem em lote o
-- pegavam em ordens opostas:
-- - a venda de produto (e a de um produto só) baixa os lotes e DEPOIS lança o
--   pagamento, que abre a comanda (o gatilho da comanda da venda);
-- - a devolução de parte da venda devolve aos lotes e DEPOIS relança o que
--   fica (outra vez o gatilho da comanda da venda);
-- - a conclusão do atendimento passa o agendamento a concluído (o gatilho da
--   comanda do atendimento) e DEPOIS baixa os insumos.
-- Com o mesmo produto nas duas ao mesmo tempo, uma segurava a comanda e
-- esperava o lote; a outra segurava o lote e esperava a comanda.
--
-- A correção (decisão do Claude, 01/12, 56ª): essas quatro funções pegam o
-- cadeado da comanda NO COMEÇO, antes de qualquer lote ou linha: comanda,
-- depois lotes, sempre. O cadeado é o mesmo (o mesmo hash) e é da transação:
-- quando o gatilho o pede de novo, não espera. Quem espera a comanda no
-- começo ainda não segura nada, e não entra em ciclo. A devolução só o pega
-- quando grava (a simulação só lê).
--
-- Conferido no corpo vivo (01/12): são só estas as funções que abrem comanda
-- (pelo pagamento de venda, pelo atendimento que vira iniciado ou concluído,
-- ou direto) e também gravam estoque. Os gatilhos que gravam estoque são só os
-- de `stock_movements`.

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

create or replace function private.comanda_numero_trava(p_tenant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_tenant is not null then
    -- O mesmo cadeado do gatilho que numera a comanda nova.
    perform pg_advisory_xact_lock(hashtext('comanda:' || p_tenant::text));
  end if;
end
$$;

revoke all on function private.comanda_numero_trava(uuid) from public, anon, authenticated;
grant execute on function private.comanda_numero_trava(uuid) to service_role;

select pg_temp.trocar_no_corpo(
  'public.concluir_atendimento(uuid, uuid, uuid, text, jsonb)'::regprocedure,
  array[$t$begin
  select a.status::text, a.branch_id, a.client_id, a.professional_id, b.tenant_id
$t$],
  array[$t$begin
  perform private.comanda_numero_trava(p_tenant);
  select a.status::text, a.branch_id, a.client_id, a.professional_id, b.tenant_id
$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.produto_vender_itens(uuid, uuid, uuid, uuid, uuid, jsonb, numeric, jsonb)'::regprocedure,
  array[$t$begin
  if not exists (select 1 from public.branches b where b.id = p_unidade and b.tenant_id = p_tenant) then
$t$],
  array[$t$begin
  perform private.comanda_numero_trava(p_tenant);
  if not exists (select 1 from public.branches b where b.id = p_unidade and b.tenant_id = p_tenant) then
$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.produto_vender(uuid, uuid, uuid, uuid, uuid, integer, numeric, jsonb)'::regprocedure,
  array[$t$begin
  select * into v_p from public.products p where p.id = p_produto and p.tenant_id = p_tenant;
$t$],
  array[$t$begin
  perform private.comanda_numero_trava(p_tenant);
  select * into v_p from public.products p where p.id = p_produto and p.tenant_id = p_tenant;
$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.produto_devolver_itens(uuid, uuid, uuid, text, text, jsonb, boolean, text, numeric, boolean, text, jsonb)'::regprocedure,
  array[$t$begin
  if p_simular then
$t$],
  array[$t$begin
  if not coalesce(p_simular, false) then
    perform private.comanda_numero_trava(p_tenant);
  end if;
  if p_simular then
$t$],
  array[1]
);

notify pgrst, 'reload schema';
