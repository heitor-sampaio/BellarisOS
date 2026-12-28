-- A fila dos webhooks do sistema escolhe as linhas UMA vez por chamada (28/12).
--
-- A escolha (`limit` + `for update skip locked`) morava num `in (select ...)` do
-- próprio update. Com a tabela pequena, o Postgres a põe dentro de um laço e a
-- refaz a cada linha da fila, e cada volta trava linhas novas. Dois efeitos:
--   * a chamada levava mais linhas que o limite;
--   * travava linha que não entregava, e a chamada ao mesmo tempo a pulava: ela
--     ficava para a passagem seguinte.
-- No `with ... as materialized` a escolha roda uma vez só, com qualquer plano.
create or replace function public.webhooks_reivindicar(p_limite int default 20, p_http_local boolean default false)
returns table (id uuid, url text, carga jsonb, tentativas int, enviando_em timestamptz)
language sql
volatile
security definer
set search_path = ''
as $$
  with alvo as materialized (
    select x.id
      from public.platform_webhook_envios x
      join public.platform_webhooks wx on wx.id = x.webhook_id and wx.ativo
     where x.situacao = 'pendente'
       and (p_http_local or wx.url like 'https://%')
       and x.proxima_em <= now()
       and (x.enviando_em is null or x.enviando_em < now() - interval '5 minutes')
     order by x.proxima_em
     limit p_limite
       for update of x skip locked
  )
  update public.platform_webhook_envios e
     set enviando_em = now()
    from alvo, public.platform_webhooks w
   where e.id = alvo.id
     and w.id = e.webhook_id
  returning e.id, w.url, e.carga, e.tentativas, e.enviando_em
$$;

revoke execute on function public.webhooks_reivindicar(int, boolean) from public, anon, authenticated;
grant execute on function public.webhooks_reivindicar(int, boolean) to service_role;

notify pgrst, 'reload schema';
