-- D10 da 47ª simulação (vendas:PR-08 — depois da devolução de parte, a venda
-- "passa a valer o vendido menos o devolvido (no valor, nas unidades e no
-- custo), em tudo o que a usa"; indicadores:VE-07 — a venda de produto mostra
-- a quantidade em embalagens). A Divina levou 3 produtos e devolveu parte: as
-- Vendas já davam R$ 108,00 e as unidades de agora, e a descrição seguia a de
-- antes ("1× Hidratante + … + 2× Máscara").
--
-- Decisão do Claude, 29/11: a descrição GRAVADA (product_sales.descricao, só
-- no kit) não muda — é o retrato do vendido, como o preço e a quantidade, e o
-- devolvido soma à parte. Nas Vendas (a lista e o CSV), onde a venda aparece
-- pelo que vale agora, a descrição se monta na hora com o que ficou de cada
-- item, do jeito que a venda grava ("2× Sérum + 1× Protetor", na ordem). A
-- comanda do PDV e o extrato da comissão seguem com o vendido e a linha do
-- devolvido / o ajuste à parte (D9 da 29ª).
--
-- A função mora em public (como metrics_tem_as_tags): metrics_vendas não é
-- security definer e roda como service_role, que não usa o esquema private.
-- Sem definer, só o servidor a chama.

create or replace function public.descricao_que_ficou(p_venda uuid, p_descricao text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_descricao is null then null
    when not exists (select 1 from public.product_sale_items i where i.sale_id = p_venda and i.devolvidas > 0) then p_descricao
    else coalesce((
      select string_agg((i.quantity - i.devolvidas) || '× ' || p.name, ' + ' order by i.sort_order, i.id)
        from public.product_sale_items i
        join public.products p on p.id = i.product_id
       where i.sale_id = p_venda and i.quantity - i.devolvidas > 0
    ), p_descricao)
  end
$$;

revoke execute on function public.descricao_que_ficou(uuid, text) from public, anon, authenticated;
grant execute on function public.descricao_que_ficou(uuid, text) to service_role;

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
  'public.metrics_vendas(uuid,uuid[],timestamptz,timestamptz,uuid)'::regprocedure,
  array[$t$select ps.id, 'PRODUTO', rec.em, coalesce(ps.descricao, p.name),$t$],
  array[$t$select ps.id, 'PRODUTO', rec.em, coalesce(public.descricao_que_ficou(ps.id, ps.descricao), p.name),$t$],
  array[1]
);

notify pgrst, 'reload schema';
