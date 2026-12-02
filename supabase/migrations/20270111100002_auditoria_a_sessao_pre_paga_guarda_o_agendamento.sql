-- A5 da 62ª simulação (2026-12-02), a Auditoria (plataforma AD-12, AD-13;
-- decisão do Claude, 02/12), com a revisão da rodada: agendar a sessão do
-- pré-pago cria o agendamento e liga a sessão a ele noutra ida ao banco
-- (`ligarCredito`, na mesma requisição), e a Auditoria mostrava duas linhas
-- ("Agendou …" e "Editou a sessão pré-paga (agendamento)"). A leitura junta a
-- ligação à gravação que CRIOU aquele agendamento — e, para não engolir o
-- "Usar o pré-pago" feito à parte noutro agendamento da mesma cliente
-- (`agendamento_usar_credito`), precisa saber QUAL agendamento foi ligado.
-- O gatilho de `procedure_sale_units` passa a guardar o `appointment_id` (só o
-- id), além da situação que já guardava, como o de `package_sessions`
-- (20261213500002). A gravação de antes, sem o id, não se junta (a auditoria
-- não se altera).

drop trigger if exists auditoria_ins on public.procedure_sale_units;
drop trigger if exists auditoria_upd on public.procedure_sale_units;
drop trigger if exists auditoria_del on public.procedure_sale_units;
create trigger auditoria_ins after insert on public.procedure_sale_units
  referencing new table as novas
  for each statement execute function private.auditar('normal', '', 'status,appointment_id', 'procedure_sales:sale_id', '');
create trigger auditoria_upd after update on public.procedure_sale_units
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', '', 'status,appointment_id', 'procedure_sales:sale_id', '');
create trigger auditoria_del after delete on public.procedure_sale_units
  referencing old table as velhas
  for each statement execute function private.auditar('normal', '', 'status,appointment_id', 'procedure_sales:sale_id', '');

notify pgrst, 'reload schema';
