-- A1 da 53ª simulação (comissoes:CF-14; princípio 3): o card de comissões do
-- Financeiro → Resumo dizia "A pagar"/"Paga" na linha de ESTORNO — o extrato diz
-- "A descontar" e "Descontada". O card lê metrics_commissions_detail, que não
-- devolvia o tipo do lançamento. Passa a devolver `kind` (no fim, para quem lê
-- as colunas de antes); a conta, o período (released_at) e o filtro não mudam.
-- Mudar as colunas devolvidas exige recriar a função.

drop function if exists public.metrics_commissions_detail(uuid, uuid[], timestamptz, timestamptz);

create or replace function public.metrics_commissions_detail(p_tenant uuid, p_branch_ids uuid[], p_from timestamptz, p_to timestamptz)
returns table(id uuid, professional_id uuid, professional_name text, amount numeric, is_paid boolean, reference_at timestamptz, kind text)
language sql
stable
set search_path to 'public', 'extensions'
as $function$
  select c.id, c.professional_id, u.name, c.amount, c.status = 'PAID', c.released_at, c.kind
  from public.commissions c
  join public.branches b    on b.id = c.branch_id
  left join public.users u  on u.id = c.professional_id
  where b.tenant_id = p_tenant
    and (p_branch_ids is null or c.branch_id = any (p_branch_ids))
    and c.released_at between p_from and p_to
  order by u.name, c.released_at desc;
$function$;

revoke execute on function public.metrics_commissions_detail(uuid, uuid[], timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.metrics_commissions_detail(uuid, uuid[], timestamptz, timestamptz) to service_role;

notify pgrst, 'reload schema';
