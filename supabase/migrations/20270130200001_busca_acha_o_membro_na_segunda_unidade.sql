-- Conferência 2, etapa 3 (busca:AL-03, plataforma:EQ-02): no portal da unidade, a
-- busca achava o membro só pela unidade principal (`users.branch_id`). Quem tem
-- mais de uma é membro de cada uma (EQ1, "Concord."): estava na lista da Equipe da
-- segunda unidade e a busca do topo não a achava. Agora `outras_unidades` também
-- conta, e a linha diz as unidades da pessoa, a principal primeiro (era só ela).
-- Prova: apps/web/e2e/busca-universal-membro-de-duas-unidades.spec.ts.
--
-- Os três trechos de `private.telefone_casa` entram trocados por eles mesmos: a
-- última migration que regrava `busca_universal` confere que o filtro dos dígitos
-- finais continua lá (tests/telefone-casa-com-o-filtro-dos-digitos-finais.test.ts).

create or replace function pg_temp.trocar_no_corpo(p_fn regprocedure, p_de text[], p_para text[], p_vezes int[])
returns void language plpgsql as $f$
declare
  d text := pg_get_functiondef(p_fn);
  i int;
  n int;
begin
  for i in 1 .. array_length(p_de, 1) loop
    n := (length(d) - length(replace(d, p_de[i], ''))) / length(p_de[i]);
    if n <> p_vezes[i] then
      raise exception 'trecho % de %: achado % vez(es), esperado %', i, p_fn, n, p_vezes[i];
    end if;
    d := replace(d, p_de[i], p_para[i]);
  end loop;
  execute d;
end $f$;

select pg_temp.trocar_no_corpo(
  'busca_universal(uuid,text,text[],uuid,uuid,uuid,integer)'::regprocedure,
  array[
    $t$'ativo', u.is_active, 'unidade', b.name)$t$,
    $t$
   left join public.branches b on b.id = u.branch_id
   cross join q
   where 'membro' = any(p_tipos)$t$,
    $t$and (p_unidade is null or u.branch_id = p_unidade)
     and private.tem_todas(private.sem_acento(concat_ws(' ', u.name, u.email))$t$,
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(l.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(cl.phone, q.v_dig))$t$
  ],
  array[
    $t$'ativo', u.is_active, 'unidade', (
            select string_agg(b.name, ', ' order by (b.id = u.branch_id) desc, b.name)
            from public.branches b
            where u.branch_id is not null and b.tenant_id = p_tenant
              and (b.id = u.branch_id or b.id = any(u.outras_unidades))))$t$,
    $t$
   cross join q
   where 'membro' = any(p_tipos)$t$,
    $t$and (p_unidade is null or u.branch_id = p_unidade or p_unidade = any(u.outras_unidades))
     and private.tem_todas(private.sem_acento(concat_ws(' ', u.name, u.email))$t$,
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(l.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(cl.phone, q.v_dig))$t$
  ],
  array[1, 1, 1, 1, 1, 1]
);

notify pgrst, 'reload schema';
