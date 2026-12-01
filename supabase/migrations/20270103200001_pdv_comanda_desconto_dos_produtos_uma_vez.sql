-- D2 da 55ª simulação (2026-12-01; vendas-financeiro: PV-15, "Com desconto, o
-- item aparece cheio e o desconto numa linha própria"; princípio 3): a comanda
-- mista paga (o atendimento e dois produtos, desconto de R$ 40,50 repartido,
-- Pix + débito) mostrava "Desconto −R$ 61,00". Os lançamentos estavam certos
-- (atendimento R$ 20,00 + produtos R$ 20,50 de desconto).
--
-- A causa: o `pg` do `pdv_comandas` (os lançamentos da comanda paga do
-- atendimento: as formas, o desconto, os pontos e o voucher) lia os da venda
-- dos produtos com `comanda_itens join financial_transactions` pela venda. Os
-- produtos da comanda viram UMA venda (`product_sales`, os itens em
-- `product_sale_items`), e cada item da comanda aponta para ela: com dois
-- produtos, cada lançamento da venda vinha duas vezes, e o desconto (e os
-- pontos) dela somava em dobro — 20,00 + 2 × 20,50 = 61,00. As formas e o
-- voucher não erravam (filtram por `= any (pg.ids)`).
--
-- A correção: os lançamentos da venda se leem pela venda (`product_sale_id in
-- (…)`), uma vez cada — como o `recebido` e o `em_aberto` dos produtos já faziam.
--
-- Troca de trecho no corpo VIVO de `pdv_comandas` (o de 20261121000001 com as
-- trocas de 20261122600001, 20261130100003, 20261202200001, 20261205200001,
-- 20261221300001, 20261228200002 e 20261230200001, conferido na produção em
-- 01/12); a migration para se a contagem não bater.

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
end
$f$;

select pg_temp.trocar_no_corpo(
  'public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure,
  array[
    -- os lançamentos da venda dos produtos, uma linha por ITEM da comanda
    $t$from public.comanda_itens i
            join public.financial_transactions t on t.product_sale_id = i.product_sale_id
           where i.comanda_id = s.id and t.type::text = 'INCOME' and t.estorno_de is null and t.is_paid$t$
  ],
  array[
    -- os lançamentos da venda, uma vez cada
    $t$from public.financial_transactions t
           where t.product_sale_id in (select i.product_sale_id from public.comanda_itens i where i.comanda_id = s.id)
             and t.type::text = 'INCOME' and t.estorno_de is null and t.is_paid$t$
  ],
  array[1]);

-- A conferência: o resto do corpo segue o de antes — as formas com a maquininha
-- (`20261130100003`), as da venda e do plano no crediário (`20261202200001`), a
-- venda de produto devolvida em parte valendo o que ficou (`20261205200001`, que
-- tirou o valor inteiro da venda), o "Crédito interno" (`20261221300001`), a
-- quantidade na venda de um produto (`20261228200002`) e o plano desfeito e
-- estornado fora das abertas (`20261230200001`).
do $c$
declare
  v_def text := pg_get_functiondef('public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure);
begin
  if position($t$join public.financial_transactions t on t.product_sale_id = i.product_sale_id$t$ in v_def) > 0 then
    raise exception 'pdv_comandas ainda lê a venda dos produtos uma vez por item';
  end if;
  if position($t$'maquininha', x.maquininha$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem a maquininha nas formas: confira 20261130100003';
  end if;
  if position($t$where s.origem in ('VENDA', 'PLANO') and coalesce(s.v_forma, '') <> 'A_RECEBER'$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem as formas da venda e do plano: confira 20261202200001';
  end if;
  if position($t$ps.price - coalesce(ps.valor_devolvido, 0)$t$ in v_def) = 0
     or position($t$when 'VENDA' then coalesce(s.v_valor, 0)$t$ in v_def) > 0 then
    raise exception 'pdv_comandas sem o devolvido na venda de produto: confira 20261205200001';
  end if;
  if position($t$then 'Crédito interno'$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o nome "Crédito interno" na venda de crédito';
  end if;
  if position($t$coalesce(nullif(s.descricao, ''), s.quantity || '× ' || p.name)$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem a quantidade na venda de um produto: confira 20261228200002';
  end if;
  if position($t$min(t.created_at) as primeiro_de_todos$t$ in v_def) = 0
     or position($t$case when coalesce(v.estornada, false) and exists (select 1 from public.treatment_plans tp where tp.id = c.treatment_plan_id and tp.status::text in ('CANCELLED', 'REJECTED')) then v.primeiro_de_todos end as v_desfeito_em$t$ in v_def) = 0
     or position($t$when 'PLANO' then coalesce(c.v_primeiro, c.v_desfeito_em)$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o plano desfeito e estornado fora das abertas: confira 20261230200001';
  end if;
end
$c$;

notify pgrst, 'reload schema';
