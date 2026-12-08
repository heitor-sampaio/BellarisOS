-- D6 da 73ª simulação (2026-12-08; decisão do Claude A10 da 52ª e D4 da 68ª,
-- pela PL-19 do Atendimento e pelo princípio 3): o plano sem nome dado pela rede
-- se chama pelos procedimentos dele. A lista do relatório de Vendas dizia
-- "Plano de tratamento · 2 sessões": a metrics_vendas montava a descrição com o
-- nome cru. Passa a usar private.nome_do_plano, a régua de `nomeDoPlano`
-- (`apps/web/lib/plano-de-tratamento/nome.ts`), que o extrato das comissões já
-- usa. Troca de trecho no corpo VIVO, com a conferência da contagem.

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
  array[$t$'PLANO', rec.em, coalesce(nullif(btrim(tp.name), ''), 'Plano de tratamento'),$t$],
  array[$t$'PLANO', rec.em, private.nome_do_plano(tp.id, tp.name),$t$],
  array[1]
);

notify pgrst, 'reload schema';
