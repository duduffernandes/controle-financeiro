-- Regra "fazer sempre assim" também pode lembrar o TIPO do lançamento (ideia 7, pedido do Eduardo).
-- Ex.: "PIX TRANSF FULANO" sempre como Transferência. Regra com tipo de transferência ou pagamento de
-- fatura não tem categoria; as regras antigas continuam só com a categoria (kind nulo).
-- Só toca o esquema financas / financas_private.

alter table financas.category_rules
  add column kind text check (kind in ('expense', 'income', 'refund', 'transfer', 'card_payment')),
  alter column category_id drop not null,
  add constraint category_rules_has_effect check (category_id is not null or kind is not null),
  add constraint category_rules_kind_category check (kind is null or kind in ('expense', 'income', 'refund') or category_id is null);

-- Categoria, quando houver, continua precisando ser da casa
create or replace function financas_private.check_rule_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.category_id is not null and not exists (
    select 1 from financas.categories c where c.id = new.category_id and c.household_id = new.household_id) then
    raise exception 'Categoria inválida.' using errcode = '42501';
  end if;
  return new;
end $$;
