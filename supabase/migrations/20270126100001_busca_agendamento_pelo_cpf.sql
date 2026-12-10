-- D2 da 80ª simulação (busca:BA-01, BA-03, TE-01, TE-03): a busca do topo achava
-- a cliente pelos dígitos do CPF, com e sem máscara, mas sem o "Próximos
-- agendamentos" que o nome e o telefone trazem para a mesma cliente — o bloco
-- 'agendamento' de `busca_universal` comparava o nome e o telefone, e não o
-- documento. Agora compara, pela mesma regra da cliente (os dígitos do termo
-- contidos nos dígitos do documento). Pelo CPF só para quem tem as Clientes
-- (AL-01): sem o tipo 'cliente' em `p_tipos`, o documento não entra.
--
-- Remendo no corpo (o padrão de 20270111200002): troca UM trecho, conferido.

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
    $t$and private.telefone_casa(cl.phone, q.v_dig))$t$
  ],
  array[
    $t$and private.telefone_casa(cl.phone, q.v_dig))
          or (q.v_dig is not null and 'cliente' = any(p_tipos)
              and regexp_replace(coalesce(cl.document, ''), '\D', '', 'g') like '%' || q.v_dig || '%')$t$
  ],
  array[1]
);

notify pgrst, 'reload schema';
