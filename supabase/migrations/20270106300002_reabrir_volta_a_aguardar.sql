-- Reabrir à mão volta a aguardar (decisão do Claude, 01/12, pela IN-18; a
-- revisão da R74). A IN-18 diz que "aguardando" é a mensagem da cliente ainda
-- sem resposta aceita; a R74 (o Heitor, 01/12: "Sai do aguardando; reabre")
-- tira o aguardando só ENQUANTO a conversa está encerrada (migration
-- 20270106300001). Quem reabre à mão uma conversa cuja última mensagem da
-- cliente ficou sem resposta a vê aguardar de novo.
--
-- O gatilho `conversa_encerrada_nao_aguarda` ganha o caso: ao passar de
-- encerrada para outra situação sem aguardando, recalcula desde a primeira
-- mensagem RECEBIDA depois da última resposta ACEITA ('sent', 'delivered',
-- 'read'; a importada não entra em nenhum dos lados) — a mesma conta dos dados
-- de antes da 20261210100001. Sem recebida depois dela, fica sem aguardar.
-- A reaberta pela mensagem nova (`on_new_message`) já chega com o aguardando
-- dela e segue como na R74.

create or replace function public.conversa_encerrada_nao_aguarda()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_ultima_aceita timestamptz;
begin
  if new.status = 'closed' then
    new.awaiting_since := null;
  elsif tg_op = 'UPDATE' and old.status = 'closed' and new.status <> 'closed' and new.awaiting_since is null then
    select max(m.created_at) into v_ultima_aceita
      from public.messages m
     where m.conversation_id = new.id
       and m.direction = 'outbound' and not m.importada
       and m.status in ('sent', 'delivered', 'read');

    new.awaiting_since := (
      select min(m.created_at)
        from public.messages m
       where m.conversation_id = new.id
         and m.direction = 'inbound' and not m.importada
         and (v_ultima_aceita is null or m.created_at > v_ultima_aceita)
    );
  end if;
  return new;
end;
$function$;

revoke all on function public.conversa_encerrada_nao_aguarda() from public, anon, authenticated;
grant execute on function public.conversa_encerrada_nao_aguarda() to service_role;

notify pgrst, 'reload schema';
