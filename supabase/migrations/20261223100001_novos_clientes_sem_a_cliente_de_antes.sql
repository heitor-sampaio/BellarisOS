-- Os "Novos clientes" com a "Última visita" de antes do sistema (o Heitor,
-- 28/11, à R48: "Cliente de antes: o painel também não a conta como nova (a
-- lista já faz assim)").
--
-- A ficha importada só com a "Última visita" (sem o "Cliente desde") nascia
-- com o cadastro de hoje: a lista de Clientes não a marcava "Novo"
-- (`ehNovaNaLista`, lib/clientes/selo-novo.ts), mas o "Novos clientes" do
-- painel a contava (a simulação: o painel disse 3, a lista mostrou 2). As três
-- contas passam à régua da lista, do "Reativar clientes" e do público "sem
-- retorno" (migration 20261125000001):
--   least(coalesce(cliente_desde, created_at), ultima_visita_antes)
-- com o dia sem hora no fuso do recorte (na conta por unidade, o da unidade),
-- como o "cliente desde" já fazia. O least ignora o nulo: sem visita de antes,
-- nada muda.
--
-- Troca de trecho no corpo VIVO (pg_get_functiondef), com a conferência da
-- contagem — o padrão de 20261130100007. Assinaturas, permissões e o resto do
-- corpo (o recorte da rede, as tags, a vista pessoal) seguem como estão.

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

-- O painel (o cartão, as etapas dos quadros de clientes, os Relatórios, o Copilot).
select pg_temp.trocar_no_corpo(
  'public.metrics_core(uuid, uuid[], timestamptz, timestamptz, uuid, text[])'::regprocedure,
  array[$t$and coalesce(c.cliente_desde::timestamp at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids)), c.created_at) between p_from and p_to$t$],
  array[$t$and least(coalesce(c.cliente_desde::timestamp at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids)), c.created_at), c.ultima_visita_antes::timestamp at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids))) between p_from and p_to$t$],
  array[1]
);

-- A coluna "Novos" do ranking de unidades (na rede de uma unidade só).
select pg_temp.trocar_no_corpo(
  'public.metrics_by_branch(uuid, timestamptz, timestamptz)'::regprocedure,
  array[$t$and coalesce(c.cliente_desde::timestamp at time zone b.fuso, c.created_at) between p_from and p_to)$t$],
  array[$t$and least(coalesce(c.cliente_desde::timestamp at time zone b.fuso, c.created_at), c.ultima_visita_antes::timestamp at time zone b.fuso) between p_from and p_to)$t$],
  array[1]
);

-- O gráfico "Novos clientes ao longo do tempo".
select pg_temp.trocar_no_corpo(
  'public.metrics_new_clients_series(uuid, uuid[], timestamptz, timestamptz, text, uuid, text[])'::regprocedure,
  array[$t$select c.id, coalesce(c.cliente_desde::timestamp at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids)), c.created_at) as em$t$],
  array[$t$select c.id, least(coalesce(c.cliente_desde::timestamp at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids)), c.created_at), c.ultima_visita_antes::timestamp at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids))) as em$t$],
  array[1]
);

notify pgrst, 'reload schema';
