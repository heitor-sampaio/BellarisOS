-- A sequência de e-mails do teste grátis (o Heitor, 27/12/2026: "uma sequencia
-- de emails para ser enviada, um por dia, para quem tiver no periodo de teste").
-- Desenho: docs/superpowers/specs/2026-12-27-emails-do-teste-design.md.

-- 1. O que cada rede recebeu. A linha se grava ANTES de enviar: é a reserva.
create table if not exists public.platform_emails_do_teste (
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  numero        smallint not null check (numero between 1 and 7),
  situacao      text not null default 'enviando' check (situacao in ('enviando', 'enviado', 'falhou', 'recusado')),
  tentativas    smallint not null default 1,
  reservado_em  timestamptz not null default now(),
  enviado_em    timestamptz,
  erro          text,
  primary key (tenant_id, numero)
);
create index if not exists platform_emails_do_teste_dia on public.platform_emails_do_teste (reservado_em);

-- 2. Quem não quer mais receber. É da pessoa (o login), não da rede.
create table if not exists public.platform_emails_saidas (
  auth_id text primary key,
  em      timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['platform_emails_do_teste', 'platform_emails_saidas'] loop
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

-- 3. Quem recebe: a rede em teste, ligada, com o teste correndo, nascida no
--    cadastro do site; e nela só quem criou a conta (o primeiro membro no cargo
--    de sistema Admin da rede), ativo e que não saiu da lista.
create or replace function private.criador_da_rede(p_tenant uuid)
returns table (auth_id text, name text, email text, is_active boolean)
language sql stable security definer set search_path = ''
as $$
  select u.auth_id, u.name, coalesce(au.email, u.email), u.is_active
    from public.users u
    join public.tenant_roles r on r.id = u.role_id and r.key = 'NETWORK_ADMIN' and r.is_system
    left join auth.users au on au.id::text = u.auth_id
   where u.tenant_id = p_tenant
   order by u.created_at, u.id
   limit 1
$$;
revoke execute on function private.criador_da_rede(uuid) from public, anon, authenticated;

create or replace function public.emails_do_teste_fila()
returns table (
  tenant_id uuid, auth_id text, nome text, email text,
  entrou_em timestamptz, fim_do_teste timestamptz, tem_unidade boolean,
  ultimo_numero int, ultimo_enviado_em timestamptz,
  pendente int, pendente_situacao text, tentativas int
)
language sql stable security definer set search_path = ''
as $$
  select t.id, resp.auth_id, resp.name, resp.email,
         t.created_at, t.trial_ends_at,
         exists (select 1 from public.branches b where b.tenant_id = t.id and b.is_active),
         coalesce(foi.numero, 0)::int, foi.enviado_em,
         falta.numero::int, falta.situacao, coalesce(falta.tentativas, 0)::int
    from public.tenants t
    join lateral private.criador_da_rede(t.id) resp on resp.is_active and resp.email is not null and resp.auth_id is not null
    left join lateral (
      select e.numero, e.enviado_em from public.platform_emails_do_teste e
       where e.tenant_id = t.id and e.situacao = 'enviado' order by e.numero desc limit 1
    ) foi on true
    left join lateral (
      select e.numero, e.situacao, e.tentativas from public.platform_emails_do_teste e
       where e.tenant_id = t.id and e.situacao <> 'enviado' order by e.numero desc limit 1
    ) falta on true
   where t.plan_status = 'trial' and t.is_active and t.trial_ends_at > now()
     and not exists (select 1 from public.platform_audit_log l where l.tenant_id = t.id and l.kind = 'rede.criada')
     and not exists (select 1 from public.platform_emails_saidas s where s.auth_id = resp.auth_id)
     -- Quem assina durante o teste segue em 'trial' até a primeira fatura.
     and not exists (select 1 from public.tenant_subscriptions a where a.tenant_id = t.id and a.cobranca in ('ativa', 'cortesia'))
   order by t.created_at, t.id
$$;

-- 4. A reserva: confere tudo de novo na hora (a rede pode ter assinado entre a
--    leitura e o envio) e respeita o teto do dia de Brasília, um por vez.
create or replace function public.emails_do_teste_reservar(p_tenant uuid, p_numero int, p_teto int)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_dia timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_reservou boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('emails_do_teste'));
  if not exists (select 1 from public.emails_do_teste_fila() f where f.tenant_id = p_tenant) then return false; end if;
  if (select count(*) from public.platform_emails_do_teste e where e.reservado_em >= v_dia) >= p_teto then return false; end if;
  insert into public.platform_emails_do_teste as e (tenant_id, numero) values (p_tenant, p_numero)
  on conflict (tenant_id, numero) do update
     set situacao = 'enviando', reservado_em = now(), tentativas = e.tentativas + 1, erro = null
   where e.situacao = 'falhou'
      or (e.situacao = 'enviando' and e.reservado_em < now() - interval '15 minutes')
  returning true into v_reservou;
  return coalesce(v_reservou, false);
end $$;

-- 5. O que o Sistema mostra na janela da rede em teste.
create or replace function public.emails_do_teste_resumo()
returns table (tenant_id uuid, enviados int, ultimo_em timestamptz, falhou boolean, saiu boolean)
language sql stable security definer set search_path = ''
as $$
  select t.id,
         count(e.numero) filter (where e.situacao = 'enviado')::int,
         max(e.enviado_em),
         coalesce(bool_or(e.situacao in ('falhou', 'recusado')), false),
         exists (select 1 from private.criador_da_rede(t.id) c join public.platform_emails_saidas s on s.auth_id = c.auth_id)
    from public.tenants t
    left join public.platform_emails_do_teste e on e.tenant_id = t.id
   where (t.plan_status = 'trial' or e.tenant_id is not null)
     and not exists (select 1 from public.platform_audit_log l where l.tenant_id = t.id and l.kind = 'rede.criada')
   group by t.id
$$;

revoke execute on function public.emails_do_teste_resumo() from public, anon, authenticated;
grant execute on function public.emails_do_teste_resumo() to service_role;
revoke execute on function public.emails_do_teste_fila() from public, anon, authenticated;
revoke execute on function public.emails_do_teste_reservar(uuid, int, int) from public, anon, authenticated;
grant execute on function public.emails_do_teste_fila() to service_role;
grant execute on function public.emails_do_teste_reservar(uuid, int, int) to service_role;

comment on table public.platform_emails_do_teste is
  'Os e-mails da sequência do teste grátis que cada rede recebeu; a linha nasce antes do envio, como reserva.';
comment on table public.platform_emails_saidas is
  'Quem pediu para não receber mais os e-mails do teste grátis.';

notify pgrst, 'reload schema';
