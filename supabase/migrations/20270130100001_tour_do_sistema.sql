-- O tour do sistema (o Heitor, 14/12: "o resto é um tour pelo sistema, mostrando
-- e explicando as funcionalides, mas sem configurar nada"). Desenho em
-- docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md.
--
-- O estado é da PESSOA (um só nos dois portais): não visto, em andamento (com a
-- parada em que parou), concluído ou pulado. Só o servidor lê e grava (a action
-- `gravarTour`, pelo cliente de serviço): nenhuma política nova.

alter table public.users
  add column if not exists tour_estado text not null default 'nao_visto',
  add column if not exists tour_parada text;

alter table public.users drop constraint if exists users_tour_estado_valido;
alter table public.users add constraint users_tour_estado_valido
  check (tour_estado in ('nao_visto', 'em_andamento', 'concluido', 'pulado'));

-- O andamento do tour não entra na Auditoria (plataforma:AD-04: "O que só
-- registra andamento ... não entra"; a linha gravada é imutável, AD-09). As duas
-- colunas entram na lista que o gatilho ignora ANTES do backfill abaixo: sem
-- isso, ele gravaria uma linha por membro, e cada "Próximo" do tour outra.
-- Troca de trecho no corpo VIVO de private.auditar(), com a conferência da
-- contagem (o padrão de 20270109400001).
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
  array[$t$'portal_ultima_entrada_em', 'portal_ultima_unidade'];$t$],
  array[$t$'portal_ultima_entrada_em', 'portal_ultima_unidade',
                                           'tour_estado', 'tour_parada'];$t$],
  array[1]
);

alter function private.auditar() set plan_cache_mode = force_generic_plan;

-- Quem já usa o sistema de verdade não vê o tour sozinho (decisão do Claude, no
-- desenho): os membros das redes que não estão no teste grátis. As redes em
-- teste (as da campanha de 14/12) veem na próxima entrada. A Ajuda oferece a todos.
update public.users u
   set tour_estado = 'concluido'
  from public.tenants t
 where t.id = u.tenant_id
   and coalesce(t.plan_status, '') <> 'trial'
   and u.tour_estado = 'nao_visto';

notify pgrst, 'reload schema';
