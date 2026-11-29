-- A1 da 49ª simulação (plataforma:AD-13, AD-25): a linha do link de assinatura
-- na Auditoria não dizia o documento nem a cliente, e saía "Da rede". O link não
-- tem `branch_id` nem `client_id`: os dele são os do documento. O gatilho passa a
-- ler o pai (`issued_documents:issued_document_id`), como o da sessão do pacote
-- lê o pacote — a linha nasce com a unidade e a cliente do documento, e o filtro
-- por unidade e por cliente a alcança. Segue 'segredo': nenhum valor do link
-- (o token é credencial) vai à auditoria.
--
-- As linhas já gravadas levam a unidade e a cliente lidas agora, pelo documento
-- (`documentosDosLinks`, lib/auditoria/documentos-dos-links.ts).

drop trigger if exists auditoria_ins on public.document_sign_links;
drop trigger if exists auditoria_upd on public.document_sign_links;
drop trigger if exists auditoria_del on public.document_sign_links;

create trigger auditoria_ins after insert on public.document_sign_links
  referencing new table as novas for each statement
  execute function private.auditar('segredo', '', '', 'issued_documents:issued_document_id', '');
create trigger auditoria_upd after update on public.document_sign_links
  referencing old table as velhas new table as novas for each statement
  execute function private.auditar('segredo', '', '', 'issued_documents:issued_document_id', '');
create trigger auditoria_del after delete on public.document_sign_links
  referencing old table as velhas for each statement
  execute function private.auditar('segredo', '', '', 'issued_documents:issued_document_id', '');

notify pgrst, 'reload schema';
