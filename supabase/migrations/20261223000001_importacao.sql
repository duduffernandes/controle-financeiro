-- =============================================================================
-- Fase 3 — Importação de extratos e faturas
--   * Os arquivos são lidos SÓ no navegador. Aqui ficam apenas os lançamentos.
--   * import_batches permite desfazer uma importação inteira.
--   * transactions.fingerprint é único por dono: reimportar não duplica nada,
--     mesmo que o cliente erre.
-- =============================================================================

create table financas.import_batches (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id uuid not null references financas.households (id) on delete cascade,
  account_id   uuid references financas.accounts (id) on delete cascade,
  card_id      uuid references financas.cards (id) on delete cascade,
  format       text not null check (format in ('ofx', 'csv', 'pdf')),
  bank         text check (length(bank) <= 40),
  period_start date,
  period_end   date,
  row_count    int not null default 0 check (row_count >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((account_id is null) <> (card_id is null))
);

alter table financas.transactions
  add column import_batch_id uuid references financas.import_batches (id) on delete cascade,
  add column external_id     text check (length(external_id) <= 120),
  add column fingerprint     text check (fingerprint ~ '^[0-9a-f]{64}$'),
  add column needs_review    boolean not null default false,
  add constraint transactions_owner_fingerprint unique (owner_id, fingerprint);

create index transactions_batch on financas.transactions (import_batch_id) where import_batch_id is not null;
create index transactions_review on financas.transactions (owner_id) where needs_review;

-- "Fazer sempre assim para este estabelecimento" (pessoal: o padrão revela onde a pessoa compra)
create table financas.category_rules (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id uuid not null references financas.households (id) on delete cascade,
  pattern      text not null check (length(pattern) between 1 and 60),
  category_id  uuid not null references financas.categories (id) on delete cascade,
  scope        text check (scope in ('personal', 'household')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (owner_id, pattern)
);

-- Modelos de importação CSV (colunas), sem nenhum dado financeiro.
create table financas.import_templates (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id uuid not null references financas.households (id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 40),
  config       jsonb not null check (jsonb_typeof(config) = 'object' and length(config::text) < 2000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (owner_id, name)
);

create trigger import_batches_owner before insert or update on financas.import_batches
  for each row execute function financas_private.set_owner_household();
create trigger category_rules_owner before insert or update on financas.category_rules
  for each row execute function financas_private.set_owner_household();
create trigger import_templates_owner before insert or update on financas.import_templates
  for each row execute function financas_private.set_owner_household();

-- Lote, conta/cartão e categoria precisam ser do mesmo dono / casa.
create or replace function financas_private.check_batch_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_id is not null and not exists (
    select 1 from financas.accounts a where a.id = new.account_id and a.owner_id = new.owner_id) then
    raise exception 'Conta inválida.' using errcode = '42501';
  end if;
  if new.card_id is not null and not exists (
    select 1 from financas.cards c where c.id = new.card_id and c.owner_id = new.owner_id) then
    raise exception 'Cartão inválido.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger import_batches_refs before insert or update on financas.import_batches
  for each row execute function financas_private.check_batch_refs();

create or replace function financas_private.check_rule_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from financas.categories c where c.id = new.category_id and c.household_id = new.household_id) then
    raise exception 'Categoria inválida.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger category_rules_refs before insert or update on financas.category_rules
  for each row execute function financas_private.check_rule_refs();

create or replace function financas_private.check_transaction_batch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.import_batch_id is not null and not exists (
    select 1 from financas.import_batches b where b.id = new.import_batch_id and b.owner_id = new.owner_id) then
    raise exception 'Lote de importação inválido.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger transactions_batch_ref before insert or update on financas.transactions
  for each row execute function financas_private.check_transaction_batch();

revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid)
to authenticated;

revoke all on financas.import_batches, financas.category_rules, financas.import_templates from anon, authenticated;
grant select, insert, update, delete on financas.import_batches, financas.category_rules, financas.import_templates to authenticated;

alter table financas.import_batches   enable row level security;
alter table financas.category_rules   enable row level security;
alter table financas.import_templates enable row level security;

create policy import_batches_select on financas.import_batches for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy import_batches_insert on financas.import_batches for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy import_batches_update on financas.import_batches for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy import_batches_delete on financas.import_batches for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

create policy category_rules_select on financas.category_rules for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy category_rules_insert on financas.category_rules for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy category_rules_update on financas.category_rules for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy category_rules_delete on financas.category_rules for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

create policy import_templates_select on financas.import_templates for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy import_templates_insert on financas.import_templates for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy import_templates_update on financas.import_templates for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy import_templates_delete on financas.import_templates for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));
