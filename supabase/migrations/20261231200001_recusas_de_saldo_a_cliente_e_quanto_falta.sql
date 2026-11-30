-- 52ª simulação (30/11), a área do crédito interno e das recusas de saldo.
--
-- A5 (CI-04 do catálogo de Vendas e financeiro, princípio 3): pagar com crédito
-- interno sem saldo que cubra era recusado com "Saldo de crédito interno
-- insuficiente: o cliente tem R$ 0,00." — sem o quanto falta. A recusa diz o
-- saldo, o pagamento e o que falta (a tela de cobrança já diz o mesmo).
--
-- A13 (vocabulário; decisão do Claude, 30/11): as recusas de saldo da
-- fidelidade e do crédito diziam "o cliente tem"; o resto do sistema fala "a
-- cliente" (a ficha, as telas de cobrança).
--
-- A8, o lado do crédito (princípio 7): no estorno da venda de crédito com o
-- pagamento inteiro estornado (no cartão, o único caminho), o pagamento do usado
-- nascia "Crédito interno — o usado, lançado de novo no estorno" — texto interno,
-- que a cliente lê no app. Passa a "Crédito interno — parte usada da compra de
-- 12/11" (o dia do pagamento original, no relógio da unidade). Os lançamentos já
-- gravados ficam como estão (são o retrato do que foi feito).
--
-- O plural dos pontos e o cancelamento do pacote: ver os blocos no fim.
--
-- Troca de trechos no corpo VIVO de cada função, com a conferência da contagem.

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

-- A5 e A13: o crédito interno — a cliente, o saldo, o pagamento e o que falta.
select pg_temp.trocar_no_corpo(
  'public.on_transaction_credit_use()'::regprocedure,
  array[$t$    raise exception 'Saldo de crédito interno insuficiente: o cliente tem R$ %.',
      replace(to_char(v_saldo, 'FM999999990.00'), '.', ',')$t$],
  array[$t$    raise exception 'Saldo de crédito interno insuficiente: a cliente tem R$ % e o pagamento é de R$ % (faltam R$ %).',
      translate(to_char(greatest(v_saldo, 0), 'FM999,999,999,990.00'), ',.', '.,'),
      translate(to_char(new.amount, 'FM999,999,999,990.00'), ',.', '.,'),
      translate(to_char(new.amount - greatest(v_saldo, 0), 'FM999,999,999,990.00'), ',.', '.,')$t$],
  array[1]
);

-- A13: os pontos — "a cliente tem".
select pg_temp.trocar_no_corpo('private.fidelidade_na_venda(uuid,uuid,uuid,uuid,jsonb,uuid,numeric)'::regprocedure,
  array['o cliente tem'], array['a cliente tem'], array[1]);
select pg_temp.trocar_no_corpo('public.ajustar_pontos(uuid,uuid,uuid,integer,text,text)'::regprocedure,
  array['o cliente tem'], array['a cliente tem'], array[2]);
select pg_temp.trocar_no_corpo('public.confirmar_pagamento_do_atendimento(uuid,uuid,uuid,text,jsonb)'::regprocedure,
  array['o cliente tem'], array['a cliente tem'], array[1]);
select pg_temp.trocar_no_corpo('public.resgatar_recompensa(uuid,uuid,uuid,uuid,text)'::regprocedure,
  array['o cliente tem'], array['a cliente tem'], array[1]);
select pg_temp.trocar_no_corpo('public.on_transaction_loyalty_earn()'::regprocedure,
  array['o cliente tem'], array['a cliente tem'], array[1]);

-- A8 (o crédito): o pagamento do usado diz o que é.
select pg_temp.trocar_no_corpo(
  'public.credito_estornar_venda(uuid,uuid,uuid,text,text,numeric,boolean,text,jsonb,text)'::regprocedure,
  array[$t$v_tx.description || ' — o usado, lançado de novo no estorno', v_fica,$t$],
  array[$t$v_tx.description || ' — parte usada da compra de '
        || to_char(coalesce(v_tx.paid_at, v_tx.created_at) at time zone public.fuso_da_unidade(v_tx.branch_id), 'DD/MM'), v_fica,$t$],
  array[1]
);

