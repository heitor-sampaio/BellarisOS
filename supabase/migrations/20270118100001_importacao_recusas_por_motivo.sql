-- R93 (o Heitor, 04/12): "Somente recusada não fica claro que foi recusada pq
-- já existia. Pode levar a pessoa a achar que é um erro e ficar tentando de
-- novo. Então pode usar o recusada, mas com motivo junto."
--
-- A lista das linhas recusadas (importacoes.erros, com o nome da pessoa) some
-- em 7 dias. A contagem por motivo, sem dado da pessoa, fica: é o que a
-- Auditoria ("2 recusadas: repetidas na planilha") e as Importações anteriores
-- leem. Gravada uma vez, ao terminar (lib/importacao/processar.ts); a
-- importação de antes fica com {} e diz só "recusada".
alter table public.importacoes
  add column if not exists recusas_por_motivo jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
