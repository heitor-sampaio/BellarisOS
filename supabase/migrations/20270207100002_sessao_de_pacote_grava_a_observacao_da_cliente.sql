-- AG-47 (o Heitor, 17/12, fora da lista: "Corrigir"): o agendar do app ganha
-- o campo de observação da cliente, gravado em `appointments.client_notes` (a
-- "Solicitação da cliente" que a equipe lê na tela do atendimento). O núcleo do
-- agendamento (`createAppointmentCore`) põe a coluna na linha; a sessão de
-- PACOTE grava por esta função (DE-14, `20261216300001`), que listava as
-- colunas e deixava a observação de fora. Só o corpo muda, pelo corpo vivo
-- (`pg_temp.trocar_no_corpo`).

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
  'public.agendamento_criar_na_sessao_de_pacote(jsonb, uuid)'::regprocedure,
  array[
    $d$    duration_min, price, notes, status, source, created_by_id, sem_preferencia)$d$,
    $d$    r.duration_min, r.price, r.notes, coalesce(r.status, 'SCHEDULED'), coalesce(r.source, 'INTERNAL'),$d$
  ],
  array[
    $p$    duration_min, price, notes, client_notes, status, source, created_by_id, sem_preferencia)$p$,
    $p$    r.duration_min, r.price, r.notes, r.client_notes, coalesce(r.status, 'SCHEDULED'), coalesce(r.source, 'INTERNAL'),$p$
  ],
  array[1, 1]
);

notify pgrst, 'reload schema';
