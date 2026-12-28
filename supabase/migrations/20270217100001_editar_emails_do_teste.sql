-- A tela que edita os e-mails do teste grátis, no Sistema (o Heitor, 27/12/2026:
-- "quero uma tela la no admin do sistema onde eu possa editar esses templates de
-- email"). Desenho: docs/superpowers/specs/2026-12-27-editar-emails-do-teste-design.md.

-- 1. A chave da sequência: nasce desligada.
alter table public.platform_settings add column if not exists emails_do_teste_ligados boolean not null default false;
comment on column public.platform_settings.emails_do_teste_ligados is
  'Os e-mails do teste grátis saem (aba E-mails do Sistema). Desligada, nada sai nem se reserva.';

-- 2. Só o que foi editado; o original mora no código (nucleo/lib/emails-do-teste/conteudo.ts).
create table if not exists public.platform_emails_textos (
  numero     smallint primary key check (numero between 1 and 7),
  conteudo   jsonb not null check (jsonb_typeof(conteudo) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.platform_staff (id) on delete set null
);
create index if not exists platform_emails_textos_updated_by_fk_idx on public.platform_emails_textos (updated_by);

alter table public.platform_emails_textos enable row level security;
revoke all on table public.platform_emails_textos from anon, authenticated;
drop policy if exists suporte_sem_escrita_ins on public.platform_emails_textos;
drop policy if exists suporte_sem_escrita_upd on public.platform_emails_textos;
drop policy if exists suporte_sem_escrita_del on public.platform_emails_textos;
create policy suporte_sem_escrita_ins on public.platform_emails_textos as restrictive for insert
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_upd on public.platform_emails_textos as restrictive for update
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end)
  with check (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
create policy suporte_sem_escrita_del on public.platform_emails_textos as restrictive for delete
  using (case when nullif(nullif(auth.jwt() ->> 'session_id', ''), 'null') is null then true else not private.suporte_sem_escrita() end);
comment on table public.platform_emails_textos is
  'O texto editado dos e-mails do teste grátis, um por número; sem linha, vale o original do código.';

-- 3. As imagens trocadas. PÚBLICO de propósito: quem abre o e-mail não tem sessão.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('emails-do-teste', 'emails-do-teste', true, 1048576, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

notify pgrst, 'reload schema';
