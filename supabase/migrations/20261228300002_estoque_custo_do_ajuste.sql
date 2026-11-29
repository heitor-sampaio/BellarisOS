-- A2 da 49ª simulação (2026-11-29; ES-26, "mostra a conta antes de aplicar";
-- princípio 3): a janela do Ajuste mostrava a variação ("−4 un", "80 un =
-- 0,8 cx") e não o valor — a sobra do Sérum entrou a R$ 41,00 (o último custo)
-- sem a tela dizer.
--
-- `estoque_custo_do_ajuste` devolve o custo (por unidade de CONSUMO quando o
-- produto tem uma; senão, por embalagem) que `estoque_ajuste_com_lote` vai
-- gravar, pelas mesmas funções:
--   - a sobra (delta > 0): o custo do lote escolhido (`custo_do_lote`); o lote
--     novo, sem número, o último custo (`custo_de_consumo`);
--   - a falta (delta < 0): o dos lotes de onde ela sai — o escolhido primeiro,
--     depois o FEFO —, a conta do gatilho antes do insert
--     (`private.custo_da_saida_do_movimento`, com o resto ao último custo); sem
--     lote com custo, o último custo (`custo_do_movimento` lê assim o movimento
--     sem custo).
-- `p_delta` é a variação na unidade do MOVIMENTO (a de consumo, quando há).
-- A "Correção de cadastro" passa pela mesma `estoque_ajuste_com_lote`.
--
-- Só o servidor chama (a action confere o Estoque em Gerenciar e a unidade ao
-- alcance); a rede vem por parâmetro e se confere aqui de novo. É volátil: a
-- conta da falta trava as linhas dos lotes (for update) pelo tempo da chamada,
-- como o ajuste trava. Nada se grava.

create or replace function public.estoque_custo_do_ajuste(p_tenant uuid, p_produto uuid, p_unidade uuid, p_delta numeric, p_lote uuid default null)
returns numeric
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_p     public.products%rowtype;
  v_lote  uuid;
  v_custo numeric;
begin
  if p_delta is null or p_delta = 0 then
    return null;
  end if;
  select * into v_p from public.products p where p.id = p_produto and p.tenant_id = p_tenant;
  if not found then
    return null;
  end if;
  if not exists (select 1 from public.branches b where b.id = p_unidade and b.tenant_id = p_tenant) then
    return null;
  end if;
  if p_lote is not null then
    select b.id into v_lote
      from public.product_batches b
     where b.id = p_lote and b.product_id = p_produto and b.branch_id = p_unidade;
  end if;

  if p_delta > 0 then
    if v_lote is not null then
      v_custo := public.custo_do_lote(v_lote);
    end if;
    return coalesce(v_custo, public.custo_de_consumo(v_p));
  end if;

  v_custo := private.custo_da_saida_do_movimento(p_produto, p_unidade,
               -p_delta / coalesce(nullif(public.fator_de_consumo(v_p), 0), 1), v_lote, null);
  return coalesce(v_custo, public.custo_de_consumo(v_p));
end $$;

revoke all on function public.estoque_custo_do_ajuste(uuid, uuid, uuid, numeric, uuid) from public, anon, authenticated;
grant execute on function public.estoque_custo_do_ajuste(uuid, uuid, uuid, numeric, uuid) to service_role;

notify pgrst, 'reload schema';
