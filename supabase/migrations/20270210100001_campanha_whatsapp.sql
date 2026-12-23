-- A campanha por WhatsApp (o Heitor, 23/12: "vamos desenvolver campanha de
-- disparos no whatsapp, api oficial e nossa"; desenho em
-- docs/superpowers/specs/2026-12-23-campanha-whatsapp-design.md).
--
-- Cada disparo é uma RODADA, com uma linha por cliente. O banco decide quem
-- recebe, entrega a vez de uma por uma e conclui; o app só envia.

-- ─── 1. O celular, sempre igual ──────────────────────────────────────────────
-- "(81) 99600-0070", "8196000070" e "5581996000070" são o mesmo celular: a
-- chave é 55 + DDD + os oito dígitos. De outro país, os dígitos como estão.
create or replace function private.telefone_do_whatsapp(p text) returns text
language sql immutable parallel safe set search_path to 'pg_catalog', 'pg_temp' as $$
  select case when length(e) >= 12 then e end
    from (select case when length(d) in (10, 11) then '55' || d else d end as e
            from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x) y
$$;
create or replace function private.telefone_chave(p text) returns text
language sql immutable parallel safe set search_path to 'pg_catalog', 'private', 'pg_temp' as $$
  select case when e like '55%' and length(e) in (12, 13) then '55' || private.telefone_sem_nono(substr(e, 3)) else e end
    from (select private.telefone_do_whatsapp(p) as e) x
$$;

-- ─── 2. As colunas ───────────────────────────────────────────────────────────
alter table public.notification_campaigns
  add column if not exists whatsapp jsonb check (whatsapp is null or jsonb_typeof(whatsapp) = 'object');
comment on column public.notification_campaigns.whatsapp is
  'A configuração do WhatsApp (ConfigDoWhatsapp, lib/campanhas/tipos.ts). Nulo = a campanha não sai por WhatsApp.';

alter table public.whatsapp_numbers
  add column if not exists campanha_dono        uuid,
  add column if not exists campanha_dono_ate    timestamptz,
  add column if not exists campanha_proximo_em  timestamptz,
  add column if not exists meta_limite          integer,
  add column if not exists meta_limite_em       timestamptz;
comment on column public.whatsapp_numbers.campanha_dono is
  'Quem está enviando campanha por este número agora, por reserva com prazo (campanha_dono_ate): um remetente por vez.';
comment on column public.whatsapp_numbers.meta_limite is
  'Pessoas a cada 24 horas que a Meta deixa a conta abordar (-1 = sem limite), lido em meta_limite_em.';

-- ─── 3. As tabelas ───────────────────────────────────────────────────────────
create table if not exists public.campanha_rodadas (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id) on delete cascade,
  campanha_id         uuid not null references public.notification_campaigns(id) on delete cascade,
  numero_id           uuid not null references public.whatsapp_numbers(id) on delete cascade,
  dia                 date not null,
  situacao            text not null default 'NA_FILA' check (situacao in ('NA_FILA', 'ENVIANDO', 'PAUSADA', 'CONCLUIDA', 'CANCELADA')),
  motivo              text,
  pausada_por_sistema boolean not null default false,
  espera_ate          timestamptz,
  espera_motivo       text,
  config              jsonb not null check (jsonb_typeof(config) = 'object'),
  falhas_seguidas     integer not null default 0,
  criada_em           timestamptz not null default now(),
  terminada_em        timestamptz,
  unique (campanha_id, dia)
);
create index if not exists campanha_rodadas_numero_idx on public.campanha_rodadas (numero_id, criada_em)
  where situacao in ('NA_FILA', 'ENVIANDO');
create index if not exists campanha_rodadas_tenant_idx on public.campanha_rodadas (tenant_id);

