-- O template com cabeçalho de imagem (o Heitor, 23/12: "nao fica nada de fora
-- agora, ja escreve o plano da feature completa").
alter table public.message_templates
  add column if not exists header_formato     text not null default 'TEXT',
  add column if not exists header_imagem_path text;

alter table public.message_templates drop constraint if exists message_templates_header_formato_check;
alter table public.message_templates add constraint message_templates_header_formato_check check (header_formato in ('TEXT', 'IMAGE'));

comment on column public.message_templates.header_imagem_path is
  'A imagem padrão do cabeçalho, no bucket inbox-media. Nula no importado da Meta: escolhe-se ao enviar.';

notify pgrst, 'reload schema';
