-- O limite da Meta (o Heitor, 23/12: "tem como ver essa informacao e mostrar ao
-- usuario e ai sim limitar o envio?"). A Meta diz o nível, e não o quanto já se
-- usou: quem conta somos nós. Pessoas diferentes que receberam template fora da
-- janela nas últimas 24 horas, por todos os números da rede na mesma conta.

create index if not exists messages_template_do_numero_idx on public.messages (whatsapp_number_id, created_at) where template_id is not null;

create or replace function public.whatsapp_uso_do_limite(p_tenant uuid, p_waba text, p_agora timestamptz)
returns jsonb language sql stable security definer set search_path to '' as $$
  with pessoa as (
    select coalesce(private.telefone_chave(c.contact_phone), c.id::text) as quem, max(m.created_at) as ultima
      from public.whatsapp_numbers n
      join public.messages m on m.whatsapp_number_id = n.id
      join public.conversations c on c.id = m.conversation_id
     where n.tenant_id = p_tenant and n.waba_id = p_waba and n.provider = 'official' and m.tenant_id = p_tenant
       and m.template_id is not null and m.direction = 'outbound' and m.status <> 'failed'
       and m.created_at > p_agora - interval '24 hours' and m.created_at <= p_agora
       and not exists (select 1 from public.messages e
                        where e.conversation_id = m.conversation_id and e.direction = 'inbound'
                          and e.created_at > m.created_at - interval '24 hours' and e.created_at <= m.created_at)
     group by 1
  )
  select jsonb_build_object('usadas', count(*), 'abre_em', min(ultima) + interval '24 hours') from pessoa
$$;

revoke execute on function public.whatsapp_uso_do_limite(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.whatsapp_uso_do_limite(uuid, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
