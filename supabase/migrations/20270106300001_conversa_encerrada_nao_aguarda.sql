-- A conversa encerrada não aguarda resposta, e a mensagem nova a reabre (o
-- Heitor, 01/12, R74: "Sai do aguardando; reabre"). Achado 1 da montagem da
-- rede de demonstração (01/12): `on_new_message` marcava aguardando em toda
-- mensagem recebida e só a resposta aceita desmarcava; encerrar não mexia, e a
-- faixa "N aguardando resposta" (crm-inbox:IN-10) contava conversas que a tela
-- nem deixa responder.
--
--  1. Um gatilho em `conversations` tira o aguardando de toda conversa que
--     está ou fica encerrada, venha de onde vier a gravação (a action do
--     inbox, um script, o que vier depois): a regra mora num lugar só.
--  2. `on_new_message` (troca de trecho no corpo VIVO, com a conferência da
--     contagem): a mensagem RECEBIDA numa conversa encerrada a reabre
--     ('open'), em qualquer canal, e o aguardando volta a contar dali. A
--     importada é histórico e segue sem mexer na situação.
--  3. Os dados de antes: a encerrada que aguardava sai do aguardando. A
--     restrição `conversations_encerrada_nao_aguarda` prova o invariante.
-- Sem política nova: a sessão não grava (CLAUDE.md §4).

create or replace function public.conversa_encerrada_nao_aguarda()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.status = 'closed' then
    new.awaiting_since := null;
  end if;
  return new;
end;
$function$;

revoke all on function public.conversa_encerrada_nao_aguarda() from public, anon, authenticated;
grant execute on function public.conversa_encerrada_nao_aguarda() to service_role;

drop trigger if exists trg_conversa_encerrada_nao_aguarda on public.conversations;
create trigger trg_conversa_encerrada_nao_aguarda
  before insert or update on public.conversations
  for each row
  execute function public.conversa_encerrada_nao_aguarda();

create or replace function pg_temp.trocar_no_corpo(p_fn regprocedure, p_de text[], p_para text[], p_vezes int[])
returns void language plpgsql as $f$
declare
  d text := pg_get_functiondef(p_fn);
  i int;
  n int;
begin
  for i in 1 .. array_length(p_de, 1) loop
    n := (length(d) - length(replace(d, p_de[i], ''))) / length(p_de[i]);
    if n <> p_vezes[i] then
      raise exception 'trecho % de %: achado % vez(es), esperado %', i, p_fn, n, p_vezes[i];
    end if;
    d := replace(d, p_de[i], p_para[i]);
  end loop;
  execute d;
end $f$;

-- O trecho é o do UPDATE de fora do ramo da importada (a contagem do
-- `unread_count` só existe nele).
select pg_temp.trocar_no_corpo(
  'public.on_new_message()'::regprocedure,
  array[
    $t$unread_count = case when new.direction = 'inbound' then c.unread_count + 1 else c.unread_count end,$t$
  ],
  array[
    $t$unread_count = case when new.direction = 'inbound' then c.unread_count + 1 else c.unread_count end,
    status       = case when new.direction = 'inbound' and c.status = 'closed' then 'open' else c.status end,$t$
  ],
  array[1]
);

-- A restrição entra ANTES da correção dos dados e `not valid`: depois do
-- update, a tabela tem eventos de gatilho pendentes (os sinais) e o Postgres
-- recusa o `alter table` na mesma transação. `not valid` só deixa de conferir
-- as linhas que já existem, e o update logo abaixo as acerta todas; toda
-- gravação daqui em diante é conferida.
alter table public.conversations
  add constraint conversations_encerrada_nao_aguarda check (status <> 'closed' or awaiting_since is null) not valid;

update public.conversations
   set awaiting_since = null
 where status = 'closed' and awaiting_since is not null;

notify pgrst, 'reload schema';
