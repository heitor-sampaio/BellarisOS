-- D2 da 84ª simulação (2026-12-10; fidelidade:PD-03: "Pago todo com pontos, o
-- lançamento é de R$ 0,00, sem forma de pagamento"; vendas-financeiro:FC-03, a
-- linha "Sem forma (pontos)" do Fechamento do dia). A Nova venda paga toda com
-- o voucher e os pontos gravava o lançamento com a forma escolhida na tela:
-- "Pix R$ 0,00", e o Fechamento do dia não tinha a linha dos pontos. O
-- recebimento do atendimento já gravava sem forma.
--
-- `venda_com_fidelidade` (o produto, o pacote e o pré-pago com pontos ou
-- voucher) abate o que a fidelidade pagou do primeiro lançamento; quando ele
-- fica em R$ 0,00, sai a forma, as vezes, a bandeira e a maquininha — nada
-- entrou por elas. Vale qualquer que seja o meio que o navegador mandou.
--
-- Troca de trecho no corpo VIVO (o de 20261121000001); a migration para se a
-- contagem não bater.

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
end $f$;

select pg_temp.trocar_no_corpo('public.venda_com_fidelidade(uuid,text,jsonb,jsonb)'::regprocedure,
  array[$t$  return v_id;$t$],
  array[$t$  -- D2 da 84ª (PD-03): o lançamento que a fidelidade zerou fica sem forma.
  update public.financial_transactions
     set payment_method = null, cartao_vezes = null, cartao_bandeira = null, maquininha_id = null
   where id = v_tx and round(amount, 2) = 0 and payment_method is not null;
  return v_id;$t$],
  array[1]);

notify pgrst, 'reload schema';
