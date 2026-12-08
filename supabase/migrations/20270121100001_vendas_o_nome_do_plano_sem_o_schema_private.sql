-- D1 da 74ª simulação (2026-12-08): a aba Vendas dos Relatórios dava "Algo deu
-- errado" para todo mundo. A 20270120100001 (D6 da 73ª) pôs
-- private.nome_do_plano no corpo de public.metrics_vendas, que é `language sql`
-- e roda com o papel de quem chama; o service_role não tem USAGE no schema
-- private, e a função quebrava ao montar ("permission denied for schema
-- private"), com plano ou sem plano. A regra do nome continua a mesma (a de
-- `nomeDoPlano`, `apps/web/lib/plano-de-tratamento/nome.ts`): vai escrita dentro
-- da própria metrics_vendas, só com tabelas de public. O schema private segue
-- fechado ao service_role.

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
  'public.metrics_vendas(uuid,uuid[],timestamp with time zone,timestamp with time zone,uuid)'::regprocedure,
  array[$t$'PLANO', rec.em, private.nome_do_plano(tp.id, tp.name),$t$],
  array[$t$'PLANO', rec.em, (
    with nd_itens as (
      select btrim(nd_pr.name) as nome,
             row_number() over (order by coalesce(nd_s.sort_order, 0), coalesce(nd_p.sort_order, 0), nd_p.id) as i
        from public.treatment_plan_sessions nd_s
        join public.treatment_plan_session_procedures nd_p on nd_p.session_id = nd_s.id
        join public.procedures nd_pr on nd_pr.id = nd_p.procedure_id
       where nd_s.plan_id = tp.id
         and btrim(coalesce(nd_pr.name, '')) <> ''
    ), nd_unicos as (
      select nome, min(i) as i from nd_itens group by nome
    ), nd_ordenados as (
      select nome, row_number() over (order by i) as n, count(*) over () as total from nd_unicos
    )
    select case
      when btrim(coalesce(tp.name, '')) <> '' and btrim(tp.name) <> 'Plano de tratamento' then btrim(tp.name)
      else coalesce(
        (select string_agg(nome, ' + ' order by n)
                || case when max(total) > 3 then ' + ' || (max(total) - 3)::text || ' mais' else '' end
           from nd_ordenados where n <= 3),
        'Plano de tratamento')
    end
  ),$t$],
  array[1]
);

notify pgrst, 'reload schema';
