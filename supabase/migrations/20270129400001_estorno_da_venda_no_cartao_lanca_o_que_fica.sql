-- R102 (o Heitor, 10/12: "A janela pede a forma do que fica (a proposta)").
-- A 20270129300001 (PR-08) fez o estorno da venda de produto levar o pago menos
-- o crédito interno já devolvido numa devolução de parte, do pagamento mais
-- recente para trás; o pagamento pego em parte passa por um "Estorno parcial".
-- No CARTÃO isso não existe (EX-06: "estorna-se o pagamento todo e lança-se de
-- novo o que fica, na forma escolhida"), e a função recusava — a venda ficava
-- sem estorno. Agora a janela do estorno da venda pede a forma do que fica (a
-- mesma escolha da devolução de parte, `p_novo` como em `produto_devolver_itens`)
-- e a função estorna o pagamento no cartão inteiro e lança de novo, pago, o que
-- fica (o que já tinha virado crédito interno e por isso não volta). Sem a
-- forma, a recusa de sempre. Nos outros casos, nada muda.
--
-- Parâmetro novo: DROP + CREATE do corpo VIVO com os trechos trocados (a
-- conferência da contagem de `pg_temp.trocar_no_corpo`), com a porta de sempre
-- (20261101000302: só o service_role).

create or replace function pg_temp.recriar_com_trocas(p_fn regprocedure, p_de text[], p_para text[], p_vezes int[])
returns void language plpgsql as $f$
declare
  d text := pg_get_functiondef(p_fn);
  quem text := (select format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.oid = p_fn);
  de text;
  i int;
  n int;
begin
  for i in 1 .. array_length(p_de, 1) loop
    -- O arquivo pode chegar com CRLF; o corpo gravado é LF.
    de := replace(p_de[i], chr(13), '');
    n := (length(d) - length(replace(d, de, ''))) / length(de);
    if n <> p_vezes[i] then
      raise exception 'trecho % de %: achado % vez(es), esperado %', i, p_fn, n, p_vezes[i];
    end if;
    d := replace(d, de, replace(p_para[i], chr(13), ''));
  end loop;
  execute 'drop function ' || quem;
  execute d;
end $f$;

select pg_temp.recriar_com_trocas(
  'public.produto_estornar_venda(uuid, uuid, text, text, boolean)'::regprocedure,
  array[
$t$p_voltou boolean)
 RETURNS uuid$t$,
$t$  v_pts        int;
begin
$t$,
$t$    elsif v_tx.payment_method::text in ('CREDIT_CARD', 'DEBIT_CARD') then
      raise exception 'No cartão, o estorno é do pagamento inteiro: estorne o pagamento inteiro e lance o que fica de novo.' using errcode = 'P0001';
    else
$t$
  ],
  array[
$t$p_voltou boolean, p_novo jsonb DEFAULT NULL::jsonb)
 RETURNS uuid$t$,
$t$  v_pts        int;
  v_fica       numeric;
  v_novo_metodo text := nullif(upper(trim(coalesce(p_novo ->> 'metodo', ''))), '');
  v_novo_vezes  int  := coalesce(nullif(p_novo ->> 'vezes', '')::int, 1);
begin
$t$,
$t$    elsif v_tx.payment_method::text in ('CREDIT_CARD', 'DEBIT_CARD') then
      -- R102: o cartão não se estorna em parte (EX-06). Volta inteiro, e o que
      -- fica (o que já virou crédito interno) entra de novo, pago, na forma
      -- escolhida — como na devolução de parte (`produto_devolver_itens`).
      if p_novo is null then
        raise exception 'No cartão, o estorno é do pagamento inteiro: estorne o pagamento inteiro e lance o que fica de novo.' using errcode = 'P0001';
      end if;
      if v_novo_metodo is null or v_novo_metodo not in ('CASH', 'PIX', 'DEBIT_CARD', 'CREDIT_CARD') then
        raise exception 'Diga a forma do pagamento do que fica.' using errcode = 'P0001';
      end if;
      if v_novo_vezes < 1 or v_novo_vezes > 1200 or (v_novo_metodo <> 'CREDIT_CARD' and v_novo_vezes <> 1) then
        raise exception 'As vezes no cartão vão de 1 a 1.200, só no crédito.' using errcode = 'P0001';
      end if;
      v_fica := round(v_tx.amount - v_resto, 2);
      perform public.estornar_transacao(v_tx.id, p_tenant, p_ator, v_motivo);
      insert into public.financial_transactions (
        branch_id, client_id, product_sale_id, type, category, description, amount,
        payment_method, cartao_vezes, cartao_bandeira, maquininha_id, is_paid, paid_at, created_by
      ) values (
        v_tx.branch_id, v_tx.client_id, p_venda, 'INCOME', v_tx.category,
        v_tx.description || ' — o que fica, lançado de novo no estorno', v_fica,
        v_novo_metodo::public."PaymentMethod",
        case when v_novo_metodo = 'CREDIT_CARD' and v_novo_vezes >= 2 then v_novo_vezes end,
        private.bandeira_do_cartao(v_novo_metodo, p_novo ->> 'bandeira'),
        case when v_novo_metodo in ('CREDIT_CARD', 'DEBIT_CARD') then nullif(p_novo ->> 'maquininha', '')::uuid end,
        true, now(), p_ator
      );
      v_resto := 0;
    else
$t$
  ],
  array[1, 1, 1]
);

revoke all on function public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb) to service_role;

notify pgrst, 'reload schema';
