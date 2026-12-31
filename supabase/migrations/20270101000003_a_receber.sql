-- "A receber" (pedido do Eduardo, 31/12/26): gastos que eu pago por OUTRAS pessoas (mãe, irmã...).
-- A parte da pessoa não conta como gasto meu; o recebimento é um settlement 'in' (não é receita).
-- Pessoas são de cada login, com as mesmas políticas de accounts. Só toca financas / financas_private.

create table financas.people (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id uuid not null references financas.households (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 40),
  color        text not null default 'purple' check (color in (
    'blue','green','orange','purple','cyan','pink','red','amber','teal','indigo','slate','lime')),
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index people_unique_name on financas.people (owner_id, lower(btrim(name)));

create trigger people_owner before insert or update on financas.people
  for each row execute function financas_private.set_owner_household();

alter table financas.people enable row level security;
revoke all on financas.people from anon, authenticated;
grant select, insert, update, delete on financas.people to authenticated;

create policy people_select on financas.people for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy people_insert on financas.people for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy people_update on financas.people for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy people_delete on financas.people for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

-- Pessoa no lançamento: gasto/estorno pessoal (inteiro ou só uma parte) ou o recebimento (settlement).
alter table financas.transactions
  add column person_id uuid references financas.people (id) on delete set null,
  add column person_cents integer check (person_cents > 0),
  add constraint transactions_person_kind check (
    person_id is null or (scope = 'personal' and kind in ('expense', 'refund', 'settlement'))),
  add constraint transactions_person_cents check (
    person_cents is null or (person_id is not null and kind <> 'settlement' and person_cents <= amount_cents));
create index transactions_person on financas.transactions (person_id) where person_id is not null;

-- Regra "sempre de <pessoa>"; regra de recebimento = kind 'settlement' + pessoa, sem categoria.
alter table financas.category_rules
  add column person_id uuid references financas.people (id) on delete cascade,
  drop constraint category_rules_kind_check,
  add constraint category_rules_kind_check check (kind in ('expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement')),
  drop constraint category_rules_has_effect,
  add constraint category_rules_has_effect check (category_id is not null or kind is not null or person_id is not null),
  drop constraint category_rules_kind_category,
  add constraint category_rules_kind_category check (kind is null or kind in ('expense', 'income', 'refund') or category_id is null),
  add constraint category_rules_settlement_person check (kind is distinct from 'settlement' or person_id is not null),
  add constraint category_rules_person_kind check (person_id is null or kind is null or kind in ('expense', 'refund', 'settlement'));

-- A pessoa precisa ser do MESMO dono (lançamento e regra).
create or replace function financas_private.check_person_ref()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.person_id is not null and not exists (
    select 1 from financas.people p where p.id = new.person_id and p.owner_id = new.owner_id) then
    raise exception 'Pessoa inválida.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function financas_private.check_person_ref() from public;

create trigger transactions_person before insert or update on financas.transactions
  for each row execute function financas_private.check_person_ref();
create trigger rules_person before insert or update on financas.category_rules
  for each row execute function financas_private.check_person_ref();
