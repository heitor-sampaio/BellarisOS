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
  concluida_em   timestamptz,
  unique (rodada_id, client_id)
);
create unique index if not exists campanha_destinatarios_um_por_celular
  on public.campanha_destinatarios (rodada_id, telefone_chave) where situacao <> 'PULADA';
create index if not exists campanha_destinatarios_fila_idx on public.campanha_destinatarios (rodada_id, ordem) where situacao in ('FILA', 'ENVIANDO');
create index if not exists campanha_destinatarios_conversa_idx on public.campanha_destinatarios (conversa_id, enviada_em desc) where conversa_id is not null;
create index if not exists campanha_destinatarios_cliente_idx on public.campanha_destinatarios (client_id);
alter table public.campanha_destinatarios add column if not exists concluida_em timestamptz;
-- A falha pode ser do número (não é culpa da cliente): é ela que conta nas cinco seguidas.
alter table public.campanha_destinatarios add column if not exists do_numero boolean not null default false;
create index if not exists campanha_destinatarios_celular_idx on public.campanha_destinatarios (tenant_id, telefone_chave);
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
  add column if not exists campanha_destinatario_id uuid;
-- Sem chave estrangeira de propósito: a campanha excluída leva a lista dela, e a
-- mensagem que saiu continua contando no máximo por dia do número.
alter table public.messages drop constraint if exists messages_campanha_destinatario_id_fkey;
create index if not exists messages_campanha_destinatario_idx on public.messages (campanha_destinatario_id) where campanha_destinatario_id is not null;
-- O máximo por dia conta o que as campanhas mandaram por aquele número.
create index if not exists messages_campanha_do_numero_idx on public.messages (whatsapp_number_id, created_at) where campanha_destinatario_id is not null;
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

-- ─── 6. A vez de cada cliente ────────────────────────────────────────────────
-- Um remetente por número: a reserva dura 90 segundos, e quem envia a renova.
create or replace function public.campanha_pegar_numero(p_numero uuid, p_dono uuid, p_agora timestamptz)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.whatsapp_numbers n
     set campanha_dono = p_dono, campanha_dono_ate = p_agora + interval '90 seconds'
   where n.id = p_numero and (n.campanha_dono is null or n.campanha_dono = p_dono or n.campanha_dono_ate < p_agora);
  return found;
end $$;

create or replace function public.campanha_soltar_numero(p_numero uuid, p_dono uuid)
returns void language sql security definer set search_path to '' as $$
  update public.whatsapp_numbers set campanha_dono = null, campanha_dono_ate = null where id = p_numero and campanha_dono = p_dono
$$;

