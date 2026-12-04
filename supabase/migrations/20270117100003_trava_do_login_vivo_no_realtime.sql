-- A trava da `login_vivo` (revisão da 68ª; decisão do Claude, 03/12).
--
-- 20270117100001 pôs a política restritiva `login_vivo` em toda tabela da
-- publicação `supabase_realtime`, mas percorre a publicação só quando é
-- aplicada: a tabela que entrar no Realtime depois ficaria sem ela, e o token
-- do login apagado voltaria a ouvi-la até vencer.
--
-- A trava é como `e2e_leituras_pela_sessao` e `e2e_gravacoes_pela_sessao`: a
-- função lista as tabelas da publicação sem a restritiva de leitura
-- `login_vivo` (`to authenticated`), e o E2E exige a lista vazia
-- (`e2e/conta-exclusao-sessao-aberta.spec.ts`). Só o service_role a executa.

create or replace function public.e2e_realtime_sem_login_vivo()
returns table (tabela text)
language sql
stable
set search_path = ''
as $$
  select t.schemaname || '.' || t.tablename
    from pg_catalog.pg_publication_tables t
   where t.pubname = 'supabase_realtime'
     and not exists (
       select 1
         from pg_catalog.pg_policies p
        where p.schemaname = t.schemaname
          and p.tablename = t.tablename
          and p.policyname = 'login_vivo'
          and p.permissive = 'RESTRICTIVE'
          and p.cmd = 'SELECT'
          and p.roles = array['authenticated']::name[])
   order by 1
$$;

revoke execute on function public.e2e_realtime_sem_login_vivo() from public, anon, authenticated;
grant execute on function public.e2e_realtime_sem_login_vivo() to service_role;

notify pgrst, 'reload schema';
