-- O filtro de Tags na lista do PDV (A15 da 45ª simulação).
--
-- A regra (CLAUDE.md §1, Tags — o Heitor, 13/11): "onde tiver for passível de
-- filtro, um dos filtros que ela pode usar são as tags". Decisão do Claude,
-- 28/11: a tela que filtra PESSOAS (Tratamentos, a lista do PDV) ganha o
-- filtro; o Financeiro → Resumo e os Relatórios → Estoque, não.
--
-- A régua é a das outras telas (`public.metrics_tem_as_tags`: TODAS as tags,
-- sem distinguir a caixa). A lista das comandas não muda: o app a lê inteira
-- (em páginas) e pergunta ao banco quais das clientes dela têm as tags — a
-- conta da régua fica num lugar só, e nada se corta. A comanda sem cliente
-- sai enquanto houver tag.

create or replace function public.clientes_com_as_tags(p_tenant uuid, p_clientes uuid[], p_tags text[])
returns table(client_id uuid)
language sql
stable
set search_path = ''
as $$
  select c.id
    from public.clients c
   where c.tenant_id = p_tenant
     and c.id = any (p_clientes)
     and public.metrics_tem_as_tags(c.tags, p_tags)
$$;

revoke execute on function public.clientes_com_as_tags(uuid, uuid[], text[]) from public, anon, authenticated;
grant execute on function public.clientes_com_as_tags(uuid, uuid[], text[]) to service_role;

notify pgrst, 'reload schema';
