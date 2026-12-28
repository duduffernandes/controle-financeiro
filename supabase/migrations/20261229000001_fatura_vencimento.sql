-- Fatura pelo vencimento informado pelo banco (faturas do Itaú) e lote de importação em Excel.
-- Toca só o schema financas.

alter table financas.transactions add column invoice_due date;
alter table financas.transactions add constraint transactions_invoice_due_card
  check (invoice_due is null or card_id is not null);

alter table financas.import_batches drop constraint import_batches_format_check;
alter table financas.import_batches add constraint import_batches_format_check
  check (format in ('ofx', 'csv', 'pdf', 'xlsx'));