-- Duas campanhas no mesmo número não se somam: a segunda espera a primeira.
create or replace function public.campanha_rodada_da_vez(p_numero uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  perform 1 from public.whatsapp_numbers n where n.id = p_numero for update;
  select r.id into v_id from public.campanha_rodadas r
   where r.numero_id = p_numero and r.situacao in ('ENVIANDO', 'NA_FILA')
   order by (r.situacao = 'ENVIANDO') desc, r.criada_em, r.id limit 1;
  update public.campanha_rodadas set situacao = 'ENVIANDO' where id = v_id and situacao = 'NA_FILA';
  return v_id;
end $$;

-- A rodada terminou: a campanha de uma vez só termina com ela; a de todo ano segue ativa.
create or replace function private.campanha_terminar(p_rodada uuid, p_situacao text)
returns void language plpgsql set search_path to '' as $$
declare v_campanha uuid;
begin
  update public.campanha_rodadas
     set situacao = p_situacao, terminada_em = now(), motivo = null, pausada_por_sistema = false, espera_ate = null, espera_motivo = null
   where id = p_rodada returning campanha_id into v_campanha;
  update public.notification_campaigns set status = 'COMPLETED'
   where id = v_campanha and status = 'ACTIVE' and trigger_type is null;
end $$;

-- Quem ficou no meio de um envio interrompido (o servidor caiu): a mensagem se
-- grava ANTES de sair, então sem mensagem ela certamente não recebeu.
create or replace function private.campanha_resolver_interrompidas(p_rodada uuid, p_agora timestamptz)
returns void language plpgsql set search_path to '' as $$
begin
  update public.campanha_destinatarios d
     set situacao = case when m.status is null then 'FILA' when m.status in ('sent', 'delivered', 'read') then 'ENVIADA'
                         when m.status = 'failed' then 'FALHOU' else 'INCERTA' end,
         enviada_em = case when m.status in ('sent', 'delivered', 'read') then m.created_at end,
         motivo = case when m.status = 'failed' then m.erro_texto end, erro_codigo = m.erro_codigo,
         conversa_id = coalesce(m.conversation_id, d.conversa_id),
         reservada_em = null
    from public.campanha_destinatarios o
    left join lateral (select x.status, x.created_at, x.erro_texto, x.erro_codigo, x.conversation_id from public.messages x
                        where x.campanha_destinatario_id = o.id and x.created_at >= o.reservada_em - interval '10 seconds'
                        order by x.created_at desc limit 1) m on true
   where o.id = d.id and d.rodada_id = p_rodada and d.situacao = 'ENVIANDO' and d.reservada_em < p_agora - interval '120 seconds';
end $$;

-- Na cancelada ninguém mais pede a vez: o cron fecha quem estava saindo quando o
-- servidor caiu. Quem não recebeu fica cancelada, não na fila.
create or replace function public.campanha_fechar_canceladas(p_agora timestamptz)
returns integer language plpgsql security definer set search_path to '' as $$
declare v uuid; v_n integer := 0;
begin
  for v in select distinct r.id from public.campanha_rodadas r join public.campanha_destinatarios d on d.rodada_id = r.id
            where r.situacao = 'CANCELADA' and d.situacao = 'ENVIANDO' and d.reservada_em < p_agora - interval '120 seconds' loop
    perform private.campanha_resolver_interrompidas(v, p_agora);
    update public.campanha_destinatarios set situacao = 'CANCELADA' where rodada_id = v and situacao = 'FILA';
    -- A rodada não muda; a gravação avisa a tela (o sinal).
    update public.campanha_rodadas set terminada_em = terminada_em where id = v;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function private.campanha_resolver_interrompidas(uuid, timestamptz), public.campanha_fechar_canceladas(timestamptz) from public, anon, authenticated;
grant execute on function public.campanha_fechar_canceladas(timestamptz) to service_role;

-- `p_so_janela`: a conta chegou ao limite da Meta, e só sai quem escreveu nas
-- últimas 24 horas (essas não gastam o limite).
drop function if exists public.campanha_proxima(uuid, uuid, timestamptz, integer);
create or replace function public.campanha_proxima(p_rodada uuid, p_dono uuid, p_agora timestamptz, p_intervalo integer, p_so_janela boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_numero  uuid;
  v_proximo timestamptz;
  v_linha   public.campanha_destinatarios;
begin
  select n.id, n.campanha_proximo_em into v_numero, v_proximo
    from public.whatsapp_numbers n join public.campanha_rodadas r on r.numero_id = n.id
   where r.id = p_rodada and n.campanha_dono = p_dono and n.campanha_dono_ate >= p_agora for update of n;
  if v_numero is null then return null; end if;
  perform 1 from public.campanha_rodadas r where r.id = p_rodada and r.numero_id = v_numero and r.situacao = 'ENVIANDO' for update;
  if not found then return null; end if;

  perform private.campanha_resolver_interrompidas(p_rodada, p_agora);

  select * into v_linha from public.campanha_destinatarios d
   where d.rodada_id = p_rodada and d.situacao = 'FILA'
     and (not p_so_janela or exists (
       select 1 from public.conversations cv
        where cv.tenant_id = d.tenant_id and cv.channel = 'whatsapp' and cv.whatsapp_number_id = v_numero
          and cv.last_inbound_at > p_agora - interval '24 hours' and private.telefone_chave(cv.contact_phone) = d.telefone_chave))
   order by d.ordem limit 1 for update;
  if not found then
    if p_so_janela and exists (select 1 from public.campanha_destinatarios d where d.rodada_id = p_rodada and d.situacao = 'FILA') then
      return jsonb_build_object('limite', true);
    end if;
    if exists (select 1 from public.campanha_destinatarios d where d.rodada_id = p_rodada and d.situacao = 'ENVIANDO') then
      return jsonb_build_object('aguarde', true);
    end if;
    perform private.campanha_terminar(p_rodada, 'CONCLUIDA');
    return jsonb_build_object('fim', true);
  end if;
  if v_proximo > p_agora then return jsonb_build_object('esperar_ate', v_proximo); end if;

  update public.campanha_destinatarios set situacao = 'ENVIANDO', reservada_em = p_agora where id = v_linha.id;
  update public.whatsapp_numbers set campanha_proximo_em = p_agora + make_interval(secs => p_intervalo) where id = v_numero;
  return jsonb_build_object('id', v_linha.id, 'client_id', v_linha.client_id);
end $$;

-- As falhas do número que estão juntas desta, na ordem em que as mensagens
-- saíram. Pela situação de AGORA: na oficial a falha chega depois do aceite.
create or replace function private.campanha_falhas_juntas(p_destinatario uuid)
returns table (id uuid, situacao text) language sql stable set search_path to '' as $$
  with esta as (
    select d.rodada_id, d.concluida_em from public.campanha_destinatarios d
     where d.id = p_destinatario and d.do_numero and d.situacao in ('FALHOU', 'INCERTA')
  ), feitas as (
    select d.id, d.situacao, d.concluida_em, d.do_numero, e.concluida_em as desta
      from public.campanha_destinatarios d join esta e on e.rodada_id = d.rodada_id where d.situacao in ('ENVIADA', 'FALHOU', 'INCERTA')
  )
  select f.id, f.situacao from feitas f
   where f.do_numero
     and f.concluida_em > coalesce((select max(x.concluida_em) from feitas x where not x.do_numero and x.concluida_em < x.desta), '-infinity')
     and f.concluida_em < coalesce((select min(x.concluida_em) from feitas x where not x.do_numero and x.concluida_em > x.desta), 'infinity')
$$;

-- Devolve quantas falharam em seguida (a falha que é da cliente, `p_conta`
-- falso, mostra que o número funciona e zera a conta). A recusa que chegou pelo webhook antes
-- da confirmação vence: a mensagem já está como falhada.
drop function if exists public.campanha_concluir_envio(uuid, text, text, integer, uuid);
create or replace function public.campanha_concluir_envio(p_destinatario uuid, p_situacao text, p_motivo text, p_erro integer, p_conversa uuid, p_conta boolean default true)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_rodada   uuid;
  v_situacao text := p_situacao;
  v_motivo   text := p_motivo;
  v_erro     integer := p_erro;
  v_seguidas integer;
begin
  if p_situacao not in ('ENVIADA', 'FALHOU', 'PULADA', 'FILA', 'INCERTA') then raise exception 'situacao invalida'; end if;
  if p_situacao = 'ENVIADA' then
    select 'FALHOU', m.erro_texto, m.erro_codigo into v_situacao, v_motivo, v_erro
      from (select x.status, x.erro_texto, x.erro_codigo from public.messages x
             where x.campanha_destinatario_id = p_destinatario order by x.created_at desc limit 1) m where m.status = 'failed';
    v_situacao := coalesce(v_situacao, 'ENVIADA');
  end if;
  -- Cancelaram enquanto ela saía: não volta para uma fila que acabou.
  if v_situacao = 'FILA' and exists (select 1 from public.campanha_destinatarios d join public.campanha_rodadas r on r.id = d.rodada_id
                                      where d.id = p_destinatario and r.situacao = 'CANCELADA') then
    v_situacao := 'CANCELADA';
  end if;
  update public.campanha_destinatarios d
     set situacao = v_situacao, motivo = v_motivo, erro_codigo = v_erro, reservada_em = null, concluida_em = now(),
         do_numero = v_situacao in ('FALHOU', 'INCERTA') and p_conta,
         conversa_id = coalesce(p_conversa, d.conversa_id),
         enviada_em = case when v_situacao = 'ENVIADA' then now() else d.enviada_em end
   where d.id = p_destinatario and d.situacao = 'ENVIANDO' returning d.rodada_id into v_rodada;
  if v_rodada is null then return 0; end if;
  update public.campanha_rodadas r
     set falhas_seguidas = case when v_situacao in ('ENVIADA', 'FALHOU', 'INCERTA') then (select count(*) from private.campanha_falhas_juntas(p_destinatario)) else r.falhas_seguidas end
   where r.id = v_rodada returning r.falhas_seguidas into v_seguidas;
  return v_seguidas;
end $$;

-- De volta ao FIM da fila (as que falham sempre não trancam as outras): quem
-- certamente não recebeu. Reabre a rodada concluída, nunca a cancelada.
create or replace function public.campanha_devolver(p_ids uuid[])
returns integer language plpgsql security definer set search_path to '' as $$
declare v_n integer; v_rodadas uuid[];
begin
  with alvo as (
    update public.campanha_destinatarios d
       set situacao = 'FILA', motivo = null, erro_codigo = null, reservada_em = null, enviada_em = null, do_numero = false,
           ordem = d.ordem + (select max(x.ordem) from public.campanha_destinatarios x where x.rodada_id = d.rodada_id)
      from public.campanha_rodadas r
     where r.id = d.rodada_id and r.situacao <> 'CANCELADA' and d.id = any(p_ids) and d.situacao in ('FALHOU', 'ENVIANDO')
    returning d.rodada_id
  ) select count(*), array_agg(distinct rodada_id) into v_n, v_rodadas from alvo;
  update public.notification_campaigns g set status = 'ACTIVE'
    from public.campanha_rodadas r where r.id = any(v_rodadas) and r.situacao = 'CONCLUIDA' and g.id = r.campanha_id and g.status = 'COMPLETED';
  update public.campanha_rodadas set situacao = 'NA_FILA', terminada_em = null, falhas_seguidas = 0
   where id = any(v_rodadas) and situacao = 'CONCLUIDA';
  return v_n;
end $$;

-- As que falharam em seguida voltam juntas; a incerta fica, porque pode ter recebido.
create or replace function public.campanha_devolver_seguidas(p_destinatario uuid)
returns integer language sql security definer set search_path to '' as $$
  select public.campanha_devolver(array(select f.id from private.campanha_falhas_juntas(p_destinatario) f where f.situacao = 'FALHOU'))
$$;

create or replace function public.campanha_cancelar(p_tenant uuid, p_rodada uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  perform 1 from public.campanha_rodadas r
   where r.id = p_rodada and r.tenant_id = p_tenant and r.situacao in ('NA_FILA', 'ENVIANDO', 'PAUSADA') for update;
  if not found then return false; end if;
  update public.campanha_destinatarios set situacao = 'CANCELADA' where rodada_id = p_rodada and situacao = 'FILA';
  perform private.campanha_terminar(p_rodada, 'CANCELADA');
  return true;
end $$;

revoke execute on function private.campanha_terminar(uuid, text), private.campanha_falhas_juntas(uuid) from public, anon, authenticated;
revoke execute on function public.campanha_pegar_numero(uuid, uuid, timestamptz), public.campanha_soltar_numero(uuid, uuid),
  public.campanha_rodada_da_vez(uuid), public.campanha_proxima(uuid, uuid, timestamptz, integer, boolean),
  public.campanha_concluir_envio(uuid, text, text, integer, uuid, boolean), public.campanha_devolver(uuid[]), public.campanha_devolver_seguidas(uuid),
  public.campanha_cancelar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.campanha_pegar_numero(uuid, uuid, timestamptz), public.campanha_soltar_numero(uuid, uuid),
  public.campanha_rodada_da_vez(uuid), public.campanha_proxima(uuid, uuid, timestamptz, integer, boolean),
  public.campanha_concluir_envio(uuid, text, text, integer, uuid, boolean), public.campanha_devolver(uuid[]), public.campanha_devolver_seguidas(uuid),
  public.campanha_cancelar(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
