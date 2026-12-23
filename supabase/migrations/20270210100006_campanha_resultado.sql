-- O resultado da campanha por WhatsApp (o Heitor, 23/12: "Descadastro e
-- resultado ok"). Entregue, lida e cobrada vêm da própria mensagem.
create or replace function public.metrics_campanha_rodada(p_tenant uuid, p_rodada uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  with linhas as (
    select d.situacao, d.motivo, d.respondida_em, m.status, m.cobrada, m.cobranca_categoria,
           p.telefone_chave is not null as saiu
      from public.campanha_destinatarios d
      left join lateral (select x.status, x.cobrada, x.cobranca_categoria from public.messages x
                          where x.campanha_destinatario_id = d.id order by x.created_at desc limit 1) m on true
      -- Saiu por causa dela: depois do envio, na mesma janela da resposta (7 dias).
      left join public.campanha_preferencias p on p.tenant_id = p_tenant and p.telefone_chave = d.telefone_chave and p.situacao = 'SAIU'
       and p.origem in ('resposta', 'meta', 'portal') and p.em >= d.enviada_em and p.em <= d.enviada_em + interval '7 days'
     where d.rodada_id = p_rodada and d.tenant_id = p_tenant
  )
  select jsonb_build_object(
    'total', count(*),
    'enviadas', count(*) filter (where l.situacao = 'ENVIADA'),
    'entregues', count(*) filter (where l.situacao = 'ENVIADA' and l.status in ('delivered', 'read')),
    'lidas', count(*) filter (where l.situacao = 'ENVIADA' and l.status = 'read'),
    'respondidas', count(*) filter (where l.situacao = 'ENVIADA' and l.respondida_em is not null),
    'sairam', count(*) filter (where l.situacao = 'ENVIADA' and l.saiu),
    'falharam', count(*) filter (where l.situacao = 'FALHOU'),
    'puladas', count(*) filter (where l.situacao = 'PULADA'),
    'incertas', count(*) filter (where l.situacao = 'INCERTA'),
    'canceladas', count(*) filter (where l.situacao = 'CANCELADA'),
    'faltam', count(*) filter (where l.situacao in ('FILA', 'ENVIANDO')),
    'cobradas', coalesce((select jsonb_object_agg(c.categoria, c.n) from (select x.cobranca_categoria as categoria, count(*) as n from linhas x
                  where x.cobrada and x.status in ('delivered', 'read') and x.cobranca_categoria is not null group by 1) c), '{}'::jsonb),
    'puladas_por', coalesce((select jsonb_object_agg(q.motivo, q.n) from (select x.motivo, count(*) as n from linhas x
                  where x.situacao = 'PULADA' and x.motivo is not null group by 1) q), '{}'::jsonb))
    from linhas l having count(*) > 0
$$;

-- As enviadas e as lidas por WhatsApp de cada campanha, ao lado das do aviso no celular, sem somar.
create or replace function public.metrics_campanhas_whatsapp(p_tenant uuid)
returns table (campanha_id uuid, enviadas bigint, lidas bigint) language sql stable security definer set search_path to '' as $$
  select r.campanha_id, count(*), count(*) filter (where exists (select 1 from public.messages x where x.campanha_destinatario_id = d.id and x.status = 'read'))
    from public.campanha_destinatarios d join public.campanha_rodadas r on r.id = d.rodada_id
   where d.tenant_id = p_tenant and d.situacao = 'ENVIADA' group by r.campanha_id
$$;

revoke execute on function public.metrics_campanha_rodada(uuid, uuid), public.metrics_campanhas_whatsapp(uuid) from public, anon, authenticated;
grant execute on function public.metrics_campanha_rodada(uuid, uuid), public.metrics_campanhas_whatsapp(uuid) to service_role;

notify pgrst, 'reload schema';
