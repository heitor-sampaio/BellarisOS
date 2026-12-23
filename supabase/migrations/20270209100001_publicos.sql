-- Os públicos das campanhas (o Heitor, 18/12; desenho em
-- docs/superpowers/specs/2026-12-18-publicos-das-campanhas-design.md).
--
-- "não criamos nada engessado, damos os meios para eles construam suas proprias
-- logicas e filtros": o que dá para comparar mora num CATÁLOGO (o campo, o tipo
-- e a expressão SQL fixa dele), e o público é uma regra gravada que o banco
-- confere contra o catálogo e traduz em consulta. Campo novo = uma linha aqui.
--
-- Nada do que a pessoa escolhe entra no SQL sem ser uma chave do catálogo ou
-- passar por format('%L').

-- ─── 1. O público ────────────────────────────────────────────────────────────
create table if not exists public.publicos (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  nome          text not null check (length(btrim(nome)) between 2 and 60),
  juncao        text not null default 'e' check (juncao in ('e', 'ou')),
  regras        jsonb not null default '[]'::jsonb check (jsonb_typeof(regras) = 'array'),
  arquivado_em  timestamptz,
  criado_por    uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists publicos_nome_por_rede on public.publicos (tenant_id, lower(btrim(nome)));
create index if not exists publicos_criado_por_idx on public.publicos (criado_por);

comment on table public.publicos is
  'Os públicos das campanhas: nome, junção (e/ou) e regras. Só o servidor lê e grava; quem entra é calculado por publico_clientes a cada prévia e a cada envio.';

-- RLS ligada e ZERO políticas (só o servidor), mais as restritivas do suporte (20261008000010).
alter table public.publicos enable row level security;
revoke all on table public.publicos from anon, authenticated;
drop policy if exists suporte_sem_escrita_ins on public.publicos;
drop policy if exists suporte_sem_escrita_upd on public.publicos;
drop policy if exists suporte_sem_escrita_del on public.publicos;
create policy suporte_sem_escrita_ins on public.publicos as restrictive for insert
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_upd on public.publicos as restrictive for update
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_del on public.publicos as restrictive for delete
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);

drop trigger if exists trg_publicos_updated_at on public.publicos;
create trigger trg_publicos_updated_at before update on public.publicos
  for each row execute function public.set_updated_at();

drop trigger if exists auditoria_ins on public.publicos;
drop trigger if exists auditoria_upd on public.publicos;
drop trigger if exists auditoria_del on public.publicos;
create trigger auditoria_ins after insert on public.publicos referencing new table as novas
  for each statement execute function private.auditar('normal', 'nome', 'arquivado_em', '', '');
create trigger auditoria_upd after update on public.publicos referencing old table as velhas new table as novas
  for each statement execute function private.auditar('normal', 'nome', 'arquivado_em', '', '');
create trigger auditoria_del after delete on public.publicos referencing old table as velhas
  for each statement execute function private.auditar('normal', 'nome', 'arquivado_em', '', '');

-- O sinal é o das campanhas: a tela das campanhas mostra o público, e a dos públicos, as campanhas.
drop trigger if exists trg_sinal_publicos_campanhas on public.publicos;
create constraint trigger trg_sinal_publicos_campanhas after insert or delete or update on public.publicos
  deferrable initially deferred for each row execute function private.marcar_sinal('campanhas');

-- ─── 2. O catálogo ───────────────────────────────────────────────────────────
-- Nas expressões: `c` é a cliente, `r` é o registro, e {tenant}, {fuso} e {hoje}
-- (o dia do disparo no relógio da rede) o motor troca pelo literal. A de data
-- devolve `date`; a de escolha, text (ou text[], com `multipla`).
create table if not exists private.publico_registros (
  chave    text primary key,
  rotulo   text not null,
  plural   text not null,
  genero   text not null check (genero in ('m', 'f')),
  origem   text not null,   -- o "from … where" preso à cliente
  ordem    int  not null
);
create table if not exists private.publico_campos (
  chave      text primary key,
  registro   text references private.publico_registros(chave),
  assunto    text not null,
  rotulo     text not null,
  tipo       text not null check (tipo in ('texto', 'numero', 'dinheiro', 'data', 'sim_nao', 'escolha', 'lista')),
  expressao  text not null,
  multipla   boolean not null default false,
  apoio      text,          -- o join que a expressão pede (somas da rede inteira, uma vez só)
  fonte      text,
  ordem      int not null,
  check ((tipo in ('escolha', 'lista')) = (fonte is not null))
);
create table if not exists private.publico_operadores (
  tipo      text not null,
  operador  text not null,
  rotulo    text not null,
  valor     text not null check (valor in ('nenhum', 'numero', 'texto', 'lista', 'faixa', 'faixa_de_datas', 'dia_mes', 'mes', 'dia', 'dias', 'meses', 'data')),
  ordem     int  not null,
  primary key (tipo, operador)
);
create table if not exists private.publico_opcoes (
  fonte   text not null,
  valor   text not null,
  rotulo  text not null,
  ordem   int  not null,
  primary key (fonte, valor)
);
revoke all on private.publico_registros, private.publico_campos, private.publico_operadores, private.publico_opcoes from public, anon, authenticated;

