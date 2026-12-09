-- A rede assina, troca de plano e cancela sozinha (desenho de 2026-12-09):
-- Tarefa 2, GRAVAR o pedido e APLICAR o agendado.
--
-- A decisão (o estado novo, o tipo, a data, a recusa, o que se perde e o
-- proporcional) sai da simulação para uma função privada só:
-- private.assinatura_rede_decidir. A simulação (a tela) e o pedido (a gravação)
-- chamam a mesma, e a conta do que se mostra e do que se grava não diverge
-- (princípio 3).
--
-- O formato de tenant_subscriptions.agendado (o da Tarefa 1, mais uma marca):
--   { plan_id, valor_centavos, recursos, adicionais, cancelar, motivo,
--     origem: 'rede', de_escolha }
-- Chave ausente = fica como está. de_escolha = o retrato do plano escolhido no
-- teste: não se desfaz (desfazer só vale para a descida e o cancelamento).
--
-- Tudo daqui é da plataforma: as funções públicas só do service_role.

-- 1. A recusa (o mesmo formato da simulação) --------------------------------------
create or replace function private.assinatura_rede_recusa(p_atual int, p_texto text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('tipo', 'igual', 'total_atual', p_atual, 'total_novo', p_atual,
    'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb, 'recusa', p_texto)
$$;

-- 1b. O que a rede já usa cabe no plano? -------------------------------------------
-- Unidades, membros e números de WhatsApp ATIVOS contra o limite do retrato
-- novo (o do plano mais os adicionais que ficam), com a MESMA contagem do
-- gatilho private.limite_do_plano. Devolve a recusa, ou nulo se cabe. Quem
-- grava chama sob as travas do gatilho (assinatura_rede_pedir).
create or replace function private.assinatura_rede_cabe_no_plano(p_tenant uuid, p_recursos jsonb, p_adicionais jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_limite int;
  v_ativos int;
begin
  v_limite := (p_recursos -> 'limites' ->> 'unidades')::int + coalesce((p_adicionais -> 'unidades' ->> 'quantidade')::int, 0);
  if v_limite is not null then
    select count(*) into v_ativos from public.branches b where b.tenant_id = p_tenant and b.is_active;
    if v_ativos > v_limite then
      return format('A rede tem %s e ficaria com até %s. Desative uma unidade antes de trocar de plano.',
        case when v_ativos = 1 then '1 unidade ativa' else v_ativos || ' unidades ativas' end, v_limite);
    end if;
  end if;
  v_limite := (p_recursos -> 'limites' ->> 'membros')::int + coalesce((p_adicionais -> 'membros' ->> 'quantidade')::int, 0);
  if v_limite is not null then
    select count(*) into v_ativos from public.users u where u.tenant_id = p_tenant and u.is_active;
    if v_ativos > v_limite then
      return format('A rede tem %s na equipe e ficaria com até %s. Desative um membro antes de trocar de plano.',
        case when v_ativos = 1 then '1 membro ativo' else v_ativos || ' membros ativos' end, v_limite);
    end if;
  end if;
  v_limite := (p_recursos -> 'limites' ->> 'whatsapp')::int + coalesce((p_adicionais -> 'whatsapp' ->> 'quantidade')::int, 0);
  if v_limite is not null then
    select count(*) into v_ativos from public.whatsapp_numbers w where w.tenant_id = p_tenant and w.is_active;
    if v_ativos > v_limite then
      return format('A rede tem %s e ficaria com até %s. Desative um número antes de trocar de plano.',
        case when v_ativos = 1 then '1 número de WhatsApp ativo' else v_ativos || ' números de WhatsApp ativos' end, v_limite);
    end if;
  end if;
  return null;
end $$;

-- 2. A decisão ---------------------------------------------------------------------
-- Recebe a linha da assinatura (nula, se a rede nunca teve) e a da rede, já
-- lidas por quem chama (o pedido as lê travadas). Devolve o que a simulação
-- mostra e, em "interno", o que o pedido precisa para gravar.
create or replace function private.assinatura_rede_decidir(
  p_sub public.tenant_subscriptions, p_ten public.tenants, p_pedido jsonb, p_hoje date)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_acao       text := p_pedido ->> 'acao';
  v_atual      int := coalesce(p_sub.valor_total_centavos, 0);
  v_ag         jsonb := p_sub.agendado;
  v_cancelado  boolean := coalesce((p_sub.agendado ->> 'cancelar')::boolean, false);
  v_de_escolha boolean := coalesce((p_sub.agendado ->> 'de_escolha')::boolean, false);
  v_ciclo      record;
  v_plano      public.platform_plans;
  v_vencida    boolean;
  v_atraso     boolean;
  v_no_teste   boolean;
  v_novo       int;
  v_tipo       text;
  v_prop       int := 0;
  v_vale       timestamptz;
  v_imediato   boolean := false;
  v_perde      text[] := '{}';
  v_adic       jsonb := coalesce(p_sub.adicionais, '{}'::jsonb);
  v_cond       jsonb := coalesce(p_sub.condicoes, '{}'::jsonb);
  v_plan_novo  uuid := p_sub.plan_id;
  v_valor_novo int := p_sub.valor_centavos;
  v_rec_novo   jsonb := p_sub.recursos;
  v_nome_novo  text;
  v_muda       boolean;
  v_chave      text;
  v_qtd        int;
  v_qtd_ant    int := 0;
  v_oferta     jsonb;
  v_preco      int;
  v_cabe       boolean;
  v_especial   boolean;
  v_rotulo     text;
  v_limite     int;
  v_ativos     int;
  v_nome_ant   text;
  v_recusa     text;
begin
  if v_acao is null or v_acao not in ('plano', 'adicional', 'cancelar', 'desfazer') then
    raise exception using errcode = 'P0001', message = 'Pedido desconhecido.';
  end if;

  -- A rede cancelada não assina nem muda (fora do escopo do desenho).
  if p_ten.plan_status = 'canceled' then
    return private.assinatura_rede_recusa(v_atual, 'A assinatura desta rede está cancelada.');
  end if;

  -- Fatura vencida em aberto: a OVERDUE e a PENDING que já passou do vencimento.
  v_vencida := exists (
    select 1 from public.subscription_invoices f
     where f.tenant_id = p_ten.id and not f.removida
       and (f.situacao = 'OVERDUE' or (f.situacao = 'PENDING' and f.vencimento < p_hoje)));
  -- Ninguém muda a assinatura sem pagar; cancelar pode.
  if v_acao <> 'cancelar' and v_vencida then
    return private.assinatura_rede_recusa(v_atual, 'Pague a fatura em aberto antes de mudar a assinatura.');
  end if;
  v_atraso := v_vencida or p_ten.plan_status in ('past_due', 'suspended');
  -- Tudo pelo dia do pedido (p_hoje), nunca pelo relógio: o teste vale até o
  -- fim do último dia (trial_ends_at é 23:59:59 de São Paulo).
  v_no_teste := p_ten.plan_status = 'trial' and p_ten.trial_ends_at is not null
                and (p_ten.trial_ends_at at time zone 'America/Sao_Paulo')::date >= p_hoje;

  select * into v_ciclo from private.ciclo_pago(p_ten.id, p_hoje);

  -- Desfazer: a descida e o cancelamento agendados. O plano escolhido no teste fica.
  if v_acao = 'desfazer' then
    if v_ag is null or (v_de_escolha and not v_cancelado) then
      return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', v_atual,
        'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb, 'recusa', null);
    end if;
    return jsonb_build_object('tipo', 'desfaz', 'total_atual', v_atual, 'total_novo', v_atual,
      'proporcional_centavos', 0, 'vale_em', null, 'perde', '[]'::jsonb, 'recusa', null,
      'interno', jsonb_build_object(
        'desfaz_cancelar', v_cancelado,
        'agendado_novo', case when v_cancelado and v_de_escolha then v_ag - 'cancelar' - 'motivo' end));
  end if;

  if v_acao = 'cancelar' then
    if p_sub.plan_id is null then
      return private.assinatura_rede_recusa(v_atual, 'A rede não tem plano para cancelar.');
    end if;
    if v_cancelado then
      return jsonb_build_object('tipo', 'igual', 'total_atual', v_atual, 'total_novo', 0,
        'proporcional_centavos', 0, 'vale_em', p_sub.agendado_vale_em, 'perde', '[]'::jsonb, 'recusa', null);
    end if;
    -- Em atraso, o acesso termina já (o mês não foi pago). No mês pago, usa até
    -- o fim dele; no teste, até o fim do teste; sem nenhum dos dois, já.
    if v_atraso then
      v_vale := now();
      v_imediato := true;
    elsif v_ciclo.fim is not null then
      v_vale := (v_ciclo.fim::timestamp at time zone 'America/Sao_Paulo');
    elsif v_no_teste then
      v_vale := p_ten.trial_ends_at;
    else
      v_vale := now();
      v_imediato := true;
    end if;
    -- A descida agendada sai com o cancelamento (e desfazer o cancelamento não a devolve).
    if v_ag is not null and not v_de_escolha then
      v_perde := array_append(v_perde, case when v_ag ? 'plan_id'
        then format('A troca agendada para o %s deixa de valer.',
               coalesce((select p.nome from public.platform_plans p where p.id = (v_ag ->> 'plan_id')::uuid), 'outro plano'))
        else format('A mudança agendada para %s deixa de valer.',
               to_char(p_sub.agendado_vale_em at time zone 'America/Sao_Paulo', 'DD/MM')) end);
    end if;
    return jsonb_build_object('tipo', 'cancela', 'total_atual', v_atual, 'total_novo', 0,
      'proporcional_centavos', 0, 'vale_em', v_vale, 'perde', to_jsonb(v_perde), 'recusa', null,
      'interno', jsonb_build_object('imediato', v_imediato, 'atraso', v_atraso, 'de_escolha', v_de_escolha));
  end if;

  -- plano ou adicional
  if v_cancelado then
    return private.assinatura_rede_recusa(v_atual, 'Desfaça o cancelamento antes de mudar a assinatura.');
  end if;

  if v_acao = 'plano' then
    if coalesce(p_pedido ->> 'plano_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return private.assinatura_rede_recusa(v_atual, 'Esse plano não está disponível.');
    end if;
    select * into v_plano from public.platform_plans where id = (p_pedido ->> 'plano_id')::uuid;
    if not found or not v_plano.ativo then
      return private.assinatura_rede_recusa(v_atual, 'Esse plano não está disponível.');
    end if;
    v_muda := v_plano.id is distinct from p_sub.plan_id;
    if not v_muda then
      v_novo := v_atual;
    else
      -- A condição do plano acaba com a troca; os adicionais que o plano novo
      -- oferece e comporta ficam (pelo preço dele), os outros saem.
      v_cond := v_cond - 'plano';
      -- No teste, o escolhido começa limpo: até o fim dele vale o teste (tudo
      -- liberado), e o pedido grava o plano sem adicionais. Os que a equipe deu
      -- antes entravam na conta e não na gravação ("A assinatura mudou…").
      if v_no_teste then
        v_adic := '{}'::jsonb;
        v_cond := v_cond - 'whatsapp' - 'copilot';
      end if;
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
      -- Unidades, membros e números ativos cabem no plano novo? No teste não se
      -- confere: até o fim dele vale tudo, e o limite só barra o que se liga depois.
      if not v_no_teste then
        v_recusa := private.assinatura_rede_cabe_no_plano(p_ten.id, v_plano.recursos, v_adic);
        if v_recusa is not null then
          return private.assinatura_rede_recusa(v_atual, v_recusa);
        end if;
      end if;
      v_novo := private.total_do_retrato(v_plano.valor_centavos, v_adic, v_cond);
      v_plan_novo := v_plano.id;
      v_valor_novo := v_plano.valor_centavos;
      v_rec_novo := v_plano.recursos;
      v_nome_novo := v_plano.nome;

      -- O que a rede perde com a troca (avisar, não recusar: princípio 2).
      if p_sub.condicoes -> 'plano' ->> 'tipo' = 'cortesia' then
        v_perde := array_append(v_perde, 'A cortesia dada pelo BellarisOS acaba com a troca.');
      elsif p_sub.condicoes -> 'plano' ->> 'tipo' in ('percentual', 'valor') then
        v_perde := array_append(v_perde, 'O desconto dado pelo BellarisOS acaba com a troca.');
      end if;
      select p.nome into v_nome_ant from public.platform_plans p where p.id = p_sub.plan_id and not p.ativo;
      if v_nome_ant is not null then
        v_perde := array_append(v_perde, format('O plano %s não volta a ser oferecido.', v_nome_ant));
      end if;
    end if;
  else
    -- adicional: a mesma regra de assinatura_adicional_definir (o preço
    -- retratado de quem já tem, a oferta do plano no catálogo de quem contrata).
    v_chave := p_pedido ->> 'chave';
    if v_chave is null or jsonb_typeof(p_pedido -> 'quantidade') is distinct from 'number'
       or (p_pedido ->> 'quantidade') !~ '^[0-9]+$' then
      return private.assinatura_rede_recusa(v_atual, 'Pedido inválido.');
    end if;
    if v_chave not in ('whatsapp', 'copilot') then
      return private.assinatura_rede_recusa(v_atual, 'Adicional desconhecido.');
    end if;
    v_qtd := (p_pedido ->> 'quantidade')::int;
    v_rotulo := case v_chave when 'whatsapp' then 'Conexão de WhatsApp adicional' else 'Copilot avulso' end;
    if p_sub.plan_id is not null and p_sub.recursos is null and v_de_escolha then
      return private.assinatura_rede_recusa(v_atual, 'Os adicionais ficam disponíveis quando o plano começar a valer.');
    end if;
    if p_sub.plan_id is null or p_sub.recursos is null then
      return private.assinatura_rede_recusa(v_atual, 'A rede está sem plano: adicional só existe sobre um plano.');
    end if;
    if v_chave = 'copilot' and v_qtd > 1 then
      return private.assinatura_rede_recusa(v_atual, format('%s: de 0 até 1.', v_rotulo));
    end if;
    if v_chave = 'whatsapp' and (p_sub.recursos -> 'limites' ->> 'whatsapp') is null then
      return private.assinatura_rede_recusa(v_atual, 'O plano da rede tem WhatsApp ilimitado: não há conexão adicional.');
    end if;
    if v_chave = 'copilot' and coalesce((p_sub.recursos -> 'funcionalidades') ? 'copilot', false) then
      return private.assinatura_rede_recusa(v_atual, 'O plano da rede já inclui o Copilot.');
    end if;
    v_qtd_ant := coalesce((v_adic -> v_chave ->> 'quantidade')::int, 0);
    if v_qtd = 0 then
      v_adic := v_adic - v_chave;
      v_cond := v_cond - v_chave;
    else
      if v_adic ? v_chave then
        v_preco := (v_adic -> v_chave ->> 'valor_centavos')::int;
        v_especial := coalesce((v_adic -> v_chave ->> 'especial')::boolean, false);
        if (v_especial or v_cond ? v_chave) and v_qtd > v_qtd_ant then
          return private.assinatura_rede_recusa(v_atual,
            'Este adicional tem uma condição especial combinada com o BellarisOS. Para aumentar, fale com o BellarisOS pela Ajuda.');
        end if;
        v_adic := v_adic || jsonb_build_object(v_chave, (v_adic -> v_chave) || jsonb_build_object('quantidade', v_qtd));
      else
        select p.recursos -> 'adicionais' -> v_chave -> 'valor_centavos' into v_oferta
          from public.platform_plans p where p.id = p_sub.plan_id;
        if v_oferta is null or jsonb_typeof(v_oferta) <> 'number' then
          return private.assinatura_rede_recusa(v_atual, 'O plano da rede não oferece esse adicional.');
        end if;
        v_preco := (v_oferta #>> '{}')::int;
        v_adic := v_adic || jsonb_build_object(v_chave, jsonb_build_object('quantidade', v_qtd, 'valor_centavos', v_preco));
      end if;
    end if;
    -- Tirar conexão: não fica com mais números ativos do que o novo limite.
    if v_chave = 'whatsapp' and v_qtd < v_qtd_ant then
      v_limite := (p_sub.recursos -> 'limites' ->> 'whatsapp')::int + v_qtd;
      select count(*) into v_ativos from public.whatsapp_numbers w where w.tenant_id = p_ten.id and w.is_active;
      if v_ativos > v_limite then
        return private.assinatura_rede_recusa(v_atual, format(
          'A rede tem %s números de WhatsApp ativos e ficaria com até %s. Desative um número antes de tirar a conexão adicional.',
          v_ativos, v_limite));
      end if;
    end if;
    v_muda := v_qtd <> v_qtd_ant;
    v_novo := private.total_do_retrato(p_sub.valor_centavos, v_adic, v_cond);
  end if;

  -- O Asaas não cobra entre R$ 0,01 e R$ 4,99: a mesma recusa do gatilho
  -- private.total_da_assinatura, já na simulação (princípio 3).
  if v_muda and v_novo between 1 and 499 then
    return private.assinatura_rede_recusa(v_atual, format(
      'A mensalidade ficaria em R$ %s, abaixo do mínimo de R$ 5,00 que o Asaas cobra. Use cortesia (R$ 0,00) ou um desconto menor.',
      replace(to_char(v_novo / 100.0, 'FM0D00'), '.', ',')));
  end if;

  -- O tipo: sem mês pago é escolha; com ele, o total novo contra o de agora.
  -- Outro plano com o mesmo total é subida (vale já, sem proporcional).
  if not v_muda then
    v_tipo := 'igual';
  elsif v_ciclo.fim is null then
    v_tipo := 'escolha';
  elsif v_novo < v_atual then
    v_tipo := 'desce';
  else
    v_tipo := 'sobe';
  end if;

  if v_tipo = 'escolha' then
    v_vale := case when v_no_teste then p_ten.trial_ends_at else now() end;
  elsif v_tipo = 'sobe' then
    v_vale := now();
    v_prop := private.proporcional_centavos(v_atual, v_novo, v_ciclo.inicio, v_ciclo.fim, p_hoje);
  elsif v_tipo = 'desce' then
    v_vale := (v_ciclo.fim::timestamp at time zone 'America/Sao_Paulo');
  end if;

  -- A descida agendada antes deixa de valer: o pedido novo a substitui.
  if v_tipo <> 'igual' and v_ag is not null and not v_de_escolha then
    v_perde := array_append(v_perde, format('A mudança agendada para %s deixa de valer.',
      to_char(p_sub.agendado_vale_em at time zone 'America/Sao_Paulo', 'DD/MM')));
  end if;

  return jsonb_build_object('tipo', v_tipo, 'total_atual', v_atual, 'total_novo', v_novo,
    'proporcional_centavos', v_prop, 'vale_em', v_vale, 'perde', to_jsonb(v_perde), 'recusa', null,
    'interno', jsonb_build_object(
      'no_teste', v_no_teste,
      'ciclo_inicio', v_ciclo.inicio, 'ciclo_fim', v_ciclo.fim,
      'plano_nome', v_nome_novo,
      'chave', v_chave, 'quantidade', v_qtd, 'rotulo', v_rotulo,
      'estado', jsonb_build_object('plan_id', v_plan_novo, 'valor_centavos', v_valor_novo,
        'recursos', v_rec_novo, 'adicionais', v_adic, 'condicoes', v_cond)));
end $$;

-- 3. A simulação: a decisão, sem o que é só da gravação --------------------------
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
  v_sub public.tenant_subscriptions;
  v_ten public.tenants;
begin
  select * into v_ten from public.tenants where id = p_tenant;
  if not found then
    raise exception using errcode = 'P0001', message = 'Rede não encontrada.';
  end if;
  select * into v_sub from public.tenant_subscriptions where tenant_id = p_tenant;
  return private.assinatura_rede_decidir(v_sub, v_ten, p_pedido, p_hoje) - 'interno';
end $$;

-- 4. O pedido: trava, decide com a mesma conta e grava ---------------------------
-- Devolve { tipo, asaas, vencimento, proporcional: {chave, valor_centavos} | null,
-- antes, depois, total_novo, vale_em }. antes/depois = tenants.plan_status.
-- asaas é o que o sistema leva ao Asaas depois de gravado (Tarefa 4).
create or replace function public.assinatura_rede_pedir(
  p_tenant uuid, p_pedido jsonb,
  p_hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub     public.tenant_subscriptions;
  v_ten     public.tenants;
  v_d       jsonb;
  v_i       jsonb;
  v_e       jsonb;
  v_tipo    text;
  v_acao    text := p_pedido ->> 'acao';
  v_asaas   text := 'nada';
  v_venc    date;
  v_prop    jsonb;
  v_ligada  boolean;
  v_antes   text;
  v_depois  text;
  v_total   int;
  v_chave   uuid;
  v_vale    timestamptz;
  v_ag_novo jsonb;
begin
  -- A mesma ordem de travas de assinatura_aplicar_cobranca: a assinatura, depois a rede.
  select * into v_sub from public.tenant_subscriptions where tenant_id = p_tenant for update;
  select * into v_ten from public.tenants where id = p_tenant for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Rede não encontrada.';
  end if;
  if v_sub.tenant_id is null then
    -- Outro pedido pode ter criado a linha enquanto esperávamos a trava da rede.
    select * into v_sub from public.tenant_subscriptions where tenant_id = p_tenant for update;
  end if;

  -- Tirar conexão conta os números ativos: sob a MESMA trava do gatilho do
  -- limite (ninguém liga um número no meio da conta).
  if v_acao = 'adicional' and p_pedido ->> 'chave' = 'whatsapp' then
    perform pg_advisory_xact_lock(hashtext('limite:' || p_tenant::text || ':whatsapp'));
  elsif v_acao = 'plano' then
    -- Trocar de plano confere unidades, membros e números (assinatura_rede_cabe_no_plano).
    perform pg_advisory_xact_lock(hashtext('limite:' || p_tenant::text || ':unidades'));
    perform pg_advisory_xact_lock(hashtext('limite:' || p_tenant::text || ':membros'));
    perform pg_advisory_xact_lock(hashtext('limite:' || p_tenant::text || ':whatsapp'));
  end if;

  v_d := private.assinatura_rede_decidir(v_sub, v_ten, p_pedido, p_hoje);
  if v_d ->> 'recusa' is not null then
    raise exception using errcode = 'P0001', message = v_d ->> 'recusa';
  end if;
  v_tipo := v_d ->> 'tipo';
  v_i := v_d -> 'interno';
  v_e := v_i -> 'estado';
  v_vale := (v_d ->> 'vale_em')::timestamptz;
  v_antes := v_ten.plan_status;
  v_depois := v_antes;
  v_ligada := v_sub.cobranca = 'ativa' and v_sub.asaas_subscription_id is not null;

  if v_tipo = 'escolha' or v_tipo = 'sobe' then
    if v_acao = 'adicional' then
      -- O adicional grava pela função de sempre (as mesmas travas).
      perform public.assinatura_adicional_definir(p_tenant, v_i ->> 'chave', (v_i ->> 'quantidade')::int);
      update public.tenant_subscriptions set agendado = null, agendado_vale_em = null, updated_at = now()
       where tenant_id = p_tenant;
    elsif v_tipo = 'escolha' and (v_i ->> 'no_teste')::boolean then
      -- No teste o plano escolhido ainda não vale: sem retrato (tudo liberado),
      -- e o retrato do plano agendado para o fim do teste.
      insert into public.tenant_subscriptions as s (tenant_id, plan_id, valor_centavos, recursos, adicionais, condicoes, agendado, agendado_vale_em)
      values (p_tenant, (v_e ->> 'plan_id')::uuid, (v_e ->> 'valor_centavos')::int, null, '{}'::jsonb, v_e -> 'condicoes',
              jsonb_build_object('recursos', v_e -> 'recursos', 'origem', 'rede', 'de_escolha', true), v_ten.trial_ends_at)
      on conflict (tenant_id) do update set
        plan_id = excluded.plan_id, valor_centavos = excluded.valor_centavos, recursos = null,
        adicionais = '{}'::jsonb, condicoes = excluded.condicoes,
        agendado = excluded.agendado, agendado_vale_em = excluded.agendado_vale_em, updated_at = now();
    else
      -- O retrato vale já.
      insert into public.tenant_subscriptions as s (tenant_id, plan_id, valor_centavos, recursos, adicionais, condicoes)
      values (p_tenant, (v_e ->> 'plan_id')::uuid, (v_e ->> 'valor_centavos')::int, v_e -> 'recursos', v_e -> 'adicionais', v_e -> 'condicoes')
      on conflict (tenant_id) do update set
        plan_id = excluded.plan_id, valor_centavos = excluded.valor_centavos, recursos = excluded.recursos,
        adicionais = excluded.adicionais, condicoes = excluded.condicoes,
        agendado = null, agendado_vale_em = null, updated_at = now();
    end if;

    if v_acao = 'plano' then
      update public.tenants set plan_name = v_i ->> 'plano_nome', updated_at = now() where id = p_tenant;
    end if;

    -- A conta gravada é a conta mostrada; se não for, nada fica.
    select valor_total_centavos into v_total from public.tenant_subscriptions where tenant_id = p_tenant;
    if v_total is distinct from (v_d ->> 'total_novo')::int then
      raise exception using errcode = 'P0001', message = 'A assinatura mudou enquanto o pedido era feito. Confira e tente de novo.';
    end if;

    if (v_d ->> 'proporcional_centavos')::int > 0 then
      -- Uma cobrança por troca: a chave grava antes de o sistema chamar o Asaas.
      -- A da troca anterior que ainda não chegou ao Asaas não se perde.
      if v_sub.proporcional_pendente is not null and v_sub.proporcional_pendente ->> 'asaas_payment_id' is null then
        raise exception using errcode = 'P0001', message = 'A cobrança da troca anterior ainda está sendo gerada. Tente de novo em alguns minutos.';
      end if;
      v_chave := gen_random_uuid();
      update public.tenant_subscriptions set proporcional_pendente = jsonb_build_object(
          'chave', v_chave, 'valor_centavos', (v_d ->> 'proporcional_centavos')::int,
          'descricao', format('BellarisOS: proporcional de %s dias (%s)',
            (v_i ->> 'ciclo_fim')::date - greatest(p_hoje, (v_i ->> 'ciclo_inicio')::date),
            case when v_acao = 'plano' then 'plano ' || (v_i ->> 'plano_nome') else v_i ->> 'rotulo' end),
          'asaas_payment_id', null)
       where tenant_id = p_tenant;
      v_prop := jsonb_build_object('chave', v_chave, 'valor_centavos', (v_d ->> 'proporcional_centavos')::int);
    end if;

    if v_ligada or v_sub.cobranca = 'cortesia' then
      v_asaas := 'levar_valor';
    elsif v_acao = 'plano' then
      -- A primeira fatura vence no último dia do teste; passado o teste, hoje.
      -- Com um mês pago (a rede sem assinatura no Asaas pede de novo), no fim
      -- dele: os dias pagos não se cobram outra vez, e a diferença deles é o
      -- proporcional acima. Cada dia, uma cobrança só (greatest ignora o nulo).
      v_asaas := 'criar_assinatura';
      v_venc := greatest((v_i ->> 'ciclo_fim')::date, (v_ten.trial_ends_at at time zone 'America/Sao_Paulo')::date, p_hoje);
    end if;

  elsif v_tipo = 'desce' then
    -- Vale no próximo ciclo: o retrato fica; o valor da próxima fatura já muda.
    update public.tenant_subscriptions set
      agendado = case when v_acao = 'plano'
        then jsonb_build_object('plan_id', v_e -> 'plan_id', 'valor_centavos', v_e -> 'valor_centavos',
               'recursos', v_e -> 'recursos', 'adicionais', v_e -> 'adicionais', 'origem', 'rede')
        else jsonb_build_object('adicionais', v_e -> 'adicionais', 'origem', 'rede') end,
      agendado_vale_em = v_vale, updated_at = now()
     where tenant_id = p_tenant;
    if v_ligada then
      v_asaas := 'levar_valor';
    elsif v_acao = 'plano' and v_sub.cobranca <> 'cortesia' then
      -- Sem assinatura no Asaas: ela nasce no fim do mês pago, já com o valor menor.
      v_asaas := 'criar_assinatura';
      v_venc := greatest((v_i ->> 'ciclo_fim')::date, (v_ten.trial_ends_at at time zone 'America/Sao_Paulo')::date, p_hoje);
    end if;

  elsif v_tipo = 'cancela' then
    if (v_i ->> 'imediato')::boolean then
      update public.tenants set plan_status = 'canceled', em_atraso_desde = null, updated_at = now() where id = p_tenant;
      update public.tenant_subscriptions set
        cancelada_em = now(), agendado = null, agendado_vale_em = null,
        -- O proporcional que já está no Asaas fica (é dívida); o que não chegou lá, sai.
        proporcional_pendente = case when proporcional_pendente ->> 'asaas_payment_id' is not null then proporcional_pendente end,
        updated_at = now()
       where tenant_id = p_tenant;
      v_depois := 'canceled';
      if v_ligada then
        -- Em atraso, a fatura vencida sobrevive no Asaas: cancelar não apaga dívida.
        v_asaas := case when (v_i ->> 'atraso')::boolean then 'encerrar_mantendo_vencidas' else 'remover_assinatura' end;
      end if;
    else
      -- No teste, o plano escolhido continua agendado junto (desfazer o devolve).
      update public.tenant_subscriptions set
        agendado = case when (v_i ->> 'de_escolha')::boolean then agendado - 'cancelar' - 'motivo' else '{}'::jsonb end
          || jsonb_build_object('cancelar', true, 'motivo', nullif(left(btrim(coalesce(p_pedido ->> 'motivo', '')), 500), ''), 'origem', 'rede'),
        agendado_vale_em = v_vale, updated_at = now()
       where tenant_id = p_tenant;
      if v_ligada then v_asaas := 'remover_assinatura'; end if;
    end if;

  elsif v_tipo = 'desfaz' then
    v_ag_novo := v_i -> 'agendado_novo';
    if jsonb_typeof(v_ag_novo) = 'null' then v_ag_novo := null; end if;
    update public.tenant_subscriptions set
      agendado = v_ag_novo,
      agendado_vale_em = case when v_ag_novo is null then null else agendado_vale_em end,
      updated_at = now()
     where tenant_id = p_tenant;
    if (v_i ->> 'desfaz_cancelar')::boolean then
      -- A assinatura do Asaas saiu com o cancelamento: religa, vencendo na data
      -- em que o cancelamento valeria (o fim do mês pago, ou do teste).
      if not v_ligada and v_sub.cobranca <> 'cortesia' then
        v_asaas := 'religar';
        v_venc := (v_sub.agendado_vale_em at time zone 'America/Sao_Paulo')::date;
      end if;
    elsif v_ligada then
      v_asaas := 'levar_valor';
    end if;
  end if;

  return jsonb_build_object('tipo', v_tipo, 'asaas', v_asaas, 'vencimento', v_venc, 'proporcional', v_prop,
    'antes', v_antes, 'depois', v_depois, 'total_novo', (v_d ->> 'total_novo')::int, 'vale_em', v_d -> 'vale_em');
end $$;

-- 5. Aplicar o agendado (o cron, de hora em hora; e o pagamento adiantado no teste) --
-- Cada linha é reivindicada pela condição do próprio update (e travada antes:
-- o cron pula a travada, a chamada de uma rede espera): a segunda passagem, ou o cron e o webhook juntos, não acha o
-- que a primeira já aplicou. O plano entra no MESMO update que o retrato dele
-- (private.retrato_sem_plano vê os dois juntos). p_antecipar (só com p_tenant)
-- aplica o plano escolhido antes da data; um cancelamento nunca se antecipa.
-- Devolve uma linha por rede: a situação antes e depois e, se algo não se
-- aplicou, o erro (o cron registra). Com erro e para nulo, nada se aplicou e o
-- agendado fica; com erro e para preenchido, aplicou-se o resto e a redução
-- das conexões de WhatsApp saiu do agendado (os números ligados não cabiam).
-- Até a data, o limite segue o de agora (a rede usa o que pagou: o gatilho
-- private.limite_do_plano não muda), por isso a conferência é aqui.
drop function if exists public.assinaturas_aplicar_agendadas(timestamptz, uuid, boolean);
create function public.assinaturas_aplicar_agendadas(
  p_agora timestamptz default now(), p_tenant uuid default null, p_antecipar boolean default false)
returns table (tenant_id uuid, de text, para text, erro text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id       uuid;
  v_ag       jsonb;
  v_atual    jsonb;
  v_rec      jsonb;
  v_adic     jsonb;
  v_status   text;
  v_para     text;
  v_erro     text;
  v_limite   int;
  v_ativos   int;
begin
  if p_antecipar and p_tenant is null then
    raise exception using errcode = 'P0001', message = 'Antecipar é só para uma rede.';
  end if;

  for v_id in
    select s.tenant_id from public.tenant_subscriptions s
     where s.agendado is not null and (p_tenant is null or s.tenant_id = p_tenant)
       and (s.agendado_vale_em <= p_agora
            or (p_antecipar and not coalesce((s.agendado ->> 'cancelar')::boolean, false)))
  loop
    v_status := null;
    v_erro := null;
    begin
      if p_tenant is not null then
        -- Uma rede só (o pagamento adiantado no teste): ESPERA a trava. Com
        -- skip locked, o pedido da rede em curso levava a antecipação embora,
        -- e o plano pago só valeria no fim do teste.
        select s.agendado, s.adicionais, coalesce(s.agendado -> 'recursos', s.recursos)
          into v_ag, v_atual, v_rec
          from public.tenant_subscriptions s
         where s.tenant_id = v_id and s.agendado is not null
           and (s.agendado_vale_em <= p_agora
                or (p_antecipar and not coalesce((s.agendado ->> 'cancelar')::boolean, false)))
         for update;
      else
        select s.agendado, s.adicionais, coalesce(s.agendado -> 'recursos', s.recursos)
          into v_ag, v_atual, v_rec
          from public.tenant_subscriptions s
         where s.tenant_id = v_id and s.agendado is not null
           and (s.agendado_vale_em <= p_agora
                or (p_antecipar and not coalesce((s.agendado ->> 'cancelar')::boolean, false)))
         for update skip locked;
      end if;
      continue when not found;
      select t.plan_status into v_status from public.tenants t where t.id = v_id for update;

      -- A conexão de WhatsApp que sai: os números ativos ainda cabem? (sob a
      -- trava do gatilho do limite). Não cabem: a redução sai do agendado (a
      -- conexão de agora fica, e o valor da próxima fatura volta a ela), o
      -- resto se aplica, e o erro volta para o cron avisar.
      if v_ag ? 'adicionais' and (v_rec -> 'limites' ->> 'whatsapp') is not null then
        perform pg_advisory_xact_lock(hashtext('limite:' || v_id::text || ':whatsapp'));
        v_adic := v_ag -> 'adicionais';
        v_limite := (v_rec -> 'limites' ->> 'whatsapp')::int + coalesce((v_adic -> 'whatsapp' ->> 'quantidade')::int, 0);
        select count(*) into v_ativos from public.whatsapp_numbers w where w.tenant_id = v_id and w.is_active;
        if v_ativos > v_limite then
          v_adic := v_adic - 'whatsapp'
            || case when v_atual ? 'whatsapp' then jsonb_build_object('whatsapp', v_atual -> 'whatsapp') else '{}'::jsonb end;
          v_ag := jsonb_set(v_ag, '{adicionais}', v_adic);
          v_erro := format('A redução das conexões de WhatsApp não foi aplicada: há %s.',
            case when v_ativos = 1 then '1 número ligado' else v_ativos || ' números ligados' end);
        end if;
      end if;

      update public.tenant_subscriptions s set
        plan_id        = case when v_ag ? 'plan_id' then (v_ag ->> 'plan_id')::uuid else s.plan_id end,
        valor_centavos = coalesce((v_ag ->> 'valor_centavos')::int, s.valor_centavos),
        recursos       = case when v_ag ? 'recursos' then v_ag -> 'recursos' else s.recursos end,
        adicionais     = case when v_ag ? 'adicionais' then v_ag -> 'adicionais' else s.adicionais end,
        -- A condição de um adicional que saiu vai junto com ele.
        condicoes      = s.condicoes - array(
                           select k from unnest(array['whatsapp', 'copilot']) k
                            where not (coalesce(v_ag -> 'adicionais', s.adicionais) ? k)),
        cancelada_em   = case when coalesce((v_ag ->> 'cancelar')::boolean, false)
                              then coalesce(s.cancelada_em, now()) else s.cancelada_em end,
        agendado = null, agendado_vale_em = null, updated_at = now()
       where s.tenant_id = v_id and s.agendado is not null
         and (s.agendado_vale_em <= p_agora
              or (p_antecipar and not coalesce((s.agendado ->> 'cancelar')::boolean, false)));
      continue when not found;

      v_para := v_status;
      if coalesce((v_ag ->> 'cancelar')::boolean, false) then
        v_para := 'canceled';
        update public.tenants t set plan_status = 'canceled', em_atraso_desde = null, updated_at = now() where t.id = v_id;
      end if;
      if v_ag ? 'plan_id' then
        update public.tenants t set plan_name = (select p.nome from public.platform_plans p where p.id = (v_ag ->> 'plan_id')::uuid),
               updated_at = now()
         where t.id = v_id;
      end if;

      tenant_id := v_id;
      de := v_status;
      para := v_para;
      erro := v_erro;
      return next;
    exception when others then
      -- Uma rede com problema não trava as outras: o agendado fica, e a falha
      -- volta na linha para o cron registrar.
      tenant_id := v_id;
      de := v_status;
      para := null;
      erro := sqlerrm;
      return next;
    end;
  end loop;
end $$;

-- 6. A exclusão de uma cobrança não tira a rede do atraso sozinha ---------------
-- Até aqui, o PAYMENT_DELETED de QUALQUER cobrança levava past_due/suspended a
-- active quando não sobrava fatura vencida: a rede em atraso pelo fim do teste
-- (sem fatura nenhuma vencida) voltava a active quando a primeira fatura, ainda
-- no prazo, era apagada. Agora só a exclusão da própria fatura vencida (a
-- dívida apagada) reativa, e só se não sobrar outra; o pagamento segue como era.
-- E a fatura proporcional paga sai de proporcional_pendente (revisão final).
-- O resto é a função como está no banco (20261003000012).
create or replace function public.assinatura_aplicar_cobranca(p_payment jsonb, p_evento text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sub         public.tenant_subscriptions;
  v_tenant      public.tenants;
  v_pago        boolean;
  v_atraso      date;
  v_novo        text;
  v_dia_pago    date := coalesce((p_payment ->> 'paymentDate')::date, (p_payment ->> 'clientPaymentDate')::date);
  v_hoje        date := (now() at time zone 'America/Sao_Paulo')::date;
  v_era_vencida boolean;
begin
  select * into v_sub from public.tenant_subscriptions s
   where (p_payment ->> 'subscription' is not null and s.asaas_subscription_id = p_payment ->> 'subscription')
      or (s.asaas_customer_id is not null and s.asaas_customer_id = p_payment ->> 'customer')
   order by (s.asaas_subscription_id = p_payment ->> 'subscription') desc nulls last
   limit 1
   for update;
  if not found then return jsonb_build_object('ignorado', 'assinatura desconhecida'); end if;

  if v_sub.asaas_subscription_id is null and p_payment ->> 'subscription' is not null then
    update public.tenant_subscriptions set asaas_subscription_id = p_payment ->> 'subscription'
     where tenant_id = v_sub.tenant_id;
  end if;

  select * into v_tenant from public.tenants where id = v_sub.tenant_id for update;

  -- A cobrança desta chamada estava vencida em aberto (aqui ou no que o Asaas manda)?
  select not i.removida and i.situacao in ('PENDING', 'OVERDUE') and i.vencimento < v_hoje
    into v_era_vencida
    from public.subscription_invoices i where i.asaas_payment_id = p_payment ->> 'id';
  v_era_vencida := coalesce(v_era_vencida, false)
    or coalesce(p_payment ->> 'status', '') = 'OVERDUE'
    or (coalesce(p_payment ->> 'status', '') = 'PENDING' and (p_payment ->> 'dueDate')::date < v_hoje);

  insert into public.subscription_invoices
    (tenant_id, asaas_payment_id, asaas_subscription_id, valor_centavos, vencimento, situacao, pago_em, invoice_url, removida, updated_at)
  values (
    v_sub.tenant_id, p_payment ->> 'id', p_payment ->> 'subscription',
    round(coalesce((p_payment ->> 'value')::numeric, 0) * 100)::int,
    (p_payment ->> 'dueDate')::date,
    coalesce(p_payment ->> 'status', 'PENDING'),
    case when v_dia_pago is not null then (v_dia_pago + time '12:00') at time zone 'America/Sao_Paulo' end,
    p_payment ->> 'invoiceUrl',
    coalesce((p_payment ->> 'deleted')::boolean, false) or p_evento = 'PAYMENT_DELETED',
    now())
  on conflict (asaas_payment_id) do update set
    valor_centavos = excluded.valor_centavos,
    vencimento     = excluded.vencimento,
    situacao       = case
                       when public.subscription_invoices.situacao in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH')
                        and excluded.situacao in ('PENDING', 'OVERDUE')
                       then public.subscription_invoices.situacao
                       else excluded.situacao end,
    pago_em        = coalesce(excluded.pago_em, public.subscription_invoices.pago_em),
    invoice_url    = coalesce(excluded.invoice_url, public.subscription_invoices.invoice_url),
    removida       = excluded.removida,
    updated_at     = now();

  v_pago := p_evento in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED')
         or coalesce(p_payment ->> 'status', '') in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH');

  -- A fatura PROPORCIONAL paga deixa de estar pendente (a cobrança da troca
  -- foi quitada): pelo id que o sistema guardou ou pela referência (a chave).
  if v_pago and v_sub.proporcional_pendente is not null
     and (v_sub.proporcional_pendente ->> 'asaas_payment_id' = p_payment ->> 'id'
          or v_sub.proporcional_pendente ->> 'chave' = p_payment ->> 'externalReference') then
    update public.tenant_subscriptions set proporcional_pendente = null, updated_at = now()
     where tenant_id = v_sub.tenant_id;
  end if;

  select min(i.vencimento) into v_atraso
    from public.subscription_invoices i
   where i.tenant_id = v_sub.tenant_id and not i.removida
     and i.situacao in ('PENDING', 'OVERDUE') and i.vencimento < v_hoje
     and (v_tenant.atraso_perdoado_ate is null or i.vencimento > v_tenant.atraso_perdoado_ate);

  v_novo := v_tenant.plan_status;
  if v_tenant.plan_status = 'canceled' then
    v_novo := 'canceled';
  elsif v_atraso is not null then
    if v_tenant.plan_status in ('trial', 'active') then v_novo := 'past_due'; end if;
  elsif v_tenant.plan_status in ('past_due', 'suspended')
        and (v_pago or (p_evento = 'PAYMENT_DELETED' and v_era_vencida)) then
    v_novo := 'active';
  elsif v_tenant.plan_status = 'trial' and v_pago then
    v_novo := 'active';
  end if;

  update public.tenants set
    plan_status = v_novo,
    em_atraso_desde = case when v_novo in ('past_due', 'suspended')
                           then coalesce(least(em_atraso_desde, v_atraso), v_atraso, em_atraso_desde) else null end,
    updated_at = now()
  where id = v_sub.tenant_id;

  update public.tenant_subscriptions set
    proximo_vencimento = (select min(i.vencimento) from public.subscription_invoices i
                           where i.tenant_id = v_sub.tenant_id and not i.removida
                             and i.situacao in ('PENDING', 'OVERDUE')),
    updated_at = now()
  where tenant_id = v_sub.tenant_id;

  return jsonb_build_object('tenant_id', v_sub.tenant_id, 'antes', v_tenant.plan_status, 'depois', v_novo);
end $$;

-- 7. Desfazer o pedido cuja assinatura o Asaas recusou (revisão final) -----------
-- O retrato de antes volta numa transação, com a condição do PLANO: o gatilho
-- private.retrato_sem_plano tira a condição do plano quando o plano muda, e o
-- plano de antes volta ao mesmo tempo. Por isso a condição entra num segundo
-- update, que não muda o plano. Só se a cobrança não ficou ativa nem está
-- sendo ligada por outro pedido (o desfazer por cima dele apagaria a
-- assinatura que ele criou). p_antes nulo: a linha não existia, e sai.
-- Devolve se desfez.
create or replace function public.assinatura_rede_desfazer_pedido(p_tenant uuid, p_antes jsonb, p_plan_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_antes is null or jsonb_typeof(p_antes) <> 'object' then
    delete from public.tenant_subscriptions s
     where s.tenant_id = p_tenant and s.cobranca <> 'ativa' and s.ativando_em is null;
  else
    update public.tenant_subscriptions s set
      plan_id               = (p_antes ->> 'plan_id')::uuid,
      valor_centavos        = coalesce((p_antes ->> 'valor_centavos')::int, 0),
      recursos              = nullif(p_antes -> 'recursos', 'null'::jsonb),
      adicionais            = coalesce(nullif(p_antes -> 'adicionais', 'null'::jsonb), '{}'::jsonb),
      condicoes             = coalesce(nullif(p_antes -> 'condicoes', 'null'::jsonb), '{}'::jsonb),
      agendado              = nullif(p_antes -> 'agendado', 'null'::jsonb),
      agendado_vale_em      = (p_antes ->> 'agendado_vale_em')::timestamptz,
      proporcional_pendente = nullif(p_antes -> 'proporcional_pendente', 'null'::jsonb),
      updated_at            = now()
     where s.tenant_id = p_tenant and s.cobranca <> 'ativa' and s.ativando_em is null;
    if found then
      update public.tenant_subscriptions s
         set condicoes = coalesce(nullif(p_antes -> 'condicoes', 'null'::jsonb), '{}'::jsonb)
       where s.tenant_id = p_tenant;
    end if;
  end if;
  if not found then return false; end if;
  update public.tenants set plan_name = p_plan_name, updated_at = now() where id = p_tenant;
  return true;
end $$;

-- 8. O fim do mês pago, para o sistema (revisão final) ------------------------------
-- A cobrança que religa (a cortesia que acabou) vence no fim do mês pago, não
-- antes: os dias pagos não se cobram de novo. Nulo sem mês pago.
create or replace function public.assinatura_fim_do_ciclo_pago(
  p_tenant uuid, p_hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select c.fim from private.ciclo_pago(p_tenant, p_hoje) c
$$;

revoke execute on function private.assinatura_rede_cabe_no_plano(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.assinatura_rede_desfazer_pedido(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.assinatura_rede_desfazer_pedido(uuid, jsonb, text) to service_role;
revoke execute on function public.assinatura_fim_do_ciclo_pago(uuid, date) from public, anon, authenticated;
grant execute on function public.assinatura_fim_do_ciclo_pago(uuid, date) to service_role;
revoke execute on function private.assinatura_rede_recusa(int, text) from public, anon, authenticated;
revoke execute on function private.assinatura_rede_decidir(public.tenant_subscriptions, public.tenants, jsonb, date) from public, anon, authenticated;
revoke execute on function public.assinatura_rede_simular(uuid, jsonb, date) from public, anon, authenticated;
grant execute on function public.assinatura_rede_simular(uuid, jsonb, date) to service_role;
revoke execute on function public.assinatura_rede_pedir(uuid, jsonb, date) from public, anon, authenticated;
grant execute on function public.assinatura_rede_pedir(uuid, jsonb, date) to service_role;
revoke execute on function public.assinaturas_aplicar_agendadas(timestamptz, uuid, boolean) from public, anon, authenticated;
grant execute on function public.assinaturas_aplicar_agendadas(timestamptz, uuid, boolean) to service_role;
revoke execute on function public.assinatura_aplicar_cobranca(jsonb, text) from public, anon, authenticated;
grant execute on function public.assinatura_aplicar_cobranca(jsonb, text) to service_role;

notify pgrst, 'reload schema';
