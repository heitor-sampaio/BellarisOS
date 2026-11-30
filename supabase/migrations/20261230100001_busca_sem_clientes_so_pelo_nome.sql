-- D2/A4 da 51ª simulação (2026-11-30): sem o Clientes, a busca acha a cliente
-- SÓ PELO NOME (CG-17 e BA-05 do catálogo; o resumo do cargo diz "Sem
-- Clientes, ela acha a cliente pela busca (só pelo nome)…"). Quem tem só o
-- Prontuário achava a cliente pelo telefone e pelo CPF — a linha saía sem o
-- cadastro (`semOCadastro`), mas o número que ela não vê confirmava de quem
-- era (princípio 3: o que a tela diz é o que vale).
--
-- `buscarTudo` (actions/busca.ts) decide pelo Clientes em Ver e pede o tipo
-- `cliente_pelo_nome` (no lugar de `cliente`) e `p_so_nome` nas arquivadas.
-- O corpo da `busca_universal` é o vivo (pg_get_functiondef, 30/11) com o
-- ramo da cliente trocado; os outros ramos não mudam.

create or replace function public.busca_universal(p_tenant uuid, p_termo text, p_tipos text[], p_unidade uuid default null::uuid, p_crm_dono uuid default null::uuid, p_agenda_dono uuid default null::uuid, p_limite integer default 5)
 returns table(tipo text, id uuid, titulo text, subtitulo text, extra jsonb)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with t as (
    select private.sem_acento(regexp_replace(trim(coalesce(p_termo, '')), '\s+', ' ', 'g')) as v_bruto,
           regexp_replace(coalesce(p_termo, ''), '\D', '', 'g') as v_digitos
  ),
  q as (
    select
      replace(replace(replace(v_bruto, '\', '\\'), '%', '\%'), '_', '\_') as v_esc,
      string_to_array(replace(replace(replace(v_bruto, '\', '\\'), '%', '\%'), '_', '\_'), ' ') as v_palavras,
      case when length(v_digitos) >= 3 and v_bruto !~ '[a-z]' then v_digitos end as v_dig
    from t
    where length(v_bruto) >= 2
  )

  -- A cliente: com o Clientes ('cliente'), pelo nome, e-mail, telefone e CPF;
  -- sem ele ('cliente_pelo_nome', quem a acha pelo Prontuário), só pelo nome.
  (select 'cliente'::text, c.id, c.name, c.phone,
          jsonb_build_object('email', c.email)
   from public.clients c, q
   where ('cliente' = any(p_tipos) or 'cliente_pelo_nome' = any(p_tipos))
     and c.tenant_id = p_tenant
     and c.is_active
     and case when 'cliente' = any(p_tipos) then
           (private.tem_todas(private.sem_acento(concat_ws(' ', c.name, c.email,
              regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'),
              regexp_replace(coalesce(c.document, ''), '\D', '', 'g'))), q.v_palavras)
            or (q.v_dig is not null and (
                  private.telefone_casa(c.phone, q.v_dig)
               or regexp_replace(coalesce(c.document, ''), '\D', '', 'g') like '%' || q.v_dig || '%')))
         else private.tem_todas(private.sem_acento(c.name), q.v_palavras)
         end
   order by (private.sem_acento(c.name) like q.v_esc || '%') desc, c.name
   limit greatest(1, least(coalesce(p_limite, 5), 20)))

  union all

  (select 'oportunidade'::text, l.id, l.name::text, s.name::text,
          jsonb_build_object(
            'funilId',  s.funnel_id,
            'desfecho', s.outcome,
            'dono',     u.name)
   from public.leads l
   left join public.crm_stages s on s.id = l.crm_stage_id
   left join public.crm_funnels fu on fu.id = s.funnel_id
   left join public.users u on u.id = l.owner_id
   cross join q
   where 'oportunidade' = any(p_tipos)
     and l.tenant_id = p_tenant
     and fu.archived_at is null
     and (p_crm_dono is null or l.owner_id is null or l.owner_id = p_crm_dono)
     and (private.tem_todas(private.sem_acento(concat_ws(' ', l.name, l.email,
            regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'))), q.v_palavras)
          or (q.v_dig is not null and private.telefone_casa(l.phone, q.v_dig)))
   order by (coalesce(s.outcome, 'OPEN') = 'OPEN') desc,
            (private.sem_acento(l.name) like q.v_esc || '%') desc,
            l.updated_at desc
   limit greatest(1, least(coalesce(p_limite, 5), 20)))

  union all

  (select 'agendamento'::text, a.id, cl.name, pr.name,
          jsonb_build_object(
            'quando',       a.scheduled_at,
            'status',       a.status,
            'profissional', u.name,
            'unidade',      b.name,
            'unidade_id',   b.id,
            'dia',          to_char(a.scheduled_at at time zone b.fuso, 'YYYY-MM-DD'))
   from public.appointments a
   join public.branches b  on b.id = a.branch_id and b.tenant_id = p_tenant
   join public.clients  cl on cl.id = a.client_id
   left join public.procedures pr on pr.id = a.procedure_id
   left join public.users u on u.id = a.professional_id
   cross join q
   where 'agendamento' = any(p_tipos)
     and a.scheduled_at >= (date_trunc('day', now() at time zone b.fuso) at time zone b.fuso)
     and a.status::text in ('SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS')
     and (p_unidade is null or a.branch_id = p_unidade)
     and (p_agenda_dono is null or a.professional_id = p_agenda_dono)
     and (private.tem_todas(private.sem_acento(concat_ws(' ', cl.name,
            regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'))), q.v_palavras)
          or (q.v_dig is not null and private.telefone_casa(cl.phone, q.v_dig)))
   order by a.scheduled_at
   limit greatest(1, least(coalesce(p_limite, 5), 20)))

  union all

  (select 'membro'::text, u.id, u.name, r.label,
          jsonb_build_object('email', u.email, 'ativo', u.is_active, 'unidade', b.name)
   from public.users u
   left join public.tenant_roles r on r.id = u.role_id
   left join public.branches b on b.id = u.branch_id
   cross join q
   where 'membro' = any(p_tipos)
     and u.tenant_id = p_tenant
     and (p_unidade is null or u.branch_id = p_unidade)
     and private.tem_todas(private.sem_acento(concat_ws(' ', u.name, u.email)), q.v_palavras)
   order by u.is_active desc, (private.sem_acento(u.name) like q.v_esc || '%') desc, u.name
   limit greatest(1, least(coalesce(p_limite, 5), 20)))

  union all

  (select 'procedimento'::text, p.id, p.name, p.category,
          jsonb_build_object('preco', p.price, 'duracao', p.duration_min)
   from public.procedures p, q
   where 'procedimento' = any(p_tipos)
     and p.tenant_id = p_tenant
     and p.is_active
     and (p_unidade is null or p.branch_id = p_unidade or (
            p.branch_id is null and (
              not exists (select 1 from public.procedure_branch_availability av where av.procedure_id = p.id)
              or exists (select 1 from public.procedure_branch_availability av
                         where av.procedure_id = p.id and av.branch_id = p_unidade))))
     and private.tem_todas(private.sem_acento(concat_ws(' ', p.name, p.category)), q.v_palavras)
   order by (private.sem_acento(p.name) like q.v_esc || '%') desc, p.name
   limit greatest(1, least(coalesce(p_limite, 5), 20)))

  union all

  (select 'pacote'::text, sp.id, sp.name, null::text,
          jsonb_build_object('preco', sp.price, 'sessoes', sp.total_sessions)
   from public.service_packages sp, q
   where 'pacote' = any(p_tipos)
     and sp.tenant_id = p_tenant
     and sp.is_active
     and (p_unidade is null or sp.branch_id is null or sp.branch_id = p_unidade)
     and private.tem_todas(private.sem_acento(sp.name), q.v_palavras)
   order by (private.sem_acento(sp.name) like q.v_esc || '%') desc, sp.name
   limit greatest(1, least(coalesce(p_limite, 5), 20)))

  union all

  (select 'produto'::text, pd.id, pd.name, pd.category,
          jsonb_build_object('sku', pd.sku, 'unidadeDeMedida', pd.unit)
   from public.products pd, q
   where 'produto' = any(p_tipos)
     and pd.tenant_id = p_tenant
     and pd.is_active
     and (p_unidade is null or pd.branch_id is null or pd.branch_id = p_unidade)
     and private.tem_todas(private.sem_acento(concat_ws(' ', pd.name, pd.sku, pd.barcode)), q.v_palavras)
   order by (private.sem_acento(pd.name) like q.v_esc || '%') desc, pd.name
   limit greatest(1, least(coalesce(p_limite, 5), 20)))
$function$;

-- As arquivadas: o parâmetro novo muda a assinatura — a antiga sai, para não
-- ficarem as duas.
drop function if exists public.busca_clientes_arquivados(uuid, text, integer);

create function public.busca_clientes_arquivados(p_tenant uuid, p_termo text, p_limite integer default 5, p_so_nome boolean default false)
 returns table(id uuid, titulo text, subtitulo text, extra jsonb)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with t as (
    select private.sem_acento(regexp_replace(trim(coalesce(p_termo, '')), '\s+', ' ', 'g')) as v_bruto,
           regexp_replace(coalesce(p_termo, ''), '\D', '', 'g') as v_digitos
  ),
  q as (
    select
      replace(replace(replace(v_bruto, '\', '\\'), '%', '\%'), '_', '\_') as v_esc,
      string_to_array(replace(replace(replace(v_bruto, '\', '\\'), '%', '\%'), '_', '\_'), ' ') as v_palavras,
      case when length(v_digitos) >= 3 and v_bruto !~ '[a-z]' then v_digitos end as v_dig
    from t
    where length(v_bruto) >= 2
  )
  select c.id, c.name, c.phone, jsonb_build_object('email', c.email, 'arquivada', true)
  from public.clients c, q
  where c.tenant_id = p_tenant
    and not c.is_active
    and case when coalesce(p_so_nome, false) then
          private.tem_todas(private.sem_acento(c.name), q.v_palavras)
        else
          (private.tem_todas(private.sem_acento(concat_ws(' ', c.name, c.email,
             regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'),
             regexp_replace(coalesce(c.document, ''), '\D', '', 'g'))), q.v_palavras)
           or (q.v_dig is not null and (
                 private.telefone_casa(c.phone, q.v_dig)
              or regexp_replace(coalesce(c.document, ''), '\D', '', 'g') like '%' || q.v_dig || '%')))
        end
  order by (private.sem_acento(c.name) like q.v_esc || '%') desc, c.name
  limit greatest(1, least(coalesce(p_limite, 5), 20))
$function$;

revoke execute on function public.busca_clientes_arquivados(uuid, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.busca_clientes_arquivados(uuid, text, integer, boolean) to service_role;

notify pgrst, 'reload schema';