insert into private.publico_registros (chave, rotulo, plural, genero, origem, ordem) values
  ('atendimento',   'atendimento',      'atendimentos',      'm', 'public.appointments r where r.client_id = c.id', 1),
  ('pacote',        'pacote',           'pacotes',           'm', 'public.client_packages r where r.client_id = c.id', 2),
  ('pre_pago',      'pré-pago',         'pré-pagos',         'm', 'public.procedure_sales r where r.client_id = c.id', 3),
  ('plano',         'plano de tratamento', 'planos de tratamento', 'm', 'public.treatment_plans r where r.client_id = c.id', 4),
  -- A venda estornada inteira não é uma compra.
  ('venda_produto', 'venda de produto', 'vendas de produto', 'f', 'public.product_sales r where r.client_id = c.id and r.estornada_em is null', 5)
on conflict (chave) do update set rotulo = excluded.rotulo, plural = excluded.plural, genero = excluded.genero, origem = excluded.origem, ordem = excluded.ordem;

insert into private.publico_campos (chave, registro, assunto, rotulo, tipo, expressao, multipla, apoio, fonte, ordem) values
  ('cliente.id',            null, 'Cliente', 'Cliente',              'escolha', $$c.id::text$$, false, null, 'clientes', 10),
  ('cliente.nome',          null, 'Cliente', 'Nome',                 'texto',   $$c.name$$, false, null, null, 11),
  ('cliente.sexo',          null, 'Cliente', 'Sexo',                 'escolha', $$nullif(c.gender, '')$$, false, null, 'sexos', 12),
  -- A data gravada é meia-noite UTC (indicadores.md): o dia é o da data, nunca a véspera.
  ('cliente.nascimento',    null, 'Cliente', 'Data de nascimento',   'data',    $$(c.birth_date at time zone 'UTC')::date$$, false, null, null, 13),
  ('cliente.idade',         null, 'Cliente', 'Idade',                'numero',  $$extract(year from age({hoje}::date::timestamp, c.birth_date at time zone 'UTC'))::numeric$$, false, null, null, 14),
  ('cliente.cidade',        null, 'Cliente', 'Cidade',               'texto',   $$c.city$$, false, null, null, 15),
  ('cliente.bairro',        null, 'Cliente', 'Bairro',               'texto',   $$c.neighborhood$$, false, null, null, 16),
  ('cliente.estado',        null, 'Cliente', 'Estado',               'texto',   $$c.state$$, false, null, null, 17),
  ('cliente.tags',          null, 'Cliente', 'Tags',                 'lista',   $$c.tags$$, true, null, 'tags', 18),
  ('cliente.desde',         null, 'Cliente', 'Cliente desde',        'data',    $$coalesce(c.cliente_desde, (c.created_at at time zone {fuso})::date)$$, false, null, null, 19),
  ('cliente.cadastrada_em', null, 'Cliente', 'Data do cadastro',     'data',    $$(c.created_at at time zone {fuso})::date$$, false, null, null, 20),
  ('cliente.indicada_por',  null, 'Cliente', 'Quem indicou',         'escolha', $$c.indicada_por::text$$, false, null, 'clientes', 21),
  ('cliente.tem_app',       null, 'Cliente', 'Tem acesso ao app',    'sim_nao', $$c.auth_id is not null$$, false, null, null, 22),
  ('cliente.ultimo_acesso_app', null, 'Cliente', 'Último acesso ao app', 'data', $$(greatest(c.last_app_login_at, c.portal_ultima_entrada_em) at time zone {fuso})::date$$, false, null, null, 23),
  ('cliente.tem_email',     null, 'Cliente', 'Tem e-mail',           'sim_nao', $$nullif(btrim(c.email), '') is not null$$, false, null, null, 24),
  ('cliente.tem_telefone',  null, 'Cliente', 'Tem telefone',         'sim_nao', $$nullif(btrim(c.phone), '') is not null$$, false, null, null, 25),

  -- "Última visita" nunca fica vazia (o Heitor, 18/12: "Como que alguem vai ser
  -- cliente sem ter ido a uma clinica?"): sem atendimento, a de antes do
  -- sistema; sem ela, o dia em que virou cliente.
  ('visitas.ultima',        null, 'Visitas', 'Última visita',        'data',
    $$coalesce(greatest((select max((a.scheduled_at at time zone {fuso})::date) from public.appointments a where a.client_id = c.id and a.status = 'COMPLETED'), c.ultima_visita_antes), c.cliente_desde, (c.created_at at time zone {fuso})::date)$$, false, null, null, 30),
  ('visitas.primeira',      null, 'Visitas', 'Primeira visita',      'data',
    $$coalesce(c.cliente_desde, least((select min((a.scheduled_at at time zone {fuso})::date) from public.appointments a where a.client_id = c.id and a.status = 'COMPLETED'), c.ultima_visita_antes), (c.created_at at time zone {fuso})::date)$$, false, null, null, 31),
  ('visitas.numero',        null, 'Visitas', 'Número de visitas',    'numero',
    $$(select count(*) from public.appointments a where a.client_id = c.id and a.status = 'COMPLETED')::numeric$$, false, null, null, 32),
  ('visitas.faltas',        null, 'Visitas', 'Número de faltas',     'numero',
    $$(select count(*) from public.appointments a where a.client_id = c.id and a.status = 'NO_SHOW')::numeric$$, false, null, null, 33),
  ('visitas.cancelamentos', null, 'Visitas', 'Número de cancelamentos', 'numero',
    $$(select count(*) from public.appointments a where a.client_id = c.id and a.status = 'CANCELLED')::numeric$$, false, null, null, 34),

  -- O "pago" da ficha (metrics_financeiro_do_cliente): a mesma receita paga, somada uma vez para a rede.
  ('dinheiro.total_pago',   null, 'Dinheiro', 'Total pago',          'dinheiro', $$coalesce(pagos.valor, 0)$$, false,
    $$left join (select t.client_id, round(sum(t.amount), 2) as valor from public.metrics_receitas_pagas({tenant}, null, '2000-01-01'::timestamptz, 'infinity'::timestamptz) t group by t.client_id) pagos on pagos.client_id = c.id$$, null, 40),
  ('dinheiro.saldo_credito', null, 'Dinheiro', 'Saldo de crédito interno', 'dinheiro',
    $$coalesce((select round(sum(k.amount), 2) from public.internal_credits k where k.client_id = c.id), 0)$$, false, null, null, 41),
  ('fidelidade.pontos',     null, 'Fidelidade', 'Pontos',            'numero', $$public.saldo_de_pontos(c.id)::numeric$$, false, null, null, 50),

  ('atendimento.procedimento', 'atendimento', 'Atendimento', 'Procedimento', 'escolha', $$r.procedure_id::text$$, false, null, 'procedimentos', 100),
  ('atendimento.categoria',    'atendimento', 'Atendimento', 'Categoria',    'escolha', $$(select p.category from public.procedures p where p.id = r.procedure_id)$$, false, null, 'categorias', 101),
  ('atendimento.situacao',     'atendimento', 'Atendimento', 'Situação',     'escolha', $$r.status::text$$, false, null, 'situacoes_atendimento', 102),
  ('atendimento.data',         'atendimento', 'Atendimento', 'Data',         'data',    $$(r.scheduled_at at time zone {fuso})::date$$, false, null, null, 103),
  ('atendimento.profissional', 'atendimento', 'Atendimento', 'Profissional', 'escolha', $$r.professional_id::text$$, false, null, 'profissionais', 104),
  ('atendimento.unidade',      'atendimento', 'Atendimento', 'Unidade',      'escolha', $$r.branch_id::text$$, false, null, 'unidades', 105),
  ('atendimento.valor',        'atendimento', 'Atendimento', 'Valor',        'dinheiro', $$r.price$$, false, null, null, 106),
  ('atendimento.nota',         'atendimento', 'Atendimento', 'Nota da avaliação', 'numero', $$r.client_rating::numeric$$, false, null, null, 107),

  ('pacote.pacote',            'pacote', 'Pacote', 'Pacote',             'escolha', $$r.package_id::text$$, false, null, 'pacotes', 110),
  ('pacote.situacao',          'pacote', 'Pacote', 'Situação',           'escolha',
    $$case when r.cancelado_em is not null then 'cancelado' when r.used_sessions >= r.total_sessions then 'esgotado' when (r.expires_at at time zone {fuso})::date < {hoje}::date then 'vencido' else 'ativo' end$$, false, null, 'situacoes_pacote', 111),
  ('pacote.comprado_em',       'pacote', 'Pacote', 'Data da compra',     'data',    $$(r.purchased_at at time zone {fuso})::date$$, false, null, null, 112),
  ('pacote.vence_em',          'pacote', 'Pacote', 'Vencimento',         'data',    $$(r.expires_at at time zone {fuso})::date$$, false, null, null, 113),
  ('pacote.sessoes_restantes', 'pacote', 'Pacote', 'Sessões restantes',  'numero',  $$(case when r.cancelado_em is not null then 0 else greatest(r.total_sessions - r.used_sessions, 0) end)::numeric$$, false, null, null, 114),

  ('pre_pago.procedimento',      'pre_pago', 'Pré-pago', 'Procedimento',      'escolha', $$r.procedure_id::text$$, false, null, 'procedimentos', 120),
  ('pre_pago.comprado_em',       'pre_pago', 'Pré-pago', 'Data da compra',    'data',    $$(r.sold_at at time zone {fuso})::date$$, false, null, null, 121),
  ('pre_pago.vence_em',          'pre_pago', 'Pré-pago', 'Vencimento',        'data',    $$(r.expires_at at time zone {fuso})::date$$, false, null, null, 122),
  ('pre_pago.sessoes_restantes', 'pre_pago', 'Pré-pago', 'Sessões restantes', 'numero',  $$(select count(*) from public.procedure_sale_units u where u.sale_id = r.id and u.status = 'DISPONIVEL')::numeric$$, false, null, null, 123),

  ('plano.situacao',  'plano', 'Plano de tratamento', 'Situação',          'escolha',  $$case when r.status = 'REJECTED' then 'CANCELLED' else r.status end$$, false, null, 'situacoes_plano', 130),
  ('plano.criado_em', 'plano', 'Plano de tratamento', 'Data da criação',   'data',     $$(r.created_at at time zone {fuso})::date$$, false, null, null, 131),
  ('plano.aceito_em', 'plano', 'Plano de tratamento', 'Data do aceite',    'data',     $$(r.aceito_em at time zone {fuso})::date$$, false, null, null, 132),
  ('plano.valor',     'plano', 'Plano de tratamento', 'Valor',             'dinheiro', $$(select coalesce(sum(sp.price), 0) from public.treatment_plan_sessions s join public.treatment_plan_session_procedures sp on sp.session_id = s.id where s.plan_id = r.id) - coalesce(r.desconto, 0)$$, false, null, null, 133),

  -- O item devolvido inteiro não conta; a venda sem itens é a de antes deles.
  ('venda_produto.produto', 'venda_produto', 'Venda de produto', 'Produto', 'escolha',
    $$coalesce((select array_agg(i.product_id::text) from public.product_sale_items i where i.sale_id = r.id and i.quantity > coalesce(i.devolvidas, 0)), case when r.product_id is not null and not exists (select 1 from public.product_sale_items i where i.sale_id = r.id) then array[r.product_id::text] end)$$, true, null, 'produtos', 140),
  ('venda_produto.data',    'venda_produto', 'Venda de produto', 'Data',    'data',     $$(r.sold_at at time zone {fuso})::date$$, false, null, null, 141),
  ('venda_produto.valor',   'venda_produto', 'Venda de produto', 'Valor',   'dinheiro', $$r.price - coalesce(r.valor_devolvido, 0)$$, false, null, null, 142)
on conflict (chave) do update set registro = excluded.registro, assunto = excluded.assunto, rotulo = excluded.rotulo, tipo = excluded.tipo,
  expressao = excluded.expressao, multipla = excluded.multipla, apoio = excluded.apoio, fonte = excluded.fonte, ordem = excluded.ordem;

insert into private.publico_operadores (tipo, operador, rotulo, valor, ordem) values
  ('texto', 'igual', 'é', 'texto', 1), ('texto', 'diferente', 'não é', 'texto', 2), ('texto', 'contem', 'contém', 'texto', 3),
  ('texto', 'comeca_com', 'começa com', 'texto', 4), ('texto', 'vazio', 'está vazio', 'nenhum', 5), ('texto', 'preenchido', 'está preenchido', 'nenhum', 6),
  ('numero', 'igual', 'é igual a', 'numero', 1), ('numero', 'diferente', 'é diferente de', 'numero', 2), ('numero', 'maior', 'é maior que', 'numero', 3),
  ('numero', 'menor', 'é menor que', 'numero', 4), ('numero', 'entre', 'está entre', 'faixa', 5), ('numero', 'vazio', 'está vazio', 'nenhum', 6),
  ('dinheiro', 'igual', 'é igual a', 'numero', 1), ('dinheiro', 'diferente', 'é diferente de', 'numero', 2), ('dinheiro', 'maior', 'é maior que', 'numero', 3),
  ('dinheiro', 'menor', 'é menor que', 'numero', 4), ('dinheiro', 'entre', 'está entre', 'faixa', 5), ('dinheiro', 'vazio', 'está vazio', 'nenhum', 6),
  ('sim_nao', 'sim', 'sim', 'nenhum', 1), ('sim_nao', 'nao', 'não', 'nenhum', 2),
  ('escolha', 'em', 'é', 'lista', 1), ('escolha', 'nao_em', 'não é', 'lista', 2),
  ('lista', 'tem_todas', 'tem todas', 'lista', 1), ('lista', 'tem_alguma', 'tem alguma', 'lista', 2), ('lista', 'nao_tem_nenhuma', 'não tem nenhuma', 'lista', 3),
  ('data', 'dia_mes_do_disparo', 'dia e mês iguais aos do disparo', 'nenhum', 1),
  ('data', 'mes_do_disparo', 'mês igual ao do disparo', 'nenhum', 2),
  ('data', 'dia_mes_daqui_n_dias', 'dia e mês daqui a', 'dias', 3),
  ('data', 'mes_daqui_n_meses', 'mês daqui a', 'meses', 4),
  ('data', 'dia_mes_igual', 'dia e mês iguais a', 'dia_mes', 5),
  ('data', 'mes_igual', 'mês igual a', 'mes', 6),
  ('data', 'dia_do_mes_igual', 'dia do mês igual a', 'dia', 7),
  ('data', 'ha_mais_de_n_dias', 'há mais de', 'dias', 8),
  ('data', 'ha_menos_de_n_dias', 'há menos de', 'dias', 9),
  ('data', 'daqui_n_dias', 'daqui a', 'dias', 10),
  ('data', 'antes_de', 'antes de', 'data', 11),
  ('data', 'depois_de', 'depois de', 'data', 12),
  ('data', 'entre', 'entre', 'faixa_de_datas', 13),
  ('data', 'vazio', 'está vazia', 'nenhum', 14),
  ('data', 'preenchido', 'está preenchida', 'nenhum', 15)
on conflict (tipo, operador) do update set rotulo = excluded.rotulo, valor = excluded.valor, ordem = excluded.ordem;

-- Os rótulos são os das telas (ROTULO_DO_STATUS, SITUACAO_DO_PLANO, a ficha).
insert into private.publico_opcoes (fonte, valor, rotulo, ordem) values
  ('sexos', 'F', 'Feminino', 1), ('sexos', 'M', 'Masculino', 2), ('sexos', 'O', 'Outro', 3), ('sexos', 'N', 'Prefiro não informar', 4),
  ('situacoes_atendimento', 'SCHEDULED', 'Agendado', 1), ('situacoes_atendimento', 'CONFIRMED', 'Confirmado', 2),
  ('situacoes_atendimento', 'ARRIVED', 'Check-in', 3), ('situacoes_atendimento', 'IN_PROGRESS', 'Em atendimento', 4),
  ('situacoes_atendimento', 'COMPLETED', 'Concluído', 5), ('situacoes_atendimento', 'CANCELLED', 'Cancelado', 6),
  ('situacoes_atendimento', 'NO_SHOW', 'Não compareceu', 7),
  ('situacoes_pacote', 'ativo', 'Ativo', 1), ('situacoes_pacote', 'vencido', 'Vencido', 2), ('situacoes_pacote', 'esgotado', 'Esgotado', 3), ('situacoes_pacote', 'cancelado', 'Cancelado', 4),
  ('situacoes_plano', 'DRAFT', 'Rascunho', 1), ('situacoes_plano', 'PROPOSED', 'Proposto', 2), ('situacoes_plano', 'ACCEPTED', 'Fechado', 3),
  ('situacoes_plano', 'COMPLETED', 'Concluído', 4), ('situacoes_plano', 'CANCELLED', 'Cancelado', 5)
on conflict (fonte, valor) do update set rotulo = excluded.rotulo, ordem = excluded.ordem;

-- O catálogo como a tela o lê (pelo servidor): sem a expressão SQL.
create or replace function public.publico_catalogo()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'campos', (select jsonb_agg(jsonb_build_object('chave', f.chave, 'registro', f.registro, 'assunto', f.assunto,
                                                   'rotulo', f.rotulo, 'tipo', f.tipo, 'fonte', f.fonte) order by f.ordem) from private.publico_campos f),
    'operadores', (select jsonb_agg(jsonb_build_object('tipo', o.tipo, 'operador', o.operador, 'rotulo', o.rotulo, 'valor', o.valor) order by o.tipo, o.ordem) from private.publico_operadores o),
    'registros', (select jsonb_agg(jsonb_build_object('chave', g.chave, 'rotulo', g.rotulo, 'plural', g.plural, 'genero', g.genero) order by g.ordem) from private.publico_registros g),
    'fontes_fixas', (select jsonb_object_agg(x.fonte, x.opcoes) from (
        select p.fonte, jsonb_agg(jsonb_build_object('valor', p.valor, 'rotulo', p.rotulo) order by p.ordem) as opcoes
          from private.publico_opcoes p group by p.fonte) x))
