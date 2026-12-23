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

notify pgrst, 'reload schema';
