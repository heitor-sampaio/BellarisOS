-- A comanda mista (o atendimento e os produtos) fechada no Crediário
-- (Conferência 1, 10/12; vendas-financeiro: PV-15 e PV-16; princípio 3).
--
-- PV-15: "O desconto da comanda paga é o que foi dado, contado uma vez: na
-- comanda mista (o atendimento e os produtos), a soma do desconto repartido
-- entre as partes, a mesma dos lançamentos". A Massagem de R$ 200 com o Sérum
-- de R$ 120, R$ 20 de desconto, entrada no Pix e 2 parcelas: a comanda dizia
-- "Desconto −R$ 12,50". O `pg` do `pdv_comandas` somava o desconto só dos
-- lançamentos PAGOS da venda dos produtos, e a parte do produto (R$ 7,50)
-- estava na parcela 2/2, em aberto. Agora o desconto soma todo lançamento vivo
-- da comanda (pago ou em aberto); as formas, o voucher e a fidelidade seguem
-- só os pagos, como antes.
--
-- PV-16: "Recebido R$ 50,00 de entrada (Pix). Ficou R$ 200,00 em aberto (2
-- parcelas, a 1ª em 31/12)." A venda de 2 parcelas dizia "(3 parcelas…)": a
-- 2/2 tem dois lançamentos (o do atendimento e o do produto), e as parcelas em
-- aberto da comanda do atendimento somavam os lançamentos dos dois. Agora
-- contam o número da parcela, uma vez (o lançamento sem número conta sozinho).
--
-- Troca de trecho no corpo VIVO de `pdv_comandas` (o de 20261121000001 com as
-- trocas de 20261122600001, 20261130100003, 20261202200001, 20261205200001,
-- 20261221300001, 20261228200002, 20261230200001, 20270103200001 e
-- 20270110200001, conferido na produção em 10/12); a migration para se a
-- contagem não bater.

create or replace function pg_temp.trocar_no_corpo(p_fn regprocedure, p_de text[], p_para text[], p_vezes int[])
returns void language plpgsql as $f$
declare
  d text := pg_get_functiondef(p_fn);
  de text;
  para text;
  i int;
  n int;
begin
  for i in 1 .. array_length(p_de, 1) loop
    -- O arquivo pode ter vindo com CRLF; o corpo no banco, não.
    de := replace(p_de[i], chr(13), '');
    para := replace(p_para[i], chr(13), '');
    n := (length(d) - length(replace(d, de, ''))) / length(de);
    if n <> p_vezes[i] then
      raise exception 'trecho % de %: achado % vez(es), esperado %', i, p_fn, n, p_vezes[i];
    end if;
    d := replace(d, de, para);
  end loop;
  execute d;
end
$f$;

select pg_temp.trocar_no_corpo(
  'public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure,
  array[
    -- PV-16: os números das parcelas em aberto do atendimento…
    $t$(count(*) filter (where not f.is_paid and f.amount > 0 and f.parcela_grupo is not null))::integer as parcelas,$t$,
    -- … e os dos produtos
    $t$(count(*) filter (where not t.is_paid and t.amount > 0 and t.parcela_grupo is not null))::integer as parcelas,$t$,
    $t$coalesce(ab.em_aberto, 0) as em_aberto, coalesce(ab.parcelas, 0) as parcelas, ab.proxima,$t$,
    $t$f.parcelas as f_parcelas, f.proxima as f_proxima,$t$,
    $t$it.parcelas as it_parcelas, it.proxima as it_proxima,$t$,
    -- PV-16: a soma dos lançamentos em aberto do atendimento e dos produtos
    $t$when s.e_paga then coalesce(s.f_parcelas, 0) + coalesce(s.it_parcelas, 0) else 0 end,$t$,
    -- PV-15: os lançamentos da comanda paga, só os pagos
    $t$select array_agg(x.id) as ids, sum(x.desconto) as desconto, sum(x.fidelidade) as fidelidade$t$,
    $t$select t.id, coalesce(t.sale_discount, 0) as desconto, coalesce(t.loyalty_discount, 0) as fidelidade$t$,
    $t$select t.id, coalesce(t.sale_discount, 0), coalesce(t.loyalty_discount, 0)$t$,
    $t$             and coalesce(t.notes, '') <> 'Estornada'
        ) x
       where s.origem = 'ATENDIMENTO' and s.e_paga$t$
  ],
  array[
    $t$(count(*) filter (where not f.is_paid and f.amount > 0 and f.parcela_grupo is not null))::integer as parcelas,
               array_agg(coalesce(f.parcela_numero::text, f.id::text)) filter (where not f.is_paid and f.amount > 0 and f.parcela_grupo is not null) as nums,$t$,
    $t$(count(*) filter (where not t.is_paid and t.amount > 0 and t.parcela_grupo is not null))::integer as parcelas,
                       array_agg(coalesce(t.parcela_numero::text, t.id::text)) filter (where not t.is_paid and t.amount > 0 and t.parcela_grupo is not null) as nums,$t$,
    $t$coalesce(ab.em_aberto, 0) as em_aberto, coalesce(ab.parcelas, 0) as parcelas, ab.proxima, ab.nums,$t$,
    $t$f.parcelas as f_parcelas, f.proxima as f_proxima, f.nums as f_nums,$t$,
    $t$it.parcelas as it_parcelas, it.proxima as it_proxima, it.nums as it_nums,$t$,
    -- a parcela 2/2 com um lançamento do atendimento e um do produto é UMA parcela
    $t$when s.e_paga then (select count(distinct n)::integer from unnest(coalesce(s.f_nums, '{}'::text[]) || coalesce(s.it_nums, '{}'::text[])) as u(n)) else 0 end,$t$,
    -- o desconto de todos; as formas, o voucher e a fidelidade, dos pagos
    $t$select array_agg(x.id) filter (where x.pago) as ids, sum(x.desconto) as desconto, sum(x.fidelidade) filter (where x.pago) as fidelidade$t$,
    $t$select t.id, coalesce(t.sale_discount, 0) as desconto, coalesce(t.loyalty_discount, 0) as fidelidade, true as pago$t$,
    $t$select t.id, coalesce(t.sale_discount, 0), coalesce(t.loyalty_discount, 0), true$t$,
    -- o desconto do produto que ficou na parcela em aberto
    $t$             and coalesce(t.notes, '') <> 'Estornada'
          union all
          select t.id, coalesce(t.sale_discount, 0), 0::numeric, false
            from public.financial_transactions t
           where t.product_sale_id in (select i.product_sale_id from public.comanda_itens i where i.comanda_id = s.id)
             and t.type::text = 'INCOME' and t.estorno_de is null and not t.is_paid
             and coalesce(t.notes, '') <> 'Estornada'
        ) x
       where s.origem = 'ATENDIMENTO' and s.e_paga$t$
  ],
  array[1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);

