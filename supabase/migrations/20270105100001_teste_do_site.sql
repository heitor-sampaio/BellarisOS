-- O prazo do teste grátis no site é o do SISTEMA (o Heitor, 01/12: "não só o
-- preço, mas o tempo de periodo de teste também"). A administração grava
-- `platform_settings.dias_de_teste` (Configurações do sistema), e a rede nova
-- nasce por ele (`fimDoTesteParaHoje`); o site escrevia o prazo no código e
-- ficou dizendo um número enquanto a produção dava outro (princípio 3).
--
-- `platform_settings` segue sem política nenhuma (só o servidor lê). O site,
-- que só tem a chave pública (docs/regras/site.md), lê por esta função, que
-- devolve só o número de dias, como `planos_do_site` devolve só a vitrine.
-- Sem parâmetro: não há rede envolvida.

create or replace function public.teste_do_site()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select s.dias_de_teste
    from public.platform_settings s
   where s.id = 1
$$;

revoke execute on function public.teste_do_site() from public;
grant execute on function public.teste_do_site() to anon, authenticated, service_role;

-- A trava das leituras da sessão (20261128200001) passa a contar esta entre as
-- públicas de propósito, ao lado de `planos_do_site`. O resto dela não muda.

create or replace function public.e2e_leituras_pela_sessao()
returns table (tipo text, objeto text, detalhe text)
language sql
stable
set search_path = ''
as $$
  -- Política PERMISSIVA de leitura para quem fala pela chave pública, fora
  -- das tabelas de sinal (as RESTRICTIVE só tiram).
  select 'politica', p.schemaname || '.' || p.tablename, p.policyname || ' (' || p.cmd || ')'
    from pg_catalog.pg_policies p
   where p.schemaname in ('public', 'storage', 'realtime')
     and p.permissive = 'PERMISSIVE'
     and p.cmd in ('SELECT', 'ALL')
     and p.roles && array['public', 'anon', 'authenticated']::name[]
     and not (p.schemaname = 'public' and (p.tablename = 'sinais' or p.tablename like '%\_sinais' or p.tablename = 'support_signals'))
  union all
  -- Tabela sem RLS em que a sessão tem permissão de leitura: lê tudo.
  select 'tabela_sem_rls', n.nspname || '.' || c.relname, null
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
     and (   pg_catalog.has_table_privilege('authenticated', c.oid, 'SELECT')
          or pg_catalog.has_table_privilege('anon', c.oid, 'SELECT'))
  union all
  -- View que a sessão lê (a view lê como o dono, sem a RLS de quem consulta).
  select 'view', n.nspname || '.' || c.relname, null
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm')
     and (   pg_catalog.has_table_privilege('authenticated', c.oid, 'SELECT')
          or pg_catalog.has_table_privilege('anon', c.oid, 'SELECT'))
  union all
  -- Função que a sessão executa pelo /rpc. Ficam três, de propósito:
  -- `jwt_claim` (as políticas dos sinais a chamam como quem consulta),
  -- `planos_do_site` (a tabela de preços pública do site, lida com a chave
  -- pública por quem ainda não tem conta — 20261017000001) e `teste_do_site`
  -- (o prazo do teste grátis, pelo mesmo caminho — 20270105100001).
  select 'funcao', p.proname::text, pg_catalog.pg_get_function_identity_arguments(p.oid)
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and p.prorettype <> 'trigger'::regtype
     and p.proname not in ('jwt_claim', 'planos_do_site', 'teste_do_site')
     and (   pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
          or pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'))
     and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all
  -- Tabela do Realtime que não é sinal: o navegador só assina sinais.
  select 'realtime', t.schemaname || '.' || t.tablename, null
    from pg_catalog.pg_publication_tables t
   where t.pubname = 'supabase_realtime'
     and not (t.schemaname = 'public' and (t.tablename = 'sinais' or t.tablename like '%\_sinais' or t.tablename = 'support_signals'))
  order by 1, 2, 3
$$;

revoke execute on function public.e2e_leituras_pela_sessao() from public, anon, authenticated;
grant execute on function public.e2e_leituras_pela_sessao() to service_role;

notify pgrst, 'reload schema';
