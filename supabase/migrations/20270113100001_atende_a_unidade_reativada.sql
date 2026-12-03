-- D1 da 64ª simulação (2026-12-02) e A3/A4 da revisão dela: o "Atende" na
-- unidade nova e na reativada.
--
-- Reativar Colinas pôs Colinas no "Atende" da Dra. Telma, que tem "A rede
-- inteira" e escolheu à mão Paraíso e Guaraí. O gatilho
-- `atende_na_unidade_nova` lia "atende em todas" pelas unidades ATIVAS na
-- hora: com Colinas desativada, a lista escolhida cobria todas as ativas. O
-- mesmo engano punha a unidade NOVA (Palmas) no "Atende" dela, e quem marcou a
-- caixa com Colinas desativada não ganhava Colinas ao reativar.
--
-- As regras: a caixa "Atende clientes" vale em todas as unidades DELA, e as
-- de quem tem "A rede inteira" incluem as que vierem (Q10 e AG-62, o Heitor,
-- 2026-11-14, "Concord."); quem escolheu à mão fica como escolheu (AG-62). Os
-- dados não separavam "atende em todas as unidades dela" de "escolheu à mão
-- uma lista que por acaso é igual às ativas". Decisão do Claude, 02/12 (64ª):
-- a intenção fica gravada em `users.atende_em_todas`, que a Equipe grava (a
-- caixa e o "Atender em todas as unidades dela" ligam; o "Escolher em quais
-- unidades atende" e a caixa desmarcada desligam).
--
-- O gatilho de `branches`, no INSERT e na reativação (is_active de falso para
-- verdadeiro), põe a unidade no "Atende" de quem está em `atende_em_todas` e:
--   - tem "A rede inteira" (`branch_id` nulo): a nova e a reativada;
--   - tem unidades: só se a unidade é uma das dela (na nova, nunca é).
-- Quem escolheu à mão não ganha nada; a marca que já tinha na desativada
-- continua lá (desativar não mexe no `atende_em`).

alter table public.users add column if not exists atende_em_todas boolean not null default false;

comment on column public.users.atende_em_todas is
  'O "Atende clientes" em todas as unidades dela (a caixa), e não a lista escolhida à mão: a unidade nova (quem tem "A rede inteira") e a reativada (uma das dela) entram no atende_em. Decisão do Claude, 02/12 (64ª).';

-- O backfill. APROXIMAÇÃO: até aqui a intenção não estava gravada, e a leitura
-- possível é a do gatilho antigo — atende em todas as unidades ATIVAS que
-- alcança (a rede inteira: as da rede; senão, as dela). Quem escolheu à mão
-- uma lista igual às ativas entra como "todas"; quem marcou a caixa e tem uma
-- unidade dela desativada fora da lista entra como "escolheu à mão". A Equipe
-- corrige pessoa a pessoa. Sem linha na Auditoria nem sinal da equipe: ninguém
-- mexeu, é a coluna nova ganhando o valor de partida.
alter table public.users disable trigger auditoria_upd;
alter table public.users disable trigger trg_sinal_users_equipe;

update public.users u
   set atende_em_todas = true
 where cardinality(u.atende_em) > 0
   and exists (
     select 1 from public.branches b
      where b.tenant_id = u.tenant_id and b.is_active
        and (u.branch_id is null or b.id = u.branch_id or b.id = any(coalesce(u.outras_unidades, '{}'))))
   and not exists (
     select 1 from public.branches b
      where b.tenant_id = u.tenant_id and b.is_active
        and (u.branch_id is null or b.id = u.branch_id or b.id = any(coalesce(u.outras_unidades, '{}')))
        and not (b.id = any(u.atende_em)));

alter table public.users enable trigger auditoria_upd;
alter table public.users enable trigger trg_sinal_users_equipe;

-- O gatilho de `branches`: lê a intenção, nunca as unidades ativas.
create or replace function private.atende_na_unidade_nova()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not new.is_active then return new; end if;
  if tg_op = 'UPDATE' and old.is_active then return new; end if;

  -- A marca diz ao `atende_em_sincronizar` que a gravação é deste gatilho: com
  -- várias unidades na mesma instrução, a primeira linha regrava o membro com
  -- a segunda já ativa e ainda fora da lista, e o modo não pode cair por isso.
  perform set_config('bellaris.atende_pela_unidade', '1', true);
  update public.users u
     set atende_em = u.atende_em || new.id
   where u.tenant_id = new.tenant_id
     and u.atende_em_todas
     and not (new.id = any(u.atende_em))
     and (u.branch_id is null or u.branch_id = new.id or new.id = any(coalesce(u.outras_unidades, '{}')));
  perform set_config('bellaris.atende_pela_unidade', '', true);
  return new;
end
$function$;

revoke execute on function private.atende_na_unidade_nova() from public, anon, authenticated;

drop trigger if exists trg_atende_na_unidade_nova on public.branches;
create trigger trg_atende_na_unidade_nova
  after insert or update of is_active on public.branches
  for each row execute function private.atende_na_unidade_nova();

-- O `atende_em_sincronizar` dos membros (troca de trecho no corpo VIVO, com a
-- conferência da contagem): o "Atende" ligado sem lista (o caminho de antes,
-- só `provides_services`) é "todas as unidades dela", e a lista vazia desliga
-- a intenção (quem não atende não está em "todas"). A lista sem uma unidade
-- ATIVA dela também desliga, menos na gravação do gatilho de `branches` (que só
-- acrescenta; com várias unidades na mesma instrução, a segunda já está ativa
-- quando a primeira regrava o membro). Decisão do Claude, 02/12 (64ª): a marca
-- de transação `bellaris.atende_pela_unidade`, e não um gatilho por instrução,
-- porque o PostgreSQL não aceita tabelas de transição com lista de colunas
-- (`update of is_active`) nem com dois eventos no mesmo gatilho.
-- A lista gravada FORA da Equipe (sem o cabeçalho `x-bellaris-atende-escolhido`
-- e sem mexer no modo: o banco, a mudança de unidade da equipe) que cobre as
-- unidades ativas dela fica em "todas", a mesma leitura do backfill. A Equipe
-- manda o modo, e ele vale.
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
  'private.atende_em_sincronizar()'::regprocedure,
  array[
    $t$    elsif new.provides_services then
$t$,
    $t$      elsif cardinality(new.atende_em) = 0 then
$t$,
    $t$  new.atende_em := coalesce((select array_agg(distinct x order by x) from unnest(new.atende_em) x), '{}');
$t$
  ],
  array[
    $t$    elsif new.provides_services then
      new.atende_em_todas := true;
$t$,
    $t$      elsif cardinality(new.atende_em) = 0 then
        new.atende_em_todas := true;
$t$,
    $t$  new.atende_em := coalesce((select array_agg(distinct x order by x) from unnest(new.atende_em) x), '{}');
  -- O modo "atende em todas as unidades dela" (users.atende_em_todas; 64ª).
  if cardinality(new.atende_em) = 0 then
    new.atende_em_todas := false;
  elsif coalesce(current_setting('bellaris.atende_pela_unidade', true), '') = '1' then
    null;
  elsif exists (
       select 1 from branches b
        where b.tenant_id = new.tenant_id and b.is_active
          and (new.branch_id is null or b.id = new.branch_id or b.id = any(coalesce(new.outras_unidades, '{}')))
          and not (b.id = any(new.atende_em))) then
    new.atende_em_todas := false;
  elsif tg_op = 'UPDATE' and new.atende_em is distinct from old.atende_em
        and new.atende_em_todas is not distinct from old.atende_em_todas
        and coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-bellaris-atende-escolhido', '') <> '1' then
    new.atende_em_todas := true;
  end if;
$t$
  ],
  array[1, 1, 1]
);

notify pgrst, 'reload schema';
