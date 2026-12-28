-- =============================================================================
-- Fase 5 — Planejamento: orçamentos, contas a pagar, metas
-- Cada item é PESSOAL (owner_id = dono; regras de acesso pessoais) ou da CASA
-- (owner_id nulo; visível e editável pelos dois membros).
-- Tabelas-filhas (pagamentos, aportes) copiam escopo/dono do pai por trigger.
-- =============================================================================

create or replace function financas_private.can_read_scoped(p_scope text, p_household uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_scope = 'household' then financas_private.is_member_of(p_household)
              else p_owner is not null and financas_private.can_read_user_data(p_owner) end
$$;

create or replace function financas_private.can_edit_scoped(p_scope text, p_household uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_scope = 'household' then financas_private.is_member_of(p_household)
              else p_owner is not null and financas_private.can_edit_user_data(p_owner) end
$$;

-- Preenche casa e dono: pessoal = dono informado (ou eu); casa = sem dono. Bloqueia troca de escopo/dono.
create or replace function financas_private.set_scoped_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  if tg_op = 'UPDATE' then
    if new.scope <> old.scope or new.owner_id is distinct from old.owner_id or new.household_id <> old.household_id then
      raise exception 'Não é possível trocar Pessoal/Casa ou o dono de um item.' using errcode = '42501';
    end if;
    new.updated_at := now();
    return new;
  end if;
  if new.scope = 'household' then
    new.owner_id := null;
    select m.household_id into v_household from financas.household_members m where m.user_id = auth.uid();
  else
    new.owner_id := coalesce(new.owner_id, auth.uid());
    select m.household_id into v_household from financas.household_members m where m.user_id = new.owner_id;
  end if;
  if v_household is null then
    raise exception 'É preciso fazer parte de uma casa.' using errcode = '42501';
  end if;
  new.household_id := v_household;
  new.updated_at := now();
  return new;
end $$;

-- ----------------------------------------------------------------------------
create table financas.budgets (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references financas.households (id) on delete cascade,
  scope        text not null check (scope in ('personal', 'household')),
  owner_id     uuid references auth.users (id) on delete cascade,
  category_id  uuid not null references financas.categories (id) on delete cascade,
  limit_cents  bigint not null check (limit_cents > 0 and limit_cents < 100000000000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((scope = 'household') = (owner_id is null))
);
create unique index budgets_unique on financas.budgets (household_id, scope, coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), category_id);

create table financas.bills (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references financas.households (id) on delete cascade,
  scope        text not null check (scope in ('personal', 'household')),
  owner_id     uuid references auth.users (id) on delete cascade,
  description  text not null check (length(trim(description)) between 1 and 80),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents < 100000000000),
  estimated    boolean not null default false,
  first_due    date not null,
  recurrence   text not null default 'none' check (recurrence in ('none', 'monthly', 'yearly')),
  end_date     date,
  category_id  uuid references financas.categories (id) on delete set null,
  -- Pessoal: pode ser paga no cartão (aí já está na fatura e não é descontada do disponível)
  card_id      uuid references financas.cards (id) on delete set null,
  -- Casa: quem costuma pagar (para descontar do disponível dessa pessoa)
  payer_id     uuid references auth.users (id) on delete set null,
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((scope = 'household') = (owner_id is null)),
  check (scope = 'personal' or card_id is null),
  check (scope = 'household' or payer_id is null),
  check (end_date is null or end_date >= first_due)
);

create table financas.bill_payments (
  id           uuid primary key default gen_random_uuid(),
  bill_id      uuid not null references financas.bills (id) on delete cascade,
  household_id uuid not null references financas.households (id) on delete cascade,
  scope        text not null,
  owner_id     uuid,
  due_date     date not null,
  paid_on      date not null,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents < 100000000000),
  created_by   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (bill_id, due_date)
);

create table financas.goals (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references financas.households (id) on delete cascade,
  scope        text not null check (scope in ('personal', 'household')),
  owner_id     uuid references auth.users (id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 60),
  target_cents bigint not null check (target_cents > 0 and target_cents < 100000000000),
  target_date  date,
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((scope = 'household') = (owner_id is null))
);

