-- D6 da 50ª simulação (2026-11-29; decisão do Claude, 29/11, pelos princípios
-- 3 e 4 e pela CT-04 de Comissões): o previsto da comissão que AGUARDA o
-- pagamento integral descontava a taxa da forma que entrou sobre o valor
-- INTEIRO. A D13 — R$ 150, entrada de R$ 50 no Pix a 0,8% e R$ 100 a receber —
-- ficava com base R$ 148,80 (− R$ 1,20) e previsto R$ 44,64, quando o Pix
-- cobrado foi R$ 0,40 (base R$ 149,60, previsto R$ 44,88). A taxa da base é a
-- média das taxas das formas, pesada pelo valor de cada uma (CT-04), e a média
-- só olhava o que já tinha sido pago: os R$ 100 sem forma herdavam a taxa do
-- Pix — um número chutado (princípio 4).
--
-- Agora, na linha INTEGRAL, o que ainda está em aberto (o crediário, o a
-- receber) entra no PESO da média com 0%: ainda não tem forma, não tem taxa.
-- Quando ele entra, ganha a forma e a taxa dela, e a comissão se refaz.
--   - Pago tudo, não há nada em aberto: a conta é a de sempre, ao centavo
--     (nenhuma comissão lançada muda).
--   - Com algo em aberto, a linha INTEGRAL ainda não liberou (alvo 0): muda só
--     o previsto que o extrato mostra.
--   - As linhas de antes (ATENDIMENTO, PAGAMENTO) guardam a conta delas: o
--     passado não se reescreve (docs/regras/comissoes.md §9.7).
-- Vale no avulso e nas vendas (pacote, plano, pré-pago, produto): o mesmo
-- previsto, a mesma regra.
--
-- Troca de trecho no corpo VIVO de private.comissao_conta_detalhe (conferido
-- na produção em 29/11: cada trecho aparece uma vez); a migration para se a
-- contagem não bater.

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
  'private.comissao_conta_detalhe(uuid)'::regprocedure,
  array[
    -- 1. O avulso: o peso da média era só o pago.
    $t$/ sum(f.amount) filter (where f.is_paid and f.amount > 0)$t$,
    -- 2. As vendas: o peso da média era só o pago (a consulta lê só o pago).
    $t$             / sum(f.amount)
           else 0 end,
           coalesce(sum(f.loyalty_discount), 0)$t$
  ],
  array[
    $t$/ sum(f.amount) filter (where f.amount > 0 and (f.is_paid or v_l.modo = 'INTEGRAL'))$t$,
    $t$             / (sum(f.amount) + case when v_l.modo = 'INTEGRAL' then coalesce((
                 select sum(o.amount) from public.financial_transactions o
                  where ((v_l.origem = 'PLANO' and o.treatment_plan_id = v_l.treatment_plan_id)
                      or (v_l.origem in ('PACOTE', 'PACOTE_VENDA') and o.client_package_id = v_l.client_package_id)
                      or (v_l.origem = 'PRE_PAGO' and o.procedure_sale_id = v_l.procedure_sale_id)
                      or (v_l.origem = 'PRODUTO' and o.product_sale_id = v_l.product_sale_id))
                    and o.type = 'INCOME' and not o.is_paid and o.amount > 0 and o.estorno_de is null
                    and coalesce(o.notes, '') <> 'Estornada' and coalesce(o.category, '') <> 'Estorno'), 0) else 0 end)
           else 0 end,
           coalesce(sum(f.loyalty_discount), 0)$t$
  ],
  array[1, 1]);

-- A conferência: as duas trocas estão no corpo, e o resto da conta segue (a
-- base dos pontos da venda, 20261124000201; a das vezes do cartão, sem o
-- parcela_total, 20261124600002).
do $c$
declare
  v_def text := pg_get_functiondef('private.comissao_conta_detalhe(uuid)'::regprocedure);
begin
  if position($t$filter (where f.amount > 0 and (f.is_paid or v_l.modo = 'INTEGRAL'))$t$ in v_def) = 0
     or position($t$not o.is_paid and o.amount > 0$t$ in v_def) = 0 then
    raise exception 'comissao_conta_detalhe sem o em aberto no peso da taxa';
  end if;
  if position($t$into v_recebido, v_quitado, v_taxa, v_fid_venda$t$ in v_def) = 0
     or position('parcela_total' in v_def) > 0 then
    raise exception 'comissao_conta_detalhe fora do esperado: confira 20261124000201 e 20261124600002';
  end if;
end
$c$;

notify pgrst, 'reload schema';
