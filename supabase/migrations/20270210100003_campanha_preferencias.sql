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
-- devolve o telefone e a ficha para onde a última foi. Nulo = nunca recebeu ali.
create or replace function public.campanha_resposta(p_tenant uuid, p_conversa uuid, p_em timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare d record;
begin
  select x.id, x.telefone, x.client_id, x.enviada_em, x.respondida_em into d from public.campanha_destinatarios x
   where x.tenant_id = p_tenant and x.conversa_id = p_conversa and x.situacao = 'ENVIADA' order by x.enviada_em desc limit 1;
  if not found then return null; end if;
  if d.respondida_em is null and p_em <= d.enviada_em + interval '7 days' then
    update public.campanha_destinatarios set respondida_em = greatest(p_em, d.enviada_em) where id = d.id;
  end if;
  return jsonb_build_object('telefone', d.telefone, 'client_id', d.client_id);
end $$;

-- A falha que chega depois do "enviada". De volta à fila só com a rodada viva:
-- na terminada fica como falha, e na cancelada só a linha se corrige.
create or replace function public.campanha_falhou_depois(p_destinatario uuid, p_situacao text, p_motivo text, p_erro integer, p_conta boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_rodada uuid; v_viva boolean; v_seguidas integer;
begin
  if p_situacao not in ('FALHOU', 'PULADA', 'FILA') then raise exception 'situacao invalida'; end if;
  select r.id, r.situacao in ('NA_FILA', 'ENVIANDO', 'PAUSADA') into v_rodada, v_viva
    from public.campanha_destinatarios d join public.campanha_rodadas r on r.id = d.rodada_id where d.id = p_destinatario for update of r;
  if v_rodada is null then return null; end if;
  update public.campanha_destinatarios d
     set situacao = case when p_situacao = 'FILA' and not v_viva then 'FALHOU' else p_situacao end,
         motivo = case when p_situacao = 'FILA' and v_viva then null else p_motivo end,
         erro_codigo = case when p_situacao = 'FILA' and v_viva then null else p_erro end,
         enviada_em = null, concluida_em = now(),
         ordem = case when p_situacao = 'FILA' and v_viva then d.ordem + (select max(x.ordem) from public.campanha_destinatarios x where x.rodada_id = d.rodada_id) else d.ordem end
   where d.id = p_destinatario and d.situacao = 'ENVIADA';
  if not found then return null; end if;
  if p_situacao = 'FALHOU' and p_conta and v_viva then
    update public.campanha_rodadas set falhas_seguidas = falhas_seguidas + 1 where id = v_rodada returning falhas_seguidas into v_seguidas;
  else
    -- Muda a rodada para a tela receber o sinal.
    update public.campanha_rodadas set falhas_seguidas = falhas_seguidas where id = v_rodada;
  end if;
  return jsonb_build_object('rodada_id', v_rodada, 'viva', v_viva, 'seguidas', coalesce(v_seguidas, 0));
end $$;

revoke execute on function public.campanha_preferencia_gravar(uuid, text, text, text, uuid, uuid, text), public.campanha_preferencia_de(uuid, text),
  public.campanha_resposta(uuid, uuid, timestamptz), public.campanha_falhou_depois(uuid, text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.campanha_preferencia_gravar(uuid, text, text, text, uuid, uuid, text), public.campanha_preferencia_de(uuid, text),
  public.campanha_resposta(uuid, uuid, timestamptz), public.campanha_falhou_depois(uuid, text, text, integer, boolean) to service_role;

notify pgrst, 'reload schema';
