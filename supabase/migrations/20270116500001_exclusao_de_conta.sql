-- A exclusão de conta pelo app (o Heitor, 2026-12-03: "precisamos adicionar a
-- exclusão de conta"; a Google Play exige que a conta se exclua de dentro do
-- app e por uma página pública).
--
-- R85, a cliente ("Apaga o login e avisa cada rede do pedido de eliminação (a
-- proposta)"): o login (e-mail e senha) some na hora. As fichas ficam com cada
-- rede, sem o login (`clients.auth_id` nulo): o prontuário (20 anos) e o
-- financeiro (5 anos) têm guarda obrigatória. Os aparelhos dela param de
-- receber avisos. Se a rede der o acesso de novo, nasce um login novo.
--
-- R86, a equipe ("Exclui pelo app, com essas travas (a proposta)"): o login
-- (o e-mail e a senha) some e a pessoa fica desativada na rede, com o nome no
-- que ela fez (agenda, atendimentos, comissões, Auditoria). O e-mail sai também
-- de `users` (vira um marcador), e a rede pode cadastrá-la de novo. A última Admin ativa da rede não
-- exclui: a rede ficaria sem ninguém com acesso total.
--
-- Nada clínico nem financeiro se apaga, nem por cascata. As chaves
-- estrangeiras para auth.users nas migrations são duas:
-- `notification_campaigns.created_by` (ON DELETE SET NULL) e
-- `procedure_price_history.changed_by` (20260620000003, sem ON DELETE: no banco
-- de produção a coluna é text NOT NULL, sem a chave, porque a tabela já
-- existia; num banco montado só pelas migrations, a chave existe e travaria a
-- exclusão). O passo 0 abaixo passa toda chave de `public` para auth.users a
-- ON DELETE SET NULL. A ficha e o membro também ficam (só mudam colunas).
--
-- Tudo numa função (`conta_excluir`), numa transação: o servidor confere a
-- senha e chama; a sessão não chama (só o service_role executa).

-- 0. Nenhuma chave estrangeira de `public` para auth.users estoura a exclusão
--    (nem apaga em cascata): a que não for SET NULL passa a ser, se a coluna
--    aceita nulo. A que não aceita fica, com um aviso na aplicação da
--    migration (a exclusão daquela conta falharia inteira, sem apagar nada).
do $$
declare
  r record;
  v_nula boolean;
