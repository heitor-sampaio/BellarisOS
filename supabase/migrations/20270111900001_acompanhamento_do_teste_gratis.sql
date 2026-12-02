-- O acompanhamento das redes em teste grátis, no sistema (admin.bellarisos.com).
--
-- O Heitor, 02/12/2026: "uma espécie de CRM pra saber exatamente quem entrou
-- em periodo de testes, quanto tempo está no periodo de testes, quando foi o
-- ultimo login, se criou uma unidade, em fim, dados para que eu possa
-- acompanhar esse periodo de testes e fazer um followup nesse cliente se
-- necessário".
--
-- 1. `plataforma_redes_em_teste()`: os fatos de cada rede em teste e de cada
--    uma que SAIU do teste nos últimos 30 dias (o Heitor, 02/12: "sim" a
--    acompanhar quem acabou de sair), agregados no banco (sem o teto de 1000
--    linhas do PostgREST). Os números e os textos da tela saem de
--    `apps/sistema/lib/redes/em-teste.ts`.
-- 2. `platform_trial_notes`: as anotações do follow-up (a nota e a data do
--    próximo contato), uma linha por contato; editáveis e apagáveis (o Heitor,
--    02/12: "Anotações devem poder ser editadas e apagadas"). Só o servidor lê
--    e grava.

-- ─── 1. As anotações ─────────────────────────────────────────────────────────
create table if not exists public.platform_trial_notes (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  staff_id         uuid references public.platform_staff(id) on delete set null,
  nota             text not null check (length(btrim(nota)) between 1 and 2000),
  proximo_contato  date,
  created_at       timestamptz not null default now(),
  -- A última edição (nula enquanto não foi editada). A ordem e o "próximo
  -- contato" da rede seguem o created_at.
  updated_at       timestamptz
);
create index if not exists platform_trial_notes_tenant on public.platform_trial_notes (tenant_id, created_at desc);

-- Tabela da plataforma: RLS ligada e ZERO políticas (docs/regras/plataforma.md).
-- A sessão não lê nem grava; o servidor, pelo cliente de serviço, depois de
-- `getPlatformContext`. As restritivas do suporte valem para toda tabela nova
-- (20261008000010).
alter table public.platform_trial_notes enable row level security;
revoke all on table public.platform_trial_notes from anon, authenticated;
drop policy if exists suporte_sem_escrita_ins on public.platform_trial_notes;
drop policy if exists suporte_sem_escrita_upd on public.platform_trial_notes;
drop policy if exists suporte_sem_escrita_del on public.platform_trial_notes;
create policy suporte_sem_escrita_ins on public.platform_trial_notes as restrictive for insert
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_upd on public.platform_trial_notes as restrictive for update
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_del on public.platform_trial_notes as restrictive for delete
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);

comment on table public.platform_trial_notes is
  'O follow-up de uma rede em teste grátis: a nota e a data do próximo contato, uma linha por contato. '
  'Gravam, editam e apagam as actions de apps/sistema/actions/em-teste.ts (só ADMIN); lê o sistema (ADMIN e GERENTE).';

-- ─── 2. As redes em teste e as que saíram ────────────────────────────────────
-- Em teste = `plan_status = 'trial'` e a rede ligada. Saiu do teste = o resto
-- (assinou, atraso, suspensa, cancelada, desligada à mão) com o fim do teste
-- há no máximo 30 dias (ou ainda por vir: quem assinou ou foi desligada antes
-- do fim); a rede que nunca teve teste (`trial_ends_at` nulo) não entra.
-- - entrou_em: quando a rede nasceu (o cadastro do site e o "Nova rede" a
--   criam já no teste);
-- - o responsável: o primeiro membro com o cargo de SISTEMA Admin da rede
--   (quem criou a rede), com o e-mail confirmado ou não — o cadastro do site
--   cria a rede antes da confirmação;
-- - o último acesso de qualquer membro: a atividade das sessões do Auth e o
--   último login, SEM o que o suporte fez — a entrada do "entrar como" é uma
--   sessão real do membro (`support_sessions.auth_session_id`) e mexe no
--   `last_sign_in_at` dele (o login dentro da janela da sessão de suporte não
--   conta). A sessão some no "Sair", e o último login fica;
-- - os sinais de uso: unidades ativas, membros ativos, clientes ativos e
--   agendamentos (todos, de qualquer situação);
-- - a situação (`plan_status`, `is_active`) e o primeiro pagamento confirmado
--   da assinatura.
drop function if exists public.plataforma_redes_em_teste();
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
    resp.name, resp.email, resp.phone, coalesce(resp.email_confirmed_at is not null, false),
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
    select u.name, coalesce(u.email, au.email) as email, u.phone, au.email_confirmed_at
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
