-- A rede assina, troca de plano e cancela sozinha (desenho de 2026-12-09):
-- Tarefa 1, a ESTRUTURA e a CONTA. Aqui só entram as colunas, as contas de
-- dinheiro e de data e a simulação (só leitura). A função que grava
-- (assinatura_rede_pedir) vem na Tarefa 2 e usa as mesmas contas privadas, para
-- a tela e o que se grava nunca divergirem (princípio 3).
--
-- Tudo daqui é da plataforma: as funções públicas só do service_role.

-- 1. A mudança agendada e o valor da próxima fatura ---------------------------
alter table public.tenant_subscriptions
  add column if not exists agendado jsonb,
  add column if not exists agendado_vale_em timestamptz,
  add column if not exists valor_proximo_centavos integer not null default 0,
  add column if not exists proporcional_pendente jsonb;

comment on column public.tenant_subscriptions.agendado is
  'O estado que passa a valer em agendado_vale_em: { plan_id, valor_centavos, recursos, adicionais, cancelar, motivo, origem: ''rede'' }. Chave ausente = fica como está.';
comment on column public.tenant_subscriptions.valor_proximo_centavos is
  'O total da próxima fatura: o do agendado (cancelar = 0) ou, sem agendado, valor_total_centavos. Mantido por private.total_da_assinatura.';
comment on column public.tenant_subscriptions.proporcional_pendente is
  'A fatura proporcional da troca em andamento: { chave, valor_centavos, descricao, asaas_payment_id }. A chave grava antes de chamar o Asaas (uma cobrança por troca).';

-- 2. O total do que a fatura cobra: plano + adicionais, com as condições -------
-- É a conta do gatilho, tirada para uma função: a simulação e a gravação usam a
-- mesma (packages/nucleo/src/lib/planos/condicoes.ts é o espelho no app).
create or replace function private.total_do_retrato(p_valor int, p_adicionais jsonb, p_condicoes jsonb)
returns int
language sql
immutable
set search_path = ''
as $$
  select private.valor_com_condicao(p_valor, p_condicoes -> 'plano')
       + private.valor_com_condicao(coalesce((p_adicionais -> 'whatsapp' ->> 'quantidade')::int * (p_adicionais -> 'whatsapp' ->> 'valor_centavos')::int, 0), p_condicoes -> 'whatsapp')
       + private.valor_com_condicao(coalesce((p_adicionais -> 'copilot'  ->> 'quantidade')::int * (p_adicionais -> 'copilot'  ->> 'valor_centavos')::int, 0), p_condicoes -> 'copilot')
$$;

-- O gatilho mantém o total de agora e o da próxima fatura. Segue SECURITY
-- DEFINER com search_path vazio, como está na produção.
create or replace function private.total_da_assinatura()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ag      jsonb := new.agendado;
  v_cond    jsonb;
begin
  new.valor_total_centavos := private.total_do_retrato(new.valor_centavos, new.adicionais, new.condicoes);
  if new.valor_total_centavos between 1 and 499 then
    raise exception using errcode = 'P0001', message = format(
      'A mensalidade ficaria em R$ %s, abaixo do mínimo de R$ 5,00 que o Asaas cobra. Use cortesia (R$ 0,00) ou um desconto menor.',
      replace(to_char(new.valor_total_centavos / 100.0, 'FM0D00'), '.', ','));
  end if;

  if v_ag is null or jsonb_typeof(v_ag) <> 'object' then
    new.valor_proximo_centavos := new.valor_total_centavos;
  elsif coalesce((v_ag ->> 'cancelar')::boolean, false) then
    new.valor_proximo_centavos := 0;
  else
    -- A condição do plano acaba com a troca de plano (private.retrato_sem_plano).
    v_cond := new.condicoes;
    if v_ag ? 'plan_id' and (v_ag ->> 'plan_id') is distinct from new.plan_id::text then
      v_cond := v_cond - 'plano';
    end if;
    new.valor_proximo_centavos := private.total_do_retrato(
      coalesce((v_ag ->> 'valor_centavos')::int, new.valor_centavos),
      coalesce(v_ag -> 'adicionais', new.adicionais),
      v_cond);
  end if;
  return new;
end $$;

-- Recalcula o que existe (o update dispara o gatilho).
update public.tenant_subscriptions set condicoes = condicoes;

-- 3. O ciclo pago --------------------------------------------------------------
-- Começa no vencimento da mensalidade paga mais recente (a avulsa, sem
-- asaas_subscription_id, não conta) e vai até um mês depois. Só vale enquanto o
-- fim está adiante de p_hoje. Sem ciclo, nenhuma linha.
create or replace function private.ciclo_pago(p_tenant uuid, p_hoje date)
returns table (inicio date, fim date)
language sql
stable
set search_path = ''
as $$
  select f.vencimento, (f.vencimento + interval '1 month')::date
    from public.subscription_invoices f
   where f.tenant_id = p_tenant
     and f.asaas_subscription_id is not null
     and not f.removida
     and f.situacao in ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH')
     and (f.vencimento + interval '1 month')::date > p_hoje
   order by f.vencimento desc
   limit 1
