-- O cadastro entra direto, e o e-mail se confirma ao assinar um plano (o
-- Heitor, 2026-12-23: "pode deixar entrar direto, e coloca o whatsapp no
-- cadastro, a gente pede para confirmar o email quando for assinar um plano").

-- 1. O limite de cadastros por endereço de internet (decisão do Claude): era o
--    limite de envio de e-mails que segurava um robô, e o cadastro não manda
--    mais e-mail. Dez por hora. Guarda o resumo do endereço, nunca ele, e
--    esquece em um dia. Fica em `private`: a sessão não lê nem grava.
create table if not exists private.cadastro_tentativas (
  origem text not null,
  em     timestamptz not null default now()
);
create index if not exists cadastro_tentativas_origem_em on private.cadastro_tentativas (origem, em);
revoke all on table private.cadastro_tentativas from public, anon, authenticated;

create or replace function public.cadastro_tentar(p_origem text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_recentes integer;
begin
  if coalesce(p_origem, '') = '' then return true; end if;
  perform pg_advisory_xact_lock(hashtext('cadastro:' || p_origem));
  delete from private.cadastro_tentativas where em < now() - interval '1 day';
  select count(*) into v_recentes from private.cadastro_tentativas t
   where t.origem = p_origem and t.em > now() - interval '1 hour';
  if v_recentes >= 10 then return false; end if;
  insert into private.cadastro_tentativas (origem) values (p_origem);
  return true;
end $$;
revoke execute on function public.cadastro_tentar(text) from public, anon, authenticated;
grant execute on function public.cadastro_tentar(text) to service_role;

-- 2. A aba "Em teste" do sistema: confirmado é quem abriu o link. O login do
--    cadastro nasce liberado no Auth, com a marca `email_a_confirmar`.
create or replace function public.plataforma_redes_em_teste()
returns table (
  id uuid, nome text, email text, telefone text,
  entrou_em timestamptz, fim_do_teste timestamptz,
  responsavel_nome text, responsavel_email text, responsavel_telefone text, email_confirmado boolean,
  ultimo_acesso timestamptz,
  unidades int, membros int, clientes int, agendamentos int,
  situacao text, ativa boolean, pagou_em timestamptz
)
language sql stable security definer set search_path = public
as $$
  select
    t.id, t.name, t.email, t.phone,
    t.created_at, t.trial_ends_at,
    resp.name, resp.email, resp.phone, coalesce(resp.confirmado, false),
    acesso.ultimo,
    (select count(*) from public.branches b where b.tenant_id = t.id and b.is_active)::int,
    (select count(*) from public.users u where u.tenant_id = t.id and u.is_active)::int,
    (select count(*) from public.clients c where c.tenant_id = t.id and c.is_active)::int,
    (select count(*) from public.appointments a
       join public.branches b on b.id = a.branch_id
      where b.tenant_id = t.id)::int,
    t.plan_status, t.is_active,
    (select min(i.pago_em) from public.subscription_invoices i
      where i.tenant_id = t.id and not i.removida
        and i.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'))
  from public.tenants t
  left join lateral (
    select u.name, coalesce(u.email, au.email) as email, u.phone,
           (au.email_confirmed_at is not null and coalesce(au.raw_app_meta_data ->> 'email_a_confirmar', '') <> 'true') as confirmado
      from public.users u
      join public.tenant_roles r on r.id = u.role_id and r.key = 'NETWORK_ADMIN' and r.is_system
      left join auth.users au on au.id::text = u.auth_id
     where u.tenant_id = t.id
     order by u.created_at, u.id
     limit 1
  ) resp on true
  left join lateral (
    select max(x.em) as ultimo from (
      select greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) as em
        from public.users u
        join auth.sessions s on s.user_id::text = u.auth_id
       where u.tenant_id = t.id
         and not exists (select 1 from public.support_sessions ss where ss.auth_session_id = s.id)
      union all
      select au.last_sign_in_at
        from public.users u
        join auth.users au on au.id::text = u.auth_id
       where u.tenant_id = t.id
         and au.last_sign_in_at is not null
         and not exists (
           select 1 from public.support_sessions ss
            where ss.target_auth_id = au.id
              and au.last_sign_in_at between ss.started_at - interval '1 minute'
                                         and coalesce(ss.ended_at, ss.expires_at))
    ) x
  ) acesso on true
  where (t.plan_status = 'trial' and t.is_active)
     or t.trial_ends_at >= now() - interval '30 days'
  order by t.created_at desc, t.id
$$;

revoke execute on function public.plataforma_redes_em_teste() from public, anon, authenticated;
grant execute on function public.plataforma_redes_em_teste() to service_role;

notify pgrst, 'reload schema';
