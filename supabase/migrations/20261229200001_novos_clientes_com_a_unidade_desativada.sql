-- D3 da 50ª simulação (UN-13; CC-02, o Heitor, 2026-11-18: "Só na rede").
--
-- Com a Tiradentes desativada (e com dado), o recorte da São João virava "a
-- rede": `recorte_e_a_clinica` contava só as unidades ATIVAS fora do recorte,
-- e os Novos clientes (14) apareciam no recorte de uma unidade. Pela UN-13 a
-- desativada com o que ficou — ou com movimento no período — continua
-- contada ("com dado dela, a rede de uma unidade ativa não é 'uma unidade só'
-- nos números"). A régua é a de `unidadesParaLer` (lib/unidades/da-tela.ts):
-- o que ficou é o de `oQueFicaNaUnidade`/`temOQueFicou` (agenda futura,
-- estoque com saldo, a receber, a receber da operadora, atendimento concluído
-- sem pagamento, comissão a pagar); o movimento, o de `movimentoNoPeriodo`
-- (dinheiro pago ou agendamento no período).
--
-- O recorte passa a receber o período (o do núcleo que pergunta). O de dois
-- argumentos fica, sem o movimento (ninguém mais o chama).

-- A desativada que a tela ainda lê.
create or replace function public.unidade_desativada_e_lida(p_tenant uuid, p_branch uuid, p_from timestamptz, p_to timestamptz)
 returns boolean
 language plpgsql
 stable
 set search_path to ''
as $function$
begin
  -- O movimento no período (movimentoNoPeriodo).
  if exists (select 1 from public.financial_transactions t
              where t.branch_id = p_branch and t.is_paid and t.paid_at between p_from and p_to) then
    return true;
  end if;
  if exists (select 1 from public.appointments a
              where a.branch_id = p_branch and a.scheduled_at between p_from and p_to) then
    return true;
  end if;
  -- O que ficou (temOQueFicou).
  if exists (select 1 from public.appointments a
              where a.branch_id = p_branch and a.status in ('SCHEDULED', 'CONFIRMED') and a.scheduled_at >= now()) then
    return true;
  end if;
  if exists (select 1 from public.branch_product_stock s
              where s.branch_id = p_branch and (s.current_stock > 0 or s.current_rendimento > 0)) then
    return true;
  end if;
  if exists (select 1 from public.metrics_a_receber_em_aberto(p_tenant, array[p_branch]) r where r.valor > 0) then
    return true;
  end if;
  if exists (select 1 from public.metrics_a_receber_da_operadora(p_tenant, array[p_branch], now(), now()) o where o.em_aberto > 0) then
    return true;
  end if;
  if exists (select 1 from public.atendimentos_a_receber(p_tenant, p_branch)) then
    return true;
  end if;
  if exists (select 1 from public.comissoes_resumo(p_tenant, array[p_branch], 'epoch'::timestamptz, now(), null) c where c.a_pagar > 0) then
    return true;
  end if;
  return false;
end
$function$;

revoke execute on function public.unidade_desativada_e_lida(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.unidade_desativada_e_lida(uuid, uuid, timestamptz, timestamptz) to service_role;

-- O recorte é a REDE inteira: nenhum, ou todas as unidades CONTADAS — as
-- ativas e as desativadas que a tela ainda lê.
create or replace function public.recorte_e_a_clinica(p_tenant uuid, p_branch_ids uuid[], p_from timestamptz, p_to timestamptz)
 returns boolean
 language sql
 stable
 set search_path to ''
as $function$
  select p_branch_ids is null or not exists (
    select 1 from public.branches b
     where b.tenant_id = p_tenant and not (b.id = any (p_branch_ids))
       and (b.is_active or public.unidade_desativada_e_lida(p_tenant, b.id, p_from, p_to)))
$function$;

revoke execute on function public.recorte_e_a_clinica(uuid, uuid[], timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.recorte_e_a_clinica(uuid, uuid[], timestamptz, timestamptz) to service_role;

-- O de dois argumentos: a mesma régua, sem período (só o que ficou).
create or replace function public.recorte_e_a_clinica(p_tenant uuid, p_branch_ids uuid[])
 returns boolean
 language sql
 stable
 set search_path to ''
as $function$
  select public.recorte_e_a_clinica(p_tenant, p_branch_ids, null::timestamptz, null::timestamptz)
$function$;

-- Os três que perguntam passam o período deles.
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
  'public.metrics_core(uuid, uuid[], timestamptz, timestamptz, uuid, text[])'::regprocedure,
  array[$t$public.recorte_e_a_clinica(p_tenant, p_branch_ids)$t$],
  array[$t$public.recorte_e_a_clinica(p_tenant, p_branch_ids, p_from, p_to)$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.metrics_new_clients_series(uuid, uuid[], timestamptz, timestamptz, text, uuid, text[])'::regprocedure,
  array[$t$public.recorte_e_a_clinica(p_tenant, p_branch_ids)$t$],
  array[$t$public.recorte_e_a_clinica(p_tenant, p_branch_ids, p_from, p_to)$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.metrics_by_branch(uuid, timestamptz, timestamptz)'::regprocedure,
  array[$t$public.recorte_e_a_clinica(p_tenant, array[b.id])$t$],
  array[$t$public.recorte_e_a_clinica(p_tenant, array[b.id], p_from, p_to)$t$],
  array[1]
);

notify pgrst, 'reload schema';
