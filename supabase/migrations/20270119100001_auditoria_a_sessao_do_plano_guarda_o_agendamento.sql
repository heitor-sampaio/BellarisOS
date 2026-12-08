-- D3 da 71ª simulação (2026-12-08), a Auditoria (plataforma AD-23, AD-26;
-- decisão do Claude, 08/12, pela AD-23): a sessão do plano vendido em Vila
-- Rica e agendada em Santana do Araguaia aparecia na unidade da VENDA, no
-- relógio de Cuiabá. O gatilho de `treatment_plan_sessions` não guardava o
-- agendamento ligado, e a leitura não tinha como dar à linha a unidade dele
-- (a do pacote guarda desde 20261213500002; a do pré-pago, desde
-- 20270111100002). Passa a guardar o `appointment_id` (só o id). A gravação de
-- antes, sem o id, fica como está (a auditoria não se altera).

drop trigger if exists auditoria_ins on public.treatment_plan_sessions;
drop trigger if exists auditoria_upd on public.treatment_plan_sessions;
drop trigger if exists auditoria_del on public.treatment_plan_sessions;
create trigger auditoria_ins after insert on public.treatment_plan_sessions
  referencing new table as novas
  for each statement execute function private.auditar('normal', '', 'appointment_id', 'treatment_plans:plan_id', '');
create trigger auditoria_upd after update on public.treatment_plan_sessions
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', '', 'appointment_id', 'treatment_plans:plan_id', '');
create trigger auditoria_del after delete on public.treatment_plan_sessions
  referencing old table as velhas
  for each statement execute function private.auditar('normal', '', 'appointment_id', 'treatment_plans:plan_id', '');

notify pgrst, 'reload schema';