$$;

-- 4. O proporcional ------------------------------------------------------------
-- (novo - atual) pelos dias que faltam sobre os dias do ciclo, para baixo. Pago
-- adiantado, o início pode estar no futuro: os dias que faltam nunca passam do
-- ciclo (least). Abaixo do mínimo de R$ 5,00 do Asaas, ou negativo, vale 0.
create or replace function private.proporcional_centavos(p_atual int, p_novo int, p_inicio date, p_fim date, p_hoje date)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when v < 500 then 0 else v::int end
    from (select case when p_fim <= p_inicio then 0
                 else floor((p_novo - p_atual)::numeric * least(p_fim - p_hoje, p_fim - p_inicio) / (p_fim - p_inicio)) end as v) x
$$;

-- 5. A simulação (só leitura) --------------------------------------------------
-- O que a tela mostra antes de confirmar. p_pedido: { acao: 'plano', plano_id },
-- { acao: 'adicional', chave, quantidade }, { acao: 'cancelar' } ou
-- { acao: 'desfazer' }. Devolve { tipo, total_atual, total_novo,
-- proporcional_centavos, vale_em, perde, recusa }.
create or replace function public.assinatura_rede_simular(
  p_tenant uuid, p_pedido jsonb,
  p_hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_acao     text := p_pedido ->> 'acao';
  v_sub      public.tenant_subscriptions;
  v_ten      public.tenants;
  v_ciclo    record;
  v_plano    public.platform_plans;
  v_atual    int := 0;
  v_novo     int;
  v_tipo     text;
  v_prop     int := 0;
  v_vale     timestamptz;
  v_perde    text[] := '{}';
  v_adic     jsonb;
  v_cond     jsonb;
  v_chave    text;
  v_qtd      int;
  v_qtd_old  int;
  v_oferta   jsonb;
  v_preco    int;
  v_cabe     boolean;
  v_nome_ant text;
  v_muda     boolean;
begin
  if v_acao is null or v_acao not in ('plano', 'adicional', 'cancelar', 'desfazer') then
    raise exception using errcode = 'P0001', message = 'Pedido desconhecido.';
  end if;
  select * into v_ten from public.tenants where id = p_tenant;
  if not found then
    raise exception using errcode = 'P0001', message = 'Rede não encontrada.';
  end if;
  select * into v_sub from public.tenant_subscriptions where tenant_id = p_tenant;
  v_atual := coalesce(v_sub.valor_total_centavos, 0);

  -- Fatura vencida em aberto: ninguém muda a assinatura sem pagar; cancelar pode.
  if v_acao <> 'cancelar' and exists (
       select 1 from public.subscription_invoices f
        where f.tenant_id = p_tenant and not f.removida
          and (f.situacao = 'OVERDUE' or (f.situacao = 'PENDING' and f.vencimento < p_hoje))) then
    return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', v_atual,
      'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb,
      'recusa', 'Pague a fatura em aberto antes de mudar a assinatura.');
  end if;

  select * into v_ciclo from private.ciclo_pago(p_tenant, p_hoje);

  if v_acao = 'desfazer' then
    return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', v_atual,
      'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb, 'recusa', null);
  end if;

  if v_acao = 'cancelar' then
    -- No mês pago, usa até o fim dele; sem mês pago, até o fim do teste (ou já).
    v_vale := case
      when v_ciclo.fim is not null then (v_ciclo.fim::timestamp at time zone 'America/Sao_Paulo')
      when v_ten.plan_status = 'trial' and v_ten.trial_ends_at is not null then v_ten.trial_ends_at
      else now() end;
    return jsonb_build_object('tipo', 'cancela', 'total_atual', v_atual, 'total_novo', 0,
      'proporcional_centavos', 0, 'vale_em', v_vale, 'perde', '[]'::jsonb, 'recusa', null);
  end if;

  v_adic := coalesce(v_sub.adicionais, '{}'::jsonb);
  v_cond := coalesce(v_sub.condicoes, '{}'::jsonb);

  if v_acao = 'plano' then
    select * into v_plano from public.platform_plans where id = (p_pedido ->> 'plano_id')::uuid;
    if not found or not v_plano.ativo then
      return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', v_atual,
        'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb,
        'recusa', 'Esse plano não está disponível.');
    end if;
    if v_plano.id is not distinct from v_sub.plan_id then
      v_novo := v_atual;
    else
      -- A condição do plano acaba com a troca; os adicionais que o plano novo
      -- oferece ficam (pelo preço dele), os outros saem.
      v_cond := v_cond - 'plano';
      for v_chave in select unnest(array['whatsapp', 'copilot']) loop
        continue when not (v_adic ? v_chave);
        v_oferta := v_plano.recursos -> 'adicionais' -> v_chave -> 'valor_centavos';
        v_cabe := case v_chave
          when 'whatsapp' then (v_plano.recursos -> 'limites' ->> 'whatsapp') is not null
          else not coalesce((v_plano.recursos -> 'funcionalidades') ? 'copilot', false) end;
        if v_cabe and v_oferta is not null and jsonb_typeof(v_oferta) = 'number' then
          v_adic := v_adic || jsonb_build_object(v_chave, jsonb_build_object(
            'quantidade', (v_adic -> v_chave ->> 'quantidade')::int, 'valor_centavos', (v_oferta #>> '{}')::int));
        else
          v_adic := v_adic - v_chave;
          v_cond := v_cond - v_chave;
        end if;
      end loop;
      v_novo := private.total_do_retrato(v_plano.valor_centavos, v_adic, v_cond);

      -- O que a rede perde com a troca (avisar, não recusar: princípio 2).
      if v_sub.condicoes -> 'plano' ->> 'tipo' = 'cortesia' then
        v_perde := array_append(v_perde, 'A cortesia dada pelo BellarisOS acaba com a troca.');
      elsif v_sub.condicoes -> 'plano' ->> 'tipo' in ('percentual', 'valor') then
        v_perde := array_append(v_perde, 'O desconto dado pelo BellarisOS acaba com a troca.');
      end if;
      select p.nome into v_nome_ant from public.platform_plans p where p.id = v_sub.plan_id and not p.ativo;
      if v_nome_ant is not null then
        v_perde := array_append(v_perde, format('O plano %s não volta a ser oferecido.', v_nome_ant));
      end if;
    end if;
  else
    -- adicional
    v_chave := p_pedido ->> 'chave';
    v_qtd := (p_pedido ->> 'quantidade')::int;
    if v_chave not in ('whatsapp', 'copilot') or v_qtd is null or v_qtd < 0 then
      raise exception using errcode = 'P0001', message = 'Adicional desconhecido.';
    end if;
    if v_sub.plan_id is null or v_sub.recursos is null then
      return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', v_atual,
        'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb,
        'recusa', 'A rede está sem plano: adicional só existe sobre um plano.');
    end if;
    v_qtd_old := coalesce((v_adic -> v_chave ->> 'quantidade')::int, 0);
    if v_qtd = 0 then
      v_adic := v_adic - v_chave;
      v_cond := v_cond - v_chave;
    else
      if v_adic ? v_chave then
        v_preco := (v_adic -> v_chave ->> 'valor_centavos')::int;   -- o preço retratado
      else
        v_oferta := v_sub.recursos -> 'adicionais' -> v_chave -> 'valor_centavos';
        if v_oferta is null or jsonb_typeof(v_oferta) <> 'number' then
          return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', v_atual,
            'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb,
            'recusa', 'O plano da rede não oferece esse adicional.');
        end if;
        v_preco := (v_oferta #>> '{}')::int;
      end if;
      v_adic := v_adic || jsonb_build_object(v_chave, jsonb_build_object('quantidade', v_qtd, 'valor_centavos', v_preco));
    end if;
    v_novo := private.total_do_retrato(v_sub.valor_centavos, v_adic, v_cond);
  end if;

  -- O tipo: sem mês pago é escolha; com ele, o total novo contra o de agora.
  v_muda := case v_acao when 'plano' then v_plano.id is distinct from v_sub.plan_id else v_novo <> v_atual end;
  if v_ciclo.fim is null and v_muda then
    v_tipo := 'escolha';
  elsif v_novo > v_atual then v_tipo := 'sobe';
  elsif v_novo < v_atual then v_tipo := 'desce';
  else v_tipo := 'igual';
  end if;

  if v_tipo = 'escolha' then
    v_vale := case when v_ten.plan_status = 'trial' and v_ten.trial_ends_at is not null then v_ten.trial_ends_at else now() end;
  elsif v_tipo = 'sobe' then
    v_vale := now();
    v_prop := private.proporcional_centavos(v_atual, v_novo, v_ciclo.inicio, v_ciclo.fim, p_hoje);
  elsif v_tipo = 'desce' then
    v_vale := (v_ciclo.fim::timestamp at time zone 'America/Sao_Paulo');
  end if;

  return jsonb_build_object('tipo', v_tipo, 'total_atual', v_atual, 'total_novo', v_novo,
    'proporcional_centavos', v_prop, 'vale_em', v_vale, 'perde', to_jsonb(v_perde), 'recusa', null);
end $$;

revoke execute on function private.total_do_retrato(int, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function private.ciclo_pago(uuid, date) from public, anon, authenticated;
revoke execute on function private.proporcional_centavos(int, int, date, date, date) from public, anon, authenticated;
revoke execute on function public.assinatura_rede_simular(uuid, jsonb, date) from public, anon, authenticated;
grant execute on function public.assinatura_rede_simular(uuid, jsonb, date) to service_role;

notify pgrst, 'reload schema';
