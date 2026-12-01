-- R72 (o Heitor, 2026-12-01: "A linha sem mudança fica fora das que entraram
-- (a proposta)"; crm-inbox: IM-18). No placar misto da importação (8 novos,
-- 1 sem mudança, 1 recusada, 1 com aviso), "das 9 que entraram" contava a
-- linha que não mudou nada. Passa a ser "das 8 que entraram", e o aviso da
-- linha sem mudança vai junto dela ("3 sem mudança (2 com aviso)").
--
-- `com_aviso` segue sendo o total das linhas com aviso (o relatório, o
-- histórico). A coluna nova guarda quantas delas são linhas sem mudança, para
-- o placar separar. As importações de antes ficam com 0: o placar delas conta
-- todo aviso entre as que entraram, como diziam.

alter table public.importacoes
  add column if not exists sem_mudanca_com_aviso integer not null default 0;
comment on column public.importacoes.sem_mudanca_com_aviso is
  'R72: das linhas com aviso (com_aviso), as que juntaram com quem já existe sem mudar nada (sem_mudanca).';

notify pgrst, 'reload schema';
