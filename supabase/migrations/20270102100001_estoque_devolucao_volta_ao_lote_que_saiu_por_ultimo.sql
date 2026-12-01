-- Decisão A1 do Time A da 54ª simulação (decisão do Claude, 01/12; ES-24,
-- princípio 4): a devolução de PARTE de uma venda que saiu de dois lotes volta
-- primeiro ao lote que saiu por último, o inverso exato do FEFO da saída
-- (`on_stock_movement_lotes`: o válido antes, o vencido por último; o que vence
-- antes primeiro; o sem validade depois; no empate, o que chegou antes).
--
-- A ordem de antes (`expires_at desc nulls first, received_at desc`) ignorava o
-- vencido: a venda que tirou 1 do lote válido e 1 do vencido devolvia 1 ao
-- válido, e o vencido ficava com o saldo que tinha saído dele. O vencido é o do
-- dia da VENDA na unidade do lote (o mesmo dia que a saída usou).
--
-- Cada lote continua recebendo no máximo o que saiu dele (menos o que já voltou).

create or replace function private.devolver_aos_lotes(p_mov_venda uuid, p_mov_dev uuid, p_anteriores uuid[], p_qtd numeric)
 returns void
 language plpgsql
 set search_path to ''
as $function$
declare
  v_l     record;
  v_falta numeric := p_qtd;
  v_poe   numeric;
begin
  for v_l in
    select smb.batch_id,
           smb.quantity - coalesce((select sum(x.quantity) from public.stock_movement_batches x
                                     where x.batch_id = smb.batch_id and x.movement_id = any (coalesce(p_anteriores, '{}'::uuid[]))), 0) as cabe
      from public.stock_movement_batches smb
      join public.product_batches b on b.id = smb.batch_id
      join public.stock_movements m on m.id = smb.movement_id
     where smb.movement_id = p_mov_venda
     order by coalesce((b.expires_at at time zone 'UTC')::date < (m.created_at at time zone public.fuso_da_unidade(b.branch_id))::date, false) desc,
              b.expires_at desc nulls first, b.received_at desc
  loop
    exit when v_falta <= 0;
    continue when v_l.cabe <= 0;
    v_poe := least(v_l.cabe, v_falta);
    update public.product_batches set quantity = quantity + v_poe where id = v_l.batch_id;
    insert into public.stock_movement_batches (movement_id, batch_id, quantity) values (p_mov_dev, v_l.batch_id, v_poe);
    v_falta := v_falta - v_poe;
  end loop;
end $function$;

-- Só as funções da venda (security definer) a chamam: fica sem execução para os papéis da API, como estava.
revoke execute on function private.devolver_aos_lotes(uuid, uuid, uuid[], numeric) from public, anon, authenticated;

notify pgrst, 'reload schema';
