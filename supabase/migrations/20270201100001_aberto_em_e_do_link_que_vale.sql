-- DT-01 (Conferência 2, 16/12): a linha da tela Documentos diz "o envio mais
-- recente, se o link vale ou venceu e se a cliente abriu". Gerar outro link
-- revoga o anterior inteiro (DL-01), e a linha seguia com o "aberto em" do link
-- revogado ao lado do envio e da validade do novo, que ninguém abriu. Só conta a
-- abertura de depois do último link gerado. O resto da função é o de
-- 20261014000002.

create or replace function public.documentos_emitidos(
  p_tenant uuid, p_branch_ids uuid[], p_from timestamptz, p_to timestamptz
)
returns table(
  id uuid, titulo text, tipo text, status text, situacao text, exigencia text,
  faltando text[], cliente_id uuid, cliente text, branch_id uuid, procedimento text,
  agendamento_em timestamptz, plano_id uuid, criado_em timestamptz, assinado_em timestamptz,
  canal text, envio text, enviado_em timestamptz, aberto_em timestamptz, link_ate timestamptz,
  motivo text, codigo text
)
language sql
stable
set search_path = ''
as $$
  select d.id, d.title, d.kind, d.status,
         case
           when d.status = 'INCOMPLETO' then 'FALTAM_DADOS'
           when d.status in ('A_GERAR', 'PENDENTE') and env.kind is null then 'A_ENVIAR'
           when d.status in ('A_GERAR', 'PENDENTE') then 'ENVIADO'
           else d.status
         end,
         d.enforcement, d.missing_fields, d.client_id, c.name, d.branch_id, pr.name,
         a.scheduled_at, d.treatment_plan_id, d.created_at, d.signed_at,
         sig.channel, env.kind, env.created_at, abr.created_at, lnk.expires_at,
         d.closed_reason, d.verification_code
    from public.issued_documents d
    left join public.clients c on c.id = d.client_id
    left join public.procedures pr on pr.id = d.procedure_id
    left join public.appointments a on a.id = d.appointment_id
    left join lateral (
      select e.kind, e.created_at from public.issued_document_events e
       where e.issued_document_id = d.id
         and e.kind in ('LINK_GERADO', 'NOTIFICADO_PORTAL', 'LINK_ENVIADO_CONVERSA')
       order by e.created_at desc, e.id desc limit 1
    ) env on true
    left join lateral (
      select e.created_at from public.issued_document_events e
       where e.issued_document_id = d.id and e.kind in ('VISUALIZADO', 'IDENTIDADE_OK')
         and not exists (
           select 1 from public.issued_document_events g
            where g.issued_document_id = d.id and g.kind = 'LINK_GERADO' and g.created_at > e.created_at
         )
       order by e.created_at desc limit 1
    ) abr on true
    left join lateral (
      select l.expires_at from public.document_sign_links l
       where l.issued_document_id = d.id and l.used_at is null and l.revoked_at is null
         and l.expires_at > now()
       order by l.created_at desc limit 1
    ) lnk on true
    left join lateral (
      select s.channel from public.document_signatures s
       where s.issued_document_id = d.id order by s.signed_at desc limit 1
    ) sig on true
   where d.tenant_id = p_tenant
     and (p_branch_ids is null or d.branch_id = any (p_branch_ids))
     and d.created_at between p_from and p_to
$$;

revoke execute on function public.documentos_emitidos(uuid, uuid[], timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.documentos_emitidos(uuid, uuid[], timestamptz, timestamptz) to service_role;

notify pgrst, 'reload schema';
