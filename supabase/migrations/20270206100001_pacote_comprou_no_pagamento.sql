-- O pacote é venda no PRIMEIRO recebimento, como o plano (o Heitor, 17/12:
-- "pode igualar o pacote ao plano"; a regra é a de 18/11: "Uma coisa só foi
-- vendida se foi paga.").
--
-- Na Conferência 2 (Automações, GT-08), o pacote vendido "a receber", sem nada
-- pago, disparou `lead.cliente_comprou` ("a cliente da oportunidade
-- comprou"): o gatilho era o da venda (`client_packages.purchased_at`). O
-- plano já esperava o primeiro recebimento pago (20261124700001); o pacote
-- passa à mesma régua, nos quatro lugares em que o CRM diz "comprou":
--   1) o fato `lead.cliente_comprou`: sai o gatilho de `client_packages`, entra
--      o do primeiro lançamento de receita PAGO do pacote (`client_package_id`),
--      que não seja estorno nem estornado, na data do pagamento. A chave do fato
--      continua `pacote:<id>`: o pacote que já disparou não dispara de novo;
--   2) e 3) o "Comprou" do card (`crm_sinais_do_quadro`) e o da ficha
--      (`crm_sinais_dos_clientes`): o pacote sem pagamento não é compra, e a data
--      é a do primeiro pagamento;
--   4) a linha do tempo da oportunidade (`crm_fatos_da_cliente`): o "comprou"
--      na data do pagamento, e o "cancelou a compra" só do que foi comprado.
-- O pacote cancelado e estornado foi pago: o lançamento estornado conta como o
-- recebimento, como no plano (o estorno em si, não).
--
-- O VALOR de cada um não muda (o vendido, menos o cancelado). Troca de texto
-- sobre o corpo VIVO; cada trecho tem de aparecer o número de vezes esperado.

create or replace function private.pacote_pagamento_que_vale(f public.financial_transactions)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select f.client_package_id is not null
     and f.type::text = 'INCOME'
     and coalesce(f.is_paid, false)
     and f.category is distinct from 'Estorno'
     and coalesce(f.notes, '') <> 'Estornada'
     and coalesce(f.amount, 0) + coalesce(f.loyalty_discount, 0) > 0
$function$;

revoke execute on function private.pacote_pagamento_que_vale(public.financial_transactions) from public, anon, authenticated;

-- 1) O fato: do primeiro pagamento do pacote.
drop trigger if exists trg_lead_cliente_comprou_pacote on public.client_packages;
drop function if exists private.lead_cliente_comprou_pacote();

create or replace function private.lead_cliente_comprou_pacote_pago()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_pacote public.client_packages%rowtype;
begin
  if not private.pacote_pagamento_que_vale(new) then return new; end if;
  if tg_op = 'UPDATE' and private.pacote_pagamento_que_vale(old) then return new; end if;
  -- Só o PRIMEIRO recebimento: a venda é uma, no dia em que o dinheiro entrou.
  if exists (
    select 1 from public.financial_transactions f
     where f.client_package_id = new.client_package_id
       and f.id <> new.id
       and private.pacote_pagamento_que_vale(f)
  ) then return new; end if;

  select * into v_pacote from public.client_packages cp where cp.id = new.client_package_id;
  -- O pacote trazido de fora não é venda (vendas-financeiro.md, F35).
  if not found or v_pacote.client_id is null or v_pacote.cancelado_em is not null or v_pacote.de_fora then return new; end if;

  perform private.lead_cliente_comprou(
    v_pacote.client_id, v_pacote.branch_id, coalesce(new.paid_at, new.created_at, now()),
    private.nome_de_pacote(coalesce((select sp.name from public.service_packages sp where sp.id = v_pacote.package_id), '')),
    'pacote:' || v_pacote.id);
  return new;
end;
$function$;

revoke execute on function private.lead_cliente_comprou_pacote_pago() from public, anon, authenticated;

