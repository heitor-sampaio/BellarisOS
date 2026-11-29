-- D4 da 48ª simulação (crm-inbox:OP-01, "a linha do tempo (inclusive o que a
-- cliente ligada fez)"). A linha do tempo do card só contava o que se fez NO
-- card (`lead_events`): a compra, o check-in, o atendimento e a falta da
-- cliente ligada não apareciam.
--
-- O que a cliente fez desde `p_desde` (o nascimento da oportunidade), para o
-- servidor juntar à linha do tempo (decisão do Claude, 29/11):
--   - da agenda: o check-in, o atendimento (com quem), a falta, o cancelamento;
--   - da compra: o pacote vendido (o de fora não é venda — CRM-02), o
--     pré-pago, o plano no primeiro recebimento (C-1), e a compra cancelada
--     com o valor cancelado.
-- A ficha é da REDE (H5): os fatos são de todas as unidades, como no
-- Histórico da ficha. Quem vê o quê decide o servidor (`getLeadEvents`).
-- Só o servidor chama (service_role).

create or replace function public.crm_fatos_da_cliente(p_tenant uuid, p_cliente uuid, p_desde timestamptz)
returns table(id text, tipo text, em timestamptz, o_que text, quem text, valor numeric)
language sql
stable security definer
set search_path to ''
as $function$
  with c as (
    select x.id from public.clients x where x.tenant_id = p_tenant and x.id = p_cliente
  ), ag as (
    select a.id, a.status::text as status, a.arrived_at, a.completed_at, a.aconteceu_em, a.cancelled_at, a.scheduled_at,
           coalesce(pr.name, 'Atendimento') as o_que, u.name as quem
      from public.appointments a
      join c on c.id = a.client_id
      left join public.procedures pr on pr.id = a.procedure_id
      left join public.users u on u.id = a.professional_id
  ), pago as (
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
  ), plano as (
    select tp.id, pago.em, tp.cancelado_em, tp.valor_cancelado,
           case when nullif(trim(tp.name), '') is null then 'Plano de tratamento'
                when tp.name ilike 'plano%' then trim(tp.name) else 'Plano ' || trim(tp.name) end as o_que,
           coalesce((select sum(sp2.price)
                       from public.treatment_plan_sessions s
                       join public.treatment_plan_session_procedures sp2 on sp2.session_id = s.id
                      where s.plan_id = tp.id), 0) as valor
      from public.treatment_plans tp
      join c on c.id = tp.client_id
      join pago on pago.treatment_plan_id = tp.id
  ), fatos as (
    select ag.id::text || ':check-in', 'CHECK_IN', ag.arrived_at, ag.o_que, null::text, null::numeric
      from ag where ag.arrived_at is not null
    union all
    select ag.id::text || ':atendida', 'ATENDIDA', coalesce(ag.completed_at, ag.aconteceu_em, ag.scheduled_at), ag.o_que, ag.quem, null
      from ag where ag.status = 'COMPLETED'
    union all
    select ag.id::text || ':faltou', 'FALTOU', ag.scheduled_at, ag.o_que, null, null
      from ag where ag.status = 'NO_SHOW'
    union all
    select ag.id::text || ':cancelado', 'CANCELADO', coalesce(ag.cancelled_at, ag.scheduled_at), ag.o_que, null, null
      from ag where ag.status = 'CANCELLED'
    union all
    select cp.id::text || ':comprou', 'COMPROU', cp.purchased_at, 'Pacote ' || coalesce(sp.name, ''), null, coalesce(cp.price, 0)
      from public.client_packages cp
      join c on c.id = cp.client_id
      left join public.service_packages sp on sp.id = cp.package_id
     where cp.purchased_at is not null and not cp.de_fora
    union all
    select cp.id::text || ':cancelou', 'CANCELOU_COMPRA', cp.cancelado_em, 'Pacote ' || coalesce(sp.name, ''), null, coalesce(cp.valor_cancelado, 0)
      from public.client_packages cp
      join c on c.id = cp.client_id
      left join public.service_packages sp on sp.id = cp.package_id
     where cp.cancelado_em is not null and cp.purchased_at is not null and not cp.de_fora
    union all
    select ps.id::text || ':comprou', 'COMPROU', ps.sold_at, coalesce(pr.name, 'Procedimento') || ' (pré-pago)', null, coalesce(ps.price, 0)
      from public.procedure_sales ps
      join c on c.id = ps.client_id
      left join public.procedures pr on pr.id = ps.procedure_id
     where ps.tenant_id = p_tenant and ps.sold_at is not null
    union all
    select ps.id::text || ':cancelou', 'CANCELOU_COMPRA', max(un.cancelled_at), coalesce(pr.name, 'Procedimento') || ' (pré-pago)', null, sum(coalesce(un.preco, 0))
      from public.procedure_sales ps
      join c on c.id = ps.client_id
      join public.procedure_sale_units un on un.sale_id = ps.id and un.status::text = 'CANCELADA' and un.cancelled_at is not null
      left join public.procedures pr on pr.id = ps.procedure_id
     where ps.tenant_id = p_tenant and ps.sold_at is not null
     group by ps.id, pr.name
    union all
    select plano.id::text || ':comprou', 'COMPROU', plano.em, plano.o_que, null, plano.valor
      from plano
    union all
    select plano.id::text || ':cancelou', 'CANCELOU_COMPRA', plano.cancelado_em, plano.o_que, null, coalesce(plano.valor_cancelado, 0)
      from plano where plano.cancelado_em is not null
  )
  select f.* from fatos f(id, tipo, em, o_que, quem, valor)
   where f.em is not null and f.em >= p_desde and f.em <= now()
   order by f.em desc
   limit 200;
$function$;

revoke execute on function public.crm_fatos_da_cliente(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.crm_fatos_da_cliente(uuid, uuid, timestamptz) to service_role;

notify pgrst, 'reload schema';
