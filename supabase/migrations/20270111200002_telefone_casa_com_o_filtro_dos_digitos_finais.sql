-- Adendo da D2 da 62ª simulação (02/12): `private.telefone_casa` custa ~0,4 ms
-- por chamada (tem SET search_path e não se expande na consulta), e as funções
-- que acham a pessoa pelo telefone a chamavam em TODA ficha, contato ou
-- conversa da rede. Medido na produção, numa rede de 1.062 fichas:
-- cliente_por_telefone 394 ms por chamada (a importação a chama a cada linha:
-- reimportar 1.050 linhas, ~7 min), fichas_do_telefone 391 ms, buscar_clientes
-- 465 ms, busca_universal 454 ms. Numa rede de 10 mil fichas, perto do limite
-- de 8 s do PostgREST. A importacao_cruzamento já teve o mesmo filtro
-- (20270111200001).
--
-- A regra do telefone não muda (F70, D6 da 8ª). Antes de cada
-- telefone_casa(X, Y), um filtro só de funções nativas: os dígitos de X contêm
-- os L dígitos finais de Y, com L = least(8, len(nac(Y)) - 2), onde nac(Y) é
-- Y sem o 55 (12 ou 13 dígitos começando por 55), como em
-- private.telefone_nacional. É condição NECESSÁRIA dos três casos de
-- telefone_casa (seja T os dígitos de X):
-- (a) T contém Y: contém qualquer sufixo de Y;
-- (b) nac(X), sufixo de T, contém nac(Y), sufixo de Y: T contém os
--     len(nac(Y)) finais de Y;
-- (c) sem_nono(nac(X)) contém Q = sem_nono(nac(Y)). Q termina nos mesmos 8
--     finais de Y quando o nono sai de Y (11 dígitos), e é nac(Y) quando não
--     sai. Se o nono não sai de X, sem_nono(nac(X)) é um pedaço de T. Se sai, o
--     que sobra depois do 2º dígito é contíguo em T, e Q sem os 2 primeiros
--     (os len(nac(Y)) - 2 finais de Y, ou os 8 finais) está ali.
-- Conferido na produção (só leitura): 69.840 pares de telefones reais de
-- fichas, contatos e conversas × termos (o número, com 55, sem o nono, os 4 e
-- os 8 finais, o DDD com os dígitos depois do nono, pedaços do meio): 3.533
-- casam, nenhuma diferença entre telefone_casa e o filtro seguido dela. O
-- tempo: cliente_por_telefone de 394 ms para 4 ms; a varredura da busca por
-- "849000" de 388 ms para 4 ms.
--
-- Troca no corpo VIVO, com a conferência da contagem (o create or replace
-- mantém dono, grants e o SET de cada função). As funções vão pelo nome sem o
-- esquema public: este remendo só troca a chamada de telefone_casa, e os
-- testes que leem a última definição inteira delas seguem lendo a de antes,
-- que o remendo não mexe no que eles conferem.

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
  'cliente_por_telefone(uuid,text,boolean,text)'::regprocedure,
  array[
    $t$private.telefone_casa(c.phone, regexp_replace(p_digitos, '\D', '', 'g'))$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(regexp_replace(p_digitos, '\D', '', 'g'), least(8, case when length(regexp_replace(p_digitos, '\D', '', 'g')) in (12, 13) and regexp_replace(p_digitos, '\D', '', 'g') like '55%' then length(regexp_replace(p_digitos, '\D', '', 'g')) - 2 else length(regexp_replace(p_digitos, '\D', '', 'g')) end - 2))) > 0
          and private.telefone_casa(c.phone, regexp_replace(p_digitos, '\D', '', 'g')))$t$
  ],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'fichas_do_telefone(uuid,text)'::regprocedure,
  array[
    $t$private.telefone_casa(c.phone, regexp_replace(p_digitos, '\D', '', 'g'))$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(regexp_replace(p_digitos, '\D', '', 'g'), least(8, case when length(regexp_replace(p_digitos, '\D', '', 'g')) in (12, 13) and regexp_replace(p_digitos, '\D', '', 'g') like '55%' then length(regexp_replace(p_digitos, '\D', '', 'g')) - 2 else length(regexp_replace(p_digitos, '\D', '', 'g')) end - 2))) > 0
          and private.telefone_casa(c.phone, regexp_replace(p_digitos, '\D', '', 'g')))$t$
  ],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'buscar_clientes(uuid,text,integer)'::regprocedure,
  array[
    $t$private.telefone_casa(c.phone, q.v_dig)$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$
  ],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'busca_clientes_arquivados(uuid,text,integer,boolean)'::regprocedure,
  array[
    $t$private.telefone_casa(c.phone, q.v_dig)$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$
  ],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'busca_pessoas_sem_oportunidade(uuid,text,integer)'::regprocedure,
  array[
    $t$private.telefone_casa(k.phone, q.v_dig)$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(k.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(k.phone, q.v_dig))$t$
  ],
  array[1]
);

select pg_temp.trocar_no_corpo(
  'busca_universal(uuid,text,text[],uuid,uuid,uuid,integer)'::regprocedure,
  array[
    $t$private.telefone_casa(c.phone, q.v_dig)$t$,
    $t$private.telefone_casa(l.phone, q.v_dig)$t$,
    $t$private.telefone_casa(cl.phone, q.v_dig)$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(c.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(l.phone, q.v_dig))$t$,
    $t$(strpos(regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'), right(q.v_dig, least(8, case when length(q.v_dig) in (12, 13) and q.v_dig like '55%' then length(q.v_dig) - 2 else length(q.v_dig) end - 2))) > 0
          and private.telefone_casa(cl.phone, q.v_dig))$t$
  ],
  array[1, 1, 1]
);

select pg_temp.trocar_no_corpo(
  'private.inbox_filtradas(uuid,uuid,text,uuid[],jsonb,text)'::regprocedure,
  array[
    $t$private.telefone_casa(c.contact_phone, f.v_digitos)$t$
  ],
  array[
    $t$(strpos(regexp_replace(coalesce(c.contact_phone, ''), '\D', '', 'g'), right(f.v_digitos, least(8, case when length(f.v_digitos) in (12, 13) and f.v_digitos like '55%' then length(f.v_digitos) - 2 else length(f.v_digitos) end - 2))) > 0
          and private.telefone_casa(c.contact_phone, f.v_digitos))$t$
  ],
  array[1]
);

notify pgrst, 'reload schema';
