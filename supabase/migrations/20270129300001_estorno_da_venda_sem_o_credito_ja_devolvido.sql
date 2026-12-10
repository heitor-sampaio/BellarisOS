-- PR-08 (Conferência 1, 10/12): o estorno da venda de produto "devolve só o que
-- restou" (catálogo PR-08; vendas-financeiro.md §9.3.3: "produto_estornar_venda
-- desconta o já devolvido"). Visto em produção: 2 Protetor + 1 Sérum, R$ 280 no
-- Pix; 1 Protetor devolvido em estorno parcial (R$ 90 no Pix) e 1 Sérum em
-- crédito interno (R$ 100). O "Estornar a venda" gravou R$ 190 no Pix, quando o
-- que restava era R$ 90: a cliente recebeu R$ 380 contra R$ 280 pagos.
--
-- A devolução de parte em CRÉDITO INTERNO deixa o pagamento como estava (o
-- dinheiro fica no caixa) e dá o crédito à cliente, sem ligação com o lançamento
-- (`product_sale_returns.retrato`: destino CREDITO, devolver). O estorno da
-- venda estornava todo o pago vivo — e o crédito voltava de novo, em dinheiro. A
-- devolução de parte seguinte fazia o mesmo: o "pago" contava o que já tinha
-- virado crédito, e o "a devolver" passava do que a venda ainda valia.
--
-- Agora as duas descontam o crédito já devolvido da venda
-- (`private.produto_credito_da_venda`, a mesma conta de
-- `creditoDasDevolucoesPorVenda`: uma vez por devolução). O estorno da venda
-- leva o pago menos esse crédito, do pagamento mais recente para trás (a ordem
-- da devolução por estorno); o pagamento que fica com parte do valor passa por
-- um "Estorno parcial", como na devolução de parte, e no cartão é recusado com
-- a frase do EX-06 (o cartão não se estorna em parte). Sem crédito devolvido,
-- todo o pago volta, como sempre.
--
-- Troca de trechos no corpo VIVO (`pg_temp.trocar_no_corpo`, com a conferência
-- da contagem).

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

-- 1. O crédito interno que as devoluções de parte já deram da venda. O banco
-- grava o retrato em cada ITEM devolvido: a mesma devolução (o mesmo instante)
-- conta uma vez só.
create or replace function private.produto_credito_da_venda(p_venda uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(d.devolver), 0)
    from (select distinct on (r.created_at) coalesce((r.retrato ->> 'devolver')::numeric, 0) as devolver
            from public.product_sale_returns r
           where r.sale_id = p_venda and r.retrato ->> 'destino' = 'CREDITO'
           order by r.created_at, r.id) d
$$;
revoke all on function private.produto_credito_da_venda(uuid) from public, anon, authenticated;
grant execute on function private.produto_credito_da_venda(uuid) to service_role;

