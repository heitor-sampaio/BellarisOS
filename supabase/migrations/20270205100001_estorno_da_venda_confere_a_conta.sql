-- EX-05 (catálogo de Vendas e Financeiro, princípio 4; conferência das regras
-- sem teste, 17/12): "Confirmar vale por aquela conta: se os valores mudaram no
-- meio, é recusado." O cancelamento do pacote, o do pré-pago, a devolução de
-- parte e o crédito interno mandam ao banco o valor que a janela mostrou
-- (`p_esperado`); o estorno da venda de produto, não. A janela dizia "A venda
-- inteira: R$ 200,00", uma devolução de parte acontecia noutra aba, e confirmar
-- estornava os R$ 100,00 que sobraram, sem avisar.
--
-- Agora a janela manda o total que mostrou (o pago que volta, já sem o crédito
-- interno devolvido, mais o a receber: a conta de `vendaDoEstornoEmTexto`), e a
-- função o confere com a venda travada. Sem o valor (quem chama sem a janela),
-- segue como antes.
--
-- Parâmetro novo: DROP + CREATE do corpo VIVO com os trechos trocados, com a
-- porta de sempre (só o service_role).

create or replace function pg_temp.recriar_com_trocas(p_fn regprocedure, p_de text[], p_para text[], p_vezes int[])
returns void language plpgsql as $f$
declare
  d text := pg_get_functiondef(p_fn);
  quem text := (select format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.oid = p_fn);
  de text;
  i int;
  n int;
begin
  for i in 1 .. array_length(p_de, 1) loop
    -- O arquivo pode chegar com CRLF; o corpo gravado é LF.
    de := replace(p_de[i], chr(13), '');
    n := (length(d) - length(replace(d, de, ''))) / length(de);
    if n <> p_vezes[i] then
      raise exception 'trecho % de %: achado % vez(es), esperado %', i, p_fn, n, p_vezes[i];
    end if;
    d := replace(d, de, replace(p_para[i], chr(13), ''));
  end loop;
  execute 'drop function ' || quem;
  execute d;
end $f$;

select pg_temp.recriar_com_trocas(
  'public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb)'::regprocedure,
  array[
$t$p_novo jsonb DEFAULT NULL::jsonb)
 RETURNS uuid$t$,
$t$  v_novo_vezes  int  := coalesce(nullif(p_novo ->> 'vezes', '')::int, 1);
begin
$t$,
$t$     and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno';
  for v_tx in
$t$
  ],
  array[
$t$p_novo jsonb DEFAULT NULL::jsonb, p_esperado numeric DEFAULT NULL::numeric)
 RETURNS uuid$t$,
$t$  v_novo_vezes  int  := coalesce(nullif(p_novo ->> 'vezes', '')::int, 1);
  v_aberto     numeric;
begin
$t$,
$t$     and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno';
  -- EX-05: a conta que a janela mostrou (o pago que volta + o a receber).
  if p_esperado is not null then
    select coalesce(sum(f.amount), 0) into v_aberto
      from public.financial_transactions f
     where f.product_sale_id = p_venda and f.type = 'INCOME' and not f.is_paid
       and coalesce(f.notes, '') <> 'Estornada' and coalesce(f.category, '') <> 'Estorno';
    if round(p_esperado, 2) <> round(v_resto + v_aberto, 2) then
      raise exception 'A venda mudou desde que a janela abriu: feche e abra de novo.' using errcode = 'P0001';
    end if;
  end if;
  for v_tx in
$t$
  ],
  array[1, 1, 1]
);

revoke all on function public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.produto_estornar_venda(uuid, uuid, text, text, boolean, jsonb, numeric) to service_role;

notify pgrst, 'reload schema';
