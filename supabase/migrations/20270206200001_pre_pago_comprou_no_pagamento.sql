-- O pré-pago é venda no PRIMEIRO recebimento, como o plano e o pacote (o
-- Heitor, 17/12, R110: "Iguala o pré-pago ao plano"; a regra é a de 18/11:
-- "Uma coisa só foi vendida se foi paga.").
--
-- O pré-pago vendido "a receber" disparava `lead.cliente_comprou` na venda
-- (`procedure_sales.sold_at`). Passa à régua do pacote (20270206100001), nos
-- quatro lugares em que o CRM diz "comprou":
--   1) o fato: sai o gatilho de `procedure_sales`, entra o do primeiro
--      lançamento de receita PAGO do pré-pago (`procedure_sale_id`), que não
--      seja estorno nem estornado, na data do pagamento. A chave continua
--      `pre-pago:<id>`;
--   2) e 3) o "Comprou" do card e o da ficha: sem pagamento não é compra, e a
--      data é a do primeiro pagamento;
--   4) a linha do tempo: o "comprou" na data do pagamento, e o "cancelou a
--      compra" só do que foi comprado.
-- O pré-pago com sessão cancelada e pagamento estornado foi pago: o
-- lançamento estornado conta como o recebimento, como no pacote.

create or replace function private.pre_pago_pagamento_que_vale(f public.financial_transactions)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select f.procedure_sale_id is not null
     and f.type::text = 'INCOME'
     and coalesce(f.is_paid, false)
     and f.category is distinct from 'Estorno'
     and coalesce(f.notes, '') <> 'Estornada'
     and coalesce(f.amount, 0) + coalesce(f.loyalty_discount, 0) > 0
$function$;

revoke execute on function private.pre_pago_pagamento_que_vale(public.financial_transactions) from public, anon, authenticated;

-- 1) O fato: do primeiro pagamento do pré-pago.
drop trigger if exists trg_lead_cliente_comprou_pre_pago on public.procedure_sales;
drop function if exists private.lead_cliente_comprou_pre_pago();

create or replace function private.lead_cliente_comprou_pre_pago_pago()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_venda public.procedure_sales%rowtype;
begin
  if not private.pre_pago_pagamento_que_vale(new) then return new; end if;
  if tg_op = 'UPDATE' and private.pre_pago_pagamento_que_vale(old) then return new; end if;
  -- Só o PRIMEIRO recebimento: a venda é uma, no dia em que o dinheiro entrou.
  if exists (
    select 1 from public.financial_transactions f
     where f.procedure_sale_id = new.procedure_sale_id
       and f.id <> new.id
       and private.pre_pago_pagamento_que_vale(f)
  ) then return new; end if;

  select * into v_venda from public.procedure_sales ps where ps.id = new.procedure_sale_id;
  if not found or v_venda.client_id is null then return new; end if;

  perform private.lead_cliente_comprou(
    v_venda.client_id, v_venda.branch_id, coalesce(new.paid_at, new.created_at, now()),
    coalesce((select p.name from public.procedures p where p.id = v_venda.procedure_id), 'Procedimento') || ' (pré-pago)',
    'pre-pago:' || v_venda.id);
  return new;
end;
$function$;

revoke execute on function private.lead_cliente_comprou_pre_pago_pago() from public, anon, authenticated;

drop trigger if exists trg_lead_cliente_comprou_pre_pago_pago on public.financial_transactions;
create trigger trg_lead_cliente_comprou_pre_pago_pago
  after insert or update of is_paid on public.financial_transactions
  for each row execute function private.lead_cliente_comprou_pre_pago_pago();

-- 2) a 4): o pré-pago entra pelo primeiro pagamento.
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

-- O primeiro pagamento de cada pré-pago das clientes da consulta (o CTE `c`).
create or replace function pg_temp.cte_pago_pre_pago(p_seguinte text) returns text language sql as $f$
  select $t$  ), pago_pre_pago as (
    -- O pré-pago é venda no primeiro recebimento, como o plano (o Heitor, 17/12).
    select f.procedure_sale_id, min(coalesce(f.paid_at, f.created_at)) as em
      from public.financial_transactions f
      join public.procedure_sales vs on vs.id = f.procedure_sale_id
      join c on c.id = vs.client_id
     where private.pre_pago_pagamento_que_vale(f)
        or (exists (select 1 from public.procedure_sale_units un
                     where un.sale_id = vs.id and un.status::text = 'CANCELADA')
            and f.type::text = 'INCOME'
            and coalesce(f.is_paid, false)
            and f.category is distinct from 'Estorno'
            and f.estorno_de is null
            and coalesce(f.amount, 0) + coalesce(f.loyalty_discount, 0) > 0)
     group by f.procedure_sale_id
$t$ || p_seguinte
$f$;

select pg_temp.trocar_no_corpo(
  'public.crm_sinais_do_quadro(uuid, uuid[])'::regprocedure,
  array[
    $t$  ), vendas as ($t$,
    $t$    select ps.client_id, ps.sold_at, coalesce(pr.name, 'Procedimento') || ' (pré-pago)',$t$,
    $t$     where ps.tenant_id = p_tenant and ps.sold_at is not null$t$
  ],
  array[
    pg_temp.cte_pago_pre_pago($t$  ), vendas as ($t$),
    $t$    select ps.client_id, ppg.em, coalesce(pr.name, 'Procedimento') || ' (pré-pago)',$t$,
    $t$      join pago_pre_pago ppg on ppg.procedure_sale_id = ps.id
     where ps.tenant_id = p_tenant and ps.sold_at is not null$t$
  ],
  array[1, 1, 1]
);

select pg_temp.trocar_no_corpo(
  'public.crm_sinais_dos_clientes(uuid, uuid[])'::regprocedure,
  array[
    $t$  ), compras as ($t$,
    $t$    select ps.client_id, ps.sold_at, coalesce(pr.name, 'Procedimento') || ' (pré-pago)'$t$,
    $t$     where ps.tenant_id = p_tenant and ps.sold_at is not null$t$
  ],
  array[
    pg_temp.cte_pago_pre_pago($t$  ), compras as ($t$),
    $t$    select ps.client_id, ppg.em, coalesce(pr.name, 'Procedimento') || ' (pré-pago)'$t$,
    $t$      join pago_pre_pago ppg on ppg.procedure_sale_id = ps.id
     where ps.tenant_id = p_tenant and ps.sold_at is not null$t$
  ],
  array[1, 1, 1]
);

select pg_temp.trocar_no_corpo(
  'public.crm_fatos_da_cliente(uuid, uuid, timestamptz)'::regprocedure,
  array[
    $t$  ), plano as ($t$,
    $t$select ps.id::text || ':comprou', 'COMPROU', ps.sold_at,$t$,
    $t$     where ps.tenant_id = p_tenant and ps.sold_at is not null$t$
  ],
  array[
    pg_temp.cte_pago_pre_pago($t$  ), plano as ($t$),
    $t$select ps.id::text || ':comprou', 'COMPROU', ppg.em,$t$,
    $t$      join pago_pre_pago ppg on ppg.procedure_sale_id = ps.id
     where ps.tenant_id = p_tenant and ps.sold_at is not null$t$
  ],
  array[1, 1, 2]
);

notify pgrst, 'reload schema';
