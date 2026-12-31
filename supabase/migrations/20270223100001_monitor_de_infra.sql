-- O monitoramento da infra (o Heitor, 31/12/2026: "status dos serviços,
-- conferidos a cada 5 minutos"). Desenho em
-- docs/superpowers/specs/2026-12-31-monitor-de-infra-design.md.
-- Quem mede é o Automations Cron (scripts/infra.mjs); quem grava e mostra é o Sistema.

create table if not exists public.platform_infra_rodadas (
  em       timestamptz primary key,
  -- O cron tem como mandar e-mail (a chave do Resend e o destinatário)?
  avisa    boolean not null,
  -- { "<serviço>": { "ok": true, "ms": 320, "erro": "respondeu 502" } }
  medidas  jsonb not null
);

create table if not exists public.platform_infra_quedas (
  id               uuid primary key default gen_random_uuid(),
  servico          text not null,
  desde            timestamptz not null,
  ate              timestamptz,
  erro             text,
  avisada_em       timestamptz,
  volta_avisada_em timestamptz
);
create unique index if not exists platform_infra_quedas_uma_aberta on public.platform_infra_quedas (servico) where ate is null;
create index if not exists platform_infra_quedas_desde on public.platform_infra_quedas (desde desc);

create table if not exists public.platform_infra_tarefas (
  job           text primary key,
  desde         timestamptz not null default now(),
  ultima_em     timestamptz,
  ok            boolean,
  ms            int,
  ultimo_ok_em  timestamptz
);

-- RLS ligada e ZERO políticas de acesso: só o servidor, pelo cliente de serviço.
do $$
declare t text;
begin
  foreach t in array array['platform_infra_rodadas', 'platform_infra_quedas', 'platform_infra_tarefas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('drop policy if exists suporte_sem_escrita_ins on public.%I', t);
    execute format('drop policy if exists suporte_sem_escrita_upd on public.%I', t);
    execute format('drop policy if exists suporte_sem_escrita_del on public.%I', t);
    execute format($p$create policy suporte_sem_escrita_ins on public.%I as restrictive for insert
      with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)$p$, t);
    execute format($p$create policy suporte_sem_escrita_upd on public.%I as restrictive for update
      using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
      with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)$p$, t);
    execute format($p$create policy suporte_sem_escrita_del on public.%I as restrictive for delete
      using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)$p$, t);
  end loop;
end $$;

-- Uma rodada, numa transação: fecha a queda de quem voltou, abre a de quem
-- falhou pela segunda vez seguida e devolve o que falta avisar.
create or replace function public.infra_registrar(p_medidas jsonb, p_avisa boolean)
returns table (id uuid, servico text, desde timestamptz, ate timestamptz, erro text, avisada_em timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_agora    timestamptz := clock_timestamp();
  v_ultima   timestamptz;
  v_anterior public.platform_infra_rodadas;
begin
  perform pg_advisory_xact_lock(hashtext('infra_registrar'));
  select max(r.em) into v_ultima from public.platform_infra_rodadas r;

  -- O período sem conferência nenhuma (o cron, o Sistema ou o banco parados).
  if v_ultima < v_agora - interval '15 minutes' then
    insert into public.platform_infra_quedas (servico, desde, ate, erro)
    values ('conferencia', v_ultima, v_agora, 'sem conferência');
  end if;

  update public.platform_infra_quedas q set ate = v_agora
    where q.ate is null and (p_medidas -> q.servico ->> 'ok')::boolean;
  -- O serviço que deixou de ser conferido não fica fora do ar para sempre, nem "volta".
  update public.platform_infra_quedas q set ate = v_agora, volta_avisada_em = v_agora
    where q.ate is null and not (p_medidas ? q.servico);

  -- A repetição de 30 segundos do script não conta como a segunda falha.
  select r.* into v_anterior from public.platform_infra_rodadas r
    where r.em between v_agora - interval '15 minutes' and v_agora - interval '2 minutes'
    order by r.em desc limit 1;
  insert into public.platform_infra_quedas (servico, desde, erro)
    select m.key, v_anterior.em, m.value ->> 'erro'
      from jsonb_each(p_medidas) m
      where not (m.value ->> 'ok')::boolean
        and (v_anterior.medidas -> m.key ->> 'ok')::boolean is false
  on conflict (servico) where ate is null do nothing;

  insert into public.platform_infra_rodadas (em, avisa, medidas) values (v_agora, p_avisa, p_medidas);
  delete from public.platform_infra_rodadas r where r.em < v_agora - interval '31 days';

  if not p_avisa then return; end if;
  return query
    select q.id, q.servico, q.desde, q.ate, q.erro, q.avisada_em
      from public.platform_infra_quedas q
      where (q.ate is null and q.avisada_em is null)
         or (q.ate > v_agora - interval '1 day' and q.volta_avisada_em is null)
      order by q.desde, q.id;
end $$;

-- As 24 horas em barras (hora 0 = a última) e o tempo no ar em 30 dias.
create or replace function public.infra_resumo(p_lento_ms int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with medidas as (
    select r.em, m.key as servico, (m.value ->> 'ok')::boolean as ok, (m.value ->> 'ms')::int as ms
      from public.platform_infra_rodadas r, jsonb_each(r.medidas) m
      where r.em > now() - interval '30 days'
  ), horas as (
    select servico, floor(extract(epoch from now() - em) / 3600)::int as hora,
           count(*) filter (where not ok) as falhas, count(*) filter (where ok and ms > p_lento_ms) as lentas
      from medidas where em > now() - interval '24 hours' and em <= now() group by 1, 2
  ), mes as (
    select servico, count(*) as total, count(*) filter (where not ok) as falhas from medidas group by 1
  )
  select jsonb_build_object(
    'horas', coalesce((select jsonb_agg(to_jsonb(h)) from horas h), '[]'::jsonb),
    'mes',   coalesce((select jsonb_agg(to_jsonb(m)) from mes m), '[]'::jsonb))
$$;

revoke execute on function public.infra_registrar(jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.infra_resumo(int) from public, anon, authenticated;
grant execute on function public.infra_registrar(jsonb, boolean) to service_role;
grant execute on function public.infra_resumo(int) to service_role;

notify pgrst, 'reload schema';
