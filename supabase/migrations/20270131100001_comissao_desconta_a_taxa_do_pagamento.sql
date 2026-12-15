-- A comissão desconta a taxa que o PAGAMENTO teve (Conferência 2, etapa 4,
-- 2026-12-15; vendas-financeiro:MQ-14: "Cada lançamento guarda a taxa que
-- tinha quando foi feito: trocar a taxa da maquininha não muda o passado";
-- comissoes:CT-01, CT-05).
--
-- `private.comissao_conta_detalhe` e `private.comissao_base_do_pagamento`
-- refaziam a taxa pelo cadastro de HOJE (`private.comissao_taxa_pct`): o
-- pacote de R$ 1.000 pago no Pix a 2%, com a taxa do Pix trocada depois para
-- 10%, tirava 10% da sessão seguinte (comissão R$ 45, e não R$ 49) — e o
-- acerto de uma linha já liberada lançava a diferença. O caixa, o DRE e o
-- Fechamento já partem da taxa gravada no lançamento
-- (`financial_transactions.taxa_pct_retrato`, 20261124600002, VF2-02); a
-- comissão ficou de fora.
--
-- Agora as duas leem o retrato, e o cadastro de hoje fica só de reserva para o
-- lançamento sem ele (o que ainda não foi pago). Nada se recalcula aqui: o
-- lançamento de comissão já gravado fica como está.
--
-- E a taxa é só a do que passou pela maquininha ou pelo Pix (CT-04: "a taxa de
-- cada parte desconta da parte dela… a forma sem taxa não desconta nada"). Com
-- "Sobre o preço", os pontos e o voucher ficam na base, e a média, pesada só
-- pelo dinheiro, tirava a taxa deles também: no pacote de R$ 900 pago com
-- R$ 700 no Pix a 2% e R$ 200 em pontos saíam R$ 18, e a taxa foi R$ 14. Eles
-- agora entram no peso, com taxa zero. Com "Sobre o valor pago" já estão fora
-- da base, e nada muda.
--
-- Troca de trecho no corpo VIVO de cada função; a migration para se a contagem
-- não bater.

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

-- O avulso e as vendas (pacote, plano, pré-pago, produto): a mesma média.
select pg_temp.trocar_no_corpo(
  'private.comissao_conta_detalhe(uuid)'::regprocedure,
  array[$t$private.comissao_taxa_pct(v_l.tenant_id, f.payment_method::text,
                   coalesce(f.cartao_vezes, 1), f.cartao_bandeira, f.maquininha_id)$t$],
  array[$t$coalesce(f.taxa_pct_retrato, private.comissao_taxa_pct(v_l.tenant_id, f.payment_method::text,
                   coalesce(f.cartao_vezes, 1), f.cartao_bandeira, f.maquininha_id))$t$],
  array[2]);

-- Os pontos e o voucher no peso da média: o avulso, as vendas e o que ainda se deve.
select pg_temp.trocar_no_corpo(
  'private.comissao_conta_detalhe(uuid)'::regprocedure,
  array[
    $t$/ sum(f.amount) filter (where f.amount > 0 and (f.is_paid or v_l.modo = 'INTEGRAL'))$t$,
    $t$/ (sum(f.amount) + case when v_l.modo = 'INTEGRAL' then$t$,
    $t$select sum(o.amount) from public.financial_transactions o$t$],
  array[
    $t$/ (sum(f.amount) filter (where f.amount > 0 and (f.is_paid or v_l.modo = 'INTEGRAL'))
                + case when v_l.modo is distinct from 'PAGAMENTO' and v_l.base_com_pontos is distinct from 'VALOR_PAGO'
                       then coalesce(sum(f.loyalty_discount) filter (where f.is_paid or v_l.modo = 'INTEGRAL'), 0) else 0 end)$t$,
    $t$/ (sum(f.amount)
                + case when v_l.modo is distinct from 'PAGAMENTO' and v_l.base_com_pontos is distinct from 'VALOR_PAGO'
                       then coalesce(sum(f.loyalty_discount), 0) else 0 end
                + case when v_l.modo = 'INTEGRAL' then$t$,
    $t$select sum(o.amount + case when v_l.base_com_pontos is distinct from 'VALOR_PAGO'
                                        then coalesce(o.loyalty_discount, 0) else 0 end) from public.financial_transactions o$t$],
  array[1, 1, 1]);

-- O extrato do lançamento antigo, sem a base guardada, que refaz a conta do pagamento.
select pg_temp.trocar_no_corpo(
  'private.comissao_base_do_pagamento(uuid, uuid)'::regprocedure,
  array[
    $t$private.comissao_taxa_pct(v_l.tenant_id, f.payment_method::text,
                 coalesce(f.cartao_vezes, 1), f.cartao_bandeira, f.maquininha_id)$t$,
    $t$/ sum(f.amount) filter (where f.amount > 0)$t$,
    $t$private.comissao_taxa_pct(v_l.tenant_id, v_f.payment_method::text,
                coalesce(v_f.cartao_vezes, 1), v_f.cartao_bandeira, v_f.maquininha_id)$t$],
  array[
    $t$coalesce(f.taxa_pct_retrato, private.comissao_taxa_pct(v_l.tenant_id, f.payment_method::text,
                 coalesce(f.cartao_vezes, 1), f.cartao_bandeira, f.maquininha_id))$t$,
    $t$/ (sum(f.amount) filter (where f.amount > 0)
              + case when v_l.modo is distinct from 'PAGAMENTO' and v_l.base_com_pontos is distinct from 'VALOR_PAGO'
                     then coalesce(sum(f.loyalty_discount), 0) else 0 end)$t$,
    $t$case when v_f.amount = 0 then 0
              else coalesce(v_f.taxa_pct_retrato, private.comissao_taxa_pct(v_l.tenant_id, v_f.payment_method::text,
                coalesce(v_f.cartao_vezes, 1), v_f.cartao_bandeira, v_f.maquininha_id)) end$t$],
  array[1, 1, 1]);

notify pgrst, 'reload schema';
