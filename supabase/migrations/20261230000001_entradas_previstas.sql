-- =============================================================================
-- Entradas previstas (salário, freelas...) e sugestões recusadas ("Agora não").
-- income_plans: pessoal (owner_id), mesmas regras das contas: lê quem pode ler os dados do dono;
-- grava quem pode editar. user_preferences.dismissed: chaves de sugestões que a pessoa dispensou.
-- Só toca os schemas financas e financas_private.
-- =============================================================================

create table financas.income_plans (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references financas.households (id) on delete cascade,
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  description  text not null check (length(btrim(description)) between 1 and 80),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000000),
  varies       boolean not null default false,
  day          smallint not null check (day between 1 and 31),
  account_id   uuid references financas.accounts (id) on delete set null,
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index income_plans_owner on financas.income_plans (owner_id);

-- Dono = quem cria (ou a pessoa cujos dados ele pode editar, conferido pela política). Casa do dono.
create trigger a_income_plans_owner before insert or update on financas.income_plans
  for each row execute function financas_private.set_owner_household();

create or replace function financas_private.check_income_plan_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_id is not null and not exists (
    select 1 from financas.accounts a where a.id = new.account_id and a.owner_id = new.owner_id) then
    raise exception 'Conta inválida.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger b_income_plans_refs before insert or update on financas.income_plans
  for each row execute function financas_private.check_income_plan_refs();

revoke all on financas.income_plans from anon, authenticated;
grant select, insert, update, delete on financas.income_plans to authenticated;
alter table financas.income_plans enable row level security;

create policy income_plans_select on financas.income_plans for select to authenticated
  using (financas_private.can_read_user_data(owner_id));
create policy income_plans_insert on financas.income_plans for insert to authenticated
  with check (financas_private.can_edit_user_data(owner_id));
create policy income_plans_update on financas.income_plans for update to authenticated
  using (financas_private.can_edit_user_data(owner_id)) with check (financas_private.can_edit_user_data(owner_id));
create policy income_plans_delete on financas.income_plans for delete to authenticated
  using (financas_private.can_edit_user_data(owner_id));

-- Sugestões dispensadas (entradas previstas, contas fixas). Só chaves, nenhum valor.
alter table financas.user_preferences
  add column dismissed text[] not null default '{}' check (cardinality(dismissed) <= 200);

create or replace function financas_private.set_preferences_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'Não é possível trocar o dono.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
  end if;
  if not exists (select 1 from financas.household_members m where m.user_id = new.owner_id) then
    raise exception 'É preciso fazer parte de uma casa.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(new.home_hidden || new.home_order) k where length(k) not between 1 and 40) then
    raise exception 'Chave inválida.' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.dismissed) k where coalesce(length(k), 0) not between 1 and 80) then
    raise exception 'Chave inválida.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Funções auxiliares: só as de permissão podem ser chamadas pelo app
revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;
