-- Regra "mostrar com este nome" (pedido do Eduardo, 31/12/26): ao importar, a descrição vira o nome escolhido
-- (a linha original do arquivo continua em original_description). Só toca financas.
alter table financas.category_rules
  add column rename_to text check (rename_to is null or char_length(btrim(rename_to)) between 1 and 60),
  drop constraint category_rules_has_effect,
  add constraint category_rules_has_effect check (
    category_id is not null or kind is not null or person_id is not null or rename_to is not null);
