-- A mensagem de campanha no inbox (o Heitor, 23/12: "faz mais sentido aparecer
-- na lista, independente de resposta"): sobe na lista com a prévia e não conta
-- como resposta da equipe (proposta do Claude, aprovada no desenho).

CREATE OR REPLACE FUNCTION public.on_new_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_ultima timestamptz;
begin
  if new.importada then
    select c.last_message_at into v_ultima
      from public.conversations c where c.id = new.conversation_id;

    update public.conversations c
    set
      last_message           = case when v_ultima is null or new.created_at >= v_ultima then left(new.content, 80) else c.last_message end,
      last_message_at        = case when v_ultima is null or new.created_at >= v_ultima then new.created_at else c.last_message_at end,
      last_message_direction = case when v_ultima is null or new.created_at >= v_ultima then new.direction else c.last_message_direction end,
      updated_at             = now(),
      last_inbound_at  = case when new.direction = 'inbound'  then greatest(c.last_inbound_at,  new.created_at) else c.last_inbound_at  end,
      last_outbound_at = case when new.direction = 'outbound' then greatest(c.last_outbound_at, new.created_at) else c.last_outbound_at end
    where c.id = new.conversation_id;
    return new;
  end if;

  -- A palavra de saída reabre a conversa sem pôr em "aguardando".
  if new.de_campanha then perform set_config('bellaris.sem_espera', '1', true); end if;

  update public.conversations c
  set
    last_message           = case when new.direction = 'outbound' and new.status not in ('sent', 'delivered', 'read') then c.last_message else left(new.content, 80) end,
    last_message_at        = case when new.direction = 'outbound' and new.status not in ('sent', 'delivered', 'read') then coalesce(c.last_message_at, new.created_at) else new.created_at end,
    updated_at             = now(),
    last_message_direction = case when new.direction = 'outbound' and new.status not in ('sent', 'delivered', 'read') then c.last_message_direction else new.direction end,
    unread_count = case when new.direction = 'inbound' then c.unread_count + 1 else c.unread_count end,
    status       = case when new.direction = 'inbound' and c.status = 'closed' then 'open' else c.status end,
    last_inbound_at  = case when new.direction = 'inbound'  then new.created_at else c.last_inbound_at  end,
    last_outbound_at = case when new.direction = 'outbound' and new.status in ('sent', 'delivered', 'read') then new.created_at else c.last_outbound_at end,
    awaiting_since = case
      when new.de_campanha then c.awaiting_since
      when new.direction = 'inbound' then coalesce(c.awaiting_since, new.created_at)
      when new.status not in ('sent', 'delivered', 'read') then c.awaiting_since
      else null
    end,
    first_response_seconds = case
      when not new.de_campanha and new.direction = 'outbound' and c.first_response_seconds is null and c.awaiting_since is not null and new.status in ('sent', 'delivered', 'read')
        then greatest(0, extract(epoch from (new.created_at - c.awaiting_since))::int)
      else c.first_response_seconds
    end
  where c.id = new.conversation_id;
  if new.de_campanha then perform set_config('bellaris.sem_espera', '', true); end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.on_mensagem_aceita()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.direction <> 'outbound' or new.importada then
    return new;
  end if;
  if old.status in ('sent', 'delivered', 'read') or new.status not in ('sent', 'delivered', 'read') then
    return new;
  end if;

  update public.conversations c
  set
    first_response_seconds = case
      when not new.de_campanha and c.first_response_seconds is null and c.awaiting_since is not null
        then greatest(0, extract(epoch from (now() - c.awaiting_since))::int)
      else c.first_response_seconds
    end,
    awaiting_since = case when new.de_campanha then c.awaiting_since end,
    last_message           = case when c.last_message_at is null or new.created_at >= c.last_message_at then left(new.content, 80) else c.last_message end,
    last_message_direction = case when c.last_message_at is null or new.created_at >= c.last_message_at then new.direction else c.last_message_direction end,
    last_message_at        = greatest(c.last_message_at, new.created_at),
    last_outbound_at       = greatest(c.last_outbound_at, new.created_at)
  where c.id = new.conversation_id;

  -- A que falhou e saiu depois (o "Tentar de novo" do inbox, ou a confirmação
  -- que demorou): a cliente recebeu, e a campanha não manda outra.
  if new.campanha_destinatario_id is not null then
    update public.campanha_destinatarios d
       set situacao = 'ENVIADA', motivo = null, erro_codigo = null, enviada_em = new.created_at, conversa_id = new.conversation_id
     where d.id = new.campanha_destinatario_id and d.situacao in ('FALHOU', 'FILA', 'INCERTA');
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.conversa_encerrada_nao_aguarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_ultima_aceita timestamptz;
begin
  if new.status = 'closed' then
    new.awaiting_since := null;
  elsif tg_op = 'UPDATE' and old.status = 'closed' and new.status <> 'closed' and new.awaiting_since is null
     and coalesce(current_setting('bellaris.sem_espera', true), '') <> '1' then
    select max(m.created_at) into v_ultima_aceita
      from public.messages m
     where m.conversation_id = new.id
       and m.direction = 'outbound' and not m.importada and not m.de_campanha
       and m.status in ('sent', 'delivered', 'read');

    new.awaiting_since := (
      select min(m.created_at)
        from public.messages m
       where m.conversation_id = new.id
         and m.direction = 'inbound' and not m.importada and not m.de_campanha
         and (v_ultima_aceita is null or m.created_at > v_ultima_aceita)
    );
  end if;
  return new;
end;
$function$;

-- A encerrada reabre pela campanha sem voltar a "aguardando resposta".
create or replace function public.conversa_reabrir_por_campanha(p_tenant uuid, p_conversa uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  perform set_config('bellaris.sem_espera', '1', true);
  update public.conversations set status = 'open', updated_at = now()
   where id = p_conversa and tenant_id = p_tenant and status = 'closed';
  perform set_config('bellaris.sem_espera', '', true);
end $$;
revoke execute on function public.conversa_reabrir_por_campanha(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conversa_reabrir_por_campanha(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