create table if not exists public.campanha_destinatarios (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  rodada_id      uuid not null references public.campanha_rodadas(id) on delete cascade,
  client_id      uuid not null references public.clients(id) on delete cascade,
  ordem          integer not null,
  telefone       text,
  telefone_chave text,
  situacao       text not null default 'FILA' check (situacao in ('FILA', 'ENVIANDO', 'ENVIADA', 'FALHOU', 'PULADA', 'INCERTA', 'CANCELADA')),
  motivo         text,
  erro_codigo    integer,
  conversa_id    uuid references public.conversations(id) on delete set null,
  reservada_em   timestamptz,
  enviada_em     timestamptz,
  respondida_em  timestamptz,
  unique (rodada_id, client_id)
);
create unique index if not exists campanha_destinatarios_um_por_celular
  on public.campanha_destinatarios (rodada_id, telefone_chave) where situacao <> 'PULADA';
create index if not exists campanha_destinatarios_fila_idx on public.campanha_destinatarios (rodada_id, ordem) where situacao in ('FILA', 'ENVIANDO');
create index if not exists campanha_destinatarios_conversa_idx on public.campanha_destinatarios (conversa_id, enviada_em desc) where conversa_id is not null;
create index if not exists campanha_destinatarios_cliente_idx on public.campanha_destinatarios (client_id);
create index if not exists campanha_destinatarios_tenant_idx on public.campanha_destinatarios (tenant_id);

create table if not exists public.campanha_preferencias (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  telefone_chave text not null,
  situacao       text not null check (situacao in ('ACEITOU', 'SAIU')),
  origem         text not null check (origem in ('ficha', 'cadastro', 'portal', 'importacao', 'resposta', 'meta')),
  em             timestamptz not null default now(),
  client_id      uuid references public.clients(id) on delete set null,
  por            uuid references public.users(id) on delete set null,
  por_nome       text,
  unique (tenant_id, telefone_chave)
);
create index if not exists campanha_preferencias_client_idx on public.campanha_preferencias (client_id) where client_id is not null;
create index if not exists campanha_preferencias_por_idx on public.campanha_preferencias (por) where por is not null;
comment on table public.campanha_preferencias is
  'O que cada CELULAR da rede disse das campanhas de WhatsApp: aceitou ou pediu para sair. Sem linha = sem registro. client_id é só a ficha de onde veio.';

alter table public.messages
  add column if not exists de_campanha boolean not null default false,
  add column if not exists campanha_destinatario_id uuid references public.campanha_destinatarios(id) on delete set null;
create index if not exists messages_campanha_destinatario_idx on public.messages (campanha_destinatario_id) where campanha_destinatario_id is not null;
comment on column public.messages.de_campanha is
  'Mensagem de campanha (ou a palavra de saída e a confirmação dela): não conta como resposta da equipe nem põe a conversa em aguardando.';

-- RLS ligada e ZERO políticas (só o servidor), mais as restritivas do suporte (20261008000010).
do $$
declare t text;
begin
  foreach t in array array['campanha_rodadas', 'campanha_destinatarios', 'campanha_preferencias'] loop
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

drop trigger if exists auditoria_ins on public.campanha_preferencias;
drop trigger if exists auditoria_upd on public.campanha_preferencias;
drop trigger if exists auditoria_del on public.campanha_preferencias;
create trigger auditoria_ins after insert on public.campanha_preferencias referencing new table as novas
  for each statement execute function private.auditar('normal', 'situacao,origem', '', '', '');
create trigger auditoria_upd after update on public.campanha_preferencias referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', 'situacao,origem', '', '', '');
create trigger auditoria_del after delete on public.campanha_preferencias referencing old table as velhas
  for each statement execute function private.auditar('normal', 'situacao,origem', '', '', '');

drop trigger if exists trg_sinal_campanha_rodadas_campanhas on public.campanha_rodadas;
create constraint trigger trg_sinal_campanha_rodadas_campanhas after insert or delete or update on public.campanha_rodadas
  deferrable initially deferred for each row execute function private.marcar_sinal('campanhas');

