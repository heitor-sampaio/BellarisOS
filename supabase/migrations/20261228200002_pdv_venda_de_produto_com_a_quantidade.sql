-- A3 da 49ª simulação (2026-11-29; vendas-financeiro:PR-04, a descrição
-- "2× Sérum …"; indicadores:VE-07, "a venda de produto mostra a quantidade em
-- embalagens ('3× Sérum')"): na lista das vendas do PDV, a de 2 Sérum aparecia
-- só como "Sérum hidratante". A descrição da venda se grava só no kit
-- (`product_sales.descricao`), e a venda de um produto caía no nome dele.
--
-- Decisão do Claude, 29/11: a venda de um produto diz a quantidade vendida
-- ("2× Sérum hidratante"; "1× …" também), como a do pré-pago na mesma função
-- ("3× Limpeza") e a do kit ("1× Sérum + 1× Protetor"). A comanda segue com o
-- vendido (a devolução de parte tem a linha dela, D9 da 29ª).
--
-- Troca de trecho no corpo VIVO de `pdv_comandas` (o de 20261121000001 com as
-- trocas de 20261122600001, 20261130100003, 20261202200001, 20261205200001 e
-- 20261221300001, conferido na produção em 29/11: o trecho aparece uma vez); a
-- migration para se a contagem não bater.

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
end
$f$;

select pg_temp.trocar_no_corpo(
  'public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure,
  array[
    $t$coalesce(nullif(s.descricao, ''), p.name)$t$
  ],
  array[
    $t$coalesce(nullif(s.descricao, ''), s.quantity || '× ' || p.name)$t$
  ],
  array[1]);

-- A conferência: o resto do corpo segue o de antes — as formas com a maquininha
-- (`20261130100003`), as da venda e do plano no crediário (`20261202200001`), a
-- venda de produto devolvida em parte valendo o que ficou (`20261205200001`, que
-- tirou o valor inteiro da venda) e o "Crédito interno" (`20261221300001`).
do $c$
declare
  v_def text := pg_get_functiondef('public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure);
begin
  if position($t$'maquininha', x.maquininha$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem a maquininha nas formas: confira 20261130100003';
  end if;
  if position($t$where s.origem in ('VENDA', 'PLANO') and coalesce(s.v_forma, '') <> 'A_RECEBER'$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem as formas da venda e do plano: confira 20261202200001';
  end if;
  if position($t$ps.price - coalesce(ps.valor_devolvido, 0)$t$ in v_def) = 0
     or position($t$when 'VENDA' then coalesce(s.v_valor, 0)$t$ in v_def) > 0 then
    raise exception 'pdv_comandas sem o devolvido na venda de produto: confira 20261205200001';
  end if;
  if position($t$then 'Crédito interno'$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o nome "Crédito interno" na venda de crédito';
  end if;
  if position($t$s.quantity || '× ' || p.name$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem a quantidade na venda de um produto';
  end if;
end
$c$;

notify pgrst, 'reload schema';
