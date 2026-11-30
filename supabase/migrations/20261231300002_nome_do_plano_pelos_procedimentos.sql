-- A10 da 52ª simulação (2026-11-30; PL-19 do Atendimento, CQ-13 das Comissões,
-- princípio 3): o plano criado sem nome nasce "Plano de tratamento"
-- (`createTreatmentPlan`), e o extrato das comissões dizia "Venda do plano
-- Plano de tratamento" — sem dizer qual. Sem um nome dado pela rede, o plano se
-- chama pelos procedimentos dele, na ordem das sessões e dos procedimentos, sem
-- repetir; até três, depois "+ N mais" — a régua de `nomeDoPlano` /
-- `nomeDosProcedimentos` (`apps/web/lib/plano-de-tratamento/nome.ts`), que
-- Tratamentos usa. Troca de trecho no corpo VIVO de comissoes_extrato_com_regra,
-- com a conferência da contagem.

create or replace function private.nome_do_plano(p_plano uuid, p_nome text)
returns text
language sql
stable
set search_path to ''
as $function$
  with itens as (
    select btrim(pr.name) as nome,
           row_number() over (order by coalesce(s.sort_order, 0), coalesce(p.sort_order, 0), p.id) as i
      from public.treatment_plan_sessions s
      join public.treatment_plan_session_procedures p on p.session_id = s.id
      join public.procedures pr on pr.id = p.procedure_id
     where s.plan_id = p_plano
       and btrim(coalesce(pr.name, '')) <> ''
  ), unicos as (
    select nome, min(i) as i from itens group by nome
  ), ordenados as (
    select nome, row_number() over (order by i) as n, count(*) over () as total from unicos
  )
  select case
    when btrim(coalesce(p_nome, '')) <> '' and btrim(p_nome) <> 'Plano de tratamento' then btrim(p_nome)
    else coalesce(
      (select string_agg(nome, ' + ' order by n)
              || case when max(total) > 3 then ' + ' || (max(total) - 3)::text || ' mais' else '' end
         from ordenados where n <= 3),
      'Plano de tratamento')
  end
$function$;

revoke execute on function private.nome_do_plano(uuid, text) from public, anon, authenticated;
grant execute on function private.nome_do_plano(uuid, text) to service_role;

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

-- O título da linha da venda do plano (o "procedimento" dela) e a coluna `plano`.
select pg_temp.trocar_no_corpo(
  'public.comissoes_extrato_com_regra(uuid,uuid[],timestamp with time zone,timestamp with time zone,uuid,text[])'::regprocedure,
  array[$t$sp.name, tp.name),$t$,
        $t$l.base_com_pontos, tp.name,$t$],
  array[$t$sp.name, private.nome_do_plano(tp.id, tp.name)),$t$,
        $t$l.base_com_pontos, private.nome_do_plano(tp.id, tp.name),$t$],
  array[1, 1]
);

notify pgrst, 'reload schema';
