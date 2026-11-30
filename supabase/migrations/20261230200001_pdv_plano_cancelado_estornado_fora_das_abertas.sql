-- D4 da 51ª simulação (2026-11-30; vendas-financeiro:FC-08, o aviso das comandas
-- abertas diz quem deve; EX-10, a comanda do plano diz o estorno; princípio 3): o
-- plano cancelado com o pagamento estornado inteiro (o cartão estorna o pagamento
-- inteiro) seguia "aberto" — em Abertas no PDV e em "Há N comandas abertas" no
-- Fechamento —, sem dever nada. No PLANO, "Paga" era ter um pagamento vivo; e o
-- cancelamento do plano muda a situação dele ANTES de estornar, então o gatilho
-- que leva a comanda do plano cancelado (`private.comanda_do_plano_cancelado`,
-- só a que não foi paga) ainda via o pagamento vivo e não a levava.
--
-- Decisão do Claude, 30/11: como a venda cancelada ("o estornado sem reaberto
-- segue no valor, e a comanda diz 'Estornada'"), o plano CANCELADO (ou recusado)
-- com todo pagamento estornado é a comanda Paga e Estornada, no dia do primeiro
-- pagamento (o PAGAS do dia em que entrou), fora das Abertas. O plano que segue
-- ativo com o pagamento estornado (sem o reaberto) continua devendo: segue aberta.
--
-- Troca de trecho no corpo VIVO de `pdv_comandas` (o de 20261121000001 com as
-- trocas de 20261122600001, 20261130100003, 20261202200001, 20261205200001,
-- 20261221300001 e 20261228200002, conferido na produção em 30/11); a migration
-- para se a contagem não bater.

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
    -- 1. o primeiro pagamento, estornado ou não (o dia da comanda do plano desfeito)
    $t$min(t.created_at) filter (where coalesce(t.notes, '') <> 'Estornada') as primeiro,$t$,
    -- 2. o plano desfeito com tudo estornado
    $t$v.primeiro as v_primeiro, $t$,
    -- 3. "Paga" e "paga em" do plano (as duas linhas da comanda do PLANO no `s`)
    $t$when 'PLANO' then c.v_primeiro$t$
  ],
  array[
    $t$min(t.created_at) filter (where coalesce(t.notes, '') <> 'Estornada') as primeiro, min(t.created_at) as primeiro_de_todos,$t$,
    $t$v.primeiro as v_primeiro, case when coalesce(v.estornada, false) and exists (select 1 from public.treatment_plans tp where tp.id = c.treatment_plan_id and tp.status::text in ('CANCELLED', 'REJECTED')) then v.primeiro_de_todos end as v_desfeito_em, $t$,
    $t$when 'PLANO' then coalesce(c.v_primeiro, c.v_desfeito_em)$t$
  ],
  array[1, 1, 2]);

-- A conferência: o resto do corpo segue o de antes — as formas com a maquininha
-- (`20261130100003`), as da venda e do plano no crediário (`20261202200001`), a
-- venda de produto devolvida em parte valendo o que ficou (`20261205200001`, que
-- tirou o valor inteiro da venda), o "Crédito interno" (`20261221300001`) e a
-- quantidade na venda de um produto (`20261228200002`).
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
  if position($t$coalesce(nullif(s.descricao, ''), s.quantity || '× ' || p.name)$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem a quantidade na venda de um produto: confira 20261228200002';
  end if;
  if position($t$then v.primeiro_de_todos end as v_desfeito_em$t$ in v_def) = 0
     or position($t$when 'PLANO' then c.v_primeiro is not null$t$ in v_def) > 0 then
    raise exception 'pdv_comandas sem o plano desfeito e estornado fora das abertas';
  end if;
end
$c$;

notify pgrst, 'reload schema';
