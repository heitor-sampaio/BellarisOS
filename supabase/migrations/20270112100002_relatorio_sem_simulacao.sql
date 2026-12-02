-- O Relatórios e o Painel do sistema sem as redes de simulação.
--
-- O Heitor, 02/12/2026: "sim, tira as [sim] do relatório e do painel, mas pra
-- isso preciso ter certeza que os calculos dos números batem pq hj não temos
-- nenhuma rede real pra calcular isso".
--
-- 1. `private.rede_do_relatorio`: quais redes os dois contam. Fora do modo de
--    teste, as reais: nem `[e2e]` nem `[sim]`. No modo de teste (o E2E), só as
--    `[e2e]`, e, com `p_grupo`, só as que têm esse texto no nome: é o que deixa
--    `e2e/sistema-relatorios-numeros.spec.ts` conferir cada número num cenário
--    fechado, sem as redes dos outros specs.
-- 2. `plataforma_relatorio_comercial` e `plataforma_indicadores` passam a usar
--    essa regra (e ganham `p_grupo`). O resto do corpo não muda.

create or replace function private.rede_do_relatorio(p_nome text, p_somente_teste boolean, p_grupo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_somente_teste and p_nome like '[e2e]%' and (p_grupo is null or strpos(p_nome, p_grupo) > 0))
      or (not p_somente_teste and p_nome not like '[e2e]%' and p_nome not like '[sim]%')
$$;

