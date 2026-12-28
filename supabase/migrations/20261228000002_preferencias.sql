-- =============================================================================
-- Fase 8 — Preferências do Início, por login (o que cada pessoa escondeu).
-- Só a própria pessoa lê e grava. Não guarda nenhum valor financeiro.
-- Só toca os schemas financas e financas_private.
-- =============================================================================

create table financas.user_preferences (
  owner_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  home_hidden text[] not null default '{}' check (cardinality(home_hidden) <= 30),
  updated_at  timestamptz not null default now()
);

-- Dono = sempre quem está logado (e precisa ser da casa); dono não muda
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
  if exists (select 1 from unnest(new.home_hidden) k where length(k) not between 1 and 40) then
    raise exception 'Chave inválida.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger a_user_preferences_owner before insert or update on financas.user_preferences
  for each row execute function financas_private.set_preferences_owner();

revoke all on financas.user_preferences from anon, authenticated;
grant select, insert, update, delete on financas.user_preferences to authenticated;
alter table financas.user_preferences enable row level security;

create policy user_preferences_select on financas.user_preferences for select to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy user_preferences_insert on financas.user_preferences for insert to authenticated
  with check (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy user_preferences_update on financas.user_preferences for update to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok())
  with check (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy user_preferences_delete on financas.user_preferences for delete to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok());

-- Funções auxiliares: só as de permissão podem ser chamadas pelo app
revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;
