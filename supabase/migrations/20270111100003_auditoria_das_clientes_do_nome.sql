-- Revisão da 62ª simulação (2026-12-02), a Auditoria (plataforma AD-02, AD-29;
-- CLAUDE.md §14, "filtrar no app DEPOIS de ler um lote"; decisão do Claude,
-- 02/12): o filtro "Cliente" lia as fichas da rede cujo nome casa com um
-- teto (200, depois 150) e levava os ids a um `.in('client_id', …)` da
-- consulta da auditoria. Numa rede com mais fichas do nome que o teto, as
-- gravações das outras sumiam em silêncio. O filtro vai ao banco: esta função
-- devolve as linhas da auditoria da rede, no período, de TODAS as fichas da
-- rede cujo nome contém o texto pedido (o `%` e o `_` dele valem como letra).
-- A leitura (`lib/auditoria/leitura.ts`) aplica por cima os outros filtros, a
-- ordem e a página, como faz na tabela.
--
-- Só o servidor chama (a sessão não lê a auditoria): a função roda com os
-- direitos de quem chama (o service_role, que já lê a tabela), e a execução
-- sai de public, anon e authenticated e fica só com o service_role.

create or replace function public.auditoria_das_clientes_do_nome(
  p_tenant uuid, p_nome text, p_de timestamptz, p_ate timestamptz
) returns setof public.auditoria
language sql stable
set search_path = ''
as $fn$
  select a.*
    from public.auditoria a
   where a.tenant_id = p_tenant
     and a.criado_em >= p_de
     and a.criado_em <= p_ate
     and a.client_id in (
       select c.id
         from public.clients c
        where c.tenant_id = p_tenant
          and c.name ilike '%' || replace(replace(replace(btrim(p_nome), '\', '\\'), '%', '\%'), '_', '\_') || '%'
     )
$fn$;

revoke execute on function public.auditoria_das_clientes_do_nome(uuid, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.auditoria_das_clientes_do_nome(uuid, text, timestamptz, timestamptz) to service_role;

notify pgrst, 'reload schema';
