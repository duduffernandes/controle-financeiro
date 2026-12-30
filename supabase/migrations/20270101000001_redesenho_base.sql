-- Redesenho: preferências por login (clima, avisos, última cópia) e uso das regras de importação.
-- Nada financeiro. Só toca os schemas financas e financas_private.

alter table financas.user_preferences
  add column weather_city   text check (weather_city is null or length(weather_city) between 1 and 80),
  add column muted_notices  text[] not null default '{}' check (cardinality(muted_notices) <= 30),
  add column seen_notices   text[] not null default '{}' check (cardinality(seen_notices) <= 300),
  add column last_backup_at timestamptz;

alter table financas.user_preferences drop constraint user_preferences_dismissed_check;
alter table financas.user_preferences add constraint user_preferences_dismissed_check check (cardinality(dismissed) <= 500);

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
  if exists (select 1 from unnest(new.home_hidden || new.home_order || new.muted_notices) k where coalesce(length(k), 0) not between 1 and 40) then
    raise exception 'Chave inválida.' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.dismissed || new.seen_notices) k where coalesce(length(k), 0) not between 1 and 80) then
    raise exception 'Chave inválida.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Uso das regras: o próprio dono atualiza ao importar ou aplicar (políticas de category_rules já valem)
alter table financas.category_rules
  add column use_count    integer not null default 0 check (use_count >= 0),
  add column last_used_at timestamptz;

-- Funções auxiliares: só as de permissão podem ser chamadas pelo app
revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;
