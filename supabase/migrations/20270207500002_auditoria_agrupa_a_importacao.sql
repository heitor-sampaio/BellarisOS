-- As fichas criadas por uma importação aparecem agrupadas na Auditoria (o
-- Heitor, 17/12, fora da lista: "Corrigir"; Conferência 2, CR5). Cada ficha da
-- importação é gravada sozinha (`processarImportacao`), e a Auditoria se enchia
-- de "Criou a ficha de …", uma linha por cliente.
--
-- A escrita da importação leva o cabeçalho `x-bellaris-via: importacao:<id>`
-- (`comViaDaImportacao`, packages/nucleo/src/lib/supabase/via-da-escrita.ts),
-- e o gatilho o grava na coluna `via`, como o do Copilot: só com a chave de
-- serviço e só numa gravação de membro. Cada registro continua uma linha; a
-- tela junta as da mesma importação. O "(pelo Copilot)" no nome passa a valer
-- só para a via do Copilot.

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
  'private.auditar()'::regprocedure,
  array[
    $t$v_via := case when btrim(coalesce(v_cab ->> 'x-bellaris-via', '')) = 'copilot' then 'copilot' end;$t$,
    $t$|| case when v_via is not null then ' (pelo Copilot)' else '' end$t$
  ],
  array[
    $t$v_via := case
        when btrim(coalesce(v_cab ->> 'x-bellaris-via', '')) = 'copilot' then 'copilot'
        when btrim(coalesce(v_cab ->> 'x-bellaris-via', '')) ~ '^importacao:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then btrim(v_cab ->> 'x-bellaris-via')
      end;$t$,
    $t$|| case when v_via = 'copilot' then ' (pelo Copilot)' else '' end$t$
  ],
  array[1, 1]
);

alter table public.auditoria drop constraint auditoria_via_conhecida;
alter table public.auditoria add constraint auditoria_via_conhecida check (
  via is null or via = 'copilot'
  or via ~ '^importacao:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);

notify pgrst, 'reload schema';
