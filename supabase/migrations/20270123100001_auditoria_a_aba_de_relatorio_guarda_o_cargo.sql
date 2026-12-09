-- D1 da 77ª simulação (2026-12-09), a Auditoria (plataforma AD-21: "Criou a aba de
-- relatório (aba) do cargo X"). Pôr ou tirar só a aba de relatório de um cargo saía
-- "Criou a aba de relatório Agenda" / "Apagou a aba de relatório Agenda", sem o cargo:
-- o gatilho de `role_report_tabs` guardava só `tab`, e a leitura procurava o cargo pela
-- linha da aba, que já não existe depois de apagada (a A5 da 73ª cobriu a gravação com
-- permissões, que trazem o cargo). Passa a guardar o `role_id` no rótulo (vai em toda
-- linha); o nome do cargo se lê na hora de mostrar (`lib/auditoria/leitura.ts`, que já
-- procura o `role_id` nos valores). A gravação de antes desta migration não o tem e
-- segue sem o cargo quando a aba não existe mais (a auditoria não se altera). Como o
-- insumo do procedimento (20270112200001).

drop trigger if exists auditoria_ins on public.role_report_tabs;
drop trigger if exists auditoria_upd on public.role_report_tabs;
drop trigger if exists auditoria_del on public.role_report_tabs;
create trigger auditoria_ins after insert on public.role_report_tabs
  referencing new table as novas
  for each statement execute function private.auditar('normal', 'role_id', 'tab,aba', '', '');
create trigger auditoria_upd after update on public.role_report_tabs
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', 'role_id', 'tab,aba', '', '');
create trigger auditoria_del after delete on public.role_report_tabs
  referencing old table as velhas
  for each statement execute function private.auditar('normal', 'role_id', 'tab,aba', '', '');

notify pgrst, 'reload schema';
