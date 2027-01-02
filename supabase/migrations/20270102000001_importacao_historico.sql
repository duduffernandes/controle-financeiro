-- =============================================================================
-- Conferir em seções (02/01/27): toda importação fica registrada, mesmo com 0 novos.
--   * import_batches guarda o resumo (novos, já no app, alterados, dúvidas, pendentes),
--     o nome do arquivo (só o nome; o arquivo nunca é guardado) e as mudanças feitas em
--     lançamentos que já existiam (valores de antes), para o "Desfazer" voltar tudo.
--   * user_preferences.import_settings: limites da importação, por login.
-- Políticas e permissões existentes continuam valendo (só o dono). Só toca o schema financas.
-- =============================================================================

alter table financas.import_batches
  add column file_name      text check (file_name is null or length(file_name) between 1 and 120),
  add column new_count      int not null default 0 check (new_count >= 0),
  add column existing_count int not null default 0 check (existing_count >= 0),
  add column changed_count  int not null default 0 check (changed_count >= 0),
  add column doubt_count    int not null default 0 check (doubt_count >= 0),
  add column pending_count  int not null default 0 check (pending_count >= 0),
  add column changes        jsonb not null default '[]'::jsonb
    check (jsonb_typeof(changes) = 'array' and jsonb_array_length(changes) <= 2000);

-- Lotes antigos: os novos eram row_count
update financas.import_batches set new_count = row_count;

alter table financas.user_preferences
  add column import_settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(import_settings) = 'object' and length(import_settings::text) <= 500);
