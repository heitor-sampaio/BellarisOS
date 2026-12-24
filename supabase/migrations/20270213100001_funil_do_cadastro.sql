-- O funil do cadastro na aba "Em teste" do sistema (o Heitor, 2026-12-24: "faz
-- o funil na aba Em teste"; 23/12: "a maioria deles nao criou rede e eu nao
-- consigo saber onde estamos perdendo eles").

-- 1. Quem abriu o cadastro, e de qual anúncio veio. A linha não diz quem é a
--    pessoa: um número sorteado na aba, a hora e a campanha do link. Vira a
--    origem da rede quando o cadastro se conclui. Em `private`: a sessão não
--    lê nem grava.
create table if not exists private.cadastro_visitas (
  id        uuid primary key,
  em        timestamptz not null default now(),
  origem    jsonb not null default '{}'::jsonb,
  tenant_id uuid unique references public.tenants (id) on delete cascade
);
create index if not exists cadastro_visitas_em on private.cadastro_visitas (em) where tenant_id is null;
revoke all on table private.cadastro_visitas from public, anon, authenticated;

-- A abertura do cadastro. No máximo 30 por hora do mesmo endereço de internet
-- (guarda-se o resumo dele, como no cadastro); quem abriu e não se cadastrou
-- some em 90 dias.
create or replace function public.cadastro_visita(p_id uuid, p_ip text, p_origem jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_chave text := 'visita:' || coalesce(p_ip, '');
begin
  if coalesce(p_ip, '') <> '' then
    perform pg_advisory_xact_lock(hashtext(v_chave));
    if (select count(*) from private.cadastro_tentativas t
         where t.origem = v_chave and t.em > now() - interval '1 hour') >= 30 then
      return;
    end if;
    insert into private.cadastro_tentativas (origem) values (v_chave);
  end if;
  delete from private.cadastro_visitas where tenant_id is null and em < now() - interval '90 days';
  insert into private.cadastro_visitas (id, origem) values (p_id, coalesce(p_origem, '{}'::jsonb))
  on conflict (id) do nothing;
end $$;
revoke execute on function public.cadastro_visita(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cadastro_visita(uuid, text, jsonb) to service_role;

-- O cadastro concluído: a visita passa a ser da rede que nasceu.
create or replace function public.cadastro_visita_concluida(p_id uuid, p_tenant uuid)
returns void
language sql security definer set search_path = ''
as $$
  update private.cadastro_visitas set tenant_id = p_tenant where id = p_id and tenant_id is null
$$;
revoke execute on function public.cadastro_visita_concluida(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cadastro_visita_concluida(uuid, uuid) to service_role;

-- Quantos abriram o cadastro desde o dia e não se cadastraram.
create or replace function public.plataforma_cadastros_abandonados(p_desde timestamptz)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from private.cadastro_visitas where tenant_id is null and em >= p_desde
$$;
revoke execute on function public.plataforma_cadastros_abandonados(timestamptz) from public, anon, authenticated;
grant execute on function public.plataforma_cadastros_abandonados(timestamptz) to service_role;

-- 2. A aba "Em teste" ganha quando cada etapa aconteceu, se a rede nasceu pelo
--    "Nova rede" e a origem. Muda o que ela devolve: nasce de novo.
drop function if exists public.plataforma_redes_em_teste();
create function public.plataforma_redes_em_teste()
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