$$;
revoke execute on function public.publico_catalogo() from public, anon, authenticated;
grant execute on function public.publico_catalogo() to service_role;

-- ─── 3. A conferência ────────────────────────────────────────────────────────
-- Nulo = certo; senão a frase da recusa. É ela que a tela mostra e que
-- publico_clientes lança: regra que o catálogo não conhece não vira consulta.
create or replace function private.publico_erro_da_condicao(p_cond jsonb, p_registro text, p_onde text)
returns text language plpgsql stable set search_path = ''
as $$
declare
  v_campo private.publico_campos%rowtype;
  v_op    private.publico_operadores%rowtype;
  v       jsonb;
  v_dia   date;
  v_ate   date;
begin
  if p_cond is null or jsonb_typeof(p_cond) <> 'object' then
    return p_onde || ' não é uma regra.';
  end if;
  select * into v_campo from private.publico_campos f
   where f.chave = p_cond ->> 'campo' and f.registro is not distinct from p_registro;
  if not found then return p_onde || ' usa um campo que não existe.'; end if;
  select * into v_op from private.publico_operadores o
   where o.tipo = v_campo.tipo and o.operador = p_cond ->> 'operador';
  if not found then return format('%s: escolha a comparação de "%s".', p_onde, v_campo.rotulo); end if;

  v := coalesce(p_cond -> 'valor', 'null'::jsonb);
  if v_op.valor = 'nenhum' then
    return null;
  elsif v_op.valor = 'texto' then
    if jsonb_typeof(v) <> 'string' or btrim(v #>> '{}') = '' then
      return format('%s: "%s" pede um texto.', p_onde, v_op.rotulo);
    end if;
  elsif v_op.valor = 'numero' then
    if jsonb_typeof(v) <> 'number' then return format('%s: "%s" pede um número.', p_onde, v_op.rotulo); end if;
  elsif v_op.valor in ('dias', 'meses') then
    -- O teto (100 anos) é o que a conta de datas aguenta com folga.
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)
       or (v #>> '{}')::numeric < 0 or (v #>> '{}')::numeric > (case v_op.valor when 'dias' then 36500 else 1200 end) then
      return format('%s: "%s" pede um número de %s.', p_onde, v_op.rotulo, v_op.valor);
    end if;
  elsif v_op.valor in ('mes', 'dia') then
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)
       or (v #>> '{}')::numeric < 1 or (v #>> '{}')::numeric > (case v_op.valor when 'mes' then 12 else 31 end) then
      return format('%s: "%s" pede um %s.', p_onde, v_op.rotulo, case v_op.valor when 'mes' then 'mês' else 'dia de 1 a 31' end);
    end if;
  elsif v_op.valor = 'lista' then
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) = 0
       or exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or btrim(e #>> '{}') = '') then
      return format('%s: escolha ao menos uma opção de "%s".', p_onde, v_campo.rotulo);
    end if;
  elsif v_op.valor = 'faixa' then
    if jsonb_typeof(v) <> 'object' or jsonb_typeof(v -> 'de') is distinct from 'number' or jsonb_typeof(v -> 'ate') is distinct from 'number' then
      return format('%s: "%s" pede os dois números.', p_onde, v_op.rotulo);
    end if;
    if (v ->> 'de')::numeric > (v ->> 'ate')::numeric then
      return format('%s: a faixa de "%s" começa depois de onde termina.', p_onde, v_campo.rotulo);
    end if;
  elsif v_op.valor = 'dia_mes' then
    if jsonb_typeof(v) <> 'object' then return format('%s: "%s" pede o dia e o mês.', p_onde, v_op.rotulo); end if;
    begin
      -- 2000 é bissexto: 29/02 é uma data de nascimento possível.
      v_dia := make_date(2000, (v ->> 'mes')::int, (v ->> 'dia')::int);
    exception when others then v_dia := null; end;
    if v_dia is null then return format('%s: "%s" pede o dia e o mês.', p_onde, v_op.rotulo); end if;
  elsif v_op.valor = 'data' then
    v_dia := private.publico_dia(v);
    if v_dia is null then return format('%s: "%s" pede uma data.', p_onde, v_op.rotulo); end if;
  elsif v_op.valor = 'faixa_de_datas' then
    if jsonb_typeof(v) = 'object' then
      v_dia := private.publico_dia(v -> 'de');
      v_ate := private.publico_dia(v -> 'ate');
    end if;
    if v_dia is null or v_ate is null then return format('%s: "%s" pede as duas datas.', p_onde, v_op.rotulo); end if;
    if v_dia > v_ate then return format('%s: a faixa de "%s" começa depois de onde termina.', p_onde, v_campo.rotulo); end if;
  else
    return p_onde || ': comparação sem valor conhecido.';
  end if;
  return null;
end $$;

-- O dia de um valor 'aaaa-mm-dd'; nulo quando não é uma data que existe.
create or replace function private.publico_dia(p_valor jsonb)
returns date language plpgsql immutable set search_path = ''
as $$
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'string' or (p_valor #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return (p_valor #>> '{}')::date;
exception when others then
  return null;
end $$;

create or replace function public.publico_conferir(p_publico jsonb)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v_regra jsonb;
  v_cond  jsonb;
  v_onde  text;
  v_erro  text;
  i       int := 0;
begin
  if p_publico is null or jsonb_typeof(p_publico) <> 'object' or coalesce(p_publico ->> 'juncao', '') not in ('e', 'ou') then
    return 'Escolha se a cliente atende a todas as regras ou a qualquer uma.';
  end if;
  if jsonb_typeof(p_publico -> 'regras') is distinct from 'array' then return 'O público não tem a lista de regras.'; end if;

  for v_regra in select e from jsonb_array_elements(p_publico -> 'regras') e loop
    i := i + 1;
    v_onde := 'A regra ' || i;
    if jsonb_typeof(v_regra) = 'object' and v_regra ? 'registro' then
      if not exists (select 1 from private.publico_registros g where g.chave = v_regra ->> 'registro') then
        return v_onde || ' usa um registro que não existe.';
      end if;
      if coalesce(v_regra ->> 'quantos', '') not in ('ao_menos_um', 'nenhum', 'pelo_menos', 'no_maximo') then
        return v_onde || ': diga quantos.';
      end if;
      if v_regra ->> 'quantos' in ('pelo_menos', 'no_maximo') then
        if jsonb_typeof(v_regra -> 'n') is distinct from 'number' then return v_onde || ': diga quantos.'; end if;
        if (v_regra ->> 'n')::numeric <> trunc((v_regra ->> 'n')::numeric) or (v_regra ->> 'n')::numeric not between 0 and 1000000 then
          return v_onde || ': diga quantos.';
        end if;
      end if;
      if jsonb_typeof(v_regra -> 'condicoes') is distinct from 'array' then return v_onde || ' não tem a lista de condições.'; end if;
      for v_cond in select e from jsonb_array_elements(v_regra -> 'condicoes') e loop
        v_erro := private.publico_erro_da_condicao(v_cond, v_regra ->> 'registro', v_onde);
        if v_erro is not null then return v_erro; end if;
      end loop;
    else
      v_erro := private.publico_erro_da_condicao(v_regra, null, v_onde);
      if v_erro is not null then return v_erro; end if;
    end if;
  end loop;
  return null;
end $$;

-- ─── 4. O motor ──────────────────────────────────────────────────────────────
-- A condição em SQL. Só recebe regra já conferida. A expressão vem do catálogo,
-- e as marcas {tenant}, {fuso} e {hoje} se trocam NELA, antes de o valor entrar:
-- um texto com "{hoje}" continua sendo texto. O valor vai sempre por %L.
create or replace function private.publico_expressao(p_expressao text, p_tenant uuid, p_fuso text, p_hoje date)
returns text language sql immutable set search_path = ''
as $$
  select replace(replace(replace(p_expressao, '{tenant}', format('%L::uuid', p_tenant)), '{fuso}', quote_literal(p_fuso)), '{hoje}', format('%L::date', p_hoje))
$$;

create or replace function private.publico_condicao(p_cond jsonb, p_tenant uuid, p_fuso text, p_hoje date)
returns text language plpgsql stable set search_path = ''
as $$
declare
  v_campo private.publico_campos%rowtype;
  x       text;
  op      text := p_cond ->> 'operador';
  v       jsonb := p_cond -> 'valor';
  t       text := btrim(p_cond ->> 'valor');
  v_lista text[];
  r       text;
begin
  select * into strict v_campo from private.publico_campos f where f.chave = p_cond ->> 'campo';
  x := '(' || private.publico_expressao(v_campo.expressao, p_tenant, p_fuso, p_hoje) || ')';
  if jsonb_typeof(v) = 'array' then
    select array_agg(e) into v_lista from jsonb_array_elements_text(v) e;
  end if;

  if v_campo.tipo = 'texto' then
    x := format('nullif(btrim(%s), '''')', x);
    r := case op
      when 'igual'      then format('lower(%s) = lower(%L)', x, t)
      when 'diferente'  then format('lower(%s) <> lower(%L)', x, t)
      -- position e starts_with, não like: % e _ do texto valem como estão.
      when 'contem'     then format('position(lower(%L) in lower(%s)) > 0', t, x)
      when 'comeca_com' then format('starts_with(lower(%s), lower(%L))', x, t)
      when 'vazio'      then format('%s is null', x)
      when 'preenchido' then format('%s is not null', x) end;
  elsif v_campo.tipo in ('numero', 'dinheiro') then
    r := case op
      when 'igual'     then format('%s = %L::numeric', x, t)
      when 'diferente' then format('%s <> %L::numeric', x, t)
      when 'maior'     then format('%s > %L::numeric', x, t)
      when 'menor'     then format('%s < %L::numeric', x, t)
      when 'entre'     then format('%s between %L::numeric and %L::numeric', x, v ->> 'de', v ->> 'ate')
      when 'vazio'     then format('%s is null', x) end;
  elsif v_campo.tipo = 'sim_nao' then
    r := case op when 'sim' then x when 'nao' then 'not ' || x end;
  elsif v_campo.tipo = 'escolha' and v_campo.multipla then
    r := case op
      when 'em'     then format('%s && %L::text[]', x, v_lista)
      when 'nao_em' then format('not (%s && %L::text[])', x, v_lista) end;
  elsif v_campo.tipo = 'escolha' then
    r := case op
      when 'em'     then format('%s = any (%L::text[])', x, v_lista)
      when 'nao_em' then format('%s <> all (%L::text[])', x, v_lista) end;
  elsif v_campo.tipo = 'lista' then
    -- Como o filtro de tag das telas: sem diferença de maiúscula nem de espaço na ponta.
    select array_agg(distinct lower(btrim(e))) into v_lista from unnest(v_lista) e;
    x := format('coalesce((select array_agg(lower(btrim(e))) from unnest(%s) e), ''{}''::text[])', x);
    r := case op
      when 'tem_todas'       then format('%s @> %L::text[]', x, v_lista)
      when 'tem_alguma'      then format('%s && %L::text[]', x, v_lista)
      when 'nao_tem_nenhuma' then format('not (%s && %L::text[])', x, v_lista) end;
  elsif v_campo.tipo = 'data' then
    r := case op
      when 'dia_mes_do_disparo'   then format('to_char(%s, ''MMDD'') = %L', x, to_char(p_hoje, 'MMDD'))
      when 'mes_do_disparo'       then format('extract(month from %s) = %s', x, extract(month from p_hoje)::int)
      when 'dia_mes_daqui_n_dias' then format('to_char(%s, ''MMDD'') = %L', x, to_char(p_hoje + t::numeric::int, 'MMDD'))
      when 'mes_daqui_n_meses'    then format('extract(month from %s) = %s', x, extract(month from p_hoje + make_interval(months => t::numeric::int))::int)
      when 'dia_mes_igual'        then format('to_char(%s, ''MMDD'') = %L', x, to_char(make_date(2000, (v ->> 'mes')::int, (v ->> 'dia')::int), 'MMDD'))
      when 'mes_igual'            then format('extract(month from %s) = %s', x, t::numeric::int)
      when 'dia_do_mes_igual'     then format('extract(day from %s) = %s', x, t::numeric::int)
      when 'ha_mais_de_n_dias'    then format('%s < %L::date', x, p_hoje - t::numeric::int)
      when 'ha_menos_de_n_dias'   then format('%s between %L::date and %L::date', x, p_hoje - t::numeric::int, p_hoje)
      when 'daqui_n_dias'         then format('%s = %L::date', x, p_hoje + t::numeric::int)
      when 'antes_de'             then format('%s < %L::date', x, t)
      when 'depois_de'            then format('%s > %L::date', x, t)
      when 'entre'                then format('%s between %L::date and %L::date', x, v ->> 'de', v ->> 'ate')
      when 'vazio'                then format('%s is null', x)
      when 'preenchido'           then format('%s is not null', x) end;
  end if;
  if r is null then
    raise exception using errcode = '22023', message = 'O público tem uma comparação que não existe.';
  end if;
  -- O vazio dá falso em toda comparação, inclusive nas de negação.
  return format('coalesce((%s), false)', r);
end $$;

create or replace function private.publico_sql(p_tenant uuid, p_publico jsonb, p_agora timestamptz)
returns text language plpgsql stable set search_path = ''
as $$
declare
  v_erro    text := public.publico_conferir(p_publico);
  v_fuso    text := public.fuso_do_recorte(p_tenant, null);
  v_hoje    date;
  v_regra   jsonb;
  v_partes  text[] := '{}';
  v_parte   text;
  v_origem  text;
  v_apoios  text;
begin
  if p_tenant is null or p_agora is null then
    raise exception using errcode = '22023', message = 'O público precisa da rede e do instante do disparo.';
  end if;
  if v_erro is not null then raise exception using errcode = '22023', message = v_erro; end if;
  v_hoje := (p_agora at time zone v_fuso)::date;

  for v_regra in select e from jsonb_array_elements(p_publico -> 'regras') e loop
    if v_regra ? 'registro' then
      select g.origem into strict v_origem from private.publico_registros g where g.chave = v_regra ->> 'registro';
      select coalesce(string_agg(' and ' || private.publico_condicao(e, p_tenant, v_fuso, v_hoje), ''), '')
        into v_parte from jsonb_array_elements(v_regra -> 'condicoes') e;
      v_parte := v_origem || v_parte;
      v_parte := case v_regra ->> 'quantos'
        when 'ao_menos_um' then format('exists (select 1 from %s)', v_parte)
        when 'nenhum'      then format('not exists (select 1 from %s)', v_parte)
        when 'pelo_menos'  then format('(select count(*) from %s) >= %s', v_parte, (v_regra ->> 'n')::numeric::int)
        when 'no_maximo'   then format('(select count(*) from %s) <= %s', v_parte, (v_regra ->> 'n')::numeric::int) end;
    else
      v_parte := private.publico_condicao(v_regra, p_tenant, v_fuso, v_hoje);
    end if;
    v_partes := v_partes || v_parte;
  end loop;

  select string_agg(private.publico_expressao(a.apoio, p_tenant, v_fuso, v_hoje), ' ') into v_apoios
    from (select distinct f.apoio from private.publico_campos f
           where f.apoio is not null
             and f.chave in (select e ->> 'campo' from jsonb_array_elements(p_publico -> 'regras') e)) a;

  -- A rede e o "ativa" ficam FORA do parêntese das regras: o OU não os alcança.
  return format('select c.id, c.name::text, c.phone::text, c.auth_id::text from public.clients c %s where c.tenant_id = %L::uuid and c.is_active%s',
    coalesce(v_apoios, ''), p_tenant,
    case when cardinality(v_partes) = 0 then ''
         else ' and (' || array_to_string(v_partes, case p_publico ->> 'juncao' when 'ou' then ' or ' else ' and ' end) || ')' end);
end $$;

create or replace function public.publico_clientes(p_tenant uuid, p_publico jsonb, p_agora timestamptz default now())
returns table (id uuid, name text, phone text, auth_id text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  return query execute private.publico_sql(p_tenant, p_publico, p_agora);
end $$;

-- A régua de publico_com_aparelho: o aparelho de qualquer ficha do mesmo login.
create or replace function public.publico_com_aparelho_de(p_tenant uuid, p_publico jsonb, p_agora timestamptz default now())
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer
    from public.publico_clientes(p_tenant, p_publico, p_agora) c
   where exists (
     select 1 from public.clients f
      where (f.id = c.id or (c.auth_id is not null and f.auth_id::text = c.auth_id))
        and (exists (select 1 from public.push_tokens t where t.client_id = f.id)
             or exists (select 1 from public.web_push_subscriptions w where w.client_id = f.id)))
$$;

revoke execute on function private.publico_erro_da_condicao(jsonb, text, text), private.publico_dia(jsonb),
  private.publico_expressao(text, uuid, text, date), private.publico_condicao(jsonb, uuid, text, date),
  private.publico_sql(uuid, jsonb, timestamptz) from public, anon, authenticated;
revoke execute on function public.publico_conferir(jsonb), public.publico_clientes(uuid, jsonb, timestamptz),
  public.publico_com_aparelho_de(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.publico_conferir(jsonb), public.publico_clientes(uuid, jsonb, timestamptz),
  public.publico_com_aparelho_de(uuid, jsonb, timestamptz) to service_role;

notify pgrst, 'reload schema';
