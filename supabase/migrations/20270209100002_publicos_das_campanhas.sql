-- A campanha aponta para um público salvo (o Heitor, 18/12), e as regras que
-- as campanhas já tinham viram públicos com nome.
--
-- publico_id nulo = todas as clientes ativas. audience_rules fica na tabela com
-- o que estava gravado: o código que ainda está no ar durante a publicação a lê,
-- e a campanha criada por ele nesse intervalo (regras gravadas, sem público) o
-- código novo traduz na leitura (lib/publicos/ler.ts), nunca toma por "todas".

alter table public.notification_campaigns
  add column if not exists publico_id uuid references public.publicos(id),
  add column if not exists publico_enviado jsonb;
create index if not exists notification_campaigns_publico_idx on public.notification_campaigns (publico_id);

comment on column public.notification_campaigns.publico_id is
  'O público da campanha; nulo = todas as clientes ativas da rede.';
comment on column public.notification_campaigns.publico_enviado is
  'A cópia do público no último envio: {nome, juncao, regras, enviado_em}. Editar o público não muda o que já saiu.';

-- As regras antigas no formato do público, com o mesmo resultado
-- (e2e/publicos-migracao.spec.ts). A de unidade já não recortava (MK2, 14/11).
create or replace function public.publico_das_regras_antigas(p_regras jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_regras jsonb := '[]'::jsonb;
  v_lista  jsonb;
  v_num    numeric;
begin
  p_regras := case when jsonb_typeof(p_regras) = 'object' then p_regras else '{}'::jsonb end;

  v_lista := private.lista_de_textos(p_regras -> 'client_ids', true);
  if v_lista is not null then
    v_regras := v_regras || jsonb_build_object('campo', 'cliente.id', 'operador', 'em', 'valor', v_lista);
  end if;
  v_lista := private.lista_de_textos(p_regras -> 'genders', false);
  if v_lista is not null then
    v_regras := v_regras || jsonb_build_object('campo', 'cliente.sexo', 'operador', 'em', 'valor', v_lista);
  end if;
  v_lista := private.lista_de_textos(p_regras -> 'tags', false);
  if v_lista is not null then
    v_regras := v_regras || jsonb_build_object('campo', 'cliente.tags', 'operador', 'tem_todas', 'valor', v_lista);
  end if;
  v_lista := private.lista_de_textos(p_regras -> 'procedure_ids', false);
  if v_lista is not null then
    v_regras := v_regras || jsonb_build_object('registro', 'atendimento', 'quantos', 'ao_menos_um', 'condicoes', jsonb_build_array(
      jsonb_build_object('campo', 'atendimento.procedimento', 'operador', 'em', 'valor', v_lista),
      jsonb_build_object('campo', 'atendimento.situacao', 'operador', 'em', 'valor', jsonb_build_array('COMPLETED'))));
  end if;
  if p_regras -> 'has_app_account' = 'true'::jsonb then
    v_regras := v_regras || jsonb_build_object('campo', 'cliente.tem_app', 'operador', 'sim');
  end if;
  if jsonb_typeof(p_regras -> 'max_days_since_visit') = 'number' then
    v_num := least(floor((p_regras ->> 'max_days_since_visit')::numeric), 36500);
    if v_num > 0 then
      v_regras := v_regras || jsonb_build_object('campo', 'visitas.ultima', 'operador', 'ha_mais_de_n_dias', 'valor', v_num);
    end if;
  end if;
  if jsonb_typeof(p_regras -> 'min_visits') = 'number' then
    v_num := ceil((p_regras ->> 'min_visits')::numeric);
    if v_num > 0 then
      v_regras := v_regras || jsonb_build_object('campo', 'visitas.numero', 'operador', 'maior', 'valor', v_num - 1);
    end if;
  end if;
  return jsonb_build_object('juncao', 'e', 'regras', v_regras);
end $$;

-- Os textos não vazios de uma lista, na ordem e sem repetir; nulo se não sobra nenhum.
create or replace function private.lista_de_textos(p_lista jsonb, p_so_uuid boolean)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_agg(x.t order by x.i)
    from (select e #>> '{}' as t, min(i) as i
            from jsonb_array_elements(case when jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end) with ordinality q(e, i)
           where jsonb_typeof(e) = 'string' and btrim(e #>> '{}') <> ''
             and (not p_so_uuid or (e #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
           group by 1) x
$$;

-- Repetir não cria de novo: só a campanha com regra e sem público.
create or replace function public.publico_migrar_campanhas()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  k         record;
  v_publico jsonb;
  v_base    text;
  v_nome    text;
  v_id      uuid;
  n         int;
  v_total   int := 0;
begin
  for k in select g.id, g.tenant_id, g.name, g.audience_rules, g.status, g.last_run_at
             from public.notification_campaigns g
            where g.publico_id is null and coalesce(g.audience_rules, '{}'::jsonb) <> '{}'::jsonb
            order by g.created_at, g.id
  loop
    v_publico := public.publico_das_regras_antigas(k.audience_rules);
    continue when jsonb_array_length(v_publico -> 'regras') = 0;
    v_base := 'Público de ' || btrim(k.name);
    v_nome := btrim(left(v_base, 60));
    n := 1;
    while exists (select 1 from public.publicos p where p.tenant_id = k.tenant_id and lower(btrim(p.nome)) = lower(v_nome)) loop
      n := n + 1;
      v_nome := btrim(left(v_base, 60 - length(' (' || n || ')'))) || ' (' || n || ')';
    end loop;
    insert into public.publicos (tenant_id, nome, juncao, regras)
      values (k.tenant_id, v_nome, 'e', v_publico -> 'regras') returning id into v_id;
    update public.notification_campaigns g
       set publico_id = v_id,
           publico_enviado = case when k.status = 'COMPLETED' and k.last_run_at is not null
             then v_publico || jsonb_build_object('nome', v_nome, 'enviado_em', k.last_run_at) else g.publico_enviado end
     where g.id = k.id;
    v_total := v_total + 1;
  end loop;
  return v_total;
end $$;

revoke execute on function private.lista_de_textos(jsonb, boolean) from public, anon, authenticated;

revoke execute on function public.publico_das_regras_antigas(jsonb), public.publico_migrar_campanhas() from public, anon, authenticated;
grant execute on function public.publico_das_regras_antigas(jsonb), public.publico_migrar_campanhas() to service_role;

select public.publico_migrar_campanhas();

notify pgrst, 'reload schema';
