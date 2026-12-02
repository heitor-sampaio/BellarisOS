-- Os relatórios comerciais do sistema (admin.bellarisos.com).
--
-- O Heitor, 02/12/2026: "quero saber MMR, LTV e todas as informações de
-- controle comercial do sistema em relação a assinantes e tudo mais".
--
-- 1. `platform_mrr_historico`: o MRR de cada rede a cada mudança (uma linha
--    quando o valor muda). Até aqui nada guardava a história da assinatura, e
--    sem ela não há MRR de um mês passado, nem churn, nem LTV. Os gatilhos
--    em `tenants` e `tenant_subscriptions` gravam; a história começa agora
--    (antes disso, só o primeiro pagamento de cada rede, abaixo).
-- 2. `plataforma_relatorio_comercial(p_somente_teste)`: os números de agora,
--    os últimos 12 meses e o MRR por plano, agregados no banco. As contas
--    derivadas (ARR, ticket médio, churn, LTV, conversão) moram em
--    `apps/sistema/lib/relatorios/comercial.ts`.

-- ─── 1. O MRR de uma rede ────────────────────────────────────────────────────
-- A mesma regra do Painel (`plataforma_indicadores`): rede ligada, em dia ou em
-- atraso, cobrança ligada no Asaas. Cortesia e "sem cobrança" valem zero.
create or replace function private.mrr_da_rede(p_ativa boolean, p_situacao text, p_cobranca text, p_total integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when p_ativa and p_situacao in ('active', 'past_due') and p_cobranca = 'ativa'
              then greatest(coalesce(p_total, 0), 0) else 0 end
$$;

-- ─── 2. O histórico ──────────────────────────────────────────────────────────
create table if not exists public.platform_mrr_historico (
  id            bigint generated always as identity primary key,
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  em            timestamptz not null default now(),
  mrr_centavos  integer not null check (mrr_centavos >= 0)
);
create index if not exists platform_mrr_historico_rede on public.platform_mrr_historico (tenant_id, em desc, id desc);

-- Tabela da plataforma: RLS ligada e ZERO políticas (docs/regras/plataforma.md).
alter table public.platform_mrr_historico enable row level security;
revoke all on table public.platform_mrr_historico from anon, authenticated;
drop policy if exists suporte_sem_escrita_ins on public.platform_mrr_historico;
drop policy if exists suporte_sem_escrita_upd on public.platform_mrr_historico;
drop policy if exists suporte_sem_escrita_del on public.platform_mrr_historico;
create policy suporte_sem_escrita_ins on public.platform_mrr_historico as restrictive for insert
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_upd on public.platform_mrr_historico as restrictive for update
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_del on public.platform_mrr_historico as restrictive for delete
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);

comment on table public.platform_mrr_historico is
  'O MRR de cada rede a cada mudança (private.mrr_da_rede), gravado pelos gatilhos de tenants e tenant_subscriptions. '
  'O MRR da rede num instante é a última linha até ele; sem linha, zero. Lê plataforma_relatorio_comercial.';

-- Grava o MRR atual da rede se ele mudou desde a última linha.
create or replace function private.anotar_mrr_da_rede(p_tenant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_novo   integer;
  v_ultimo integer;
begin
  select private.mrr_da_rede(t.is_active, t.plan_status, s.cobranca, s.valor_total_centavos)
    into v_novo
    from public.tenants t
    left join public.tenant_subscriptions s on s.tenant_id = t.id
   where t.id = p_tenant;
  -- A rede saindo do banco (o cascade apaga a assinatura depois dela).
  if not found then return; end if;

  select h.mrr_centavos into v_ultimo
    from public.platform_mrr_historico h
   where h.tenant_id = p_tenant
   order by h.em desc, h.id desc
   limit 1;
  if coalesce(v_ultimo, 0) = coalesce(v_novo, 0) then return; end if;

  insert into public.platform_mrr_historico (tenant_id, mrr_centavos) values (p_tenant, coalesce(v_novo, 0));
end;
$$;
revoke execute on function private.anotar_mrr_da_rede(uuid) from public, anon, authenticated;

create or replace function private.trg_mrr_pela_rede()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.anotar_mrr_da_rede(new.id);
  return null;
end;
$$;

create or replace function private.trg_mrr_pela_assinatura()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.anotar_mrr_da_rede(case when tg_op = 'DELETE' then old.tenant_id else new.tenant_id end);
  return null;
end;
$$;

drop trigger if exists trg_mrr_historico on public.tenants;
create trigger trg_mrr_historico after update of plan_status, is_active on public.tenants
  for each row execute function private.trg_mrr_pela_rede();

drop trigger if exists trg_mrr_historico on public.tenant_subscriptions;
create trigger trg_mrr_historico after insert or update or delete on public.tenant_subscriptions
  for each row execute function private.trg_mrr_pela_assinatura();

-- O ponto de partida: quem paga hoje entra com o MRR de hoje, datado do
-- primeiro pagamento (sem pagamento, agora). Uma vez só: rede que já tem
-- linha fica como está.
insert into public.platform_mrr_historico (tenant_id, em, mrr_centavos)
select t.id,
       coalesce((select min(i.pago_em) from public.subscription_invoices i
                  where i.tenant_id = t.id and not i.removida
                    and i.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')), now()),
       private.mrr_da_rede(t.is_active, t.plan_status, s.cobranca, s.valor_total_centavos)
  from public.tenants t
  join public.tenant_subscriptions s on s.tenant_id = t.id
 where private.mrr_da_rede(t.is_active, t.plan_status, s.cobranca, s.valor_total_centavos) > 0
   and not exists (select 1 from public.platform_mrr_historico h where h.tenant_id = t.id);

-- ─── 3. O relatório ──────────────────────────────────────────────────────────
-- Os meses são de Brasília: os 12 últimos, o corrente (parcial) incluído.
-- Por mês e por rede, o MRR no começo (`antes`) e no fim (`depois`; no mês
-- corrente, o de agora):
-- - novo: 0 → x, e a rede nunca tinha pago; reativado: 0 → x, já tinha pago;
-- - expansão / contração: x → y, os dois acima de zero;
-- - perdido: x → 0 (cancelada, suspensa, virou cortesia, desligada).
-- Convertidas = redes com o PRIMEIRO pagamento no mês; testes iniciados = redes
-- criadas no mês (o cadastro já as põe no teste); recebido = faturas pagas no
-- mês (a regra do "Recebido no mês" do Painel). Copilot = o gasto estimado em
-- tokens (`copilot_uso_mensal`) e as redes que usaram, para o custo médio (o
-- Heitor, 02/12: "inclui nos relatorios, gasto e custo médio de tokens por rede").
create or replace function public.plataforma_relatorio_comercial(p_somente_teste boolean default false)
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
     where (t.name like '[e2e]%') = p_somente_teste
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

revoke execute on function public.plataforma_relatorio_comercial(boolean) from public, anon, authenticated;
grant execute on function public.plataforma_relatorio_comercial(boolean) to service_role;

notify pgrst, 'reload schema';