-- O plural dos pontos (decisão do Claude, 30/11): "% pontos" saía com o número
-- que viesse — "1 pontos". O 1 sai no singular, como no app (formatarPontos).
-- Roda depois da troca do A13 (o corpo já diz "a cliente tem").
select pg_temp.trocar_no_corpo('public.on_transaction_loyalty_earn()'::regprocedure,
  array[$t$a cliente tem % pontos.',
      public.saldo_de_pontos(new.client_id) using$t$],
  array[$t$a cliente tem %.',
      (select s || case when s = 1 then ' ponto' else ' pontos' end from public.saldo_de_pontos(new.client_id) s) using$t$],
  array[1]);
select pg_temp.trocar_no_corpo('public.ajustar_pontos(uuid,uuid,uuid,integer,text,text)'::regprocedure,
  array[$t$a cliente tem % pontos.', v_saldo using$t$,
        $t$a cliente tem % pontos.',
      public.saldo_de_pontos(p_cliente) using$t$],
  array[$t$a cliente tem %.', v_saldo || case when v_saldo = 1 then ' ponto' else ' pontos' end using$t$,
        $t$a cliente tem %.',
      (select s || case when s = 1 then ' ponto' else ' pontos' end from public.saldo_de_pontos(p_cliente) s) using$t$],
  array[1, 1]);
select pg_temp.trocar_no_corpo('public.confirmar_pagamento_do_atendimento(uuid,uuid,uuid,text,jsonb)'::regprocedure,
  array[$t$'O mínimo para usar pontos é % pontos.', v_cfg.redeem_min_points using$t$,
        $t$a cliente tem % pontos.', greatest(v_saldo, 0) using$t$,
        $t$', com ' || v_pontos || ' pontos (R$ ' ||$t$],
  array[$t$'O mínimo para usar pontos é %.', v_cfg.redeem_min_points || case when v_cfg.redeem_min_points = 1 then ' ponto' else ' pontos' end using$t$,
        $t$a cliente tem %.', greatest(v_saldo, 0) || case when greatest(v_saldo, 0) = 1 then ' ponto' else ' pontos' end using$t$,
        $t$', com ' || v_pontos || case when v_pontos = 1 then ' ponto' else ' pontos' end || ' (R$ ' ||$t$],
  array[1, 1, 1]);
select pg_temp.trocar_no_corpo('public.resgatar_recompensa(uuid,uuid,uuid,uuid,text)'::regprocedure,
  array[$t$'Saldo insuficiente: a recompensa custa % pontos e a cliente tem %.', v_rec.points_cost, greatest(v_saldo, 0)$t$],
  array[$t$'Saldo insuficiente: a recompensa custa % e a cliente tem %.',
      v_rec.points_cost || case when v_rec.points_cost = 1 then ' ponto' else ' pontos' end,
      greatest(v_saldo, 0) || case when greatest(v_saldo, 0) = 1 then ' ponto' else ' pontos' end$t$],
  array[1]);
select pg_temp.trocar_no_corpo('private.fidelidade_na_venda(uuid,uuid,uuid,uuid,jsonb,uuid,numeric)'::regprocedure,
  array[$t$a cliente tem % pontos.', greatest(v_saldo, 0) using$t$,
        $t$'O mínimo para usar pontos é % pontos.', v_cfg.redeem_min_points using$t$],
  array[$t$a cliente tem %.', greatest(v_saldo, 0) || case when greatest(v_saldo, 0) = 1 then ' ponto' else ' pontos' end using$t$,
        $t$'O mínimo para usar pontos é %.', v_cfg.redeem_min_points || case when v_cfg.redeem_min_points = 1 then ' ponto' else ' pontos' end using$t$],
  array[1, 1]);

-- A8 (o pacote e o plano): no cancelamento do PACOTE ou do PLANO com o pagamento
-- inteiro estornado, o pagamento do usado nascia "— o usado, lançado de novo no
-- cancelamento" — texto interno, que a cliente lê no app e no extrato. Ganha o
-- nome da venda de crédito. A função é a mesma dos dois (p_pacote, p_plano).
select pg_temp.trocar_no_corpo(
  'private.cancelamento_dinheiro(uuid,uuid,uuid,numeric,boolean,text,text,jsonb,text,text,text,text,uuid,uuid)'::regprocedure,
  array[$t$v_tx.description || ' — o usado, lançado de novo no cancelamento', v_fica,$t$],
  array[$t$v_tx.description || ' — parte usada da compra de '
            || to_char(coalesce(v_tx.paid_at, v_tx.created_at) at time zone public.fuso_da_unidade(v_tx.branch_id), 'DD/MM'), v_fica,$t$],
  array[1]
);

notify pgrst, 'reload schema';
