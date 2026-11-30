-- D3 da 52ª simulação (2026-11-30; PL-23, princípio 3; decisão do Claude 14 da
-- 52ª, por analogia com SA-05 e MQ-02): a validade do plano PROPOSTO era
-- recalculada pela configuração do momento (`tenants.plano_validade_dias`) —
-- a cliente viu 15/12, depois 04/01/2028, depois 30/12, conforme a rede mexia
-- em Configurações → Geral. A proposta guarda os dias de quando foi proposta;
-- a configuração nova vale das próximas propostas em diante.
--
-- `validade_dias`: gravado quando o plano entra em PROPOSTO (no insert ou na
-- troca de status), com os dias da rede do plano naquele momento. A contagem
-- continua a partir de `created_at` (`validoAteDaProposta`). Quem já manda os
-- dias no insert fica com os seus. O proposto que volta e é proposto de novo
-- é proposta nova: os dias de agora.

alter table public.treatment_plans
  add column if not exists validade_dias integer;

alter table public.treatment_plans
  drop constraint if exists treatment_plans_validade_dias_faixa;
alter table public.treatment_plans
  add constraint treatment_plans_validade_dias_faixa check (validade_dias is null or validade_dias between 1 and 36500);

comment on column public.treatment_plans.validade_dias is
  'Os dias de validade da proposta, os da rede quando o plano virou PROPOSTO (D3 da 52ª). Nulo: o plano de antes, que segue a da rede.';

create or replace function private.plano_guarda_a_validade()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.status = 'PROPOSED'
     and (tg_op = 'INSERT' or old.status is distinct from 'PROPOSED') then
    if tg_op = 'UPDATE' or new.validade_dias is null then
      select t.plano_validade_dias
        into new.validade_dias
        from public.branches b
        join public.tenants t on t.id = b.tenant_id
       where b.id = new.branch_id;
    end if;
  end if;
  return new;
end $function$;

revoke execute on function private.plano_guarda_a_validade() from public, anon, authenticated;
grant execute on function private.plano_guarda_a_validade() to service_role;

drop trigger if exists plano_guarda_a_validade on public.treatment_plans;
create trigger plano_guarda_a_validade
  before insert or update of status on public.treatment_plans
  for each row execute function private.plano_guarda_a_validade();

-- Os propostos de hoje ficam com a validade que já mostravam (a da rede agora).
update public.treatment_plans tp
   set validade_dias = t.plano_validade_dias
  from public.branches b
  join public.tenants t on t.id = b.tenant_id
 where tp.status = 'PROPOSED'
   and tp.validade_dias is null
   and b.id = tp.branch_id;

notify pgrst, 'reload schema';
