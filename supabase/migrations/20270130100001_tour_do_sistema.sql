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