create table financas.goal_contributions (
  id           uuid primary key default gen_random_uuid(),
  goal_id      uuid not null references financas.goals (id) on delete cascade,
  household_id uuid not null references financas.households (id) on delete cascade,
  scope        text not null,
  owner_id     uuid,
  date         date not null,
  -- Negativo = retirada
  amount_cents bigint not null check (amount_cents <> 0 and abs(amount_cents) < 100000000000),
  note         text check (length(note) <= 120),
  created_by   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now()
);

create trigger a_budgets_scoped before insert or update on financas.budgets
  for each row execute function financas_private.set_scoped_fields();
create trigger a_bills_scoped before insert or update on financas.bills
  for each row execute function financas_private.set_scoped_fields();
create trigger a_goals_scoped before insert or update on financas.goals
  for each row execute function financas_private.set_scoped_fields();

-- Referências: categoria da casa, cartão do dono, pagador membro.
-- (Gatilhos disparam em ordem alfabética: "a_" preenche casa/dono antes de "b_" validar.)
create or replace function financas_private.check_plan_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.category_id is not null and not exists (
    select 1 from financas.categories c where c.id = new.category_id and c.household_id = new.household_id) then
    raise exception 'Categoria inválida.' using errcode = '42501';
  end if;
  if tg_table_name = 'bills' then
    if new.card_id is not null and not exists (
      select 1 from financas.cards c where c.id = new.card_id and c.owner_id = new.owner_id) then
      raise exception 'Cartão inválido.' using errcode = '42501';
    end if;
    if new.payer_id is not null and not exists (
      select 1 from financas.household_members m where m.user_id = new.payer_id and m.household_id = new.household_id) then
      raise exception 'Pagador inválido.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger b_budgets_refs before insert or update on financas.budgets
  for each row execute function financas_private.check_plan_refs();
create trigger b_bills_refs before insert or update on financas.bills
  for each row execute function financas_private.check_plan_refs();

-- Filhas herdam casa, escopo e dono do pai (nunca do cliente).
create or replace function financas_private.copy_parent_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'bill_payments' then
    select b.household_id, b.scope, b.owner_id into new.household_id, new.scope, new.owner_id
      from financas.bills b where b.id = new.bill_id;
  else
    select g.household_id, g.scope, g.owner_id into new.household_id, new.scope, new.owner_id
      from financas.goals g where g.id = new.goal_id;
  end if;
  if new.household_id is null then
    raise exception 'Item não encontrado.' using errcode = '42501';
  end if;
  new.created_by := auth.uid();
  return new;
end $$;
create trigger bill_payments_scope before insert or update on financas.bill_payments
  for each row execute function financas_private.copy_parent_scope();
create trigger goal_contributions_scope before insert or update on financas.goal_contributions
  for each row execute function financas_private.copy_parent_scope();

-- ----------------------------------------------------------------------------
revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;

revoke all on financas.budgets, financas.bills, financas.bill_payments, financas.goals, financas.goal_contributions from anon, authenticated;
grant select, insert, update, delete on financas.budgets, financas.bills, financas.goals to authenticated;
grant select, insert, delete on financas.bill_payments, financas.goal_contributions to authenticated;

alter table financas.budgets            enable row level security;
alter table financas.bills              enable row level security;
alter table financas.bill_payments      enable row level security;
alter table financas.goals              enable row level security;
alter table financas.goal_contributions enable row level security;

do $$
declare t text;
begin
  foreach t in array array['budgets', 'bills', 'goals', 'bill_payments', 'goal_contributions'] loop
    execute format('create policy %1$s_select on financas.%1$s for select to authenticated
      using (financas_private.can_read_scoped(scope, household_id, owner_id))', t);
    execute format('create policy %1$s_insert on financas.%1$s for insert to authenticated
      with check (financas_private.can_edit_scoped(scope, household_id, owner_id))', t);
    execute format('create policy %1$s_delete on financas.%1$s for delete to authenticated
      using (financas_private.can_edit_scoped(scope, household_id, owner_id))', t);
  end loop;
  foreach t in array array['budgets', 'bills', 'goals'] loop
    execute format('create policy %1$s_update on financas.%1$s for update to authenticated
      using (financas_private.can_edit_scoped(scope, household_id, owner_id))
      with check (financas_private.can_edit_scoped(scope, household_id, owner_id))', t);
  end loop;
end $$;