begin
  for r in
    select c.conname, c.conrelid::regclass as tabela, c.confdeltype,
           (select array_agg(a.attname order by k.ord)
              from unnest(c.conkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as colunas
      from pg_constraint c
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
       and c.connamespace = 'public'::regnamespace and c.confdeltype <> 'n'
  loop
    select bool_and(not a.attnotnull) into v_nula
      from pg_attribute a where a.attrelid = r.tabela and a.attname = any(r.colunas);
    if v_nula then
      execute format('alter table %s drop constraint %I', r.tabela, r.conname);
      execute format('alter table %s add constraint %I foreign key (%s) references auth.users(id) on delete set null',
                     r.tabela, r.conname, array_to_string(array(select quote_ident(x) from unnest(r.colunas) x), ', '));
    else
      raise warning 'A chave % de % para auth.users não aceita nulo: excluir a conta de quem aparece nela vai falhar.', r.conname, r.tabela;
    end if;
  end loop;
end $$;

-- 1. A marca no membro: a pessoa excluiu a própria conta. A Equipe a usa para
--    oferecer o repasse no lugar do "Reativar" (o login não existe mais).
alter table public.users add column if not exists conta_excluida_em timestamptz;

comment on column public.users.conta_excluida_em is
  'Quando a pessoa excluiu a própria conta pelo app (R86, o Heitor, 2026-12-03). O login não existe mais: não se reativa; o que ficou com ela se repassa pela Equipe.';

-- 2. O limite de tentativas da senha (J-68: conferir a senha não vira oráculo
--    sem limite). Por conta, 5 em 15 minutos. Fica em `private`: o PostgREST
--    não expõe o esquema, e a sessão não lê nem grava.
create table if not exists private.exclusao_de_conta_tentativas (
  auth_id uuid not null,
  em      timestamptz not null default now()
);

create index if not exists exclusao_de_conta_tentativas_auth_em
  on private.exclusao_de_conta_tentativas (auth_id, em);

revoke all on table private.exclusao_de_conta_tentativas from public, anon, authenticated;

create or replace function public.conta_exclusao_tentar(p_auth_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recentes integer;
begin
  if p_auth_id is null then return false; end if;
  -- Uma conta por vez: duas abas não passam juntas do limite.
  perform pg_advisory_xact_lock(hashtext('conta_exclusao:' || p_auth_id::text));
  delete from private.exclusao_de_conta_tentativas where em < now() - interval '1 day';
  select count(*) into v_recentes
    from private.exclusao_de_conta_tentativas t
   where t.auth_id = p_auth_id and t.em > now() - interval '15 minutes';
  if v_recentes >= 5 then return false; end if;
  insert into private.exclusao_de_conta_tentativas (auth_id) values (p_auth_id);
  return true;
end $$;

revoke execute on function public.conta_exclusao_tentar(uuid) from public, anon, authenticated;
grant execute on function public.conta_exclusao_tentar(uuid) to service_role;

-- 3. A exclusão. Devolve o que o servidor precisa para os avisos:
--    { "membro": { id, tenant_id, nome } | null,
--      "fichas": [ { tenant_id, client_id, nome } ] }
--    Recusas (a mensagem é a chave; o servidor traduz):
--    - `suporte_ativo`: há sessão de suporte aberta na conta;
--    - `ultima_admin`: a pessoa é a última Admin ativa da rede;
--    - `sem_vinculo`: nem membro nem cliente (o app da rede não abre essa conta).
create or replace function public.conta_excluir(p_auth_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membro public.users%rowtype;
  v_eh_admin boolean := false;
  v_fichas jsonb := '[]'::jsonb;
  v_ids uuid[];
begin
  if p_auth_id is null then raise exception 'sem_vinculo'; end if;

  -- A sessão de suporte na conta não exclui (o servidor já recusa; esta é a
  -- segunda parede, e cobre a sessão aberta entre a conferência e aqui).
  if exists (select 1 from public.support_sessions s
              where s.target_auth_id = p_auth_id and s.status = 'ativa' and s.expires_at > now()) then
    raise exception 'suporte_ativo';
  end if;

  select * into v_membro from public.users u where u.auth_id = p_auth_id::text for update;

  if found then
    -- A última Admin: trava as Admins da rede para duas exclusões ao mesmo
    -- tempo não deixarem a rede sem nenhuma.
    perform pg_advisory_xact_lock(hashtext('admins_da_rede:' || v_membro.tenant_id::text));
    select exists (select 1 from public.tenant_roles r
                    where r.id = v_membro.role_id and r.tenant_id = v_membro.tenant_id
                      and r.key = 'NETWORK_ADMIN' and r.is_system)
      into v_eh_admin;
    if v_membro.is_active and v_eh_admin and not exists (
      select 1 from public.users o
       where o.tenant_id = v_membro.tenant_id and o.role_id = v_membro.role_id
         and o.is_active and o.id <> v_membro.id
    ) then
      raise exception 'ultima_admin';
    end if;

    -- O e-mail sai com o login (a R86: excluir "apaga o login (o e-mail e a
    -- senha)"). A coluna é NOT NULL: fica um marcador sem dado pessoal, único
    -- pelo id, o mesmo de `emailDeContaExcluida` (lib/conta/email-do-membro.ts).
    -- Libera `users_tenant_id_email_key`: a rede pode cadastrar a pessoa de novo.
    update public.users
       set is_active = false, conta_excluida_em = now(), updated_at = now(),
           email = 'conta-excluida-' || v_membro.id::text || '@excluida.invalid'
     where id = v_membro.id;

    -- A autorização de suporte que ela tinha dado cai junto (como no desativar).
    update public.support_grants
       set revoked_at = now(), revoked_by_user_id = v_membro.id,
           motivo_revogacao = 'conta excluída pela própria pessoa'
     where target_user_id = v_membro.id and tenant_id = v_membro.tenant_id and revoked_at is null;

    delete from public.push_tokens where user_id = v_membro.id;
  end if;

  -- As fichas do login, em cada rede: ficam, sem o login.
  select coalesce(jsonb_agg(jsonb_build_object('tenant_id', c.tenant_id, 'client_id', c.id, 'nome', c.name)), '[]'::jsonb),
         coalesce(array_agg(c.id), '{}')
    into v_fichas, v_ids
    from public.clients c
   where c.auth_id = p_auth_id::text;

  if v_membro.id is null and coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'sem_vinculo';
  end if;

  if coalesce(array_length(v_ids, 1), 0) > 0 then
    update public.clients set auth_id = null where id = any(v_ids);
    delete from public.push_tokens where client_id = any(v_ids);
    delete from public.web_push_subscriptions where client_id = any(v_ids);
  end if;

  -- O login. Leva as sessões, as identidades e os fatores (tabelas do Auth).
  delete from auth.users where id = p_auth_id;

  return jsonb_build_object(
    'membro', case when v_membro.id is null then null
                   else jsonb_build_object('id', v_membro.id, 'tenant_id', v_membro.tenant_id, 'nome', v_membro.name,
                                           'branch_id', v_membro.branch_id, 'outras_unidades', v_membro.outras_unidades) end,
    'fichas', v_fichas
  );
end $$;

revoke execute on function public.conta_excluir(uuid) from public, anon, authenticated;
grant execute on function public.conta_excluir(uuid) to service_role;

-- 4. A última Admin ativa da rede: UMA trava para os três caminhos (excluir
--    a conta, trocar o cargo na Equipe, desativar). Antes, rebaixar e
--    desativar conferiam só no app, sem trava: com duas Admins, uma excluía a
--    própria conta enquanto rebaixava a outra em outra aba, e a rede ficava
--    sem Admin. O gatilho roda na mesma transação da gravação, com o mesmo
--    advisory lock de `conta_excluir`; a conferência lê depois do lock (cada
--    comando do plpgsql tem o retrato novo), então a segunda gravação vê a
--    primeira já feita. O app continua conferindo antes, para a frase e a
--    pergunta do rebaixar; o banco é a parede.
create or replace function private.users_ultima_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not old.is_active then return new; end if;
  if new.is_active and new.role_id is not distinct from old.role_id and new.tenant_id is not distinct from old.tenant_id then return new; end if;
  if not exists (select 1 from public.tenant_roles r
                  where r.id = old.role_id and r.tenant_id = old.tenant_id
                    and r.key = 'NETWORK_ADMIN' and r.is_system) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('admins_da_rede:' || old.tenant_id::text));
  if not exists (select 1 from public.users o
                  where o.tenant_id = old.tenant_id and o.role_id = old.role_id
                    and o.is_active and o.id <> old.id) then
    raise exception 'ultima_admin: a rede ficaria sem nenhuma Admin ativa.';
  end if;
  return new;
end $$;

drop trigger if exists trg_users_ultima_admin on public.users;
create trigger trg_users_ultima_admin
  before update of is_active, role_id, tenant_id on public.users
  for each row execute function private.users_ultima_admin();

notify pgrst, 'reload schema';
