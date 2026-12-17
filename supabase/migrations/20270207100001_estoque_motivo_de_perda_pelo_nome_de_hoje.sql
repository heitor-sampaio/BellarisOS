-- O motivo de perda renomeado diz o nome NOVO nas Movimentações (o Heitor,
-- 17/12, fora da lista: "Corrigir"). O motivo "Quebrou" renomeado para
-- "Quebrou no transporte" seguia "Quebrou" no Histórico do produto e no
-- relatório de Movimentações, que liam o nome GRAVADO no movimento. O
-- movimento guarda o id do motivo (`stock_movements.motivo_da_perda_id`): vale
-- o nome de hoje; o motivo excluído (o id vira nulo, `on delete set null`)
-- continua com o nome gravado — a mesma régua do `metrics_perdas`
-- (`coalesce(mp.nome, m.motivo_da_perda)`). O Histórico do produto faz o mesmo
-- no app (`motivoDaPerdaDeHoje`, `actions/stock.ts`).
--
-- Só o corpo muda (o retorno é o mesmo), pelo corpo vivo
-- (`pg_temp.trocar_no_corpo`).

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
  'public.metrics_movimentos_de_estoque(uuid, uuid[], timestamptz, timestamptz, integer, integer)'::regprocedure,
  array[
    $d$         -- O nome GRAVADO (o Histórico diz o mesmo; o motivo excluído continua aqui).
         m.motivo_da_perda,$d$
  ],
  array[
    $p$         -- O nome de HOJE, pelo id (o Heitor, 17/12): o renomeado diz o novo; o excluído, o gravado.
         coalesce((select mp.nome from public.estoque_motivos_de_perda mp where mp.id = m.motivo_da_perda_id), m.motivo_da_perda),$p$
  ],
  array[1]
);

notify pgrst, 'reload schema';
