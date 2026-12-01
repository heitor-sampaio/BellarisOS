-- R70 (o Heitor, 30/11: "Sem a ou o, somente 'cliente tem'"): as recusas de
-- saldo do crédito interno e dos pontos dizem "cliente tem", sem artigo. A
-- 20261231200001 (A13 da 52ª) tinha trocado "o cliente tem" por "a cliente
-- tem"; esta tira o artigo. O resto de cada mensagem (o quanto falta, o plural
-- dos pontos) fica como está.
--
-- Troca de trechos no corpo VIVO de cada função, com a conferência da contagem:
-- cada trecho é a mensagem inteira, e as vezes são as que a 20261231200001
-- deixou (o ajuste tem duas recusas: o saldo e o limite do registro).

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

-- O crédito interno.
select pg_temp.trocar_no_corpo('public.on_transaction_credit_use()'::regprocedure,
  array[$t$'Saldo de crédito interno insuficiente: a cliente tem R$ % e o pagamento é de R$ % (faltam R$ %).'$t$],
  array[$t$'Saldo de crédito interno insuficiente: cliente tem R$ % e o pagamento é de R$ % (faltam R$ %).'$t$],
  array[1]);

-- Os pontos.
select pg_temp.trocar_no_corpo('private.fidelidade_na_venda(uuid,uuid,uuid,uuid,jsonb,uuid,numeric)'::regprocedure,
  array[$t$'Saldo de pontos insuficiente: a cliente tem %.'$t$],
  array[$t$'Saldo de pontos insuficiente: cliente tem %.'$t$],
  array[1]);
select pg_temp.trocar_no_corpo('public.ajustar_pontos(uuid,uuid,uuid,integer,text,text)'::regprocedure,
  array[$t$'Saldo insuficiente: a cliente tem %.'$t$,
        $t$'O saldo passaria de 2.147.483.647 pontos (o limite do registro): a cliente tem %.'$t$],
  array[$t$'Saldo insuficiente: cliente tem %.'$t$,
        $t$'O saldo passaria de 2.147.483.647 pontos (o limite do registro): cliente tem %.'$t$],
  array[1, 1]);
select pg_temp.trocar_no_corpo('public.confirmar_pagamento_do_atendimento(uuid,uuid,uuid,text,jsonb)'::regprocedure,
  array[$t$'Saldo de pontos insuficiente: a cliente tem %.'$t$],
  array[$t$'Saldo de pontos insuficiente: cliente tem %.'$t$],
  array[1]);
select pg_temp.trocar_no_corpo('public.resgatar_recompensa(uuid,uuid,uuid,uuid,text)'::regprocedure,
  array[$t$'Saldo insuficiente: a recompensa custa % e a cliente tem %.'$t$],
  array[$t$'Saldo insuficiente: a recompensa custa % e cliente tem %.'$t$],
  array[1]);
select pg_temp.trocar_no_corpo('public.on_transaction_loyalty_earn()'::regprocedure,
  array[$t$'O saldo de pontos passaria de 2.147.483.647 (o limite do registro): a cliente tem %.'$t$],
  array[$t$'O saldo de pontos passaria de 2.147.483.647 (o limite do registro): cliente tem %.'$t$],
  array[1]);

notify pgrst, 'reload schema';
