-- O uso das funcionalidades (o Heitor, 29/12/2026: "saber quais funcionalidades
-- do sistema são mais usadas pelos usuarios, pra saber o que é bom e o que é
-- ruim, onde investir em dev ou nao"; docs/regras/plataforma.md).
--
-- 1. `uso_do_sistema`: que funcionalidade cada pessoa ABRIU em cada dia. Sem o
--    endereço, então não diz qual cliente foi aberta.
-- 2. `platform_redes_internas`: as redes nossas, que ficam fora da conta.
-- 3. `plataforma_uso()`: aberturas + usos (Auditoria, mensagens, Copilot, caixa)
--    por rede e funcionalidade. O que conta como uso vem do catálogo do código
--    (`packages/nucleo/src/lib/uso/catalogo.ts`), em `p_regras`.

create table if not exists public.uso_do_sistema (
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  -- Nulo no portal da cliente: dela só se sabe a rede.
  user_id    uuid references public.users(id) on delete cascade,
  chave      text not null check (length(chave) between 1 and 40),
  dia        date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  constraint uso_do_sistema_unico unique nulls not distinct (tenant_id, user_id, chave, dia)
);
create index if not exists uso_do_sistema_dia on public.uso_do_sistema (dia);
create index if not exists uso_do_sistema_user on public.uso_do_sistema (user_id);

create table if not exists public.platform_redes_internas (
  tenant_id   uuid primary key references public.tenants(id) on delete cascade,
  staff_id    uuid references public.platform_staff(id) on delete set null,
  marcada_em  timestamptz not null default now()
);
create index if not exists platform_redes_internas_staff on public.platform_redes_internas (staff_id);

-- RLS ligada e nenhuma política permissiva: só o servidor lê e grava.
do $$
declare v_tabela text;
begin
  foreach v_tabela in array array['uso_do_sistema', 'platform_redes_internas'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('revoke all on table public.%I from anon, authenticated', v_tabela);
    execute format('drop policy if exists suporte_sem_escrita_ins on public.%I', v_tabela);
    execute format('drop policy if exists suporte_sem_escrita_upd on public.%I', v_tabela);
    execute format('drop policy if exists suporte_sem_escrita_del on public.%I', v_tabela);
    execute format($p$create policy suporte_sem_escrita_ins on public.%I as restrictive for insert
      with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)$p$, v_tabela);
    execute format($p$create policy suporte_sem_escrita_upd on public.%I as restrictive for update
      using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
      with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)$p$, v_tabela);
    execute format($p$create policy suporte_sem_escrita_del on public.%I as restrictive for delete
      using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)$p$, v_tabela);
  end loop;
end $$;

