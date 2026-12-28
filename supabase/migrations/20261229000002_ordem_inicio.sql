-- Ordem dos blocos do Início, por login (só a própria pessoa lê e grava). Não guarda valor financeiro.
-- Só toca os schemas financas e financas_private.

alter table financas.user_preferences
  add column home_order text[] not null default '{}' check (cardinality(home_order) <= 30);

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
