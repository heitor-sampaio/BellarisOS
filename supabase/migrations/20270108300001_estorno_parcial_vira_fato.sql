-- D4 da 59ª (automacoes:GT-01, "Toda ação relevante do sistema vira um FATO";
-- Decisão do Claude 13 da 59ª, 02/12: o estorno parcial é fato). A GT-09 tira
-- do fato "pagamento estornado" só o que nunca foi pago; o estorno EM PARTE
-- devolve dinheiro de um pagamento pago, e a Auditoria e o Fechamento já o
-- contam. Faltava o fato: "O que já aconteceu" contava 1 para 2 estornos do
-- dia (a venda de crédito interno com parte já usada, Time A, A09).
--
-- Os caminhos do estorno em parte (a venda de crédito interno, o cancelamento
-- do pacote e do plano, o do pré-pago e a devolução de produto) fazem o mesmo:
-- baixam o pagamento para o que fica e gravam o contra-lançamento "Estorno
-- parcial", ligado a ele por `estorno_de`. O pagamento nunca vira "Estornada",
-- e o gatilho do estorno inteiro (que olha a marca "Estornada") não o via.
--
-- A correção (decisão do Claude, 02/12, 59ª): o fato sai do contra-lançamento,
-- num gatilho ADIADO (roda no fim da transação, depois de tudo gravado). No
-- estorno inteiro o contra-lançamento nasce ANTES da marca "Estornada" no
-- pagamento; no fim da transação a marca está lá, e o fato dele já saiu pelo
-- gatilho de sempre — este não emite outro. Sem a marca, foi em parte: o fato
-- sai com o valor que voltou, um por estorno parcial (a chave é a do
-- contra-lançamento). Só do que estava pago, com cliente, como o do inteiro.

create or replace function private.fato_do_estorno_parcial()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_pago   public.financial_transactions%rowtype;
  v_tenant uuid;
  v_nome   text;
begin
  select f.* into v_pago from public.financial_transactions f where f.id = new.estorno_de;
  if not found then return null; end if;
  -- O estorno inteiro: o pagamento ficou "Estornada", e o fato dele já saiu.
  if coalesce(v_pago.notes, '') = 'Estornada' then return null; end if;
  -- Só do que estava pago, da cliente (GT-09); o estorno de despesa não é fato.
  if not coalesce(v_pago.is_paid, false) then return null; end if;
  if v_pago.type::text <> 'INCOME' then return null; end if;
  if v_pago.client_id is null then return null; end if;

  select b.tenant_id into v_tenant from public.branches b where b.id = v_pago.branch_id;
  if v_tenant is null then return null; end if;

  select c.name into v_nome from public.clients c where c.id = v_pago.client_id;

  insert into public.domain_events
    (tenant_id, branch_id, nome, entidade, entidade_id, dados, ator_tipo, origem, chave, ocorrido_em)
  values (
    v_tenant, v_pago.branch_id, 'pagamento.estornado', 'pagamento', v_pago.id,
    jsonb_build_object(
      'clienteId', v_pago.client_id, 'clienteNome', v_nome, 'valor', new.amount,
      'formaPagamento', v_pago.payment_method::text, 'categoria', v_pago.category,
      'descricao', v_pago.description, 'planoId', v_pago.treatment_plan_id,
      'agendamentoId', v_pago.appointment_id, 'parcial', true, 'estornoId', new.id
    ),
    'sistema', 'banco', 'pagamento.estornado:parcial:' || new.id, now()
  )
  on conflict (tenant_id, chave) where chave is not null do nothing;

  return null;
end
$function$;

revoke execute on function private.fato_do_estorno_parcial() from public, anon, authenticated;
grant execute on function private.fato_do_estorno_parcial() to service_role;

drop trigger if exists trg_fato_do_estorno_parcial on public.financial_transactions;
create constraint trigger trg_fato_do_estorno_parcial
  after insert on public.financial_transactions
  deferrable initially deferred
  for each row when (new.estorno_de is not null)
  execute function private.fato_do_estorno_parcial();

notify pgrst, 'reload schema';
