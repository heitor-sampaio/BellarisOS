-- O envio da campanha renova a reserva do número e grava a hora do próximo a cada
-- mensagem, e a consulta do limite da Meta também se grava nele: eram umas três
-- linhas de Auditoria por cliente. AD-04: "O que só registra andamento (filas,
-- sinais, cache, logs) não entra". O mesmo caminho da importação (20270109400001):
-- troca de trecho no corpo VIVO de private.auditar(), com a conferência da contagem.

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

do $do$
begin
  -- Aplicada duas vezes, não troca de novo.
  if exists (select 1 from pg_proc p where p.oid = 'private.auditar()'::regprocedure and position('v_andamento_do_envio' in p.prosrc) = 0) then
    perform pg_temp.trocar_no_corpo(
      'private.auditar()'::regprocedure,
      array[$t$  v_andamento_da_importacao constant text[]$t$, $t$and not (v_tab = 'importacoes' and k = any(v_andamento_da_importacao))$t$],
      array[
        $t$  v_andamento_do_envio constant text[] := array['campanha_dono', 'campanha_dono_ate', 'campanha_proximo_em', 'meta_limite', 'meta_limite_em'];
  v_andamento_da_importacao constant text[]$t$,
        $t$and not (v_tab = 'importacoes' and k = any(v_andamento_da_importacao))
                          and not (v_tab = 'whatsapp_numbers' and k = any(v_andamento_do_envio))$t$
      ],
      array[1, 1]
    );
  end if;
end $do$;

alter function private.auditar() set plan_cache_mode = force_generic_plan;

notify pgrst, 'reload schema';
