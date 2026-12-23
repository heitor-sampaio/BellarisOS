-- O aviso das novidades (o Heitor, 23/12: "seria bom", a avisar das novidades
-- quem já concluiu ou pulou o tour). Guarda até que novidade a pessoa já viu
-- (a data dela em apps/web/lib/tour/novidades.ts). Nulo = nenhuma ainda: vale o
-- dia em que ela entrou no sistema. Só o servidor lê e grava: nenhuma política nova.

alter table public.users
  add column if not exists novidades_vistas_ate date;

-- É andamento, como o do tour: fora da Auditoria (plataforma:AD-04). Troca de
-- trecho no corpo VIVO de private.auditar(), com a conferência da contagem (o
-- padrão de 20270130100001).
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
  'private.auditar()'::regprocedure,
  array[$t$'tour_estado', 'tour_parada'];$t$],
  array[$t$'tour_estado', 'tour_parada', 'novidades_vistas_ate'];$t$],
  array[1]
);

alter function private.auditar() set plan_cache_mode = force_generic_plan;

notify pgrst, 'reload schema';