-- ─── 4. Quem recebe ──────────────────────────────────────────────────────────
-- Uma linha por cliente do público, com o motivo de quem não recebe. O celular
-- repetido é de uma ficha só: a dona da conversa naquele número ou, sem
-- conversa, a mais antiga. Dona fora do público: ninguém recebe por ali.
create or replace function public.campanha_classificar(p_tenant uuid, p_numero uuid, p_clientes uuid[], p_quem text)
returns jsonb language sql stable security definer set search_path to '' as $$
  with alvo as (
    select c.id, c.created_at, c.is_active, u.ord,
           private.telefone_do_whatsapp(c.phone) as telefone, private.telefone_chave(c.phone) as chave
      from unnest(p_clientes) with ordinality as u(id, ord)
      join public.clients c on c.id = u.id and c.tenant_id = p_tenant
  ),
  conversa as (
    select private.telefone_chave(cv.contact_phone) as chave, cv.client_id, cv.last_inbound_at
      from public.conversations cv
     where cv.tenant_id = p_tenant and cv.channel = 'whatsapp' and cv.whatsapp_number_id = p_numero
  ),
  por_chave as (
    select chave, array_agg(client_id) filter (where client_id is not null) as donas,
           bool_or(client_id is null) as sem_dona, max(last_inbound_at) as ultima
      from conversa where chave is not null group by chave
  ),
  base as (
    select a.*, k.donas, k.sem_dona, k.ultima,
           case when not a.is_active then 'inativa'
                when a.chave is null then 'sem_telefone'
                when p.situacao = 'SAIU' then 'saiu'
                when p_quem = 'aceitou' and p.situacao is distinct from 'ACEITOU' then 'sem_consentimento'
                when k.donas is not null and not k.sem_dona and not (a.id = any(k.donas)) then 'outra_ficha' end as motivo
      from alvo a
      left join por_chave k on k.chave = a.chave
      left join public.campanha_preferencias p on p.tenant_id = p_tenant and p.telefone_chave = a.chave
  ),
  vez as (
    select b.*,
           row_number() over (partition by b.chave, (b.motivo is null) order by (b.id = any(coalesce(b.donas, '{}'::uuid[]))) desc, b.created_at, b.id) as n,
           bool_or(b.motivo is null) over (partition by b.chave) as alguem_recebe
      from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'client_id', v.id, 'telefone', v.telefone, 'chave', v.chave,
           'motivo', case when v.motivo is null and v.n > 1 then 'celular_repetido'
                          when v.motivo = 'outra_ficha' and v.alguem_recebe then 'celular_repetido'
                          else v.motivo end,
           'janela_aberta', coalesce(v.ultima > now() - interval '24 hours', false)) order by v.ord), '[]'::jsonb)
    from vez v
$$;

-- ─── 5. A rodada ─────────────────────────────────────────────────────────────
create or replace function public.campanha_criar_rodada(p_tenant uuid, p_campanha uuid, p_dia date, p_clientes uuid[], p_config jsonb)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_numero uuid := (p_config ->> 'numeroId')::uuid;
  v_id     uuid;
begin
  if not exists (select 1 from public.notification_campaigns g where g.id = p_campanha and g.tenant_id = p_tenant) then
    raise exception 'campanha de outra rede';
  end if;
  if not exists (select 1 from public.whatsapp_numbers n where n.id = v_numero and n.tenant_id = p_tenant) then
    raise exception 'numero de outra rede';
  end if;
  insert into public.campanha_rodadas (tenant_id, campanha_id, numero_id, dia, config)
    values (p_tenant, p_campanha, v_numero, p_dia, p_config)
    on conflict (campanha_id, dia) do nothing returning id into v_id;
  if v_id is null then return null; end if;
  insert into public.campanha_destinatarios (tenant_id, rodada_id, client_id, ordem, telefone, telefone_chave, situacao, motivo)
  select p_tenant, v_id, (e.v ->> 'client_id')::uuid, e.ord::int, e.v ->> 'telefone', e.v ->> 'chave',
         case when e.v ->> 'motivo' is null then 'FILA' else 'PULADA' end, e.v ->> 'motivo'
    from jsonb_array_elements(public.campanha_classificar(p_tenant, v_numero, p_clientes, coalesce(p_config ->> 'quemRecebe', 'nao_saiu')))
         with ordinality as e(v, ord);
  return v_id;
end $$;

revoke execute on function public.campanha_classificar(uuid, uuid, uuid[], text), public.campanha_criar_rodada(uuid, uuid, date, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.campanha_classificar(uuid, uuid, uuid[], text), public.campanha_criar_rodada(uuid, uuid, date, uuid[], jsonb) to service_role;

notify pgrst, 'reload schema';
