-- A rede assina, troca de plano e cancela sozinha (desenho de 2026-12-09):
-- Tarefa 7, a TELA. Antes de confirmar a subida, a tela diz "Hoje: R$ 51,61
-- (proporcional de 16 dias). A partir de 01/01: R$ 300,00/mês." (princípio 3:
-- o que a tela mostra é o que vale na conta). O valor do proporcional a
-- simulação já devolvia; os dias e a data do próximo ciclo ficavam no
-- "interno", que ela tira. Aqui a simulação passa a devolver os dois, da MESMA
-- decisão (private.assinatura_rede_decidir), e com a mesma conta de dias da
-- descrição da cobrança (assinatura_rede_pedir): fim do ciclo menos o maior
-- entre hoje e o início dele.
--
-- ciclo_fim: o fim do ciclo pago (AAAA-MM-DD), quando há um; nulo sem mês pago.
-- dias: os dias do proporcional, com o ciclo; nulo sem ele.

create or replace function public.assinatura_rede_simular(
  p_tenant uuid, p_pedido jsonb,
  p_hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sub public.tenant_subscriptions;
  v_ten public.tenants;
  v_d   jsonb;
  v_fim date;
begin
  select * into v_ten from public.tenants where id = p_tenant;
  if not found then
    raise exception using errcode = 'P0001', message = 'Rede não encontrada.';
  end if;
  select * into v_sub from public.tenant_subscriptions where tenant_id = p_tenant;
  v_d := private.assinatura_rede_decidir(v_sub, v_ten, p_pedido, p_hoje);
  v_fim := (v_d -> 'interno' ->> 'ciclo_fim')::date;
  return (v_d - 'interno') || jsonb_build_object(
    'ciclo_fim', v_fim,
    'dias', case when v_fim is not null
                 then v_fim - greatest(p_hoje, (v_d -> 'interno' ->> 'ciclo_inicio')::date) end);
end $$;

revoke execute on function public.assinatura_rede_simular(uuid, jsonb, date) from public, anon, authenticated;
grant execute on function public.assinatura_rede_simular(uuid, jsonb, date) to service_role;

notify pgrst, 'reload schema';
