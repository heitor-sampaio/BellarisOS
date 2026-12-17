-- Duas pessoas do CRM com o mesmo telefone, uma com ficha e outra sem: a
-- mensagem nova cai na que tem ficha (o Heitor, 17/12, fora da lista:
-- "Corrigir"; Conferência 2, CR7).
--
-- A conversa nova acha a pessoa pelo identificador (`fn_conversa_ganha_contato`)
-- com `limit 1` sem ordem: com duas pessoas no mesmo telefone, o Postgres
-- devolvia a primeira que a leitura encontrasse, e a mensagem pela Caixa Dois
-- foi para a pessoa sem ficha. Agora a ordem é a pessoa com ficha, depois a
-- mais antiga (e o id, para empate): sempre a mesma.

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
  'public.fn_conversa_ganha_contato()'::regprocedure,
  array[
    $t$      and c.identifiers && ids
    limit 1;$t$
  ],
  array[
    $t$      and c.identifiers && ids
    order by (c.client_id is null), c.created_at, c.id
    limit 1;$t$
  ],
  array[1]
);

notify pgrst, 'reload schema';
