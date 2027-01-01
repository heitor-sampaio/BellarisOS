-- As Conversas do Sistema (o Heitor, 01/01/2027: "eu quero ter um chat whatsapp
-- web no admin do sistema também, vou conectar um numero só pra isso"). Desenho em
-- docs/superpowers/specs/2027-01-01-conversas-no-sistema-design.md.

-- O número: um só.
create table if not exists public.platform_chat_numero (
  id                 int primary key default 1 check (id = 1),
  conectado          boolean not null default false,
  telefone           text,
  nome               text,
  -- { token, instanceId, instanceName, baseUrl }, com o token cifrado.
  config             jsonb not null default '{}'::jsonb,
  historico_situacao text check (historico_situacao in ('trazendo', 'concluido', 'falhou')),
  historico_conversas int not null default 0,
  historico_sinal_em timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.platform_chat_conversas (
  id            uuid primary key default gen_random_uuid(),
  nome          text,
  telefone      text,
  -- Tudo que identifica o contato: o telefone com e sem o 9, o @lid.
  aliases       text[] not null default '{}',
  tenant_id     uuid references public.tenants (id) on delete set null,
  -- A ligação feita por uma pessoa nunca é trocada pelo sistema.
  ligada_a_mao  boolean not null default false,
  nao_lidas     int not null default 0,
  ultima_em     timestamptz,
  ultima_texto  text,
  ultima_tipo   text,
  ultima_saiu   boolean,
  -- As conversas que se uniram a esta: o endereço delas abre aqui.
  absorvidas    uuid[] not null default '{}',
  created_at    timestamptz not null default now()
);
create index if not exists platform_chat_conversas_aliases on public.platform_chat_conversas using gin (aliases);
create index if not exists platform_chat_conversas_ultima on public.platform_chat_conversas (ultima_em desc nulls last);
create index if not exists platform_chat_conversas_rede on public.platform_chat_conversas (tenant_id) where tenant_id is not null;

create table if not exists public.platform_chat_mensagens (
  id           uuid primary key default gen_random_uuid(),
  conversa_id  uuid not null references public.platform_chat_conversas (id) on delete cascade,
  saiu         boolean not null,
  texto        text not null default '',
  tipo         text not null default 'texto' check (tipo in ('texto', 'image', 'audio', 'video', 'document', 'figurinha')),
  midia_path   text,
  midia_nome   text,
  midia_mime   text,
  situacao     text not null check (situacao in ('recebida', 'enviando', 'enviada', 'entregue', 'lida', 'falhou')),
  erro         text,
  externo_id   text,
  responde_a   text,
  -- Quem respondeu daqui; nulo na que saiu pelo celular.
  staff_id     uuid references public.platform_staff (id) on delete set null,
  staff_nome   text,
  importada    boolean not null default false,
  em           timestamptz not null default now()
);
create unique index if not exists platform_chat_mensagens_externo on public.platform_chat_mensagens (externo_id) where externo_id is not null;
create index if not exists platform_chat_mensagens_conversa on public.platform_chat_mensagens (conversa_id, em desc, id);

-- O recibo que chegou antes de a mensagem dele ter o id gravado. Fica um dia.
create table if not exists public.platform_chat_recibos (
  externo_id text primary key,
  situacao   text not null check (situacao in ('enviada', 'entregue', 'lida', 'falhou')),
  em         timestamptz not null default now()
);

-- O sinal: uma linha sem dado. A plataforma a assina e recarrega pelo servidor.
create table if not exists public.platform_chat_sinais (
  id int primary key default 1 check (id = 1),
  updated_at timestamptz not null default now()
);
insert into public.platform_chat_sinais (id) values (1) on conflict (id) do nothing;

do $$
declare t text;
begin
  foreach t in array array['platform_chat_numero', 'platform_chat_conversas', 'platform_chat_mensagens', 'platform_chat_recibos', 'platform_chat_sinais'] loop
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
grant select on public.platform_chat_sinais to authenticated;
drop policy if exists platform_chat_sinais_le on public.platform_chat_sinais;
create policy platform_chat_sinais_le on public.platform_chat_sinais for select to authenticated
  using (public.jwt_claim('plataforma') in ('ADMIN', 'GERENTE'));
do $$ begin
  alter publication supabase_realtime add table public.platform_chat_sinais;
exception when duplicate_object then null; end $$;

create or replace function private.chat_sinalizar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.platform_chat_sinais set updated_at = clock_timestamp() where id = 1;
  return null;
end $$;
-- Toda escrita pega a mesma trava antes de tocar em qualquer linha. Sem ela,
-- a mensagem que chega (linha do sinal, depois a conversa) e o "marcar como
-- lida" (a conversa, depois o sinal) se travavam, e uma das duas se perdia.
create or replace function private.chat_travar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['platform_chat_numero', 'platform_chat_conversas', 'platform_chat_mensagens'] loop
    execute format('drop trigger if exists chat_travar on public.%I', t);
    execute format('create trigger chat_travar before insert or update or delete on public.%I for each statement execute function private.chat_travar()', t);
    execute format('drop trigger if exists chat_sinalizar on public.%I', t);
    execute format('create trigger chat_sinalizar after insert or update or delete on public.%I for each statement execute function private.chat_sinalizar()', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public) values ('platform-chat', 'platform-chat', false) on conflict (id) do nothing;

-- O telefone brasileiro com o 55, com e sem o nono dígito (o WhatsApp entrega
-- muitos sem ele, e o cadastro tem). O de outro país, só ele. O 55 só se põe no
-- telefone de cadastro: o do WhatsApp já vem com o código do país, e o 51 9… do
-- Peru viraria um número de Porto Alegre.
create or replace function private.chat_formas(p_telefone text, p_cadastro boolean) returns text[]
language sql immutable set search_path = '' as $$
  with d as (select regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g') as n, coalesce(p_telefone, '') like '+%' as de_fora),
       w as (select case when p_cadastro and length(n) in (10, 11) and not de_fora then '55' || n else n end as n from d)
  select case
    when length(n) < 8 then '{}'::text[]
    when n like '55%' and length(n) = 13 and substr(n, 5, 1) = '9' then array[n, substr(n, 1, 4) || substr(n, 6)]
    when n like '55%' and length(n) = 12 and substr(n, 5, 1) between '6' and '9' then array[n, substr(n, 1, 4) || '9' || substr(n, 5)]
    else array[n] end
  from w
$$;

-- A rede do telefone: o da rede ou o de alguém ativo da equipe. Só quando é uma.
create or replace function private.chat_rede_do_telefone(p_telefone text) returns uuid
language sql stable security definer set search_path = '' as $$
  with redes as (
    select t.id from public.tenants t where private.chat_formas(t.phone, true) && private.chat_formas(p_telefone, false)
      and t.name not like '[sim]%' and t.name not like '[e2e]%'
    union
    select t.id from public.users u join public.tenants t on t.id = u.tenant_id
      where u.is_active and private.chat_formas(u.phone, true) && private.chat_formas(p_telefone, false)
        and t.name not like '[sim]%' and t.name not like '[e2e]%'
  )
  select case when count(*) = 1 then (array_agg(id))[1] end from redes
$$;

-- A conversa do contato, criada se preciso. O mesmo contato que apareceu como
-- @lid e como telefone vira uma só. Quem chama segura a trava.
create or replace function private.chat_conversa(p_contato jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_telefone text := nullif(p_contato ->> 'telefone', '');
  v_nome     text := nullif(btrim(p_contato ->> 'nome'), '');
  v_aliases  text[];
  v_achadas  uuid[];
  v_id       uuid;
begin
  select array_agg(distinct a) into v_aliases from (
    select jsonb_array_elements_text(coalesce(p_contato -> 'aliases', '[]'::jsonb)) as a
    union select unnest(private.chat_formas(v_telefone, false))
  ) x where a <> '';
  if v_aliases is null then raise exception 'contato sem identidade'; end if;

  -- Fica a ligada à mão: a escolha da pessoa vale mais que a do telefone.
  select array_agg(c.id order by not c.ligada_a_mao, c.tenant_id is null, c.telefone is null, c.created_at, c.id) into v_achadas
    from public.platform_chat_conversas c where c.aliases && v_aliases;
  v_id := v_achadas[1];
  if v_id is null then
    insert into public.platform_chat_conversas (nome, telefone, aliases, tenant_id)
      values (v_nome, v_telefone, v_aliases, private.chat_rede_do_telefone(v_telefone)) returning id into v_id;
    return v_id;
  end if;

  if array_length(v_achadas, 1) > 1 then
    update public.platform_chat_mensagens set conversa_id = v_id where conversa_id = any (v_achadas[2:]);
    select array_agg(distinct a) into v_aliases
      from (select unnest(v_aliases) a union select unnest(c.aliases) from public.platform_chat_conversas c where c.id = any (v_achadas)) x;
    update public.platform_chat_conversas c set
        nao_lidas = o.nao_lidas, nome = coalesce(c.nome, o.nome), telefone = coalesce(c.telefone, o.telefone)
      from (select sum(x.nao_lidas)::int nao_lidas, max(x.nome) nome, max(x.telefone) telefone
              from public.platform_chat_conversas x where x.id = any (v_achadas)) o
      where c.id = v_id;
    update public.platform_chat_conversas c set absorvidas = c.absorvidas || v_achadas[2:]
        || (select coalesce(array_agg(a), '{}') from public.platform_chat_conversas x, unnest(x.absorvidas) a where x.id = any (v_achadas[2:]))
      where c.id = v_id;
    delete from public.platform_chat_conversas where id = any (v_achadas[2:]);
    update public.platform_chat_conversas c set ultima_em = m.em, ultima_texto = left(m.texto, 200), ultima_tipo = m.tipo, ultima_saiu = m.saiu
      from (select em, texto, tipo, saiu from public.platform_chat_mensagens where conversa_id = v_id order by em desc, id desc limit 1) m
      where c.id = v_id;
  end if;

  update public.platform_chat_conversas c set
      aliases = (select array_agg(distinct a) from unnest(c.aliases || v_aliases) a),
      telefone = coalesce(v_telefone, c.telefone), nome = coalesce(c.nome, v_nome)
    where c.id = v_id
      and not (c.aliases @> v_aliases and c.telefone is not distinct from coalesce(v_telefone, c.telefone) and (c.nome is not null or v_nome is null));
  update public.platform_chat_conversas c set tenant_id = r.rede
    from (select private.chat_rede_do_telefone(x.telefone) as rede from public.platform_chat_conversas x where x.id = v_id) r
    where c.id = v_id and c.tenant_id is null and not c.ligada_a_mao and r.rede is not null;
  return v_id;
end $$;

-- O recibo anda para a frente: o "entregue" que chega depois do "lida" não volta
-- atrás. Sem a mensagem ainda, espera por ela.
create or replace function public.chat_situacao(p_externo text, p_situacao text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ordem constant text[] := array['enviando', 'falhou', 'enviada', 'entregue', 'lida'];
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  if not exists (select 1 from public.platform_chat_mensagens where externo_id = p_externo) then
    delete from public.platform_chat_recibos where em < now() - interval '1 day';
    insert into public.platform_chat_recibos as r (externo_id, situacao) values (p_externo, p_situacao)
      on conflict (externo_id) do update set situacao = excluded.situacao
        where array_position(v_ordem, excluded.situacao) > array_position(v_ordem, r.situacao);
    return;
  end if;
  update public.platform_chat_mensagens set situacao = p_situacao
    where externo_id = p_externo and saiu
      and case when p_situacao = 'falhou' then situacao in ('enviando', 'enviada')
        else array_position(v_ordem, p_situacao) > array_position(v_ordem, situacao) end;
end $$;

-- A mensagem ganhou o id: aplica o recibo que esperava por ela.
create or replace function private.chat_recibo_guardado(p_externo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_situacao text;
begin
  delete from public.platform_chat_recibos where externo_id = p_externo returning situacao into v_situacao;
  if v_situacao is not null then perform public.chat_situacao(p_externo, v_situacao); end if;
end $$;

-- As mensagens que chegaram ou saíram do número. A repetida não entra de novo.
create or replace function public.chat_gravar(p_contato jsonb, p_mensagens jsonb)
returns table (conversa uuid, novas int)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_novas int; v_entraram int; v_saiu_ao_vivo boolean; v_eco jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  if not exists (select 1 from jsonb_array_elements(p_mensagens) m
    where not exists (select 1 from public.platform_chat_mensagens x where x.externo_id = m ->> 'externo_id')) then
    return query select null::uuid, 0; return;
  end if;
  v_id := private.chat_conversa(p_contato);
  -- O eco do que se mandou daqui, antes da resposta do envio ou no lugar dela:
  -- é a mesma mensagem, mesmo que aqui já conste como falha.
  for v_eco in select m from jsonb_array_elements(p_mensagens) m
    where (m ->> 'saiu')::boolean and not coalesce((m ->> 'importada')::boolean, false) and nullif(m ->> 'externo_id', '') is not null
      and not exists (select 1 from public.platform_chat_mensagens x where x.externo_id = m ->> 'externo_id') loop
    update public.platform_chat_mensagens set externo_id = v_eco ->> 'externo_id', situacao = 'enviada', erro = null
      where id = (select x.id from public.platform_chat_mensagens x
        where x.conversa_id = v_id and x.staff_nome is not null and x.externo_id is null and x.situacao in ('enviando', 'falhou')
          and x.tipo = coalesce(v_eco ->> 'tipo', 'texto') and x.texto = coalesce(v_eco ->> 'texto', '')
          and x.em > now() - interval '10 minutes' order by x.em, x.id limit 1);
  end loop;
  with entrou as (
    insert into public.platform_chat_mensagens (conversa_id, saiu, texto, tipo, midia_nome, situacao, externo_id, responde_a, importada, em)
      select v_id, (m ->> 'saiu')::boolean, coalesce(m ->> 'texto', ''), coalesce(m ->> 'tipo', 'texto'), nullif(m ->> 'arquivo', ''),
             case when (m ->> 'saiu')::boolean then coalesce(m ->> 'situacao', 'enviada') else 'recebida' end,
             nullif(m ->> 'externo_id', ''), nullif(m ->> 'responde_a', ''), coalesce((m ->> 'importada')::boolean, false),
             (m ->> 'em')::timestamptz
        from jsonb_array_elements(p_mensagens) m
      on conflict (externo_id) where externo_id is not null do nothing
      returning saiu, importada)
  select count(*), count(*) filter (where not saiu and not importada), coalesce(bool_or(saiu and not importada), false)
    into v_novas, v_entraram, v_saiu_ao_vivo from entrou;
  update public.platform_chat_conversas c set
      nao_lidas = case when v_saiu_ao_vivo then 0 else c.nao_lidas + v_entraram end,
      ultima_em = m.em, ultima_texto = left(m.texto, 200), ultima_tipo = m.tipo, ultima_saiu = m.saiu
    from (select x.em, x.texto, x.tipo, x.saiu from public.platform_chat_mensagens x where x.conversa_id = v_id order by x.em desc, x.id desc limit 1) m
    where c.id = v_id and v_novas > 0;
  perform private.chat_recibo_guardado(m ->> 'externo_id') from jsonb_array_elements(p_mensagens) m where (m ->> 'saiu')::boolean;
  return query select v_id, v_novas;
end $$;

-- A mensagem escrita no Sistema, antes de ir ao WhatsApp.
create or replace function public.chat_escrever(
  p_conversa uuid, p_staff uuid, p_nome text, p_texto text, p_tipo text, p_path text, p_arquivo text, p_mime text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_conversa uuid;
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  -- A conversa pode ter se unido a outra com a tela aberta.
  select c.id into v_conversa from public.platform_chat_conversas c where c.id = p_conversa or p_conversa = any (c.absorvidas);
  if v_conversa is null then raise exception 'Conversa não encontrada.'; end if;
  insert into public.platform_chat_mensagens (conversa_id, saiu, texto, tipo, situacao, staff_id, staff_nome, midia_path, midia_nome, midia_mime, em)
    values (v_conversa, true, p_texto, p_tipo, 'enviando', p_staff, p_nome, p_path, p_arquivo, p_mime, clock_timestamp()) returning id into v_id;
  update public.platform_chat_conversas set nao_lidas = 0, ultima_em = clock_timestamp(), ultima_texto = left(p_texto, 200), ultima_tipo = p_tipo, ultima_saiu = true
    where id = v_conversa;
  return v_id;
end $$;

-- O WhatsApp aceitou. O eco pode ter chegado antes: fica a daqui, com quem respondeu.
-- Veio numa conversa só com o @lid? É o mesmo contato, e as duas viram uma. Duas
-- iguais seguidas podem ter pegado o eco uma da outra: trocam.
create or replace function public.chat_enviada(p_id uuid, p_externo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_eco public.platform_chat_mensagens; v_minha public.platform_chat_mensagens; v_aliases text[];
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  select * into v_minha from public.platform_chat_mensagens where id = p_id;
  if v_minha.id is null or v_minha.externo_id = p_externo then return; end if;
  select * into v_eco from public.platform_chat_mensagens where externo_id = nullif(p_externo, '');
  if v_eco.staff_nome is not null then
    update public.platform_chat_mensagens set externo_id = null where id = p_id;
    update public.platform_chat_mensagens set externo_id = v_minha.externo_id, situacao = v_minha.situacao where id = v_eco.id;
  elsif v_eco.id is not null then
    delete from public.platform_chat_mensagens where id = v_eco.id;
  end if;
  update public.platform_chat_mensagens set externo_id = nullif(p_externo, ''), erro = null,
      situacao = case when v_eco.situacao in ('entregue', 'lida') then v_eco.situacao else 'enviada' end
    where id = p_id;
  perform private.chat_recibo_guardado(p_externo);
  if v_eco.conversa_id <> v_minha.conversa_id then
    select array_agg(distinct a) into v_aliases
      from public.platform_chat_conversas c, unnest(c.aliases) a where c.id in (v_eco.conversa_id, v_minha.conversa_id);
    perform private.chat_conversa(jsonb_build_object('aliases', to_jsonb(v_aliases)));
  end if;
end $$;

-- A edição muda a mensagem e, se for a última, a prévia na lista.
create or replace function public.chat_editar(p_externo text, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_conversa uuid;
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  update public.platform_chat_mensagens set texto = p_texto where externo_id = p_externo returning id, conversa_id into v_id, v_conversa;
  update public.platform_chat_conversas set ultima_texto = left(p_texto, 200) where id = v_conversa
    and v_id = (select x.id from public.platform_chat_mensagens x where x.conversa_id = v_conversa order by x.em desc, x.id desc limit 1);
end $$;

-- "Conversar" com a rede: a conversa dela, ou uma vazia com o telefone do responsável.
create or replace function public.chat_abrir(p_tenant uuid, p_contato jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('platform_chat'));
  select id into v_id from public.platform_chat_conversas where tenant_id = p_tenant order by ultima_em desc nulls last, created_at limit 1;
  if v_id is null then
    v_id := private.chat_conversa(p_contato);
    update public.platform_chat_conversas set tenant_id = p_tenant where id = v_id and tenant_id is null and not ligada_a_mao;
  end if;
  return v_id;
end $$;

create or replace function public.chat_lista(p_busca text, p_limite int, p_aberta uuid)
returns table (id uuid, nome text, telefone text, tenant_id uuid, rede text, nao_lidas int, ultima_em timestamptz, ultima_texto text, ultima_tipo text, ultima_saiu boolean)
language sql stable security definer set search_path = '' as $$
  with b as (select private.sem_acento(btrim(coalesce(p_busca, ''))) as termo, regexp_replace(coalesce(p_busca, ''), '\D', '', 'g') as digitos)
  select c.id, c.nome, c.telefone, c.tenant_id, t.name, c.nao_lidas, c.ultima_em, c.ultima_texto, c.ultima_tipo, c.ultima_saiu
    from public.platform_chat_conversas c left join public.tenants t on t.id = c.tenant_id, b
   where (c.ultima_em is not null or c.id = p_aberta)
     and (b.termo = '' or position(b.termo in private.sem_acento(c.nome)) > 0 or position(b.termo in private.sem_acento(t.name)) > 0
       or (length(b.digitos) >= 4 and exists (select 1 from unnest(c.aliases) a where position(b.digitos in a) > 0)))
   order by c.ultima_em desc nulls first, c.id limit p_limite
$$;

-- A rede ao lado da conversa, e o telefone de quem a criou (o "Conversar").
create or replace function public.chat_rede(p_tenant uuid)
returns table (id uuid, nome text, ativa boolean, situacao text, fim_do_teste timestamptz, telefone text, responsavel_nome text, responsavel_telefone text, ultimo_acesso timestamptz)
language sql stable security definer set search_path = '' as $$
  with equipe as (
    select u.name, u.phone, u.created_at, u.id, r.key = 'NETWORK_ADMIN' and r.is_system as admin,
           case when u.auth_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then u.auth_id::uuid end as auth
      from public.users u left join public.tenant_roles r on r.id = u.role_id where u.tenant_id = p_tenant
  )
  select t.id, t.name, t.is_active, t.plan_status, t.trial_ends_at, t.phone, resp.name, resp.phone,
    (select max(x.em) from (
      -- O acesso do suporte "entrando como" não é acesso da rede (a mesma conta da aba Em teste).
      select greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) as em
        from equipe e join auth.sessions s on s.user_id = e.auth
        where not exists (select 1 from public.support_sessions ss where ss.auth_session_id = s.id)
      union all
      select au.last_sign_in_at from equipe e join auth.users au on au.id = e.auth
        where not exists (select 1 from public.support_sessions ss where ss.target_auth_id = au.id
          and au.last_sign_in_at between ss.started_at - interval '1 minute' and coalesce(ss.ended_at, ss.expires_at))
    ) x)
    from public.tenants t
    left join lateral (select e.name, e.phone from equipe e where e.admin order by e.created_at, e.id limit 1) resp on true
   where t.id = p_tenant
$$;

do $$
declare f text;
begin
  foreach f in array array['chat_gravar(jsonb, jsonb)', 'chat_escrever(uuid, uuid, text, text, text, text, text, text)', 'chat_enviada(uuid, text)',
    'chat_situacao(text, text)', 'chat_editar(text, text)', 'chat_abrir(uuid, jsonb)', 'chat_lista(text, int, uuid)', 'chat_rede(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['chat_sinalizar()', 'chat_formas(text, boolean)', 'chat_travar()', 'chat_recibo_guardado(text)', 'chat_rede_do_telefone(text)', 'chat_conversa(jsonb)'] loop
    execute format('revoke execute on function private.%s from public, anon, authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
