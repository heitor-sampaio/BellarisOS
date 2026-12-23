-- Quem aceitou, quem saiu e a falha que chega depois (o Heitor, 23/12:
-- "Descadastro e resultado ok"; o consentimento é proposta aprovada por ele).

create index if not exists campanha_destinatarios_conversa_idx on public.campanha_destinatarios (conversa_id, enviada_em desc) where conversa_id is not null;

-- Grava o que o CELULAR disse. Verdadeiro = mudou (só então se confirma a ela).
-- A planilha e o cadastro não desfazem a saída; retomar pelo WhatsApp só
-- desfaz a saída que veio de lá. Situação nula = volta a "sem registro".
create or replace function public.campanha_preferencia_gravar(
  p_tenant uuid, p_telefone text, p_situacao text, p_origem text, p_cliente uuid, p_por uuid, p_por_nome text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_chave text := private.telefone_chave(p_telefone); v_n integer;
begin
  if v_chave is null then return false; end if;
  if p_situacao is null then
    delete from public.campanha_preferencias p
     where p.tenant_id = p_tenant and p.telefone_chave = v_chave and (p_origem <> 'meta' or (p.origem = 'meta' and p.situacao = 'SAIU'));
  else
    insert into public.campanha_preferencias as p (tenant_id, telefone_chave, situacao, origem, client_id, por, por_nome)
    values (p_tenant, v_chave, p_situacao, p_origem, p_cliente, p_por, p_por_nome)
    on conflict (tenant_id, telefone_chave) do update
       set situacao = excluded.situacao, origem = excluded.origem, em = now(), client_id = excluded.client_id, por = excluded.por, por_nome = excluded.por_nome
     where p.situacao <> excluded.situacao and not (p.situacao = 'SAIU' and excluded.origem in ('importacao', 'cadastro'));
  end if;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

create or replace function public.campanha_preferencia_de(p_tenant uuid, p_telefone text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('situacao', p.situacao, 'origem', p.origem, 'em', p.em, 'por_nome', p.por_nome)
    from public.campanha_preferencias p where p.tenant_id = p_tenant and p.telefone_chave = private.telefone_chave(p_telefone)
$$;

-- Ela escreveu numa conversa: marca a campanha respondida (até 7 dias) e
-- devolve o telefone e a ficha para onde a última foi. Nulo = nunca recebeu.
-- Pela conversa ou pelo celular naquele número: o WhatsApp responde muitas vezes
-- sem o nono dígito. A incerta vale (pode ter chegado), e a da campanha excluída,
-- que perdeu a linha, vale pela mensagem que ficou na conversa.
create or replace function public.campanha_resposta(p_tenant uuid, p_conversa uuid, p_em timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare d record; c record;
begin
  select cv.contact_phone, cv.client_id, cv.whatsapp_number_id into c from public.conversations cv where cv.id = p_conversa and cv.tenant_id = p_tenant;
  if not found then return null; end if;
  select x.id, x.telefone, x.client_id, x.situacao, x.enviada_em, x.respondida_em into d
    from public.campanha_destinatarios x join public.campanha_rodadas r on r.id = x.rodada_id
   where x.tenant_id = p_tenant and x.situacao in ('ENVIADA', 'INCERTA')
     and (x.conversa_id = p_conversa or (r.numero_id = c.whatsapp_number_id and x.telefone_chave = private.telefone_chave(c.contact_phone)))
   order by coalesce(x.enviada_em, x.concluida_em) desc nulls last limit 1;
  if not found then
    if c.contact_phone is not null and exists (select 1 from public.messages m where m.conversation_id = p_conversa and m.de_campanha
                                                 and m.direction = 'outbound' and m.status <> 'failed') then
      return jsonb_build_object('telefone', c.contact_phone, 'client_id', c.client_id);
    end if;
    return null;
  end if;
  if d.situacao = 'ENVIADA' and d.respondida_em is null and p_em <= d.enviada_em + interval '7 days' then
    update public.campanha_destinatarios set respondida_em = greatest(p_em, d.enviada_em) where id = d.id;
  end if;
  return jsonb_build_object('telefone', d.telefone, 'client_id', d.client_id);
end $$;

-- A falha que chega depois do "enviada". De volta à fila só com a rodada viva:
-- na terminada fica como falha, e na cancelada só a linha se corrige.
-- `p_mensagem`: só vale a falha da ÚLTIMA mensagem dela. A Meta repete avisos, e
-- o da mensagem antiga devolveria à fila quem já recebeu o reenvio.
-- `p_na_conclusao`: a falha chegou antes de o envio concluir, e a conclusão já a
-- gravou como FALHOU; quem concluiu aplica o efeito. O webhook repetido, não.
drop function if exists public.campanha_falhou_depois(uuid, text, text, integer, boolean);
drop function if exists public.campanha_falhou_depois(uuid, text, text, integer, boolean, uuid);
create or replace function public.campanha_falhou_depois(p_destinatario uuid, p_situacao text, p_motivo text, p_erro integer, p_conta boolean, p_mensagem uuid, p_na_conclusao boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_rodada uuid; v_viva boolean; v_seguidas integer;
begin
  if p_situacao not in ('FALHOU', 'PULADA', 'FILA') then raise exception 'situacao invalida'; end if;
  select r.id, r.situacao in ('NA_FILA', 'ENVIANDO', 'PAUSADA') into v_rodada, v_viva
    from public.campanha_destinatarios d join public.campanha_rodadas r on r.id = d.rodada_id where d.id = p_destinatario for update of r;
  if v_rodada is null then return null; end if;
  if exists (select 1 from public.messages m join public.messages nova on nova.campanha_destinatario_id = p_destinatario and nova.created_at > m.created_at
              where m.id = p_mensagem) then return null; end if;
  update public.campanha_destinatarios d
     set situacao = case when p_situacao = 'FILA' and not v_viva then 'FALHOU' else p_situacao end,
         motivo = case when p_situacao = 'FILA' and v_viva then null else p_motivo end,
         erro_codigo = case when p_situacao = 'FILA' and v_viva then null else p_erro end,
         enviada_em = null, concluida_em = coalesce(d.concluida_em, now()),
         do_numero = p_conta and (p_situacao = 'FALHOU' or p_situacao = 'FILA' and not v_viva),
         ordem = case when p_situacao = 'FILA' and v_viva then d.ordem + (select max(x.ordem) from public.campanha_destinatarios x where x.rodada_id = d.rodada_id) else d.ordem end
   where d.id = p_destinatario and (d.situacao = 'ENVIADA' or p_na_conclusao and d.situacao = 'FALHOU');
  if not found then return null; end if;
  -- Muda a rodada também quando a conta não muda, para a tela receber o sinal.
  select count(*) into v_seguidas from private.campanha_falhas_juntas(p_destinatario);
  update public.campanha_rodadas set falhas_seguidas = v_seguidas where id = v_rodada;
  return jsonb_build_object('rodada_id', v_rodada, 'viva', v_viva, 'seguidas', v_seguidas);
end $$;

revoke execute on function public.campanha_preferencia_gravar(uuid, text, text, text, uuid, uuid, text), public.campanha_preferencia_de(uuid, text),
  public.campanha_resposta(uuid, uuid, timestamptz), public.campanha_falhou_depois(uuid, text, text, integer, boolean, uuid, boolean) from public, anon, authenticated;
grant execute on function public.campanha_preferencia_gravar(uuid, text, text, text, uuid, uuid, text), public.campanha_preferencia_de(uuid, text),
  public.campanha_resposta(uuid, uuid, timestamptz), public.campanha_falhou_depois(uuid, text, text, integer, boolean, uuid, boolean) to service_role;

notify pgrst, 'reload schema';
