-- R49 (o Heitor, 28/11: "Informa depois, nas Movimentações (a proposta)"): a
-- bandeira do cartão se informa (ou se troca) depois do pagamento, na linha das
-- Movimentações (`informarBandeiraDoCartao`), e a Auditoria registra. O gatilho
-- de `financial_transactions` já registrava QUE a bandeira mudou (a coluna
-- entra em `colunas`), mas não guardava o valor: a frase não diria de qual para
-- qual (`fraseDaBandeiraInformada`, `lib/auditoria/frase.ts`).
--
-- Passa a ir na auditoria `cartao_bandeira` (uma das seis bandeiras ou nula —
-- sem dado pessoal). O resto da lista é a de 20261204400001, sem mudança. O que
-- já foi gravado não muda (a auditoria é imutável).

drop trigger if exists auditoria_ins on public.financial_transactions;
drop trigger if exists auditoria_upd on public.financial_transactions;
drop trigger if exists auditoria_del on public.financial_transactions;
create trigger auditoria_ins after insert on public.financial_transactions referencing new table as novas
  for each statement execute function private.auditar('normal', '', 'type,status,amount,payment_method,due_date,paid_at,category,is_paid,data_de_referencia,description,parcela_numero,parcela_total,cartao_vezes,fornecedor,nota_fiscal,sale_discount,loyalty_discount,cartao_bandeira', '', '');
create trigger auditoria_upd after update on public.financial_transactions referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', '', 'type,status,amount,payment_method,due_date,paid_at,category,is_paid,data_de_referencia,description,parcela_numero,parcela_total,cartao_vezes,fornecedor,nota_fiscal,sale_discount,loyalty_discount,cartao_bandeira', '', '');
create trigger auditoria_del after delete on public.financial_transactions referencing old table as velhas
  for each statement execute function private.auditar('normal', '', 'type,status,amount,payment_method,due_date,paid_at,category,is_paid,data_de_referencia,description,parcela_numero,parcela_total,cartao_vezes,fornecedor,nota_fiscal,sale_discount,loyalty_discount,cartao_bandeira', '', '');

notify pgrst, 'reload schema';
