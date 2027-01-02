-- Restrict document metadata to the same formats accepted by private Storage uploads.
begin;

alter table public.organization_documents
  drop constraint organization_documents_content_type_check;

alter table public.organization_documents
  add constraint organization_documents_content_type_check
  check (content_type in (
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet'
  ));

commit;
