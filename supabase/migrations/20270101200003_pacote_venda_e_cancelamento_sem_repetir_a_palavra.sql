-- crm-inbox:OP-29 e princípio 7 (o nome certo), a mesma régua da A4 da 53ª
-- ("Comprou Pacote Pacote 3 limpezas"). Decisão do Claude, 30/11: onde o banco
-- escreve a palavra "pacote" antes do nome do pacote, ela não se repete quando o
-- nome já começa por ela — private.nome_de_pacote (20270101200002), a mesma
-- régua do nomeDePacote do app.
--
-- Aqui, duas descrições que o banco grava:
-- - a do lançamento da venda do pacote ("Pacote — Pacote 3 limpezas" vira
--   "Pacote 3 limpezas"; "Pacote — 3 peelings" segue igual), na venda simples e
--   na venda com a equipe;
-- - a nota do atendimento que sai do pacote cancelado ("O pacote Pacote 3
--   limpezas foi cancelado…" vira "O Pacote 3 limpezas foi cancelado…").
-- O trecho troca no corpo VIVO, com a contagem conferida; o resto da função fica.
-- O que já foi gravado fica como está (é o retrato). O "Cancelamento do pacote
-- “…”" (R43, nome entre aspas) não muda.
-- A descrição do acerto na conta da profissional mora na 20270101200004 (a
-- trava de 25/11 não deixa outro assunto nesta, que mexe no cancelamento).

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
  'public.pacote_vender(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, numeric)'::regprocedure,
  array[$t$'Pacote — ' || v_pac.name$t$],
  array[$t$private.nome_de_pacote(v_pac.name, 'Pacote —')$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.pacote_vender_com_equipe(uuid, uuid, uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, numeric)'::regprocedure,
  array[$t$'Pacote — ' || v_pac.name$t$],
  array[$t$private.nome_de_pacote(v_pac.name, 'Pacote —')$t$],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'public.pacote_cancelar_devolvendo(uuid, uuid, uuid, text, text, text, text, numeric, boolean, text, jsonb)'::regprocedure,
  array[$t$'O pacote ' || coalesce(v_nome, '') || ' foi cancelado$t$],
  array[$t$'O ' || private.nome_de_pacote(coalesce(v_nome, ''), 'pacote') || ' foi cancelado$t$],
  array[1]
);

notify pgrst, 'reload schema';
