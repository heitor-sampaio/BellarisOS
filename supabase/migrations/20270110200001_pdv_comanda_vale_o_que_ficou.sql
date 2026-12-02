-- D3 da 61ª simulação (2026-12-02; vendas-financeiro: PP-03, "a venda passa a
-- valer o vendido menos as sessões canceladas"; CI-06; PA-17 e PA-20, o pacote
-- guarda o valor cancelado; princípio 3). A lista do PDV mostrava a venda de
-- antes do estorno parcial: o pré-pago de R$ 600,00 com uma sessão cancelada
-- (R$ 150,00 estornados) seguia R$ 600,00, e a venda de crédito estornada em
-- parte seguia R$ 300,00. O valor da comanda da VENDA soma os lançamentos pelo
-- valor de antes do estorno (`valor_antes_do_estorno`), e a D9 da 29ª
-- (`20261205200001`) trocou só a venda de produto (PR-08: preço menos o
-- devolvido).
--
-- Decisão do Claude, 02/12 (61ª), pela PP-03, pela PR-08 e pelo princípio 3: a
-- comanda vale o que ficou em toda venda desfeita em parte, pela régua da
-- própria venda (a mesma das funções que cancelam e estornam):
-- - o pré-pago: o vendido menos as sessões canceladas;
-- - o crédito vendido: o vendido menos o devolvido (`valor_devolvido`);
-- - o pacote e o plano: o preço menos o valor cancelado (`valor_cancelado`).
-- Sem nada cancelado ou devolvido, o valor segue o de antes (os lançamentos).
-- A venda estornada inteira (todo lançamento "Estornada") e a comanda
-- cancelada seguem com o valor de antes e a marca delas (D1 da 19ª: o
-- estornado sem reaberto segue no valor, e a comanda diz "Estornada").
--
-- Troca de trecho no corpo VIVO de `pdv_comandas` (o de 20261121000001 com as
-- trocas de 20261122600001, 20261130100003, 20261202200001, 20261205200001,
-- 20261221300001, 20261228200002, 20261230200001 e 20270103200001, conferido
-- na produção em 02/12); a migration para se a contagem não bater.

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
    -- o valor da venda que não é de produto, e o do plano: os lançamentos
    $t$                          else coalesce(s.v_valor, 0) end
                 when 'PLANO' then coalesce(s.pl_valor, 0)$t$
  ],
  array[
    -- o que ficou da venda desfeita em parte
    $t$                          when s.procedure_sale_id is not null and not coalesce(s.v_estornada, false) and s.cancelada_em is null
                          then coalesce((select greatest(ps.price - x.cancelado, 0)
                                           from public.procedure_sales ps
                                           cross join lateral (select sum(u.preco) as cancelado from public.procedure_sale_units u
                                                                where u.sale_id = ps.id and u.status = 'CANCELADA') x
                                          where ps.id = s.procedure_sale_id and x.cancelado > 0),
                                        coalesce(s.v_valor, 0))
                          when s.credito_vendido_id is not null and not coalesce(s.v_estornada, false) and s.cancelada_em is null
                          then coalesce((select greatest(cv.valor - cv.valor_devolvido, 0)
                                           from public.creditos_vendidos cv
                                          where cv.id = s.credito_vendido_id and cv.valor_devolvido > 0),
                                        coalesce(s.v_valor, 0))
                          when s.client_package_id is not null and not coalesce(s.v_estornada, false) and s.cancelada_em is null
                          then coalesce((select greatest(cp.price - cp.valor_cancelado, 0)
                                           from public.client_packages cp
                                          where cp.id = s.client_package_id and cp.valor_cancelado > 0),
                                        coalesce(s.v_valor, 0))
                          else coalesce(s.v_valor, 0) end
                 when 'PLANO' then case when not coalesce(s.v_estornada, false) and s.cancelada_em is null
                          then greatest(coalesce(s.pl_valor, 0) - coalesce((select tp.valor_cancelado from public.treatment_plans tp
                                                                              where tp.id = s.treatment_plan_id and tp.valor_cancelado > 0), 0), 0)
                          else coalesce(s.pl_valor, 0) end$t$
  ],
  array[1]);

-- A conferência: o que entrou agora e o resto do corpo como as outras deixaram
-- — as formas com a maquininha (`20261130100003`), as da venda e do plano no
-- crediário (`20261202200001`), a venda de produto devolvida em parte
-- (`20261205200001`, que tirou o valor inteiro da venda), o "Crédito interno"
-- (`20261221300001`), a quantidade na venda de um produto (`20261228200002`), o
-- plano desfeito e estornado fora das abertas (`20261230200001`) e os
-- lançamentos da venda dos produtos lidos uma vez (`20270103200001`).
do $c$
declare
  v_def text := pg_get_functiondef('public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure);
begin
  if position($t$ps.price - x.cancelado$t$ in v_def) = 0
     or position($t$cv.valor - cv.valor_devolvido$t$ in v_def) = 0
     or position($t$cp.price - cp.valor_cancelado$t$ in v_def) = 0
     or position($t$tp.valor_cancelado$t$ in v_def) = 0 then
    raise exception 'pdv_comandas sem o valor que ficou da venda desfeita em parte';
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
