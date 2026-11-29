-- Os concluídos sem pagamento com o filtro de Tags (D3 da 45ª simulação).
--
-- A regra: indicadores:TF-05 (o filtro de Tags recorta os números da aba) e o
-- princípio 3 ("O que a tela mostra é o que vale na conta"). Relatórios →
-- Financeiro com a tag "Parceria academia" mostrava no "A receber em aberto"
-- a nota "Concluídos sem pagamento: R$ 160,00" — de uma cliente sem a tag. As
-- parcelas do card já seguiam a tag; a nota vinha de `atendimentos_a_receber`,
-- que não a recebia.
--
-- A régua é a dos Relatórios (TF-02, `public.metrics_cliente_tem_as_tags`):
-- entra o atendimento cuja cliente tem TODAS as tags marcadas. A conta é a
-- MESMA (`atendimentos_a_receber`, sem cópia do corpo): esta função só recorta
-- pela tag e refaz o total das linhas que ficam. Função nova ao lado (e não um
-- parâmetro a mais) para não trocar a assinatura de que outras migrations e
-- `metrics_financeiro_do_cliente` dependem. O app só a chama com tag marcada.

create or replace function public.atendimentos_a_receber_com_as_tags(
  p_tenant uuid, p_unidade uuid, p_profissional uuid, p_tags text[]
)
returns table(appointment_id uuid, branch_id uuid, branch_slug text, client_id uuid, client_name text,
              procedure_id uuid, procedure_name text, professional_name text, price numeric,
              scheduled_at timestamp with time zone, completed_at timestamp with time zone,
              total_n bigint, total_valor numeric)
language sql
stable
set search_path = ''
as $$
  select r.appointment_id, r.branch_id, r.branch_slug, r.client_id, r.client_name,
         r.procedure_id, r.procedure_name, r.professional_name, r.price,
         r.scheduled_at, r.completed_at,
         count(*) over (), round(sum(r.price) over (), 2)
    from public.atendimentos_a_receber(p_tenant, p_unidade, null, null, p_profissional) r
   where public.metrics_cliente_tem_as_tags(r.client_id, p_tags)
   order by r.completed_at, r.appointment_id
$$;

revoke execute on function public.atendimentos_a_receber_com_as_tags(uuid, uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.atendimentos_a_receber_com_as_tags(uuid, uuid, uuid, text[]) to service_role;

notify pgrst, 'reload schema';
