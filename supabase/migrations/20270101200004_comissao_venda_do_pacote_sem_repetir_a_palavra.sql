-- crm-inbox:OP-29 e princípio 7 (o nome certo), a mesma régua da A4 da 53ª
-- ("Comprou Pacote Pacote 3 limpezas"). Decisão do Claude, 30/11: a descrição
-- que o acerto da linha grava na comissão da venda do pacote dizia "Venda do
-- pacote Pacote 3 limpezas"; passa a "Venda do Pacote 3 limpezas" quando o nome
-- já começa pela palavra (private.nome_de_pacote, 20270101200002; "Venda do
-- pacote 3 peelings" segue igual). O trecho troca no corpo VIVO, com a contagem
-- conferida; o resto da função fica. O que já foi gravado fica (é o retrato).
-- Separada da 20270101200003 porque esta mexe na comissão, e aquela, no
-- cancelamento do pacote.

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
  'private.comissao_acertar_linha(uuid, text, uuid)'::regprocedure,
  array[$t$'Venda do pacote ' || sp.name$t$],
  array[$t$'Venda do ' || private.nome_de_pacote(sp.name, 'pacote')$t$],
  array[1]
);

notify pgrst, 'reload schema';
