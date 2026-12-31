-- A página "Em teste" abre mais rápido (o Heitor, 31/12/2026: "pode acelerar a
-- consulta"). `au.id::text = u.auth_id` compara como texto e não usa o índice:
-- a consulta varria `auth.users` e `auth.sessions` inteiras uma vez por rede.
-- Convertendo o lado de `public.users`, cada login sai pelo índice (na produção,
-- 1.553 ms para 181 ms). O `case` guarda um `auth_id` que não seja uuid, que
-- continua não casando com login nenhum. O que as funções devolvem não muda.

create or replace function public.plataforma_redes_em_teste()
returns table (
  id uuid, nome text, email text, telefone text,
  entrou_em timestamptz, fim_do_teste timestamptz,
  responsavel_nome text, responsavel_email text, responsavel_telefone text, email_confirmado boolean,
  ultimo_acesso timestamptz,
  unidades int, membros int, clientes int, agendamentos int,
  situacao text, ativa boolean, pagou_em timestamptz,
  rede_em timestamptz, unidade_em timestamptz, cliente_em timestamptz, agendamento_em timestamptz,
  pelo_sistema boolean, origem jsonb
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
        and i.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')),
    -- Os dados da rede: a primeira gravação de quem é da rede, na auditoria.
    (select min(x.criado_em) from public.auditoria x
      where x.tenant_id = t.id and x.tabela = 'tenants' and x.operacao = 'editou' and x.ator_tipo = 'membro'
        and x.colunas && array['name', 'document', 'phone', 'website']),
    (select min(b.created_at) from public.branches b where b.tenant_id = t.id),
    (select min(c.created_at) from public.clients c where c.tenant_id = t.id),
    (select min(a.created_at) from public.appointments a
       join public.branches b on b.id = a.branch_id
      where b.tenant_id = t.id),
    exists (select 1 from public.platform_audit_log l where l.tenant_id = t.id and l.kind = 'rede.criada'),
    (select v.origem from private.cadastro_visitas v where v.tenant_id = t.id)
  from public.tenants t
  left join lateral (
    select u.name, coalesce(u.email, au.email) as email, u.phone,
           (au.email_confirmed_at is not null and coalesce(au.raw_app_meta_data ->> 'email_a_confirmar', '') <> 'true') as confirmado
      from public.users u
      join public.tenant_roles r on r.id = u.role_id and r.key = 'NETWORK_ADMIN' and r.is_system
      left join auth.users au
        on au.id = case when u.auth_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then u.auth_id::uuid end
     where u.tenant_id = t.id
     order by u.created_at, u.id
     limit 1
  ) resp on true
  left join lateral (
    select max(x.em) as ultimo from (
      select greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) as em
        from public.users u
        join auth.sessions s
          on s.user_id = case when u.auth_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then u.auth_id::uuid end
       where u.tenant_id = t.id
         and not exists (select 1 from public.support_sessions ss where ss.auth_session_id = s.id)
      union all
      select au.last_sign_in_at
        from public.users u
        join auth.users au
        on au.id = case when u.auth_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then u.auth_id::uuid end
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

-- A do e-mail do teste (`emails_do_teste_resumo`, `emails_do_teste_fila`) tinha o mesmo.
create or replace function private.criador_da_rede(p_tenant uuid)
returns table (auth_id text, name text, email text, is_active boolean)
language sql stable security definer set search_path = ''
as $$
  select u.auth_id, u.name, coalesce(au.email, u.email), u.is_active
    from public.users u
    join public.tenant_roles r on r.id = u.role_id and r.key = 'NETWORK_ADMIN' and r.is_system
    left join auth.users au
      on au.id = case when u.auth_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then u.auth_id::uuid end
   where u.tenant_id = p_tenant
   order by u.created_at, u.id
   limit 1
$$;
revoke execute on function private.criador_da_rede(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
