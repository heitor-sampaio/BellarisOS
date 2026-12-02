-- A5 da 63ª simulação (2026-12-02), a Auditoria (plataforma AD-13, "a linha
-- diz o fato"; decisão do Claude, 02/12): pôr ou tirar um insumo no cadastro
-- do procedimento saía "Criou o insumo do procedimento" / "Apagou o insumo do
-- procedimento", sem dizer qual produto nem de qual procedimento. O gatilho de
-- `procedure_products` guardava só a quantidade. Passa a guardar também
-- `procedure_id` e `product_id` (no rótulo: vão em toda linha, também na
-- edição) — só os ids; o nome do produto, a medida e o nome do procedimento
-- se leem na hora de mostrar (`lib/auditoria/leitura.ts`) —, e a frase diz
-- "Pôs o insumo Ácido hialurônico (1 ml) em Preenchimento labial" / "Tirou o
-- insumo … de …" / "Mudou a quantidade do insumo … em …: 1 ml → 2 ml"
-- (`lib/auditoria/frase.ts`). O pai (`procedures:procedure_id`) e a chave
-- (`id`) ficam como estavam. A gravação de antes desta migration não tem os
-- ids e diz "um insumo" e "o procedimento" (a auditoria não se altera). Como
-- a sala do procedimento (20270111100001).

drop trigger if exists auditoria_ins on public.procedure_products;
drop trigger if exists auditoria_upd on public.procedure_products;
drop trigger if exists auditoria_del on public.procedure_products;
create trigger auditoria_ins after insert on public.procedure_products
  referencing new table as novas
  for each statement execute function private.auditar('normal', 'procedure_id,product_id', 'quantity', 'procedures:procedure_id', '');
create trigger auditoria_upd after update on public.procedure_products
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', 'procedure_id,product_id', 'quantity', 'procedures:procedure_id', '');
create trigger auditoria_del after delete on public.procedure_products
  referencing old table as velhas
  for each statement execute function private.auditar('normal', 'procedure_id,product_id', 'quantity', 'procedures:procedure_id', '');

notify pgrst, 'reload schema';
