-- D2 da 56ª simulação (PA-17 e DP-10, princípio 3): o crédito interno do plano
-- cancelado com uma sessão que sobrou dizia "Cancelamento do plano “Peelings
-- Gertrud” (1 sessões)", e o Histórico da mesma ficha, "1 sessão cancelada". O
-- plural era fixo na descrição, no plano e no pacote: com uma, "(1 sessão)";
-- com mais, "(2 sessões)". Só a descrição do crédito novo; o que já foi
-- gravado fica como está. Nada da conta muda: só o texto.
--
-- Troca de trecho no corpo VIVO das duas funções (pg_get_functiondef), com a
-- conferência da contagem (uma vez cada), como em 20261221400001.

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

select pg_temp.trocar_no_corpo(
  'public.plano_cancelar_devolvendo(uuid,uuid,uuid,text,text,text,text,numeric,boolean,text,jsonb)'::regprocedure,
  array[$t$'” (' || v_restantes || ' sessões)'$t$],
  array[$t$'” (' || v_restantes || case when v_restantes = 1 then ' sessão)' else ' sessões)' end$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.pacote_cancelar_devolvendo(uuid,uuid,uuid,text,text,text,text,numeric,boolean,text,jsonb)'::regprocedure,
  array[$t$'” (' || v_restantes || ' sessões)'$t$],
  array[$t$'” (' || v_restantes || case when v_restantes = 1 then ' sessão)' else ' sessões)' end$t$],
  array[1]
);

notify pgrst, 'reload schema';
