-- O Heitor, 17/12, fora da lista (docs/para-o-heitor.md §82): criar a primeira
-- maquininha dizia "Editou" na Auditoria. A rede nasce com a "Maquininha" vazia
-- de fábrica (`private.maquininha_espelha_o_antigo`), e o "+ Adicionar
-- maquininha" da tela de Taxas PREENCHE essa (lib/financeiro/maquininha-de-fabrica.ts):
-- o banco vê um UPDATE. Para a frase saber que a de antes estava vazia, o gatilho
-- passa a guardar as taxas e o limite de vezes (antes e depois, quando mudam),
-- além do nome. A gravação de antes desta migration não os tem e segue "Editou"
-- (a auditoria não se altera). A frase: `preencheuADeFabrica` (lib/auditoria/frase.ts).
drop trigger if exists auditoria_ins on public.maquininhas;
drop trigger if exists auditoria_upd on public.maquininhas;
drop trigger if exists auditoria_del on public.maquininhas;
create trigger auditoria_ins after insert on public.maquininhas
  referencing new table as novas
  for each statement execute function private.auditar('normal', 'nome', 'taxas,max_vezes', '', '');
create trigger auditoria_upd after update on public.maquininhas
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', 'nome', 'taxas,max_vezes', '', '');
create trigger auditoria_del after delete on public.maquininhas
  referencing old table as velhas
  for each statement execute function private.auditar('normal', 'nome', 'taxas,max_vezes', '', '');

notify pgrst, 'reload schema';
