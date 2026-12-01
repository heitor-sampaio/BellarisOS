-- A4 da 53ª simulação (crm-inbox:OP-29; princípio 7, o nome certo): o card e a
-- linha do tempo da oportunidade diziam "Comprou Pacote Pacote 3 limpezas". O
-- banco põe "Pacote " na frente do nome do pacote, e o nome já começava por
-- "Pacote". Decisão do Claude, 30/11: a palavra não se repete quando o nome já
-- começa por ela (sem diferença de maiúscula); sem nome, fica "Pacote " como antes.
--
-- O nome mora em private.nome_de_pacote (a palavra do lugar no segundo
-- argumento: "Pacote" no título, "pacote" no meio da frase; nulo dá nulo, por
-- isso as chamadas mantêm o coalesce de antes), e as quatro funções que o escreviam
-- trocam o trecho no corpo VIVO (com a contagem conferida): o sinal do quadro, o
-- dos clientes, os fatos da cliente (a compra e o cancelamento) e o gatilho que
-- grava o fato da compra. O fato já gravado fica como está — é o retrato.

create or replace function private.nome_de_pacote(p_nome text, p_palavra text default 'Pacote')
returns text
language sql immutable strict
set search_path = ''
as $f$
  select case
    when p_nome ~* '^\s*pacote(\s|$)' then p_nome
    else p_palavra || ' ' || p_nome
  end
$f$;

revoke execute on function private.nome_de_pacote(text, text) from public, anon, authenticated;
grant execute on function private.nome_de_pacote(text, text) to service_role;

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
  'public.crm_sinais_do_quadro(uuid, uuid[])'::regprocedure,
  array[$t$'Pacote ' || coalesce(sp.name, '')$t$],
  array[$t$private.nome_de_pacote(coalesce(sp.name, ''))$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.crm_sinais_dos_clientes(uuid, uuid[])'::regprocedure,
  array[$t$'Pacote ' || coalesce(sp.name, '')$t$],
  array[$t$private.nome_de_pacote(coalesce(sp.name, ''))$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.crm_fatos_da_cliente(uuid, uuid, timestamptz)'::regprocedure,
  array[$t$'Pacote ' || coalesce(sp.name, '')$t$],
  array[$t$private.nome_de_pacote(coalesce(sp.name, ''))$t$],
  array[2]
);

select pg_temp.trocar_no_corpo(
  'private.lead_cliente_comprou_pacote()'::regprocedure,
  array[$t$'Pacote ' || coalesce((select sp.name from public.service_packages sp where sp.id = new.package_id), '')$t$],
  array[$t$private.nome_de_pacote(coalesce((select sp.name from public.service_packages sp where sp.id = new.package_id), ''))$t$],
  array[1]
);

notify pgrst, 'reload schema';
