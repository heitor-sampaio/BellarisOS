-- D4 da 49ª simulação (2026-11-29; vendas-financeiro:FC-03, "o que os pontos
-- pagaram inteiro é um lançamento de R$ 0, mostrado como 'Sem forma
-- (pontos)'"; fidelidade:PD-03): a C10 pagou a limpeza toda com o voucher — o
-- lançamento de R$ 0,00, sem forma, com o voucher em `loyalty_discount` — e o
-- Fechamento do dia não tinha a linha. O Fechamento classifica PONTOS quando não
-- há forma e há pontos ou voucher, mas o `where r.amount <> 0` (desde
-- 20261021000016) descartava antes o lançamento de R$ 0: a linha nunca nascia.
--
-- Passa, além do que já passava, só o R$ 0 sem forma e com pontos ou voucher
-- que não é estorno — exatamente o PONTOS da classificação. Nenhum outro R$ 0
-- entra: o pago todo com desconto comercial (sem pontos), a cortesia e o estorno
-- seguem fora. O pagamento de R$ 0 desfeito ("Desfazer o pagamento") já sai de
-- `metrics_movimentos_pagos` (o estornado que se anula) e, o desfazer de outro
-- dia, chega como estorno (`estorno_de`), que fica fora. O total do dia não muda
-- (soma zero); a linha conta os lançamentos.
--
-- Troca de trecho no corpo VIVO (o de 20261221700001, conferido na produção em
-- 29/11: o trecho aparece uma vez); a migration para se a contagem não bater.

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
end
$f$;

select pg_temp.trocar_no_corpo(
  'public.metrics_fechamento_do_dia(uuid,uuid,timestamptz,timestamptz)'::regprocedure,
  array[
    $t$where r.amount <> 0$t$
  ],
  array[
    $t$where r.amount <> 0 or (r.payment_method is null and coalesce(r.loyalty_discount, 0) > 0 and r.estorno_de is null)$t$
  ],
  array[1]);

-- A conferência: a despesa no cartão da rede segue à parte (20261221700001).
do $c$
declare
  v_def text := pg_get_functiondef('public.metrics_fechamento_do_dia(uuid,uuid,timestamptz,timestamptz)'::regprocedure);
begin
  if position($t$when f.payment_method in ('CREDIT_CARD', 'DEBIT_CARD') then 'CARTAO'$t$ in v_def) = 0 then
    raise exception 'metrics_fechamento_do_dia sem a despesa no cartão à parte: confira 20261221700001';
  end if;
end
$c$;

notify pgrst, 'reload schema';
