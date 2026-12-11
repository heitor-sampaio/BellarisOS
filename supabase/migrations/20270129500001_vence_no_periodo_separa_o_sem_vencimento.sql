-- R105 (o Heitor, 10/12, na página de perguntas: "A nota separa o sem
-- vencimento (a proposta)"). O "Vence no período" do cartão "A receber · em
-- aberto" somava o a receber sem vencimento, que conta pelo dia em que foi
-- criado (FN-09). A nota passa a dizer as duas partes ("Vence no período:
-- R$ 0,00 · sem vencimento: R$ 250,00"), e a função devolve as duas, para a
-- tela não fazer conta. `a_receber` continua o mesmo (a soma das duas): o
-- ranking das unidades e o Copilot não mudam.
--
-- Colunas novas no retorno: DROP + CREATE, com a porta de sempre (só o
-- service_role, 20261101000302).

begin;

drop function if exists public.metrics_em_aberto(uuid, uuid[], timestamptz, timestamptz);

create function public.metrics_em_aberto(p_tenant uuid, p_branch_ids uuid[], p_from timestamptz, p_to timestamptz)
returns table(
  a_receber numeric, a_pagar numeric,
  proximo_receber_dia date, proximo_receber_valor numeric,
  proximo_pagar_dia date, proximo_pagar_valor numeric,
  a_receber_vence numeric, a_receber_sem_vencimento numeric
)
language sql
stable
set search_path to ''
as $function$
  with aberto as (
    select t.type::text tipo, t.amount, t.data_de_referencia ref, t.due_date is null sem_vencimento,
           (t.data_de_referencia at time zone (select public.fuso_do_recorte(p_tenant, p_branch_ids)))::date dia
      from public.financial_transactions t
      join public.branches b on b.id = t.branch_id
     where b.tenant_id = p_tenant
       and (p_branch_ids is null or b.id = any (p_branch_ids))
       and not t.is_paid
       and t.amount <> 0  -- o saldo zerado (substituído no check-in) é histórico
       and coalesce(t.notes, '')    <> 'Estornada'
       and coalesce(t.category, '') <> 'Estorno'
  ),
  proximo as (
    select tipo, min(dia) dia from aberto where ref > p_to group by tipo
  )
  select
    coalesce((select round(sum(amount), 2) from aberto where tipo = 'INCOME'  and ref between p_from and p_to), 0),
    coalesce((select round(sum(amount), 2) from aberto where tipo = 'EXPENSE' and ref between p_from and p_to), 0),
    (select dia from proximo where tipo = 'INCOME'),
    (select round(sum(a.amount), 2) from aberto a join proximo p on p.tipo = a.tipo and p.dia = a.dia
      where a.tipo = 'INCOME' and a.ref > p_to),
    (select dia from proximo where tipo = 'EXPENSE'),
    (select round(sum(a.amount), 2) from aberto a join proximo p on p.tipo = a.tipo and p.dia = a.dia
      where a.tipo = 'EXPENSE' and a.ref > p_to),
    -- R105: o que vence no período (com vencimento) e o sem vencimento (pela criação, FN-09).
    coalesce((select round(sum(amount), 2) from aberto where tipo = 'INCOME' and not sem_vencimento and ref between p_from and p_to), 0),
    coalesce((select round(sum(amount), 2) from aberto where tipo = 'INCOME' and sem_vencimento and ref between p_from and p_to), 0)
$function$;

revoke all on function public.metrics_em_aberto(uuid, uuid[], timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.metrics_em_aberto(uuid, uuid[], timestamptz, timestamptz) to service_role;

commit;

notify pgrst, 'reload schema';
