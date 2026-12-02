-- D2 da 62ª simulação (02/12): a prévia de uma planilha já importada dizia
-- "ficha nova" nas linhas que já existiam. O cruzamento da prévia
-- (`importacao_cruzamento`) levava ~5 s para 12 linhas numa rede de 1.062
-- fichas (medido na produção, EXPLAIN ANALYZE): para CADA linha, ele chamava
-- `private.telefone_casa` em CADA ficha sem CPF da rede, e cada chamada custa
-- ~0,4 ms (a função tem SET search_path e não se expande na consulta). Com a
-- planilha um pouco maior, o limite de 8 s do PostgREST derrubava o pedido.
--
-- A regra do telefone não muda (F70: `telefone_casa` com o número inteiro).
-- Muda o caminho até ela:
-- 1) as fichas sem CPF da rede se leem UMA vez, com os dígitos do telefone
--    (`sem_cpf`, materializada);
-- 2) `telefone_casa` só roda nas fichas cujos dígitos contêm os 8 finais da
--    linha. É condição NECESSÁRIA dos três casos de `telefone_casa` com a
--    linha de 10 dígitos ou mais: (a) o número contém os dígitos da linha;
--    (b) o nacional da ficha (sufixo dos dígitos) contém o nacional da linha,
--    que termina nos mesmos 8; (c) sem o nono dígito dos dois: o "sem nono" só
--    tira o 3º de 11 dígitos, e os 8 finais seguem juntos nos dois lados.
-- Medido na produção: 12 linhas × 1.052 fichas de 5.026 ms para ~40 ms; 1.000
-- linhas, ~0,75 s.
--
-- Troca no corpo VIVO, com a conferência da contagem (o create or replace
-- mantém dono e grants: service_role só).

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
  'public.importacao_cruzamento(uuid,text,jsonb)'::regprocedure,
  array[
    $t$as x(numero integer, cpf text, fone text, fones text[], email text, nome text)
  )$t$,
    $t$      (select c.id, c.name, 'telefone', 2
       from clients c
       where p_destino = 'clientes' and l.fone is not null and length(regexp_replace(l.fone, '\D', '', 'g')) >= 10
         and c.tenant_id = p_tenant and c.document is null
         and private.telefone_casa(c.phone, regexp_replace(l.fone, '\D', '', 'g'))
       order by coalesce(l.nome_da_linha is not null
                and btrim(regexp_replace(private.sem_acento(c.name), '\s+', ' ', 'g'))
                  = btrim(regexp_replace(private.sem_acento(l.nome_da_linha), '\s+', ' ', 'g')), false) desc, c.created_at
       limit 1)$t$
  ],
  array[
    $t$as x(numero integer, cpf text, fone text, fones text[], email text, nome text)
  ),
  sem_cpf as materialized (
    select c.id, c.name, c.phone, c.created_at, regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') as digitos
    from clients c
    where p_destino = 'clientes' and c.tenant_id = p_tenant and c.document is null
  )$t$,
    $t$      (select c.id, c.name, 'telefone', 2
       from sem_cpf c
       where l.fone is not null and length(regexp_replace(l.fone, '\D', '', 'g')) >= 10
         and strpos(c.digitos, right(regexp_replace(l.fone, '\D', '', 'g'), 8)) > 0
         and private.telefone_casa(c.phone, regexp_replace(l.fone, '\D', '', 'g'))
       order by coalesce(l.nome_da_linha is not null
                and btrim(regexp_replace(private.sem_acento(c.name), '\s+', ' ', 'g'))
                  = btrim(regexp_replace(private.sem_acento(l.nome_da_linha), '\s+', ' ', 'g')), false) desc, c.created_at
       limit 1)$t$
  ],
  array[1, 1]
);

notify pgrst, 'reload schema';
