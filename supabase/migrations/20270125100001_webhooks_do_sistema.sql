-- Os webhooks do sistema: avisar quem assinou (desenho de 2026-12-09,
-- docs/superpowers/specs/2026-12-09-webhooks-do-sistema-design.md).
--
-- A Escala SaaS cuida do marketing do BellarisOS e recebe, por POST, os dados
-- de cada rede que CONTRATOU. O evento "rede.assinou" nasce aqui, num gatilho
-- de `subscription_invoices`: é a primeira fatura paga da rede (uma vez, para
-- sempre). Quem grava a situação da fatura é só `assinatura_aplicar_cobranca`
-- (webhook do Asaas, reprocesso do cron, reconciliação): o gatilho vale para os
-- três, na mesma transação, e não há como pagar sem gerar o envio.
-- O envio em si (o POST e as novas tentativas) é do app `sistema`, que pega a
-- fila por `webhooks_reivindicar`.

-- ─── 1. Os webhooks ─────────────────────────────────────────────────────────
create table if not exists public.platform_webhooks (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (length(trim(nome)) between 2 and 60),
  evento      text not null default 'rede.assinou' check (evento in ('rede.assinou')),
  url         text not null,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ─── 2. A fila de envios ────────────────────────────────────────────────────
-- Apagar o webhook não apaga o histórico: webhook_id vira nulo e o nome fica
-- em `webhook_nome`.
create table if not exists public.platform_webhook_envios (
  id             uuid primary key default gen_random_uuid(),
  webhook_id     uuid references public.platform_webhooks(id) on delete set null,
  webhook_nome   text not null,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  evento         text not null,
  carga          jsonb not null,
  situacao       text not null default 'pendente' check (situacao in ('pendente', 'enviado', 'falhou')),
  tentativas     int not null default 0,
  proxima_em     timestamptz not null default now(),
  enviando_em    timestamptz,
  ultimo_status  int,
  ultimo_erro    text,
  enviado_em     timestamptz,
  created_at     timestamptz not null default now(),
  unique (webhook_id, tenant_id, evento)
);
create index if not exists platform_webhook_envios_fila on public.platform_webhook_envios (situacao, proxima_em);
create index if not exists platform_webhook_envios_tenant on public.platform_webhook_envios (tenant_id);

-- Tabelas da plataforma: RLS ligada e ZERO políticas (só o servidor, pelo
-- cliente de serviço), mais as restritivas do suporte (20261008000010).
do $$
declare t text;
begin
  foreach t in array array['platform_webhooks', 'platform_webhook_envios'] loop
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

comment on table public.platform_webhooks is
  'Os webhooks do sistema (apps/sistema, aba Webhooks): para onde avisar quando a rede assina. A URL fica como foi digitada.';
comment on table public.platform_webhook_envios is
  'A fila dos webhooks: uma linha por (webhook, rede, evento), com a carga montada no gatilho. O app sistema reivindica por webhooks_reivindicar.';

-- ─── 3. O gatilho: a primeira fatura paga da rede ───────────────────────────
-- A carga é montada aqui e guardada: o reenvio manda o mesmo que a primeira
-- tentativa, mesmo que a rede mude de plano ou de responsável depois.
create or replace function private.webhooks_rede_assinou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.removida or new.situacao not in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH') and not old.removida then
    return new;
  end if;
  if exists (
    select 1 from public.subscription_invoices o
     where o.tenant_id = new.tenant_id and o.id <> new.id and not o.removida
       and o.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')
  ) then
    return new;
  end if;

  insert into public.platform_webhook_envios (webhook_id, webhook_nome, tenant_id, evento, carga)
  select w.id, w.nome, t.id, 'rede.assinou',
         jsonb_build_object(
           'name', coalesce(nullif(resp.name, ''), t.name),
           'email', coalesce(resp.email, ''),
           'phone', case
                      when length(d.digitos) in (12, 13) and d.digitos like '55%' then substr(d.digitos, 3)
                      else d.digitos
                    end,
           'custom_fields', jsonb_build_object('Plano escolhido', coalesce(p.nome, ''))
         )
    from public.tenants t
    left join lateral (
      select u.name, coalesce(u.email, au.email) as email, u.phone
        from public.users u
        join public.tenant_roles r on r.id = u.role_id and r.key = 'NETWORK_ADMIN' and r.is_system
        left join auth.users au on au.id::text = u.auth_id
       where u.tenant_id = t.id
       order by u.created_at, u.id
       limit 1
    ) resp on true
    left join public.tenant_subscriptions s on s.tenant_id = t.id
    -- O plano do agendado só vale se for um uuid: um texto qualquer ali não
    -- pode derrubar o pagamento (o gatilho roda na mesma transação).
    left join public.platform_plans p
           on p.id = coalesce(
                case when (s.agendado ->> 'plan_id') ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
                     then (s.agendado ->> 'plan_id')::uuid end,
                s.plan_id)
    cross join lateral (
      select regexp_replace(coalesce(nullif(resp.phone, ''), t.phone, ''), '\D', '', 'g') as digitos
    ) d
    cross join public.platform_webhooks w
   where t.id = new.tenant_id
     and t.name not like '[sim]%'
     and w.ativo and w.evento = 'rede.assinou'
     -- Rede [e2e] não contratou: só o webhook [e2e] a recebe, e o webhook
     -- [e2e] só recebe rede [e2e] (o E2E roda no banco da produção).
     and (w.nome like '[e2e]%') = (t.name like '[e2e]%')
  on conflict do nothing;

  return new;
end $$;

revoke execute on function private.webhooks_rede_assinou() from public, anon, authenticated;

drop trigger if exists webhooks_rede_assinou on public.subscription_invoices;
create trigger webhooks_rede_assinou
  after insert or update of situacao on public.subscription_invoices
  for each row execute function private.webhooks_rede_assinou();

-- ─── 4. A reivindicação da fila ─────────────────────────────────────────────
-- Marca `enviando_em` e devolve; duas passagens ao mesmo tempo nunca pegam a
-- mesma linha (skip locked). Reivindicação com mais de 5 minutos vale como
-- abandonada. Só endereço https; o http (o receptor do E2E em 127.0.0.1) só
-- quando o build de teste pede (`p_http_local`, de WEBHOOKS_HTTP_LOCAL_TESTE).
drop function if exists public.webhooks_reivindicar(int);
create or replace function public.webhooks_reivindicar(p_limite int default 20, p_http_local boolean default false)
returns table (id uuid, url text, carga jsonb, tentativas int, enviando_em timestamptz)
language sql
volatile
security definer
set search_path = ''
as $$
  update public.platform_webhook_envios e
     set enviando_em = now()
    from public.platform_webhooks w
   where w.id = e.webhook_id
     and e.id in (
       select x.id
         from public.platform_webhook_envios x
         join public.platform_webhooks wx on wx.id = x.webhook_id and wx.ativo
        where x.situacao = 'pendente'
          and (p_http_local or wx.url like 'https://%')
          and x.proxima_em <= now()
          and (x.enviando_em is null or x.enviando_em < now() - interval '5 minutes')
        order by x.proxima_em
        limit p_limite
          for update of x skip locked
     )
  returning e.id, w.url, e.carga, e.tentativas, e.enviando_em
$$;

revoke execute on function public.webhooks_reivindicar(int, boolean) from public, anon, authenticated;
grant execute on function public.webhooks_reivindicar(int, boolean) to service_role;

notify pgrst, 'reload schema';