-- ─── O relatório comercial ───────────────────────────────────────────────────
drop function if exists public.plataforma_relatorio_comercial(boolean);
create or replace function public.plataforma_relatorio_comercial(p_somente_teste boolean default false, p_grupo text default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with redes as (
    select t.id, t.created_at, t.trial_ends_at, t.plan_status, t.is_active,
           s.cobranca, s.valor_total_centavos, s.plan_id,
           private.mrr_da_rede(t.is_active, t.plan_status, s.cobranca, s.valor_total_centavos) as mrr,
           (select min(i.pago_em) from public.subscription_invoices i
             where i.tenant_id = t.id and not i.removida
               and i.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')) as pagou_em
      from public.tenants t
      left join public.tenant_subscriptions s on s.tenant_id = t.id
     where private.rede_do_relatorio(t.name, p_somente_teste, p_grupo)
  ),
  meses as (
    select to_char(m, 'YYYY-MM') as mes,
           (m at time zone 'America/Sao_Paulo') as ini,
           ((m + interval '1 month') at time zone 'America/Sao_Paulo') as fim,
           ((m + interval '1 month') at time zone 'America/Sao_Paulo') <= now() as fechado
      from generate_series(date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '11 months',
                           date_trunc('month', now() at time zone 'America/Sao_Paulo'),
                           interval '1 month') m
  ),
  valores as (
    select ms.mes, r.id,
           coalesce((select h.mrr_centavos from public.platform_mrr_historico h
                      where h.tenant_id = r.id and h.em < ms.ini
                      order by h.em desc, h.id desc limit 1), 0) as antes,
           coalesce((select h.mrr_centavos from public.platform_mrr_historico h
                      where h.tenant_id = r.id and h.em < ms.fim
                      order by h.em desc, h.id desc limit 1), 0) as depois,
           exists (select 1 from public.platform_mrr_historico h
                    where h.tenant_id = r.id and h.em < ms.ini and h.mrr_centavos > 0) as ja_pagou
      from meses ms
      cross join redes r
     where exists (select 1 from public.platform_mrr_historico h where h.tenant_id = r.id)
  ),
  movimento as (
    select v.mes,
           coalesce(sum(v.depois), 0) as mrr_fim,
           count(*) filter (where v.antes > 0) as pagantes_inicio,
           count(*) filter (where v.depois > 0) as pagantes_fim,
           coalesce(sum(v.depois) filter (where v.antes = 0 and v.depois > 0 and not v.ja_pagou), 0) as novo,
           coalesce(sum(v.depois) filter (where v.antes = 0 and v.depois > 0 and v.ja_pagou), 0) as reativado,
           coalesce(sum(v.depois - v.antes) filter (where v.antes > 0 and v.depois > v.antes), 0) as expansao,
           coalesce(sum(v.antes - v.depois) filter (where v.depois > 0 and v.depois < v.antes), 0) as contracao,
           coalesce(sum(v.antes) filter (where v.antes > 0 and v.depois = 0), 0) as perdido,
           count(*) filter (where v.antes > 0 and v.depois = 0) as perdidas
      from valores v
     group by v.mes
  ),
  -- O gasto com tokens (o custo ESTIMADO, em dólar, que o Copilot soma a cada
  -- chamada) e as redes que usaram, por mês. Custo nulo de todas = sem registro.
  copilot as (
    select to_char(u.mes, 'YYYY-MM') as mes,
           sum(u.tokens) as tokens,
           sum(u.custo_usd) as custo_usd,
           count(*) filter (where u.pedidos > 0) as redes
      from public.copilot_uso_mensal u
      join redes r on r.id = u.tenant_id
     group by 1
  )
  select jsonb_build_object(
    'agora', jsonb_build_object(
      'mrr',            (select coalesce(sum(r.mrr), 0) from redes r),
      'pagantes',       (select count(*) from redes r where r.mrr > 0),
      'em_atraso',      (select count(*) from redes r where r.mrr > 0 and r.plan_status = 'past_due'),
      'mrr_em_atraso',  (select coalesce(sum(r.mrr), 0) from redes r where r.plan_status = 'past_due'),
      'vencido',        (select coalesce(sum(i.valor_centavos), 0) from public.subscription_invoices i
                          join redes r on r.id = i.tenant_id
                         where not i.removida and i.situacao = 'OVERDUE'),
      'cortesia',       (select count(*) from redes r
                          where r.is_active and r.plan_status in ('active', 'past_due') and r.cobranca = 'cortesia'),
      'sem_cobranca',   (select count(*) from redes r
                          where r.is_active and r.plan_status in ('active', 'past_due') and r.cobranca = 'sem_cobranca'
                            and r.valor_total_centavos > 0),
      'valor_sem_cobranca', (select coalesce(sum(r.valor_total_centavos), 0) from redes r
                              where r.is_active and r.plan_status in ('active', 'past_due') and r.cobranca = 'sem_cobranca'),
      'em_teste',       (select count(*) from redes r where r.is_active and r.plan_status = 'trial'),
      -- Saiu do teste nos últimos 12 meses: o fim do teste passou, ou a rede
      -- já não está nele (assinou antes do fim, foi desligada).
      'testes_encerrados_12m', (select count(*) from redes r
                                 where r.trial_ends_at >= now() - interval '12 months'
                                   and (r.trial_ends_at <= now() or r.plan_status <> 'trial' or not r.is_active)),
      'convertidas_12m', (select count(*) from redes r
                           where r.trial_ends_at >= now() - interval '12 months'
                             and (r.trial_ends_at <= now() or r.plan_status <> 'trial' or not r.is_active)
                             and r.pagou_em is not null)
    ),
    'por_plano', coalesce((
      select jsonb_agg(jsonb_build_object('plano', x.plano, 'pagantes', x.pagantes, 'mrr', x.mrr) order by x.mrr desc, x.plano)
        from (select p.nome as plano, count(*) as pagantes, sum(r.mrr) as mrr
                from redes r left join public.platform_plans p on p.id = r.plan_id
               where r.mrr > 0
               group by p.nome) x
    ), '[]'::jsonb),
    'meses', (
      select jsonb_agg(jsonb_build_object(
               'mes', ms.mes, 'fechado', ms.fechado,
               'mrr_fim', coalesce(mv.mrr_fim, 0),
               'pagantes_inicio', coalesce(mv.pagantes_inicio, 0), 'pagantes_fim', coalesce(mv.pagantes_fim, 0),
               'novo', coalesce(mv.novo, 0), 'reativado', coalesce(mv.reativado, 0),
               'expansao', coalesce(mv.expansao, 0), 'contracao', coalesce(mv.contracao, 0),
               'perdido', coalesce(mv.perdido, 0), 'perdidas', coalesce(mv.perdidas, 0),
               'testes_iniciados', (select count(*) from redes r where r.created_at >= ms.ini and r.created_at < ms.fim),
               'convertidas', (select count(*) from redes r where r.pagou_em >= ms.ini and r.pagou_em < ms.fim),
               'recebido', (select coalesce(sum(i.valor_centavos), 0) from public.subscription_invoices i
                             join redes r on r.id = i.tenant_id
                            where not i.removida and i.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')
                              and i.pago_em >= ms.ini and i.pago_em < ms.fim),
               'copilot_tokens', coalesce(cp.tokens, 0),
               'copilot_usd', cp.custo_usd,
               'copilot_redes', coalesce(cp.redes, 0)
             ) order by ms.mes)
        from meses ms
        left join movimento mv on mv.mes = ms.mes
        left join copilot cp on cp.mes = ms.mes
    )
  )
$$;

revoke execute on function public.plataforma_relatorio_comercial(boolean, text) from public, anon, authenticated;
grant execute on function public.plataforma_relatorio_comercial(boolean, text) to service_role;

-- ─── Os indicadores do Painel ────────────────────────────────────────────────
-- O corpo de 20261007000002 (o MRR com os adicionais), com as redes do
-- relatório no lugar de "(t.name like '[e2e]%') = p_somente_teste".
drop function if exists public.plataforma_indicadores(boolean);
create or replace function public.plataforma_indicadores(p_somente_teste boolean default false, p_grupo text default null)
returns jsonb
language sql
stable
security definer
set search_path = 'public'
as $$
  with redes as (
    select t.* from public.tenants t
     where private.rede_do_relatorio(t.name, p_somente_teste, p_grupo)
  ), mes as (
    select date_trunc('month', now() at time zone 'America/Sao_Paulo') as ini
  )
  select jsonb_build_object(
    'total',      (select count(*) from redes),
    'em_teste',   (select count(*) from redes where is_active and plan_status = 'trial'),
    'ativas',     (select count(*) from redes where is_active and plan_status = 'active'),
    'em_atraso',  (select count(*) from redes where is_active and plan_status = 'past_due'),
    'suspensas',  (select count(*) from redes where is_active and plan_status = 'suspended'),
    'canceladas', (select count(*) from redes where plan_status = 'canceled'),
    'desligadas', (select count(*) from redes where not is_active),
    'mrr_centavos', (select coalesce(sum(s.valor_total_centavos), 0) from public.tenant_subscriptions s
                       join redes r on r.id = s.tenant_id
                      where r.is_active and r.plan_status in ('active', 'past_due') and s.cobranca = 'ativa'),
    'sem_cobranca', (select count(*) from public.tenant_subscriptions s join redes r on r.id = s.tenant_id
                      where r.is_active and r.plan_status in ('active', 'past_due') and s.cobranca = 'sem_cobranca'
                        and s.valor_total_centavos > 0),
    'recebido_mes_centavos', (select coalesce(sum(i.valor_centavos), 0) from public.subscription_invoices i
                                join redes r on r.id = i.tenant_id
                               where not i.removida and i.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')
                                 and (i.pago_em at time zone 'America/Sao_Paulo') >= (select ini from mes)),
    'novas_mes',  (select count(*) from redes where (created_at at time zone 'America/Sao_Paulo') >= (select ini from mes)),
    'canceladas_mes', (select count(*) from public.tenant_subscriptions s join redes r on r.id = s.tenant_id
                        where s.cancelada_em is not null
                          and (s.cancelada_em at time zone 'America/Sao_Paulo') >= (select ini from mes)),
    'teste_vencendo_7d', (select count(*) from redes where is_active and plan_status = 'trial'
                            and trial_ends_at between now() and now() + interval '7 days')
  )
$$;

revoke execute on function public.plataforma_indicadores(boolean, text) from public, anon, authenticated;
grant execute on function public.plataforma_indicadores(boolean, text) to service_role;

notify pgrst, 'reload schema';