-- Devolve { desde, linhas: [{ tenant_id, chave, abriu_em, usou_em, usou_desde,
-- semanas, pessoas }] } num jsonb só (sem o teto de 1000 linhas do PostgREST).
-- `usou_desde` olha 180 dias para trás: é o que separa quem começou agora de
-- quem usou e não voltou.
create or replace function public.plataforma_uso(
  p_desde date, p_regras jsonb, p_somente_teste boolean default false, p_grupo text default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  with regras as (
    select r.* from jsonb_to_recordset(p_regras) as r(
      chave text, tabela text, operacoes text[], colunas text[], tipos text[], situacoes text[], quando text, ator text, outro boolean, fonte text)
  ), redes as (
    select t.id, t.created_at from public.tenants t
     where private.rede_do_relatorio(t.name, p_somente_teste, p_grupo)
       and not exists (select 1 from public.platform_redes_internas i where i.tenant_id = t.id)
  ), limites as (
    select least(p_desde, (now() at time zone 'America/Sao_Paulo')::date - 180) as de
  ), gestos as (
    select a.* from public.auditoria a
      join redes r on r.id = a.tenant_id
     where a.ator_tipo in ('membro', 'cliente') and a.operacao in ('criou', 'editou', 'apagou')
       -- Pelo Copilot, é uso do Copilot; na importação, das Importações.
       and a.via is null
       and a.criado_em >= (select l.de from limites l)::timestamp at time zone 'America/Sao_Paulo'
       -- O que nasce junto com a rede ou com a unidade é o sistema que põe.
       and a.criado_em > r.created_at + interval '1 minute'
       and not exists (select 1 from public.auditoria u
                        where u.tenant_id = a.tenant_id and u.tabela = 'branches' and u.operacao = 'criou'
                          and u.criado_em between a.criado_em - interval '20 seconds' and a.criado_em + interval '20 seconds')
  ), eventos as (
    select a.tenant_id, r.chave, a.criado_em as em, coalesce(a.ator_user_id, a.ator_cliente_id) as quem
      from gestos a join regras r on r.tabela = a.tabela
     where a.operacao = any (r.operacoes)
       and a.ator_tipo = coalesce(r.ator, 'membro')
       and (r.colunas is null or r.colunas && a.colunas)
       and (r.situacoes is null or a.depois ->> 'status' = any (r.situacoes))
       and (r.tipos is null or a.depois ->> 'type' = any (r.tipos))
       and (r.outro is not true or a.registro_id is distinct from a.ator_user_id::text)
       -- A mesma gravação também nasce sozinha: o registro diz se foi alguém.
       and case r.quando
         when 'evolucao_escrita' then exists (select 1 from public.medical_record_entries e where e.id = a.registro_id::uuid
           and (nullif(btrim(e.notes), '') is not null or nullif(btrim(e.queixas), '') is not null
                or nullif(btrim(e.intercurrences), '') is not null or e.form_data is not null))
         when 'voucher_dado' then exists (select 1 from public.loyalty_vouchers v where v.id = a.registro_id::uuid and v.created_by is distinct from 'sistema')
         when 'ajuste_a_mao' then exists (select 1 from public.stock_movements s where s.id = a.registro_id::uuid and coalesce(s.reference, '') not like 'voucher:%')
         else true end
    union all
    -- O dinheiro: o que veio de uma venda ou de um atendimento se recebe no PDV;
    -- o resto é lançado no Financeiro. O que outra tela gera sozinha não conta.
    select a.tenant_id, r.chave, a.criado_em, a.ator_user_id
      from gestos a
      join public.financial_transactions f on f.id = case when a.tabela = 'financial_transactions' then a.registro_id::uuid end
      join regras r on r.fonte = case
        when coalesce(f.appointment_id, f.treatment_plan_id, f.client_package_id, f.procedure_sale_id, f.product_sale_id, f.credito_vendido_id) is not null
        then 'recebimentos' else 'lancamentos' end
     where a.tabela = 'financial_transactions' and a.ator_tipo = 'membro'
       and (r.fonte = 'lancamentos' and a.operacao = 'criou'
            -- Como nasceu, não como está hoje: a conta a receber paga depois conta só no recebimento.
            or a.operacao = 'criou' and a.depois ->> 'is_paid' = 'true'
            or a.operacao = 'editou' and 'is_paid' = any (a.colunas))
       and f.category not in ('Compra de estoque', 'Comissões', 'Estorno')
    union all
    -- A mensagem escrita por alguém; a do link de documento ou da ficha de saúde é deles.
    select m.tenant_id, r.chave, m.created_at, m.sent_by_id
      from public.messages m join redes on redes.id = m.tenant_id join regras r on r.fonte = 'mensagens'
     where m.direction = 'outbound' and m.sent_by_id is not null and not m.de_campanha and not m.importada
       and m.content not like '%/assinar/%' and m.content not like '%/pre-atendimento/%'
       and m.created_at >= (select l.de from limites l)::timestamp at time zone 'America/Sao_Paulo'
    union all
    select m.tenant_id, r.chave, m.criada_em, c.user_id
      from public.copilot_mensagens m join public.copilot_conversas c on c.id = m.conversa_id
      join redes on redes.id = m.tenant_id join regras r on r.fonte = 'copilot'
     where m.papel = 'user'
  ), usos as (
    select e.tenant_id, e.chave, (e.em at time zone 'America/Sao_Paulo')::date as dia, e.quem from eventos e
    union all
    select u.tenant_id, u.chave, u.dia, u.user_id
      from public.uso_do_sistema u join redes on redes.id = u.tenant_id join regras r on r.chave = u.chave and r.fonte = 'abertura'
  ), usou as (
    select tenant_id, chave, min(dia) as desde, max(dia) as em,
           count(distinct date_trunc('week', dia)) filter (where dia >= p_desde) as semanas,
           count(distinct quem) filter (where dia >= p_desde) as pessoas
      from usos group by 1, 2 having max(dia) >= p_desde
  ), abriu as (
    select u.tenant_id, u.chave, max(u.dia) as em
      from public.uso_do_sistema u join redes on redes.id = u.tenant_id
     where u.dia >= p_desde group by 1, 2
  )
  select jsonb_build_object(
    'desde', (select min(u.dia) from public.uso_do_sistema u join redes on redes.id = u.tenant_id),
    'linhas', coalesce((
      select jsonb_agg(jsonb_build_object('tenant_id', tenant_id, 'chave', chave, 'abriu_em', a.em, 'usou_em', s.em,
        'usou_desde', s.desde, 'semanas', coalesce(s.semanas, 0), 'pessoas', coalesce(s.pessoas, 0)))
        from usou s full join abriu a using (tenant_id, chave)), '[]'::jsonb))
$$;
revoke execute on function public.plataforma_uso(date, jsonb, boolean, text) from public, anon, authenticated;
grant execute on function public.plataforma_uso(date, jsonb, boolean, text) to service_role;

comment on table public.uso_do_sistema is
  'Que funcionalidade cada pessoa abriu em cada dia (POST /api/uso). Sem o endereço. Sai depois de 12 meses (cron uso-retencao).';
comment on table public.platform_redes_internas is 'As redes do próprio BellarisOS, fora da conta do Uso.';

notify pgrst, 'reload schema';
