-- R109 (o Heitor, 16/12: "O plano mostra e deixa trocar a profissional (a proposta)").
--
-- A profissional do plano (`treatment_plans.professional_id`, a do termo, do
-- contrato e do PDV) era sempre quem o montou, mesmo sem atender. Agora quem
-- monta e atende na unidade já vem escolhida; quem monta sem atender deixa por
-- escolher (nulo), e troca-se até o contrato ser assinado. Quem montou passa a
-- `montado_por` (o aviso do aceite pelo app, PL-07); nos planos que já existem
-- ele fica nulo, e lê-se `professional_id` ("os planos que já existem ficam como
-- estão").
--
-- As duas funções que regravam o plano da avaliação punham `professional_id` a
-- cada gravação automática: a escolhida sumiria na tecla seguinte. O código
-- anterior, que só manda `profissional`, continua valendo com elas.

alter table public.treatment_plans alter column professional_id drop not null;
alter table public.treatment_plans
  add column if not exists montado_por uuid references public.users(id) on delete set null;
comment on column public.treatment_plans.professional_id is
  'A profissional responsável pelo plano (R109). Nulo: por escolher.';
comment on column public.treatment_plans.montado_por is
  'Quem montou o plano (R109). Nulo nos planos de antes: leia professional_id.';

CREATE OR REPLACE FUNCTION public.plano_gravar_sessoes(p_tenant uuid, p_plano uuid, p_sessoes jsonb, p_cabecalho jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cab        jsonb := coalesce(p_cabecalho, '{}'::jsonb);
  v_combinado  jsonb := case when jsonb_typeof(coalesce(p_cabecalho, '{}'::jsonb) -> 'combinado') = 'object'
                              then p_cabecalho -> 'combinado' end;
  v_tem_notas  boolean := coalesce(p_cabecalho ? 'notas', false);
  v_tem_desc   boolean := coalesce(p_cabecalho ? 'combinado', false);
  v_plano      uuid := p_plano;
  v_rede       uuid;
  v_status     text;
  v_avaliacao  uuid;
  v_unidade    uuid;
  v_cliente    uuid;
  v_sessao     jsonb;
  v_sessao_id  uuid;
  v_ordem      int := 0;
begin
  if p_sessoes is null or jsonb_typeof(p_sessoes) <> 'array' then
    raise exception 'Sessões do plano inválidas.' using errcode = 'invalid_parameter_value';
  end if;
  -- Todo procedimento do plano é DESTA rede.
  if exists (
    select 1
      from jsonb_array_elements(p_sessoes) s,
           jsonb_array_elements(coalesce(s -> 'procedimentos', '[]'::jsonb)) pr
     where not exists (
       select 1 from public.procedures p
        where p.id::text = pr ->> 'procedure_id' and p.tenant_id = p_tenant
     )
  ) then
    raise exception 'Procedimento do plano não encontrado.' using errcode = 'no_data_found';
  end if;

  if v_plano is null then
    -- O rascunho do plano da avaliação: o agendamento travado serializa quem gera o plano dele.
    v_avaliacao := nullif(v_cab ->> 'avaliacao', '')::uuid;
    if v_avaliacao is null then
      raise exception 'Agendamento não encontrado.' using errcode = 'no_data_found';
    end if;
    select a.branch_id, a.client_id, b.tenant_id
      into v_unidade, v_cliente, v_rede
      from public.appointments a
      join public.branches b on b.id = a.branch_id
     where a.id = v_avaliacao
       for update of a;
    if not found or v_rede is distinct from p_tenant then
      raise exception 'Agendamento não encontrado.' using errcode = 'no_data_found';
    end if;

    select tp.id, tp.status::text into v_plano, v_status
      from public.treatment_plans tp
     where tp.evaluation_appointment_id = v_avaliacao
       for update;
    if v_status in ('ACCEPTED', 'COMPLETED', 'CANCELLED', 'REJECTED') then
      raise exception 'Este plano já foi fechado e não pode mais ser alterado.' using errcode = 'invalid_parameter_value';
    end if;

    if v_plano is null then
      insert into public.treatment_plans
        (evaluation_appointment_id, client_id, branch_id, professional_id, montado_por, professional_notes, status, updated_at,
         desconto_combinado_tipo, desconto_combinado_valor, desconto_combinado_por)
      values
        (v_avaliacao, v_cliente, v_unidade, nullif(v_cab ->> 'profissional', '')::uuid,
         nullif(coalesce(v_cab ->> 'montado_por', v_cab ->> 'profissional'), '')::uuid,
         case when v_tem_notas then v_cab ->> 'notas' end,
         'DRAFT', now(),
         v_combinado ->> 'desconto_combinado_tipo',
         coalesce((v_combinado ->> 'desconto_combinado_valor')::numeric, 0),
         nullif(v_combinado ->> 'desconto_combinado_por', '')::uuid)
      returning id into v_plano;
    else
      update public.treatment_plans
         set client_id                = v_cliente,
             branch_id                = v_unidade,
             -- R109: a escolhida fica; a de quem monta só entra no que está por escolher.
             professional_id          = coalesce(professional_id, nullif(v_cab ->> 'profissional', '')::uuid),
             montado_por              = nullif(coalesce(v_cab ->> 'montado_por', v_cab ->> 'profissional'), '')::uuid,
             -- Sem a chave (quem gera não anota), a anotação que havia fica (PT2).
             professional_notes       = case when v_tem_notas then v_cab ->> 'notas' else professional_notes end,
             desconto_combinado_tipo  = case when v_tem_desc then v_combinado ->> 'desconto_combinado_tipo' else desconto_combinado_tipo end,
             desconto_combinado_valor = case when v_tem_desc then coalesce((v_combinado ->> 'desconto_combinado_valor')::numeric, 0) else desconto_combinado_valor end,
             desconto_combinado_por   = case when v_tem_desc then nullif(v_combinado ->> 'desconto_combinado_por', '')::uuid else desconto_combinado_por end,
             status                   = 'DRAFT',
             updated_at               = now()
       where id = v_plano;
    end if;
  else
    -- O plano que existe (o editor do plano).
    select b.tenant_id, tp.status::text
      into v_rede, v_status
      from public.treatment_plans tp
      join public.branches b on b.id = tp.branch_id
     where tp.id = v_plano
       for update of tp;
    if not found or v_rede is distinct from p_tenant then
      raise exception 'Plano não encontrado.' using errcode = 'no_data_found';
    end if;
    if v_status in ('ACCEPTED', 'COMPLETED', 'CANCELLED', 'REJECTED') then
      raise exception 'Este plano já foi fechado e não pode mais ser alterado.' using errcode = 'invalid_parameter_value';
    end if;

    update public.treatment_plans
       set professional_notes       = case when v_tem_notas then nullif(v_cab ->> 'notas', '') else professional_notes end,
           desconto_combinado_tipo  = case when v_tem_desc then v_combinado ->> 'desconto_combinado_tipo' else desconto_combinado_tipo end,
           desconto_combinado_valor = case when v_tem_desc then coalesce((v_combinado ->> 'desconto_combinado_valor')::numeric, 0) else desconto_combinado_valor end,
           desconto_combinado_por   = case when v_tem_desc then nullif(v_combinado ->> 'desconto_combinado_por', '')::uuid else desconto_combinado_por end,
           updated_at               = now()
     where id = v_plano;
  end if;

  -- As sessões do editor substituem as que havia (cascade leva os procedimentos).
  delete from public.treatment_plan_sessions where plan_id = v_plano;
  for v_sessao in select * from jsonb_array_elements(p_sessoes)
  loop
    insert into public.treatment_plan_sessions (plan_id, sort_order)
    values (v_plano, v_ordem)
    returning id into v_sessao_id;

    insert into public.treatment_plan_session_procedures (session_id, procedure_id, price, sort_order, products)
    select v_sessao_id,
           (pr ->> 'procedure_id')::uuid,
           coalesce((pr ->> 'price')::numeric, 0),
           coalesce((pr ->> 'sort_order')::int, (o - 1)::int),
           case when jsonb_typeof(pr -> 'products') = 'array' then pr -> 'products' else '[]'::jsonb end
      from jsonb_array_elements(coalesce(v_sessao -> 'procedimentos', '[]'::jsonb)) with ordinality as t(pr, o);

    v_ordem := v_ordem + 1;
  end loop;

  return v_plano;
end;
$function$;

CREATE OR REPLACE FUNCTION public.gerar_plano_da_avaliacao(p_agendamento uuid, p_tenant uuid, p_ator uuid, p_ator_nome text, p_dados jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_status       text;
  v_unidade      uuid;
  v_cliente      uuid;
  v_prof         uuid;
  v_rede         uuid;
  v_registro     boolean;
  v_plano        uuid;
  v_plano_status text;
  v_prontuario   uuid;
  v_sessao       jsonb;
  v_sessao_id    uuid;
  v_ordem        int := 0;
  v_sessoes      jsonb := coalesce(p_dados -> 'sessoes', '[]'::jsonb);
  v_anamnese     jsonb := case when jsonb_typeof(p_dados -> 'anamnese') = 'object' then p_dados -> 'anamnese' end;
  v_pendente     jsonb := case when jsonb_typeof(p_dados -> 'pendente') = 'object' then p_dados -> 'pendente' end;
  v_falta        text;
  v_ficha        jsonb := case when jsonb_typeof(p_dados -> 'ficha') = 'object' then p_dados -> 'ficha' end;
begin
  select a.status::text, a.branch_id, a.client_id, a.professional_id, b.tenant_id
    into v_status, v_unidade, v_cliente, v_prof, v_rede
  from public.appointments a
  join public.branches b on b.id = a.branch_id
  where a.id = p_agendamento
  for update of a;

  if not found or v_rede is distinct from p_tenant then
    raise exception 'Agendamento não encontrado.' using errcode = 'no_data_found';
  end if;
  if v_status in ('CANCELLED', 'NO_SHOW') then
    raise exception 'Agendamento cancelado não gera plano.' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(v_sessoes) <> 'array' or jsonb_array_length(v_sessoes) = 0 then
    raise exception 'Adicione ao menos uma sessão ao plano antes de enviar.' using errcode = 'invalid_parameter_value';
  end if;
  -- Todo procedimento do plano é DESTA rede (o id vem do navegador).
  if exists (
    select 1
      from jsonb_array_elements(v_sessoes) s,
           jsonb_array_elements(coalesce(s -> 'procedimentos', '[]'::jsonb)) pr
     where not exists (
       select 1 from public.procedures p
        where p.id::text = pr ->> 'procedure_id' and p.tenant_id = p_tenant
     )
  ) then
    raise exception 'Procedimento do plano não encontrado.' using errcode = 'no_data_found';
  end if;

  -- O registro do atendimento concluído está travado: só o plano nasce.
  v_registro := v_status <> 'COMPLETED';

  -- A obrigatória em branco barra o plano (atend-04). Na avaliação concluída
  -- (registro travado) vale o que ficou gravado.
  v_falta := private.obrigatoria_que_falta(p_agendamento, p_tenant,
    case when v_registro then v_anamnese end, case when v_registro then v_ficha end,
    coalesce((p_dados ->> 'sem_injetaveis')::boolean, false));
  if v_falta is not null then
    raise exception '%', v_falta using errcode = 'check_violation';
  end if;

  select id, status into v_plano, v_plano_status
    from public.treatment_plans
   where evaluation_appointment_id = p_agendamento
     for update;
  if v_plano_status in ('ACCEPTED', 'COMPLETED') then
    raise exception 'O plano desta avaliação já foi fechado.' using errcode = 'invalid_parameter_value';
  end if;

  if v_plano is null then
    insert into public.treatment_plans
      (evaluation_appointment_id, client_id, branch_id, professional_id, montado_por, professional_notes, status, updated_at)
    values
      (p_agendamento, v_cliente, v_unidade, (p_dados ->> 'profissional')::uuid, coalesce(p_dados ->> 'montado_por', p_dados ->> 'profissional')::uuid,
       nullif(btrim(coalesce(p_dados ->> 'notas_do_plano', '')), ''), 'PROPOSED', now())
    returning id into v_plano;
  else
    update public.treatment_plans
       set client_id          = v_cliente,
           branch_id          = v_unidade,
           -- R109: a escolhida fica; a de quem gera só entra no que está por escolher.
           professional_id    = coalesce(professional_id, (p_dados ->> 'profissional')::uuid),
           montado_por        = coalesce(p_dados ->> 'montado_por', p_dados ->> 'profissional')::uuid,
           -- PT2: sem a chave (quem gera não anota), a anotação que havia fica.
           professional_notes = case when p_dados ? 'notas_do_plano'
                                     then nullif(btrim(coalesce(p_dados ->> 'notas_do_plano', '')), '')
                                     else professional_notes end,
           status             = 'PROPOSED',
           updated_at         = now()
     where id = v_plano;
  end if;

  -- 22ª A20: o desconto do plano combinado no editor (sem a chave, o que havia fica).
  if p_dados ? 'desconto_combinado' then
    update public.treatment_plans
       set desconto_combinado_tipo  = case when coalesce((p_dados -> 'desconto_combinado' ->> 'valor')::numeric, 0) > 0
                                           then p_dados -> 'desconto_combinado' ->> 'tipo' end,
           desconto_combinado_valor = greatest(coalesce((p_dados -> 'desconto_combinado' ->> 'valor')::numeric, 0), 0),
           desconto_combinado_por   = case when coalesce((p_dados -> 'desconto_combinado' ->> 'valor')::numeric, 0) > 0
                                           then p_ator end
     where id = v_plano;
  end if;

  -- As sessões do editor substituem as que havia (cascade leva os procedimentos).
  delete from public.treatment_plan_sessions where plan_id = v_plano;
  for v_sessao in select * from jsonb_array_elements(v_sessoes)
  loop
    insert into public.treatment_plan_sessions (plan_id, sort_order)
    values (v_plano, v_ordem)
    returning id into v_sessao_id;

    insert into public.treatment_plan_session_procedures (session_id, procedure_id, price, sort_order, products)
    select v_sessao_id,
           (pr ->> 'procedure_id')::uuid,
           coalesce((pr ->> 'price')::numeric, 0),
           coalesce((pr ->> 'sort_order')::int, (o - 1)::int),
           case when jsonb_typeof(pr -> 'products') = 'array' then pr -> 'products' else '[]'::jsonb end
      from jsonb_array_elements(coalesce(v_sessao -> 'procedimentos', '[]'::jsonb)) with ordinality as t(pr, o);

    v_ordem := v_ordem + 1;
  end loop;

  if v_registro then
    select id into v_prontuario from public.medical_records where client_id = v_cliente;
    if v_prontuario is null then
      insert into public.medical_records (client_id) values (v_cliente) returning id into v_prontuario;
    end if;

    insert into public.medical_record_entries
      (medical_record_id, appointment_id, professional_id, queixas, notes, intercurrences, form_data)
    values
      (v_prontuario, p_agendamento, v_prof, p_dados ->> 'queixas', p_dados ->> 'notas', p_dados ->> 'intercorrencias',
       case when v_ficha is not null then jsonb_build_object('ficha', v_ficha) end)
    on conflict (appointment_id) do update
      set medical_record_id = excluded.medical_record_id,
          professional_id   = excluded.professional_id,
          queixas           = case when p_dados ? 'queixas' then excluded.queixas else medical_record_entries.queixas end,
          notes             = case when p_dados ? 'notas' then excluded.notes else medical_record_entries.notes end,
          intercurrences    = case when p_dados ? 'notas' then excluded.intercurrences else medical_record_entries.intercurrences end,
          form_data         = case when v_ficha is not null
                                   then coalesce(medical_record_entries.form_data, '{}'::jsonb) || jsonb_build_object('ficha', v_ficha)
                                   else medical_record_entries.form_data end;

    if v_anamnese is not null and coalesce(v_anamnese -> 'respostas', '{}'::jsonb) <> '{}'::jsonb then
      update public.medical_records set general_anamnesis = v_anamnese where id = v_prontuario;
    end if;
    -- A equipe revisou a ficha de saúde (mudando ou não): o pendente da cliente fecha.
    if v_pendente is not null and v_pendente <> '{}'::jsonb then
      update public.pre_atendimentos
         set status = 'RESPONDIDO', respostas = v_pendente, respondido_em = now(),
             origem = 'EQUIPE', respondido_por = p_ator, updated_at = now()
       where client_id = v_cliente and tenant_id = p_tenant and status = 'PENDENTE';
    end if;
  end if;

  -- D5 da 15ª: o plano PROPOSTO não vai ao PDV (a comanda nasce no aceite).
  insert into public.appointment_history
    (appointment_id, changed_by_id, changed_by_name, action, description)
  values (
    p_agendamento, p_ator, coalesce(p_ator_nome, 'Profissional'), 'PLAN_PROPOSED',
    case when v_registro
         then format('Plano de tratamento proposto — %s %s', v_ordem, case when v_ordem = 1 then 'sessão' else 'sessões' end)
         else format('Plano de tratamento gerado da avaliação concluída e proposto — %s %s', v_ordem, case when v_ordem = 1 then 'sessão' else 'sessões' end) end
  );

  return v_plano;
end
$function$;

notify pgrst, 'reload schema';
