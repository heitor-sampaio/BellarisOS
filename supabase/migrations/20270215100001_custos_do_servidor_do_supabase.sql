-- O custo do Supabase calculado (o Heitor, 26/12/2026: "quero leitura
-- automatica", e "pode fazer" ao cálculo). A API de cobrança do Supabase
-- existe na documentação e responde "This endpoint is not available yet":
-- enquanto isso, o Sistema calcula pelo tamanho do servidor, que o próprio
-- banco diz pelo limite de conexões. Uma linha por dia, anotada quando o
-- serviço Custos Cron entrega a leitura da Railway.
create table if not exists public.platform_custos_servidor (
  dia       date primary key,
  conexoes  integer not null check (conexoes > 0),
  lido_em   timestamptz not null default now()
);

alter table public.platform_custos_servidor enable row level security;
revoke all on table public.platform_custos_servidor from anon, authenticated;
drop policy if exists suporte_sem_escrita_ins on public.platform_custos_servidor;
drop policy if exists suporte_sem_escrita_upd on public.platform_custos_servidor;
drop policy if exists suporte_sem_escrita_del on public.platform_custos_servidor;
create policy suporte_sem_escrita_ins on public.platform_custos_servidor as restrictive for insert
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_upd on public.platform_custos_servidor as restrictive for update
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_del on public.platform_custos_servidor as restrictive for delete
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);

-- O dia é o de UTC, como o ciclo de cobrança do Supabase.
create or replace function public.custos_anotar_servidor()
returns void language sql volatile set search_path = '' as $$
  insert into public.platform_custos_servidor (dia, conexoes, lido_em)
  values ((now() at time zone 'utc')::date, current_setting('max_connections')::integer, now())
  on conflict (dia) do update set conexoes = excluded.conexoes, lido_em = excluded.lido_em
$$;
revoke execute on function public.custos_anotar_servidor() from public, anon, authenticated;
grant execute on function public.custos_anotar_servidor() to service_role;

comment on table public.platform_custos_servidor is
  'O tamanho do servidor do Supabase em cada dia, pelo limite de conexões do banco: a base do custo calculado na aba Custos.';

notify pgrst, 'reload schema';
