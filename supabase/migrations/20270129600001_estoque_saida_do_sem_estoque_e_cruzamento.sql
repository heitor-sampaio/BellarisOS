-- R107 (o Heitor, 11/12, na página de perguntas: "A entrada avisa, como a regra").
-- A ES-30 diz que a entrada que leva o produto de "Sem estoque" ao mínimo ou abaixo
-- é cruzamento e avisa no sino. Na Conferência 2 (11/12), o gel com mínimo 3 foi a 0
-- e recebeu 2 un, e o sino ficou quieto: "Sem estoque" também conta como "no mínimo
-- ou abaixo" (estoque_avisa_no_minimo), e o gatilho via o produto nele antes e
-- depois, sem cruzamento. Agora a linha que estava sem saldo positivo e passa a ter
-- saldo, ainda no mínimo ou abaixo, cruzou. Cair de "Abaixo do mínimo" para "Sem
-- estoque", ou cair dentro do mínimo com saldo, segue sem cruzamento (ES-30).

create or replace function private.estoque_registrar_cruzamento_do_minimo()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  p        public.products;
  v_tenant uuid;
  v_antes  boolean := false;
begin
  -- O marcador da linha que nasce (saldo 0; o de verdade vem no UPDATE da
  -- mesma transação — 20261110005402): não é cruzamento.
  if tg_op = 'INSERT' and new.current_stock = 0 and coalesce(new.current_rendimento, 0) = 0 then
    return null;
  end if;

  select * into p from public.products where id = new.product_id;
  if not found or not p.is_active or not private.estoque_avisa_no_minimo(new, p) then
    return null;   -- fora do mínimo: a próxima entrada nele é outro cruzamento
  end if;

  if tg_op = 'UPDATE' then
    -- A linha que nasceu nesta transação (o marcador) ainda não estava no mínimo.
    v_antes := not (old.current_stock = 0 and coalesce(old.current_rendimento, 0) = 0 and old.updated_at = now())
               and private.estoque_avisa_no_minimo(old, p)
               -- R107: sair de "Sem estoque" (sem saldo positivo) para um saldo positivo é cruzamento.
               and not (round(public.saldo_de_consumo(old, p), 4) <= 0 and round(public.saldo_de_consumo(new, p), 4) > 0);
  end if;

  if v_antes then
    -- Já estava no mínimo: não cruzou. O cruzamento ainda não avisado leva o
    -- saldo de agora (o aviso diz o último saldo dessa vez).
    update public.estoque_cruzamentos_do_minimo c
       set current_stock = new.current_stock, current_rendimento = new.current_rendimento, min_stock = new.min_stock
     where c.product_id = new.product_id and c.branch_id = new.branch_id and c.avisado_em is null;
    return null;
  end if;

  select b.tenant_id into v_tenant from public.branches b where b.id = new.branch_id;
  if v_tenant is null then return null; end if;

  insert into public.estoque_cruzamentos_do_minimo
    (tenant_id, product_id, branch_id, current_stock, current_rendimento, min_stock, autor_id)
  values (v_tenant, new.product_id, new.branch_id, new.current_stock, new.current_rendimento, new.min_stock,
          -- D3 da 41ª: quem gravou o movimento desta transação (NE-04).
          (select m.created_by::uuid
             from public.stock_movements m
            where m.product_id = new.product_id and m.branch_id = new.branch_id
              and m.created_at = now()
              and m.created_by ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            order by m.id desc
            limit 1));
  return null;
end
$function$;

notify pgrst, 'reload schema';
