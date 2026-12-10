-- Depois da D2 da 80ª (20270126100001, o CPF no bloco 'agendamento'): confere que
-- `busca_universal` segue com o filtro dos dígitos finais antes de cada
-- `private.telefone_casa` (o adendo da D2 da 62ª; prova:
-- tests/telefone-casa-com-o-filtro-dos-digitos-finais.test.ts). O remendo da 80ª
-- se ancorou depois do filtro e o manteve; este troca cada trecho guardado por
-- ele mesmo, exigindo achar cada um uma vez — sem o filtro, a migration falha.
-- A função regravada é a mesma.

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
  'busca_universal(uuid,text,text[],uuid,uuid,uuid,integer)'::regprocedure,
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(l.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(cl.phone, q.v_dig))$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(l.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(cl.phone, q.v_dig))$t$
  ],
  array[1, 1, 1]
);

notify pgrst, 'reload schema';