drop trigger if exists trg_lead_cliente_comprou_pacote_pago on public.financial_transactions;
create trigger trg_lead_cliente_comprou_pacote_pago
  after insert or update of is_paid on public.financial_transactions
  for each row execute function private.lead_cliente_comprou_pacote_pago();

-- 2) a 4): o pacote entra pelo primeiro pagamento.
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

-- O primeiro pagamento de cada pacote das clientes da consulta (o CTE `c`).
create or replace function pg_temp.cte_pago_pacote(p_seguinte text) returns text language sql as $f$
  select $t$  ), pago_pacote as (
    -- O pacote é venda no primeiro recebimento, como o plano (o Heitor, 17/12).
    select f.client_package_id, min(coalesce(f.paid_at, f.created_at)) as em
      from public.financial_transactions f
      join public.client_packages pk on pk.id = f.client_package_id
      join c on c.id = pk.client_id
     where private.pacote_pagamento_que_vale(f)
        or (pk.cancelado_em is not null
            and f.type::text = 'INCOME'
            and coalesce(f.is_paid, false)
            and f.category is distinct from 'Estorno'
            and f.estorno_de is null
            and coalesce(f.amount, 0) + coalesce(f.loyalty_discount, 0) > 0)
     group by f.client_package_id
$t$ || p_seguinte
$f$;

select pg_temp.trocar_no_corpo(
  'public.crm_sinais_do_quadro(uuid, uuid[])'::regprocedure,
  array[
    $t$  ), vendas as ($t$,
    $t$    select cp.client_id, cp.purchased_at as em, private.nome_de_pacote(coalesce(sp.name, '')) as nome,$t$,
    $t$     where cp.purchased_at is not null and not cp.de_fora$t$
  ],
  array[
    pg_temp.cte_pago_pacote($t$  ), vendas as ($t$),
    $t$    select cp.client_id, pp.em as em, private.nome_de_pacote(coalesce(sp.name, '')) as nome,$t$,
    $t$      join pago_pacote pp on pp.client_package_id = cp.id
     where cp.purchased_at is not null and not cp.de_fora$t$
  ],
  array[1, 1, 1]
);

select pg_temp.trocar_no_corpo(
  'public.crm_sinais_dos_clientes(uuid, uuid[])'::regprocedure,
  array[
    $t$  ), compras as ($t$,
    $t$    select cp.client_id, cp.purchased_at as em, private.nome_de_pacote(coalesce(sp.name, '')) as o_que$t$,
    $t$     where cp.cancelado_em is null and cp.purchased_at is not null and not cp.de_fora$t$
  ],
  array[
    pg_temp.cte_pago_pacote($t$  ), compras as ($t$),
    $t$    select cp.client_id, pp.em as em, private.nome_de_pacote(coalesce(sp.name, '')) as o_que$t$,
    $t$      join pago_pacote pp on pp.client_package_id = cp.id
     where cp.cancelado_em is null and cp.purchased_at is not null and not cp.de_fora$t$
  ],
  array[1, 1, 1]
);

select pg_temp.trocar_no_corpo(
  'public.crm_fatos_da_cliente(uuid, uuid, timestamptz)'::regprocedure,
  array[
    $t$  ), plano as ($t$,
    $t$select cp.id::text || ':comprou', 'COMPROU', cp.purchased_at,$t$,
    $t$     where cp.purchased_at is not null and not cp.de_fora$t$,
    $t$     where cp.cancelado_em is not null and cp.purchased_at is not null and not cp.de_fora$t$
  ],
  array[
    pg_temp.cte_pago_pacote($t$  ), plano as ($t$),
    $t$select cp.id::text || ':comprou', 'COMPROU', pp.em,$t$,
    $t$      join pago_pacote pp on pp.client_package_id = cp.id
     where cp.purchased_at is not null and not cp.de_fora$t$,
    $t$      join pago_pacote pp on pp.client_package_id = cp.id
     where cp.cancelado_em is not null and cp.purchased_at is not null and not cp.de_fora$t$
  ],
  array[1, 1, 1, 1]
);

notify pgrst, 'reload schema';
