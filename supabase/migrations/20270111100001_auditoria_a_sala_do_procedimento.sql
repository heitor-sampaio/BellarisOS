-- A6 da 62ª simulação (2026-12-02), a Auditoria (plataforma AD-13, "a linha
-- diz o fato"; decisão do Claude, 02/12): ligar o Peeling à Sala 2 de Marabá
-- no cadastro do procedimento saía "Criou a sala do procedimento · Da rede",
-- sem dizer qual sala nem de qual procedimento. O gatilho de `procedure_rooms`
-- não guardava valor nenhum (a lista estava vazia) e, sem coluna `id`, nem o
-- registro. Passa a guardar `room_id` e `procedure_id` — só os ids; o nome da
-- sala, a unidade dela e o nome do procedimento se leem na hora de mostrar
-- (`lib/auditoria/leitura.ts`) —, e a frase diz "Marcou a sala Sala 2 em
-- Marabá para Peeling" / "Tirou a sala Sala 2 em Marabá de Peeling"
-- (`lib/auditoria/frase.ts`). A chave da tabela (`procedure_id,room_id`)
-- pareia o antes e o depois de um UPDATE (a padrão, `id`, não existe aqui),
-- como em `procedure_professionals` (20261218500001). A gravação de antes
-- desta migration não tem os ids e diz "uma sala" e "o procedimento" (a
-- auditoria não se altera).

drop trigger if exists auditoria_ins on public.procedure_rooms;
drop trigger if exists auditoria_upd on public.procedure_rooms;
drop trigger if exists auditoria_del on public.procedure_rooms;
create trigger auditoria_ins after insert on public.procedure_rooms
  referencing new table as novas
  for each statement execute function private.auditar('normal', '', 'room_id,procedure_id', '', 'procedure_id,room_id');
create trigger auditoria_upd after update on public.procedure_rooms
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', '', 'room_id,procedure_id', '', 'procedure_id,room_id');
create trigger auditoria_del after delete on public.procedure_rooms
  referencing old table as velhas
  for each statement execute function private.auditar('normal', '', 'room_id,procedure_id', '', 'procedure_id,room_id');

notify pgrst, 'reload schema';
