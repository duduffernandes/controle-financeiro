-- =============================================================================
-- Fase 2 — Contas, cartões, categorias, lançamentos e gastos da casa
--
-- Privacidade:
--   * accounts, cards e transactions são PESSOAIS: leitura via
--     financas_private.can_read_user_data(owner_id) e escrita via can_edit_user_data(owner_id).
--   * O outro membro NUNCA lê transactions por causa da Casa. Ele lê
--     household_expenses, que só tem os campos permitidos e é mantida por trigger.
--   * household_expenses não aceita escrita do cliente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Categorias (compartilhadas pela casa: nomes, sem valores)
-- -----------------------------------------------------------------------------
create table financas.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references financas.households (id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 40),
  kind         text not null default 'expense' check (kind in ('expense', 'income')),
  sort_order   int  not null default 100,
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (household_id, kind, name)
);

-- -----------------------------------------------------------------------------
-- Contas e cartões (pessoais)
-- -----------------------------------------------------------------------------
create table financas.accounts (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id            uuid not null references financas.households (id) on delete cascade,
  institution             text not null check (length(trim(institution)) between 1 and 40),
  nickname                text not null check (length(trim(nickname)) between 1 and 40),
  type                    text not null check (type in ('checking', 'savings', 'investment', 'cash')),
  reference_balance_cents bigint not null default 0,
  reference_date          date not null default (now() at time zone 'America/Sao_Paulo')::date,
  archived                boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table financas.cards (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id       uuid not null references financas.households (id) on delete cascade,
  institution        text not null check (length(trim(institution)) between 1 and 40),
  nickname           text not null check (length(trim(nickname)) between 1 and 40),
  last4              text check (last4 ~ '^[0-9]{4}$'),
  closing_day        smallint not null check (closing_day between 1 and 31),
  due_day            smallint not null check (due_day between 1 and 31),
  payment_account_id uuid references financas.accounts (id) on delete set null,
  archived           boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Lançamentos (pessoais). Valor sempre positivo; o tipo define o sentido.
-- -----------------------------------------------------------------------------
create table financas.transactions (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id         uuid not null references financas.households (id) on delete cascade,
  kind                 text not null check (kind in ('expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement')),
  scope                text not null default 'personal' check (scope in ('personal', 'household')),
  date                 date not null,
  amount_cents         bigint not null check (amount_cents > 0 and amount_cents < 100000000000),
  account_id           uuid references financas.accounts (id) on delete restrict,
  card_id              uuid references financas.cards (id) on delete restrict,
  transfer_account_id  uuid references financas.accounts (id) on delete restrict,
  direction            text check (direction in ('in', 'out')),
  category_id          uuid references financas.categories (id) on delete set null,
  description          text not null check (length(trim(description)) between 1 and 120),
  original_description text check (length(original_description) <= 300),
  notes                text check (length(notes) <= 500),
  installment_group_id uuid,
  installment_number   smallint check (installment_number between 1 and 72),
  installment_total    smallint check (installment_total between 1 and 72),
  outside_average      boolean not null default false,
  created_by           uuid default auth.uid() references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  -- Origem coerente com o tipo
  check (case kind
    when 'expense'      then (account_id is null) <> (card_id is null) and transfer_account_id is null
    when 'refund'       then (account_id is null) <> (card_id is null) and transfer_account_id is null
    when 'income'       then account_id is not null and card_id is null and transfer_account_id is null
    when 'transfer'     then account_id is not null and transfer_account_id is not null
                             and account_id <> transfer_account_id and card_id is null
    when 'card_payment' then account_id is not null and card_id is not null and transfer_account_id is null
    when 'settlement'   then account_id is not null and card_id is null and transfer_account_id is null
  end),
  check ((kind = 'settlement') = (direction is not null)),
  -- Só gasto e estorno podem ser da Casa
  check (scope = 'personal' or kind in ('expense', 'refund')),
  check ((installment_number is null) = (installment_total is null)),
  check (installment_number is null or installment_number <= installment_total)
);

create index transactions_owner_date on financas.transactions (owner_id, date desc);
create index transactions_household_scope on financas.transactions (household_id, scope) where scope = 'household';
create index transactions_group on financas.transactions (installment_group_id) where installment_group_id is not null;

-- -----------------------------------------------------------------------------
-- Gastos da casa: SÓ os campos que o outro membro pode ver.
-- Mantida exclusivamente pelo trigger de transactions.
-- -----------------------------------------------------------------------------
create table financas.household_expenses (
  transaction_id     uuid primary key references financas.transactions (id) on delete cascade,
  household_id       uuid not null references financas.households (id) on delete cascade,
  paid_by            uuid not null references auth.users (id) on delete cascade,
  date               date not null,
  description        text not null,
  -- Estorno aparece negativo, para reduzir o total da categoria.
  amount_cents       bigint not null,
  category_id        uuid references financas.categories (id) on delete set null,
  installment_number smallint,
  installment_total  smallint,
  outside_average    boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index household_expenses_month on financas.household_expenses (household_id, date desc);

create table financas.expense_comments (
  id             uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references financas.household_expenses (transaction_id) on delete cascade,
  household_id   uuid not null references financas.households (id) on delete cascade,
  author_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind           text not null default 'comment' check (kind in ('comment', 'dispute', 'resolved')),
  body           text not null check (length(trim(body)) between 1 and 500),
  created_at     timestamptz not null default now()
);
create index expense_comments_tx on financas.expense_comments (transaction_id, created_at);

-- -----------------------------------------------------------------------------
-- Triggers de consistência (security definer: validam donos de verdade)
-- -----------------------------------------------------------------------------

-- Preenche household_id a partir do dono e impede troca de dono/casa.
create or replace function financas_private.set_owner_household()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  if tg_op = 'UPDATE' then
    if new.owner_id <> old.owner_id or new.household_id <> old.household_id then
      raise exception 'Não é possível trocar o dono de um registro.' using errcode = '42501';
    end if;
  end if;
  select m.household_id into v_household from financas.household_members m where m.user_id = new.owner_id;
  if v_household is null then
    raise exception 'O dono precisa ser membro de uma casa.' using errcode = '42501';
  end if;
  new.household_id := v_household;
  new.updated_at := now();
  return new;
end $$;

create trigger accounts_owner before insert or update on financas.accounts
  for each row execute function financas_private.set_owner_household();
create trigger cards_owner before insert or update on financas.cards
  for each row execute function financas_private.set_owner_household();
create trigger transactions_owner before insert or update on financas.transactions
  for each row execute function financas_private.set_owner_household();

-- Conta, cartão, conta de destino e categoria precisam ser do MESMO dono / casa.
create or replace function financas_private.check_transaction_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_id is not null and not exists (
    select 1 from financas.accounts a where a.id = new.account_id and a.owner_id = new.owner_id) then
    raise exception 'Conta inválida.' using errcode = '42501';
  end if;
  if new.transfer_account_id is not null and not exists (
    select 1 from financas.accounts a where a.id = new.transfer_account_id and a.owner_id = new.owner_id) then
    raise exception 'Conta de destino inválida.' using errcode = '42501';
  end if;
  if new.card_id is not null and not exists (
    select 1 from financas.cards c where c.id = new.card_id and c.owner_id = new.owner_id) then
    raise exception 'Cartão inválido.' using errcode = '42501';
  end if;
  if new.category_id is not null and not exists (
    select 1 from financas.categories c where c.id = new.category_id and c.household_id = new.household_id) then
    raise exception 'Categoria inválida.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger transactions_refs before insert or update on financas.transactions
  for each row execute function financas_private.check_transaction_refs();

create or replace function financas_private.check_card_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.payment_account_id is not null and not exists (
    select 1 from financas.accounts a where a.id = new.payment_account_id and a.owner_id = new.owner_id) then
    raise exception 'Conta de pagamento inválida.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger cards_refs before insert or update on financas.cards
  for each row execute function financas_private.check_card_refs();

-- Sincroniza household_expenses (criar, editar, desmarcar, excluir).
create or replace function financas_private.sync_household_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from financas.household_expenses where transaction_id = old.id;
    return old;
  end if;

  if new.scope = 'household' and new.kind in ('expense', 'refund') then
    insert into financas.household_expenses as h (
      transaction_id, household_id, paid_by, date, description, amount_cents, category_id,
      installment_number, installment_total, outside_average, updated_at)
    values (
      new.id, new.household_id, new.owner_id, new.date, new.description,
      case when new.kind = 'refund' then -new.amount_cents else new.amount_cents end,
      new.category_id, new.installment_number, new.installment_total, new.outside_average, now())
    on conflict (transaction_id) do update set
      date = excluded.date, description = excluded.description, amount_cents = excluded.amount_cents,
      category_id = excluded.category_id, installment_number = excluded.installment_number,
      installment_total = excluded.installment_total, outside_average = excluded.outside_average,
      updated_at = now();
  else
    delete from financas.household_expenses where transaction_id = new.id;
  end if;
  return new;
end $$;

create trigger transactions_household_sync after insert or update or delete on financas.transactions
  for each row execute function financas_private.sync_household_expense();

-- Comentário: autor é sempre quem está logado; casa vem do gasto.
create or replace function financas_private.set_comment_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.author_id := auth.uid();
  select h.household_id into new.household_id
    from financas.household_expenses h where h.transaction_id = new.transaction_id;
  if new.household_id is null then
    raise exception 'Gasto da casa não encontrado.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger expense_comments_fields before insert on financas.expense_comments
  for each row execute function financas_private.set_comment_fields();

revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios e RLS
-- -----------------------------------------------------------------------------
revoke all on financas.categories, financas.accounts, financas.cards, financas.transactions,
  financas.household_expenses, financas.expense_comments from anon, authenticated;

grant select, insert, update on financas.categories to authenticated;
grant select, insert, update, delete on financas.accounts, financas.cards, financas.transactions to authenticated;
grant select on financas.household_expenses to authenticated;
grant select, insert, delete on financas.expense_comments to authenticated;

alter table financas.categories         enable row level security;
alter table financas.accounts           enable row level security;
alter table financas.cards              enable row level security;
alter table financas.transactions       enable row level security;
alter table financas.household_expenses enable row level security;
alter table financas.expense_comments   enable row level security;

create policy categories_select on financas.categories for select to authenticated
  using (financas_private.is_member_of(household_id));
create policy categories_insert on financas.categories for insert to authenticated
  with check (financas_private.is_member_of(household_id));
create policy categories_update on financas.categories for update to authenticated
  using (financas_private.is_member_of(household_id)) with check (financas_private.is_member_of(household_id));

-- accounts, cards, transactions: mesmo padrão (dono, ou permissão explícita com aal2)
create policy accounts_select on financas.accounts for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy accounts_insert on financas.accounts for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy accounts_update on financas.accounts for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy accounts_delete on financas.accounts for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

create policy cards_select on financas.cards for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy cards_insert on financas.cards for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy cards_update on financas.cards for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy cards_delete on financas.cards for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

create policy transactions_select on financas.transactions for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy transactions_insert on financas.transactions for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy transactions_update on financas.transactions for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy transactions_delete on financas.transactions for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

-- Gastos da casa: os dois leem; ninguém escreve pelo cliente.
create policy household_expenses_select on financas.household_expenses for select to authenticated
  using (financas_private.is_member_of(household_id));

create policy comments_select on financas.expense_comments for select to authenticated
  using (financas_private.is_member_of(household_id));
create policy comments_insert on financas.expense_comments for insert to authenticated
  with check (author_id = auth.uid() and financas_private.is_member_of(household_id));
create policy comments_delete on financas.expense_comments for delete to authenticated
  using (author_id = auth.uid() and financas_private.is_member_of(household_id));

-- -----------------------------------------------------------------------------
-- Categorias padrão
-- -----------------------------------------------------------------------------
create or replace function financas_private.seed_default_categories(p_household uuid)
returns void language sql security definer set search_path = '' as $$
  insert into financas.categories (household_id, name, kind, sort_order)
  select p_household, c.name, c.kind, c.ord
  from (values
    ('Moradia', 'expense', 10), ('Mercado', 'expense', 20), ('Restaurantes e delivery', 'expense', 30),
    ('Transporte', 'expense', 40), ('Saúde', 'expense', 50), ('Educação', 'expense', 60),
    ('Lazer', 'expense', 70), ('Assinaturas', 'expense', 80), ('Pets', 'expense', 90),
    ('Impostos', 'expense', 100), ('Tarifas e juros', 'expense', 110), ('Outros', 'expense', 900),
    ('Salário', 'income', 10), ('Outras receitas', 'income', 900)
  ) as c(name, kind, ord)
  on conflict (household_id, kind, name) do nothing
$$;
revoke all on function financas_private.seed_default_categories(uuid) from public, anon, authenticated;

select financas_private.seed_default_categories(id) from financas.households;

create or replace function financas_private.bootstrap_household(
  p_name text,
  p_admin_email text, p_admin_name text,
  p_member_email text, p_member_name text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
  v_admin uuid;
  v_member uuid;
begin
  select id into v_admin  from auth.users where lower(email) = lower(p_admin_email);
  select id into v_member from auth.users where lower(email) = lower(p_member_email);
  if v_admin is null or v_member is null then
    raise exception 'Crie primeiro os dois usuários em Authentication > Users.';
  end if;

  insert into financas.households (name) values (p_name) returning id into v_household;
  insert into financas.household_members (household_id, user_id, role) values
    (v_household, v_admin, 'admin'), (v_household, v_member, 'member');
  insert into financas.profiles (user_id, household_id, display_name) values
    (v_admin, v_household, p_admin_name), (v_member, v_household, p_member_name);
  insert into financas.access_grants (household_id, owner_id, grantee_id, can_read, can_edit, updated_by)
    values (v_household, v_member, v_admin, true, false, v_admin);
  perform financas_private.seed_default_categories(v_household);
  return v_household;
end $$;
revoke all on function financas_private.bootstrap_household(text, text, text, text, text)
  from public, anon, authenticated;