-- 2. O estorno da venda: o pago menos o crédito já devolvido.
select pg_temp.trocar_no_corpo(
  'public.produto_estornar_venda(uuid, uuid, text, text, boolean)'::regprocedure,
  array[
$t$  v_item       record;
begin
$t$,
$t$  for v_tx in
    select f.id, f.is_paid from public.financial_transactions f
     where f.product_sale_id = p_venda and f.type = 'INCOME'
       and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno'
     order by f.created_at, f.id
     for update
  loop
    if v_tx.is_paid then
      perform public.estornar_transacao(v_tx.id, p_tenant, p_ator, v_motivo);
    else
      update public.financial_transactions
         set notes = 'Estornada', estorno_motivo = v_motivo, updated_at = now()
       where id = v_tx.id;
    end if;
  end loop;
$t$
  ],
  array[
$t$  v_item       record;
  v_resto      numeric;
  v_contra     uuid;
  v_ganho      public.loyalty_transactions%rowtype;
  v_pts        int;
begin
$t$,
$t$  -- PR-08: volta só o que restou. O pago que já voltou em crédito interno
  -- numa devolução de parte (o pagamento ficou como estava) não volta de novo:
  -- o estorno leva o pago menos esse crédito, do pagamento mais recente para
  -- trás (a ordem da devolução por estorno); o que sobra fica no pagamento.
  select greatest(0, round(coalesce(sum(f.amount), 0) - private.produto_credito_da_venda(p_venda), 2))
    into v_resto
    from public.financial_transactions f
   where f.product_sale_id = p_venda and f.type = 'INCOME' and f.is_paid
     and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno';
  for v_tx in
    select f.* from public.financial_transactions f
     where f.product_sale_id = p_venda and f.type = 'INCOME'
       and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno'
     order by f.is_paid, coalesce(f.paid_at, f.created_at) desc, f.created_at desc, f.id desc
     for update
  loop
    if not v_tx.is_paid then
      update public.financial_transactions
         set notes = 'Estornada', estorno_motivo = v_motivo, updated_at = now()
       where id = v_tx.id;
    elsif v_tx.amount <= v_resto then
      perform public.estornar_transacao(v_tx.id, p_tenant, p_ator, v_motivo);
      v_resto := round(v_resto - v_tx.amount, 2);
    elsif v_resto <= 0 then
      null;
    elsif v_tx.payment_method::text in ('CREDIT_CARD', 'DEBIT_CARD') then
      raise exception 'No cartão, o estorno é do pagamento inteiro: estorne o pagamento inteiro e lance o que fica de novo.' using errcode = 'P0001';
    else
      update public.financial_transactions
         set amount = round(amount - v_resto, 2), updated_at = now()
       where id = v_tx.id;
      insert into public.financial_transactions (estorno_de,
        branch_id, client_id, appointment_id, treatment_plan_id,
        type, category, description, amount,
        payment_method, cartao_vezes, estorno_motivo,
        is_paid, paid_at, created_by
      ) values (v_tx.id,
        v_tx.branch_id, v_tx.client_id, null, null,
        'EXPENSE', 'Estorno', 'Estorno parcial: ' || v_tx.description, v_resto,
        v_tx.payment_method, v_tx.cartao_vezes, v_motivo,
        true, now(), p_ator
      ) returning id into v_contra;
      if v_tx.payment_method = 'INTERNAL_CREDIT' and v_tx.client_id is not null then
        insert into public.internal_credits (client_id, branch_id, amount, description, transaction_id)
        values (v_tx.client_id, v_tx.branch_id, v_resto, 'Estorno parcial: ' || v_tx.description, v_contra);
      end if;
      if v_tx.client_id is not null then
        select l.* into v_ganho from public.loyalty_transactions l
         where l.transaction_id = v_tx.id and l.kind = 'GANHO';
        if v_ganho.id is not null then
          perform pg_advisory_xact_lock(hashtext('fidelidade:' || v_tx.client_id::text));
          v_pts := round(v_ganho.points * v_resto / v_tx.amount);
          if v_pts > 0 then
            insert into public.loyalty_transactions (
              loyalty_account_id, branch_id, kind, points, description,
              transaction_id, appointment_id, treatment_plan_id, expires_at, created_by
            ) values (
              v_ganho.loyalty_account_id, v_ganho.branch_id, 'ESTORNO_GANHO', -v_pts,
              'Estorno parcial: ' || v_tx.description,
              v_contra, v_ganho.appointment_id, v_ganho.treatment_plan_id, v_ganho.expires_at, p_ator
            );
          end if;
        end if;
      end if;
      v_resto := 0;
    end if;
  end loop;
$t$
  ],
  array[1, 1]
);

-- 3. A devolução de parte seguinte: o "pago" é o que ainda não voltou.
select pg_temp.trocar_no_corpo(
  'public.produto_devolver_itens(uuid, uuid, uuid, text, text, jsonb, boolean, text, numeric, boolean, text, jsonb)'::regprocedure,
  array[
$t$     and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno';
  v_cortar   := least($t$
  ],
  array[
$t$     and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno';
  -- PR-08: o que já voltou em crédito interno numa devolução de parte (o
  -- pagamento ficou) não conta de novo como pago.
  v_pago := greatest(0, round(v_pago - private.produto_credito_da_venda(v_v.id), 2));
  v_cortar   := least($t$
  ],
  array[1]
);

notify pgrst, 'reload schema';
