-- D4 da 60ª simulação (2026-12-02), a Auditoria (plataforma:AD-04; decisão do
-- Claude, 02/12): a importação grava o placar a cada pedaço de linhas (o `sinal`
-- de lib/importacao/processar.ts: processadas, novas, completadas, os erros…), e
-- cada um virava "Editou a importação contatos.csv (andamento)". AD-04: "O que só
-- registra andamento (filas, sinais, cache, logs) não entra". As colunas do placar
-- da importação entram na lista que o gatilho ignora, só para a tabela importacoes
-- (como as de controle da 26ª, 20261130100007): a mudança só delas não gera linha,
-- e junto da situação (começou, concluiu, falhou) não aparece na frase. A linha já
-- gravada não se altera (AD-09): a tela a lê como "Importou mais linhas de X".
--
-- Troca de trecho no corpo VIVO de private.auditar(), com a conferência da
-- contagem (o padrão de 20261130100007); o SET plan_cache_mode do corpo vivo
-- segue, e o alter do fim o reafirma (tests/auditoria-plano-generico.test.ts).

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
    $t$v_ignorar     constant text[] := array['updated_at', 'atualizado_em', 'atualizada_em', 'updated_by',
                                           'last_app_login_at', 'portal_ultima_entrada_em', 'portal_ultima_unidade'];$t$,
    $t$k <> all(v_ignorar) order by k)$t$
  ],
  array[
    $t$v_ignorar     constant text[] := array['updated_at', 'atualizado_em', 'atualizada_em', 'updated_by',
                                           'last_app_login_at', 'portal_ultima_entrada_em', 'portal_ultima_unidade'];
  v_andamento_da_importacao constant text[] := array['processadas', 'novas', 'completadas', 'sem_mudanca', 'com_erro',
                                           'oportunidades', 'com_aviso', 'sem_mudanca_com_aviso', 'erros', 'avisos'];$t$,
    $t$k <> all(v_ignorar)
                          and not (v_tab = 'importacoes' and k = any(v_andamento_da_importacao)) order by k)$t$
  ],
  array[1, 1]
);

alter function private.auditar() set plan_cache_mode = force_generic_plan;

notify pgrst, 'reload schema';
