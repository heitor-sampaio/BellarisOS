-- A saúde e o gasto do WhatsApp oficial (o Heitor, 28/12/2026; desenho em
-- docs/superpowers/specs/2026-12-28-saude-do-whatsapp-design.md).

-- ─── 1. A última leitura de cada número oficial ─────────────────────────────
create table if not exists public.whatsapp_saude (
  numero_id   uuid primary key references public.whatsapp_numbers(id) on delete cascade,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  situacao    text not null default 'nao_conferido' check (situacao in ('ok', 'atencao', 'parado', 'nao_conferido')),
  -- A última situação que as Admins souberam; número novo nasce "normal".
  avisada     text not null default 'ok' check (avisada in ('ok', 'atencao', 'parado')),
  motivos     jsonb not null default '[]'::jsonb,
  leitura     jsonb,
  -- A última leitura em que a Meta respondeu tudo, e a última vez que se tentou.
  lida_em     timestamptz,
  tentada_em  timestamptz,
  -- O último "Conferir agora": um por minuto.
  pedida_em   timestamptz,
  desde       timestamptz not null default now()
);
create index if not exists whatsapp_saude_da_rede on public.whatsapp_saude (tenant_id);

-- ─── 2. O limite mensal de aviso do gasto, um por rede ──────────────────────
create table if not exists public.whatsapp_gasto_limites (
  tenant_id       uuid primary key references public.tenants(id) on delete cascade,
  limite_centavos bigint not null check (limite_centavos > 0),
  -- O mês e a faixa já avisados.
  mes             date,
  faixa           smallint not null default 0 check (faixa in (0, 80, 100)),
  atualizado_em   timestamptz not null default now()
);

-- ─── 3. A campanha que a pessoa mandou continuar ────────────────────────────
alter table public.campanha_rodadas add column if not exists continuada_em timestamptz;

-- RLS ligada e ZERO políticas (a sessão não lê nem grava; o servidor lê depois
-- da trava), mais as restritivas do suporte (20261008000010).
do $$
declare t text;
begin
  foreach t in array array['whatsapp_saude', 'whatsapp_gasto_limites'] loop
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

-- ─── 4. Gravar a leitura ────────────────────────────────────────────────────
-- Devolve a situação a AVISAR, ou nulo. A linha é travada: de duas leituras
-- juntas, só a que trocou a situação recebe o aviso. A que começou antes da
-- última gravada não grava.
create or replace function public.whatsapp_saude_gravar(
  p_numero uuid, p_inicio timestamptz, p_situacao text, p_motivos jsonb, p_leitura jsonb, p_lida boolean
) returns text
language plpgsql set search_path = public, pg_temp as $$
declare
  v_linha  public.whatsapp_saude%rowtype;
  v_avisar text;
begin
  insert into public.whatsapp_saude (numero_id, tenant_id)
    select n.id, n.tenant_id from public.whatsapp_numbers n where n.id = p_numero
    on conflict (numero_id) do nothing;
  select * into v_linha from public.whatsapp_saude s where s.numero_id = p_numero for update;
  if not found or v_linha.tentada_em > p_inicio then return null; end if;

  if p_situacao <> 'nao_conferido' and p_situacao <> v_linha.avisada then v_avisar := p_situacao; end if;
  update public.whatsapp_saude s set
    situacao   = p_situacao,
    avisada    = coalesce(v_avisar, s.avisada),
    motivos    = p_motivos,
    leitura    = p_leitura,
    tentada_em = p_inicio,
    lida_em    = case when p_lida then p_inicio else s.lida_em end,
    desde      = case when s.situacao = p_situacao then s.desde else p_inicio end
  where s.numero_id = p_numero;
  return v_avisar;
end $$;
revoke execute on function public.whatsapp_saude_gravar(uuid, timestamptz, text, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.whatsapp_saude_gravar(uuid, timestamptz, text, jsonb, jsonb, boolean) to service_role;

comment on table public.whatsapp_saude is 'A última leitura da Meta de cada número oficial: se envia, a qualidade e a forma de pagamento.';
comment on table public.whatsapp_gasto_limites is 'O limite mensal de aviso do gasto com o WhatsApp oficial, um por rede. Só avisa, nunca bloqueia envio.';

notify pgrst, 'reload schema';
