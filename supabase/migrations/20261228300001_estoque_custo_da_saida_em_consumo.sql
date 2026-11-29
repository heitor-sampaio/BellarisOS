-- A6 da 49ª simulação (2026-11-29; ES-18, princípio 3): o custo da saída que
-- pega dois lotes.
--
-- O peeling da E13 tirou 2 ml do LOTE A (R$ 3,00/ml) e 5 ml do LOTE B
-- (R$ 3,40/ml, depois do "Corrigir custo"): R$ 23,00, R$ 3,2857/ml. O movimento
-- gravou R$ 3,2854857/ml (R$ 22,9984), e o Histórico disse "R$ 3,2855/ml".
--
-- O arredondamento não era do custo por embalagem. O lote guarda o saldo em
-- EMBALAGENS com 4 casas (`product_batches.quantity`): cada saída de 7 ml de um
-- frasco de 30 ml (0,23333… frasco) tirou 0,2333 do lote, e depois de quatro o
-- LOTE A tinha 0,0668 frasco — 2,004 ml — para os 2 ml que havia na prateleira.
-- `private.custo_da_saida_do_movimento` pesava cada lote pela embalagem que ele
-- cobria × o rendimento: (2,004 × 3,00 + 4,996 × 3,40) ÷ 7.
--
-- A conta passa a ser na unidade de CONSUMO, com 2 casas: o pedido
-- (round(p_embalagens × fator, 2)) e o que cada lote cobre
-- (round(lote × fator, 2)) — o que o Histórico e as Movimentações mostram de
-- cada lote ("Lote A: 2 ml · Lote B: 5 ml", `textoDasPartes`, 2 casas): (2 ×
-- 3,00 + 5 × 3,40) ÷ 7 = R$ 3,2857/ml. O lote que cobre a saída inteira dá o
-- custo dele, exato. A ordem dos lotes (o escolhido, depois o FEFO) e a baixa
-- do lote (`trg_lote_do_movimento`) não mudam: muda só o peso de cada custo. A
-- transferência usa a mesma conta (`custo_da_saida_pelos_lotes`).
--
-- Os movimentos já gravados NÃO se refazem (o da E13 segue com R$ 3,2855/ml):
-- o custo de uma saída é o que ela gravou, e o consumo, o lucro e a comissão
-- daquele dia já o leram. Decisão do Claude, 29/11.
--
-- Troca de trechos no corpo VIVO, com a conferência da contagem.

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
  'private.custo_da_saida_do_movimento(uuid,uuid,numeric,uuid,numeric)'::regprocedure,
  array[
    $t$v_resto   numeric;$t$,
    $t$v_fator := coalesce(v_fator, 1);$t$,
    $t$v_pedido := v_pedido - v_do_alvo;$t$,
    $t$v_soma := v_soma + v_do_alvo * v_fator * v_custo;$t$,
    $t$v_coberto := v_coberto + v_do_alvo * v_fator;$t$,
    $t$exit when v_pedido <= 0;$t$,
    $t$continue when v_lote.v_qtd <= 0;$t$,
    $t$v_tira := least(v_lote.v_qtd, v_pedido);$t$,
    $t$v_pedido := v_pedido - v_tira;$t$,
    $t$v_soma := v_soma + v_tira * v_fator * v_custo;$t$,
    $t$v_coberto := v_coberto + v_tira * v_fator;$t$,
    $t$v_resto := greatest(p_embalagens * v_fator - v_coberto, 0);$t$
  ],
  array[
    $t$v_resto   numeric;
  v_pedido_c numeric;   -- o pedido na unidade de consumo, com 2 casas (A6 da 49ª)
  v_tira_c   numeric;   -- o que o lote cobre, na unidade de consumo, com 2 casas$t$,
    $t$v_fator := coalesce(v_fator, 1);
  v_pedido_c := round(p_embalagens * v_fator, 2);$t$,
    $t$v_pedido := v_pedido - v_do_alvo;
      v_tira_c := least(round(v_do_alvo * v_fator, 2), v_pedido_c);
      v_pedido_c := v_pedido_c - v_tira_c;$t$,
    $t$v_soma := v_soma + v_tira_c * v_custo;$t$,
    $t$v_coberto := v_coberto + v_tira_c;$t$,
    $t$exit when v_pedido_c <= 0;$t$,
    $t$v_tira_c := least(round(v_lote.v_qtd * v_fator, 2), v_pedido_c);
    continue when v_tira_c <= 0;$t$,
    $t$v_pedido_c := v_pedido_c - v_tira_c;$t$,
    $t$$t$,
    $t$v_soma := v_soma + v_tira_c * v_custo;$t$,
    $t$v_coberto := v_coberto + v_tira_c;$t$,
    $t$v_resto := greatest(round(p_embalagens * v_fator, 2) - v_coberto, 0);$t$
  ],
  array[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
);

notify pgrst, 'reload schema';
