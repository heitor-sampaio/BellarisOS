-- A aba Custos do sistema (desenho de 2026-12-26,
-- docs/superpowers/specs/2026-12-26-custos-da-infra-design.md): o que o
-- BellarisOS gasta por mês com cada fornecedor.

-- ─── 1. O que o ADMIN digita ────────────────────────────────────────────────
-- Um valor por serviço e mês. Vale sobre o lido sozinho.
create table if not exists public.platform_custos (
  id          uuid primary key default gen_random_uuid(),
  mes         date not null check (extract(day from mes) = 1),
  servico     text not null check (length(trim(servico)) between 2 and 60),
  centavos    bigint not null check (centavos >= 0),
  moeda       text not null check (moeda in ('USD', 'BRL')),
  staff_id    uuid references public.platform_staff(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists platform_custos_um_por_mes on public.platform_custos (mes, lower(servico));
create index if not exists platform_custos_staff on public.platform_custos (staff_id);

-- ─── 2. O que o serviço Custos Cron lê da Railway ───────────────────────────
-- Uma linha por ciclo de cobrança; a leitura do dia atualiza a mesma linha.
create table if not exists public.platform_custos_railway (
  ciclo_inicio     timestamptz primary key,
  ciclo_fim        timestamptz not null check (ciclo_fim > ciclo_inicio),
  medidas          jsonb not null,
  medidas_da_conta jsonb not null,
  fatura_centavos  bigint check (fatura_centavos >= 0),
  usd              numeric(12, 4) not null check (usd >= 0),
  origem           text not null check (origem in ('fatura', 'calculado', 'ate-agora')),
  lido_em          timestamptz not null default now()
);

-- Tabelas da plataforma: RLS ligada e ZERO políticas (só o servidor, pelo
-- cliente de serviço), mais as restritivas do suporte (20261008000010).
do $$
declare t text;
begin
  foreach t in array array['platform_custos', 'platform_custos_railway'] loop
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

comment on table public.platform_custos is
  'Os custos digitados pelo ADMIN na aba Custos do sistema, por mês e serviço. Vale sobre o lido sozinho.';
comment on table public.platform_custos_railway is
  'O consumo de cada ciclo da Railway, entregue pelo serviço Custos Cron (scripts/custos-railway.mjs).';

notify pgrst, 'reload schema';
