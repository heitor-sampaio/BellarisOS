-- O plano com menos unidades, membros ou números do que a rede tem ativos
-- (R111-7, R120 e R122, o Heitor, 17/12): a Admin da rede escolhe o que fica, e
-- o resto é DESATIVADO ("deletada, sem apagar nada além dos acessos" =
-- desativar, R120-1). Até aqui, trocar para um plano que não comportava o que a
-- rede usa era recusado ("Desative uma unidade antes de trocar de plano.").
--
-- 1. private.excedente_no_retrato: o que passa do limite de um retrato (plano +
--    adicionais), descontado o que a escolha tira (`saem`). A mesma contagem do
--    gatilho private.limite_do_plano (os ATIVOS).
-- 2. public.rede_excedente_do_plano: o que passa do limite do plano que vale
--    hoje. É o portão do app da rede (R122-1, "A equipe inteira fica parada até
--    a escolha"): a troca feita pelo sistema e o fim do teste com plano menor.
-- 3. private.assinatura_rede_decidir: a troca de plano que não comporta não é
--    mais recusada de cara; a simulação devolve `excede` (o que passa), e a
--    recusa só fica enquanto a escolha (`escolha.saem`) não fizer caber.
-- 4. public.assinatura_rede_pedir: a descida guarda a escolha com o agendado
--    (R122-2, "Quando o plano menor começa a valer, no próximo ciclo"); quem
--    desativa é o app da rede quando o cron aplica.

-- 1 --------------------------------------------------------------------------------
create or replace function private.ids_da_escolha(p_lista jsonb)
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(v::uuid), '{}')
    from (
      select case jsonb_typeof(x) when 'object' then x ->> 'id' when 'string' then x #>> '{}' end as v
        from jsonb_array_elements(case when jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end) x
    ) l
   where v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$$;

create or replace function private.excedente_no_retrato(
  p_tenant uuid, p_recursos jsonb, p_adicionais jsonb, p_saem jsonb default null)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_saida  jsonb := '{}'::jsonb;
  v_limite int;
  v_ativos int;
begin
  if p_recursos is null then return v_saida; end if;
  v_limite := (p_recursos -> 'limites' ->> 'unidades')::int + coalesce((p_adicionais -> 'unidades' ->> 'quantidade')::int, 0);
  if v_limite is not null then
    select count(*) into v_ativos from public.branches b
     where b.tenant_id = p_tenant and b.is_active and b.id <> all (private.ids_da_escolha(p_saem -> 'unidades'));
    if v_ativos > v_limite then
      v_saida := v_saida || jsonb_build_object('unidades', jsonb_build_object('ativos', v_ativos, 'limite', v_limite));
    end if;
  end if;
  v_limite := (p_recursos -> 'limites' ->> 'membros')::int + coalesce((p_adicionais -> 'membros' ->> 'quantidade')::int, 0);
  if v_limite is not null then
    select count(*) into v_ativos from public.users u
     where u.tenant_id = p_tenant and u.is_active and u.id <> all (private.ids_da_escolha(p_saem -> 'membros'));
    if v_ativos > v_limite then
      v_saida := v_saida || jsonb_build_object('membros', jsonb_build_object('ativos', v_ativos, 'limite', v_limite));
    end if;
  end if;
  v_limite := (p_recursos -> 'limites' ->> 'whatsapp')::int + coalesce((p_adicionais -> 'whatsapp' ->> 'quantidade')::int, 0);
  if v_limite is not null then
    select count(*) into v_ativos from public.whatsapp_numbers w
     where w.tenant_id = p_tenant and w.is_active and w.id <> all (private.ids_da_escolha(p_saem -> 'whatsapp'));
    if v_ativos > v_limite then
      v_saida := v_saida || jsonb_build_object('whatsapp', jsonb_build_object('ativos', v_ativos, 'limite', v_limite));
    end if;
  end if;
  return v_saida;
end $$;

-- 2 --------------------------------------------------------------------------------
create or replace function public.rede_excedente_do_plano(p_tenant uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.excedente_no_retrato(s.tenant_id, s.recursos, s.adicionais, null)
       from public.tenant_subscriptions s where s.tenant_id = p_tenant),
    '{}'::jsonb)
$$;

revoke execute on function public.rede_excedente_do_plano(uuid) from public, anon, authenticated;
grant execute on function public.rede_excedente_do_plano(uuid) to service_role;

-- 3 --------------------------------------------------------------------------------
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

select pg_temp.trocar_no_corpo(
  'private.assinatura_rede_decidir(public.tenant_subscriptions,public.tenants,jsonb,date)'::regprocedure,
  array[
    $t$  v_recusa     text;
begin$t$,
    $t$        v_recusa := private.assinatura_rede_cabe_no_plano(p_ten.id, v_plano.recursos, v_adic);
        if v_recusa is not null then
          return private.assinatura_rede_recusa(v_atual, v_recusa);
        end if;$t$,
    $t$'perde', to_jsonb(v_perde), 'recusa', null,
    'interno', jsonb_build_object(
      'no_teste', v_no_teste,$t$
  ],
  array[
    $t$  v_recusa     text;
  v_excede     jsonb := '{}'::jsonb;
begin$t$,
    -- O Heitor, 17/12 (R111-7, R120-1, R120-3): a Admin da rede escolhe o que
    -- fica, e o resto é desativado. Sem a escolha que faça caber, a simulação
    -- devolve o que passa (a tela pede a escolha) e o pedido é recusado.
    $t$        v_excede := private.excedente_no_retrato(p_ten.id, v_plano.recursos, v_adic, p_pedido -> 'escolha' -> 'saem');$t$,
    $t$'perde', to_jsonb(v_perde),
    'recusa', case when v_excede <> '{}'::jsonb then 'Escolha o que fica no plano.' end,
    'excede', v_excede,
    'interno', jsonb_build_object(
      'escolha', case when v_excede = '{}'::jsonb and jsonb_typeof(p_pedido -> 'escolha') = 'object' then p_pedido -> 'escolha' end,
      'no_teste', v_no_teste,$t$
  ],
  array[1, 1, 1]
);

-- 4 --------------------------------------------------------------------------------
select pg_temp.trocar_no_corpo(
  'public.assinatura_rede_pedir(uuid,jsonb,date)'::regprocedure,
  array[$t$'recursos', v_e -> 'recursos', 'adicionais', v_e -> 'adicionais', 'origem', 'rede')$t$],
  array[$t$'recursos', v_e -> 'recursos', 'adicionais', v_e -> 'adicionais', 'origem', 'rede')
               -- A escolha do que fica (R122-2): o app da rede desativa o resto quando a descida vale.
               || case when jsonb_typeof(v_i -> 'escolha') = 'object'
                       then jsonb_build_object('escolha', v_i -> 'escolha') else '{}'::jsonb end$t$],
  array[1]
);

notify pgrst, 'reload schema';
