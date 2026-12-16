-- Conferência 2, Fidelidade (16/12). Duas correções de regra escrita:
--
-- 1. SA-06 ("um aviso por lote novo de pontos que entra na janela, nunca um por
--    dia nem dois de uma vez"). `avisos_de_vencimento` guardava até que DATA já
--    tinha avisado e comparava totais: o lote que nasce depois do aviso e vence
--    antes daquela data (acontece quando o aviso é maior que a validade) nunca
--    era avisado. Agora a conta guarda QUAIS lotes já foram avisados. E `ate` é o
--    vencimento do último lote da janela: era o fim da janela, e o aviso dizia
--    "vencem até 04/07" dos pontos que vencem em 16/06 (princípio 3). Fora do
--    plano da assinatura, nenhum aviso (PG-02, como o bônus de aniversário).
--
-- 2. ES-01 e EX-08 (o estorno devolve os pontos e o voucher, e "reabre aquele
--    valor como a receber da mesma venda"). `estornar_e_reabrir` reabria só a
--    parte em dinheiro: a venda de R$ 80,00 paga com R$ 75,00 e R$ 5,00 em pontos
--    voltava a dever R$ 75,00 com os pontos de volta na conta. Reabre o valor
--    inteiro; o desconto comercial da venda segue valendo.

alter table public.loyalty_accounts
  add column if not exists aviso_vencimento_lotes uuid[] not null default '{}';

comment on column public.loyalty_accounts.aviso_vencimento_lotes is
  'Os lotes de pontos (loyalty_transactions.id) ainda não vencidos de que a cliente já foi avisada (SA-06).';
comment on column public.loyalty_accounts.aviso_vencimento_ate is
  'Sem uso desde 20270202100001: o aviso é por lote (aviso_vencimento_lotes).';

-- Quem já foi avisada não recebe de novo o aviso dos mesmos pontos.
update public.loyalty_accounts a
   set aviso_vencimento_lotes = l.ids
  from (select a2.id, array_agg(t.id) as ids
          from public.loyalty_accounts a2
          join public.loyalty_transactions t on t.loyalty_account_id = a2.id
         where a2.aviso_vencimento_ate is not null
           and t.points > 0 and t.expires_at > now() and t.expires_at <= a2.aviso_vencimento_ate
         group by a2.id) l
 where l.id = a.id;

create or replace function public.avisos_de_vencimento(p_agora timestamp with time zone default now(), p_tenant uuid default null::uuid)
 returns table(client_id uuid, pontos integer, ate timestamp with time zone, slug text)
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_linha    record;
  v_ate      timestamptz;
  v_lotes    uuid[];
  v_vence    timestamptz;
  v_avisados uuid[];
begin
  for v_linha in
    select a.id as conta, a.client_id as cliente,
           cfg.expiry_notice_days as dias,
           coalesce(
             (select b1.slug
                from public.loyalty_transactions t
                join public.branches b1 on b1.id = t.branch_id and b1.is_active and b1.tenant_id = c.tenant_id
               where t.loyalty_account_id = a.id and t.expires_at is not null
                 and t.expires_at > p_agora
                 and t.expires_at <= p_agora + make_interval(days => cfg.expiry_notice_days)
               order by t.created_at desc
               limit 1),
             (select b2.slug from public.branches b2
               where b2.id = c.portal_ultima_unidade and b2.tenant_id = c.tenant_id and b2.is_active),
             (select b3.slug from public.branches b3
               where b3.tenant_id = c.tenant_id and b3.is_active order by b3.name, b3.id limit 1)
           ) as slug_da_unidade
      from public.loyalty_accounts a
      join public.clients c on c.id = a.client_id
      join public.loyalty_configs cfg on cfg.tenant_id = c.tenant_id
     where cfg.enabled and cfg.expiry_months is not null and cfg.expiry_notice_days is not null
       and private.rede_tem_recurso(c.tenant_id, 'fidelidade')
       and (p_tenant is null or c.tenant_id = p_tenant)
       and exists (select 1 from public.loyalty_transactions t
                    where t.loyalty_account_id = a.id and t.expires_at is not null
                      and t.expires_at > p_agora
                      and t.expires_at <= p_agora + make_interval(days => cfg.expiry_notice_days))
  loop
    v_ate := p_agora + make_interval(days => v_linha.dias);
    perform pg_advisory_xact_lock(hashtext('fidelidade:' || v_linha.cliente::text));

    -- Os lotes da janela que ainda têm ponto por gastar (o gasto sai primeiro do que vence antes).
    select array_agg(t.id), max(t.expires_at) into v_lotes, v_vence
      from public.fidelidade_restante_dos_ganhos(v_linha.conta) g
      join public.loyalty_transactions t on t.id = g.transaction_id
     where g.restante > 0 and t.expires_at > p_agora and t.expires_at <= v_ate;

    -- Depois da trava: outra rodada pode ter acabado de avisar.
    select a.aviso_vencimento_lotes into v_avisados
      from public.loyalty_accounts a where a.id = v_linha.conta;

    if v_lotes is not null and not (v_lotes <@ v_avisados) then
      update public.loyalty_accounts a
         set aviso_vencimento_lotes = (
               select array_agg(distinct t.id) from public.loyalty_transactions t
                where t.loyalty_account_id = v_linha.conta and t.expires_at > p_agora
                  and (t.id = any (v_lotes) or t.id = any (v_avisados)))
       where a.id = v_linha.conta;
      client_id := v_linha.cliente;
      pontos := public.fidelidade_a_expirar(v_linha.conta, v_ate);
      ate := v_vence;
      slug := v_linha.slug_da_unidade;
      return next;
    end if;
  end loop;
end;
$function$;

revoke execute on function public.avisos_de_vencimento(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.avisos_de_vencimento(timestamptz, uuid) to service_role;
-- A conta por lote sai desta (20261216500002): segue só do servidor.
revoke execute on function public.fidelidade_restante_dos_ganhos(uuid) from public, anon, authenticated;
grant execute on function public.fidelidade_restante_dos_ganhos(uuid) to service_role;

create or replace function public.estornar_e_reabrir(p_transacao uuid, p_tenant uuid, p_ator text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_estorno uuid;
  v_tx      public.financial_transactions%rowtype;
  v_vivo    boolean := false;
  v_reaberta uuid;
begin
  v_estorno := public.estornar_transacao(p_transacao, p_tenant, p_ator, p_motivo);

  select * into v_tx from public.financial_transactions where id = p_transacao;

  if v_tx.type = 'INCOME' and v_tx.appointment_id is null
     and v_tx.product_sale_id is null and v_tx.credito_vendido_id is null then
    if v_tx.client_package_id is not null then
      select cp.cancelado_em is null into v_vivo from public.client_packages cp where cp.id = v_tx.client_package_id;
    elsif v_tx.treatment_plan_id is not null then
      select tp.cancelado_em is null and tp.status <> 'CANCELLED' into v_vivo from public.treatment_plans tp where tp.id = v_tx.treatment_plan_id;
    elsif v_tx.procedure_sale_id is not null then
      v_vivo := true;
    end if;
  end if;

  -- Os pontos e o voucher voltaram à cliente (estornar_transacao): a parte deles também volta a receber.
  if coalesce(v_vivo, false) then
    insert into public.financial_transactions
      (branch_id, client_id, treatment_plan_id, client_package_id, procedure_sale_id,
       type, category, description, amount, due_date, is_paid, notes, created_by,
       parcela_numero, parcela_total, parcela_grupo)
    values
      (v_tx.branch_id, v_tx.client_id, v_tx.treatment_plan_id, v_tx.client_package_id, v_tx.procedure_sale_id,
       'INCOME', v_tx.category, v_tx.description, v_tx.amount + coalesce(v_tx.loyalty_discount, 0), v_tx.due_date, false, 'Reaberta pelo estorno', p_ator,
       v_tx.parcela_numero, v_tx.parcela_total, v_tx.parcela_grupo)
    returning id into v_reaberta;
  end if;

  return jsonb_build_object('estorno', v_estorno, 'reaberta', v_reaberta);
end
$function$;

revoke execute on function public.estornar_e_reabrir(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.estornar_e_reabrir(uuid, uuid, text, text) to service_role;

notify pgrst, 'reload schema';