-- A conferência: o que entrou agora e o resto do corpo como as outras deixaram
-- — as formas com a maquininha (`20261130100003`), as da venda e do plano no
-- crediário (`20261202200001`), a venda de produto devolvida em parte
-- (`20261205200001`), o "Crédito interno" (`20261221300001`), a quantidade na
-- venda de um produto (`20261228200002`), o plano desfeito e estornado fora das
-- abertas (`20261230200001`), os lançamentos da venda dos produtos lidos uma
-- vez (`20270103200001`) e o valor que ficou da venda desfeita em parte
-- (`20270110200001`).
do $c$
declare
  v_def text := pg_get_functiondef('public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure);
begin
  if position($t$select array_agg(x.id) filter (where x.pago) as ids, sum(x.desconto) as desconto$t$ in v_def) = 0
     or position($t$and t.type::text = 'INCOME' and t.estorno_de is null and not t.is_paid$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o desconto do produto em aberto (PV-15)';
  end if;
  if position($t$when s.e_paga then (select count(distinct n)::integer from unnest(coalesce(s.f_nums, '{}'::text[]) || coalesce(s.it_nums, '{}'::text[])) as u(n)) else 0 end$t$ in v_def) = 0
     or position($t$coalesce(s.f_parcelas, 0) + coalesce(s.it_parcelas, 0)$t$ in v_def) > 0 then
    raise exception 'pdv_comandas sem as parcelas contadas pelo número (PV-16)';
  end if;
  if position($t$ps.price - x.cancelado$t$ in v_def) = 0
     or position($t$u.status = 'CANCELADA'$t$ in v_def) = 0
     or position($t$cv.valor - cv.valor_devolvido$t$ in v_def) = 0
     or position($t$cp.price - cp.valor_cancelado$t$ in v_def) = 0
     or position($t$tp.valor_cancelado$t$ in v_def) = 0
     or position($t$not coalesce(s.v_estornada, false) and s.cancelada_em is null$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o valor que ficou da venda desfeita em parte: confira 20270110200001';
  end if;
  if position($t$when 'PLANO' then coalesce(s.pl_valor, 0)$t$ in v_def) > 0 then
    raise exception 'pdv_comandas com o plano sem o valor cancelado';
  end if;
  if position($t$join public.financial_transactions t on t.product_sale_id = i.product_sale_id$t$ in v_def) > 0
     or position($t$from public.comanda_itens i
            join public.financial_transactions t on t.product_sale_id = i.product_sale_id
           where i.comanda_id = s.id and t.type::text = 'INCOME' and t.estorno_de is null and t.is_paid$t$ in v_def) > 0
     or position($t$from public.financial_transactions t
           where t.product_sale_id in (select i.product_sale_id from public.comanda_itens i where i.comanda_id = s.id)
             and t.type::text = 'INCOME' and t.estorno_de is null and t.is_paid$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem os lançamentos da venda dos produtos uma vez: confira 20270103200001';
  end if;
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
  if position($t$min(t.created_at) as primeiro_de_todos$t$ in v_def) = 0
     or position($t$case when coalesce(v.estornada, false) and exists (select 1 from public.treatment_plans tp where tp.id = c.treatment_plan_id and tp.status::text in ('CANCELLED', 'REJECTED')) then v.primeiro_de_todos end as v_desfeito_em$t$ in v_def) = 0
     or position($t$when 'PLANO' then coalesce(c.v_primeiro, c.v_desfeito_em)$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o plano desfeito e estornado fora das abertas: confira 20261230200001';
  end if;
end
$c$;

notify pgrst, 'reload schema';
