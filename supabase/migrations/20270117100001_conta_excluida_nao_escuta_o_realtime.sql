-- D1 da 68ª simulação: a conta excluída seguia ouvindo o Realtime.
--
-- `conta_excluir` (20270116500001) apaga o login em auth.users, e as sessões
-- dele vão junto. O access token que já estava no navegador, porém, é um JWT:
-- vale até vencer (até 1 h), e o Realtime e o PostgREST conferem só a
-- assinatura. A rota do token deixou de entregar um novo ao login apagado
-- (`rota-do-token.ts`); esta migration fecha o que o token velho ainda abre.
--
-- A sessão só lê sinais (as tabelas da publicação `supabase_realtime`, que
-- `e2e_leituras_pela_sessao` trava). Cada uma ganha uma política RESTRITIVA de
-- leitura: o login do token tem de existir. O Realtime aplica a RLS com as
-- claims do token, então o login apagado não recebe mais sinal nenhum.
--
-- `to authenticated` (F26): o inscrito anônimo não avalia a política, e ela
-- não o faz estourar o lote dos outros. A função é chamada como
-- `(select ...)`: uma vez por consulta, não por linha.

create or replace function private.login_existe()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where u.id = auth.uid())
$$;

revoke execute on function private.login_existe() from public, anon;
grant execute on function private.login_existe() to authenticated;

do $$
declare
  t record;
begin
  for t in
    select pt.schemaname, pt.tablename
      from pg_catalog.pg_publication_tables pt
     where pt.pubname = 'supabase_realtime'
  loop
    execute format('drop policy if exists login_vivo on %I.%I', t.schemaname, t.tablename);
    execute format(
      'create policy login_vivo on %I.%I as restrictive for select to authenticated using ((select private.login_existe()))',
      t.schemaname, t.tablename);
  end loop;
end
$$;

notify pgrst, 'reload schema';
