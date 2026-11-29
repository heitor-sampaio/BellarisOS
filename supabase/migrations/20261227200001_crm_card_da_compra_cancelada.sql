-- D5 da 48ª simulação (crm-inbox:OP-30, "o pacote menos o cancelado";
-- princípio 3). No Estúdio Bergamota, a A05 comprou o pacote de R$ 480,00; ele
-- foi cancelado e estornado, e o card ganho voltou a "R$ 480,00 estimado" — o
-- valor da oportunidade, como se ela nunca tivesse comprado. O sinal do quadro
-- tirava o pacote cancelado da conta (`cp.cancelado_em is null`), e o
-- estornado sumia do plano.
--
-- Agora (decisão do Claude, 29/11): houve compra, o card diz o vendido que
-- ficou — o pacote menos o cancelado, o pré-pago menos as unidades canceladas
-- (a régua de `metrics_vendas`), o plano cancelado que foi pago menos o
-- cancelado. A compra cancelada inteira (sobrou zero) vem sem o "o que"
-- (`compra` nulo: o card não sugere "Comprou X… Mover para Fechado") e perde
-- para uma compra que ficou.
--
-- O resto não muda: o pacote de fora não é venda (CRM-02), o plano conta do
-- primeiro recebimento (C-1), o nome e o formato da função ficam.
-- `crm_sinais_dos_clientes` (sem o valor, sem chamador) fica como estava.

create or replace function public.crm_sinais_do_quadro(p_tenant uuid, p_clientes uuid[])
returns table(client_id uuid, proximo_agendamento timestamptz, compra_em timestamptz, compra text, compra_valor numeric)
language sql
stable security definer
set search_path to ''
as $function$
  with c as (
    select x.id from public.clients x where x.tenant_id = p_tenant and x.id = any (p_clientes)
  ), ag as (
    select distinct on (a.client_id) a.client_id, a.scheduled_at
      from public.appointments a
      join c on c.id = a.client_id
     where a.status::text in ('SCHEDULED', 'CONFIRMED', 'ARRIVED')
       and a.scheduled_at >= now()
     order by a.client_id, a.scheduled_at
  ), pago as (
    -- O plano cancelado e estornado também foi pago: o lançamento estornado
    -- ('Estornada') conta como o recebimento, o estorno em si não.
    select f.treatment_plan_id, min(coalesce(f.paid_at, f.created_at)) as em
      from public.financial_transactions f
      join public.treatment_plans tp on tp.id = f.treatment_plan_id
      join c on c.id = tp.client_id
     where private.plano_pagamento_que_vale(f)
        or (tp.cancelado_em is not null
            and f.type::text = 'INCOME'
            and coalesce(f.is_paid, false)
            and f.category is distinct from 'Estorno'
            and f.estorno_de is null
            and coalesce(f.amount, 0) + coalesce(f.loyalty_discount, 0) > 0)
     group by f.treatment_plan_id
  ), vendas as (
    select cp.client_id, cp.purchased_at as em, 'Pacote ' || coalesce(sp.name, '') as nome,
           greatest(coalesce(cp.price, 0) - coalesce(cp.valor_cancelado, 0), 0) as valor,
           cp.cancelado_em is not null as cancelada
      from public.client_packages cp
      join c on c.id = cp.client_id
      left join public.service_packages sp on sp.id = cp.package_id
     where cp.purchased_at is not null and not cp.de_fora
    union all
    select ps.client_id, ps.sold_at, coalesce(pr.name, 'Procedimento') || ' (pré-pago)',
           greatest(coalesce(ps.price, 0) - coalesce((select sum(un.preco)
                                                        from public.procedure_sale_units un
                                                       where un.sale_id = ps.id and un.status::text = 'CANCELADA'), 0), 0),
           exists (select 1 from public.procedure_sale_units un where un.sale_id = ps.id)
             and not exists (select 1 from public.procedure_sale_units un
                              where un.sale_id = ps.id and un.status::text <> 'CANCELADA')
      from public.procedure_sales ps
      join c on c.id = ps.client_id
      left join public.procedures pr on pr.id = ps.procedure_id
     where ps.tenant_id = p_tenant and ps.sold_at is not null
    union all
    select tp.client_id, pago.em,
           case when nullif(trim(tp.name), '') is null then 'Plano de tratamento'
                when tp.name ilike 'plano%' then trim(tp.name) else 'Plano ' || trim(tp.name) end,
           greatest(coalesce((select sum(sp2.price)
                                from public.treatment_plan_sessions s
                                join public.treatment_plan_session_procedures sp2 on sp2.session_id = s.id
                               where s.plan_id = tp.id), 0) - coalesce(tp.valor_cancelado, 0), 0),
           tp.cancelado_em is not null
      from public.treatment_plans tp
      join c on c.id = tp.client_id
      join pago on pago.treatment_plan_id = tp.id
     where tp.status <> 'CANCELLED' or tp.cancelado_em is not null
  ), compras as (
    -- A cancelada inteira (cancelada e sobrou zero) não é "Comprou X": fica só o valor.
    select v.client_id, v.em, v.valor,
           case when v.cancelada and v.valor <= 0 then null else v.nome end as o_que
      from vendas v
  ), ultima as (
    select distinct on (k.client_id) k.client_id, k.em, k.o_que, k.valor
      from compras k
     order by k.client_id, (k.o_que is null), k.em desc
  )
  select c.id, ag.scheduled_at, ultima.em, ultima.o_que, ultima.valor
    from c
    left join ag on ag.client_id = c.id
    left join ultima on ultima.client_id = c.id
   where ag.scheduled_at is not null or ultima.em is not null;
$function$;

revoke execute on function public.crm_sinais_do_quadro(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.crm_sinais_do_quadro(uuid, uuid[]) to service_role;

notify pgrst, 'reload schema';
