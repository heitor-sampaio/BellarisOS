-- Conferência 2, etapa 9 (2026-12-16), a Auditoria (plataforma AD-18 e AD-21).
--
-- 1. O item da comanda guarda o produto. As frases "Pôs 1 Sérum na comanda" e
--    "Tirou 1 Sérum da comanda" liam o produto pela linha da comanda, e tirada a
--    linha todas passavam a "1 produto", até as de antes. O gatilho guardava só a
--    quantidade. Passa a guardar o `product_id` no rótulo (vai em toda linha); o
--    nome se lê na hora de mostrar (`lib/auditoria/leitura.ts`). A gravação de
--    antes desta migration não o tem e segue como estava (a auditoria não se
--    altera). Como o insumo do procedimento (20270112200001).
drop trigger if exists auditoria_ins on public.comanda_itens;
drop trigger if exists auditoria_upd on public.comanda_itens;
drop trigger if exists auditoria_del on public.comanda_itens;
create trigger auditoria_ins after insert on public.comanda_itens
  referencing new table as novas
  for each statement execute function private.auditar('normal', 'product_id', 'quantidade,valor,preco', '', '');
create trigger auditoria_upd after update on public.comanda_itens
  referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', 'product_id', 'quantidade,valor,preco', '', '');
create trigger auditoria_del after delete on public.comanda_itens
  referencing old table as velhas
  for each statement execute function private.auditar('normal', 'product_id', 'quantidade,valor,preco', '', '');

-- 2. Duplicar o cargo numa transação só. A action criava o cargo e, noutra ida ao
--    banco, gravava a matriz dele (desfazendo o cargo à mão se a matriz falhasse):
--    duas gravações, e a Auditoria dizia "Criou o cargo Cópia de X" e "Mudou os
--    acessos do cargo Cópia de X (N permissões)". É um ato só: "Criou o cargo
--    Cópia de X (N permissões)". A `salvar_matriz_do_cargo` ganha a forma que
--    também cria o cargo (`p_cargo_novo`: a chave e o rótulo), e a de sempre, que
--    ela chama, fica como está. As caixas já entram no insert, e a matriz que as
--    grava de novo não muda nada.
create or replace function public.salvar_matriz_do_cargo(
  p_tenant uuid, p_role uuid, p_linhas jsonb, p_caixas text, p_abas text[], p_cargo_novo jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into tenant_roles (id, tenant_id, key, label, is_system, inbox_caixas)
  values (p_role, p_tenant, p_cargo_novo ->> 'key', p_cargo_novo ->> 'label', false, p_caixas);
  perform public.salvar_matriz_do_cargo(p_tenant, p_role, p_linhas, p_caixas, p_abas);
end
$$;

revoke execute on function public.salvar_matriz_do_cargo(uuid, uuid, jsonb, text, text[], jsonb) from public, anon, authenticated;
grant  execute on function public.salvar_matriz_do_cargo(uuid, uuid, jsonb, text, text[], jsonb) to service_role;

notify pgrst, 'reload schema';
