-- D2 da 49ª simulação (documentos:DA-07; plataforma:AD-20): o documento
-- pendente fica na versão do modelo com que nasceu, e "quem a quer no documento
-- pendente o substitui". Não havia como: a v2 do termo só chegava ao documento
-- aberto cancelando o agendamento e agendando de novo.
--
-- Uma transação: o aberto (A_GERAR, INCOMPLETO, PENDENTE) vira SUBSTITUIDO, o
-- link dele deixa de abrir, e nasce outro igual na versão ATUAL do mesmo modelo
-- (o mesmo agendamento, plano ou pacote, e o pagamento combinado). O novo nasce
-- A_GERAR: o app o monta ao mostrar (`garantirRenderizado`). O assinado não se
-- substitui por aqui (DA-07/DA-08: o assinado nunca muda) — a troca do
-- pagamento de um contrato assinado segue em `documento_substituir`.
-- Como `documento_substituir`, não grava `termo.emitido`: é o mesmo documento,
-- noutra versão, e nada se move sozinho (princípio 6). Decisão do Claude, 29/11.

create or replace function public.documento_substituir_pela_versao_nova(p_doc uuid, p_tenant uuid, p_ator uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc    public.issued_documents%rowtype;
  v_versao integer;
  v_t      record;
  v_novo   uuid;
begin
  select * into v_doc from public.issued_documents d
   where d.id = p_doc and d.tenant_id = p_tenant for update;
  if not found then
    raise exception 'Documento não encontrado.' using errcode = 'no_data_found';
  end if;
  if v_doc.status not in ('A_GERAR', 'INCOMPLETO', 'PENDENTE') then
    raise exception 'Só o documento que espera a assinatura muda de versão.' using errcode = 'P0001';
  end if;

  select t.id, t.name, t.enforcement, t.is_active, v.id as versao, v.version, v.source
    into v_t
    from public.document_templates t
    join public.document_template_versions v on v.template_id = t.id and v.version = t.current_version
   where t.id = v_doc.template_id and t.tenant_id = p_tenant;
  if not found then
    raise exception 'Este documento não tem modelo para mudar de versão.' using errcode = 'P0001';
  end if;
  select v.version into v_versao from public.document_template_versions v where v.id = v_doc.template_version_id;
  if v_t.versao = v_doc.template_version_id or v_t.version <= coalesce(v_versao, 0) then
    raise exception 'Este documento já está na versão mais nova do modelo.' using errcode = 'P0001';
  end if;
  if not v_t.is_active then
    raise exception 'O modelo deste documento está desativado.' using errcode = 'P0001';
  end if;

  update public.issued_documents d
     set status = 'SUBSTITUIDO', closed_by = p_ator, closed_at = now(),
         closed_reason = 'Substituído pela versão ' || v_t.version || ' do modelo'
   where d.id = p_doc;

  update public.document_sign_links l set revoked_at = now()
   where l.issued_document_id = p_doc and l.used_at is null and l.revoked_at is null;

  insert into public.issued_documents (
    tenant_id, branch_id, client_id, template_id, template_version_id, appointment_id, treatment_plan_id,
    client_package_id, service_package_id, procedure_id, kind, source, title, moment, enforcement, payment_snapshot)
  values (v_doc.tenant_id, v_doc.branch_id, v_doc.client_id, v_doc.template_id, v_t.versao, v_doc.appointment_id,
          v_doc.treatment_plan_id, v_doc.client_package_id, v_doc.service_package_id, v_doc.procedure_id, v_doc.kind,
          v_t.source, v_t.name, v_doc.moment, v_t.enforcement, v_doc.payment_snapshot)
  returning id into v_novo;

  update public.issued_documents d set replaced_by = v_novo where d.id = p_doc;

  insert into public.issued_document_events (issued_document_id, tenant_id, kind, actor_user_id, details)
  values (p_doc, p_tenant, 'SUBSTITUIDO', p_ator, jsonb_build_object('novo', v_novo, 'versao', v_t.version)),
         (v_novo, p_tenant, 'EMITIDO', p_ator, jsonb_build_object('substitui', p_doc, 'versao', v_t.version));
  return v_novo;
end $$;

revoke execute on function public.documento_substituir_pela_versao_nova(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.documento_substituir_pela_versao_nova(uuid, uuid, uuid) to service_role;

notify pgrst, 'reload schema';
