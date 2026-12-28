-- =============================================================================
-- Fase 6 — Sugestões de economia: o que cada pessoa decidiu sobre cada sugestão.
-- As sugestões em si são calculadas no navegador; aqui fica só a decisão (pessoal).
-- =============================================================================

create table financas.suggestion_actions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references financas.households (id) on delete cascade,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Visão em que a sugestão apareceu: Meu ou Casa
  view          text not null check (view in ('personal', 'household')),
  key           text not null check (length(key) between 1 and 300),
  status        text not null check (status in ('doing', 'snoozed', 'ignored')),
  snoozed_until date,
  -- Para medir a economia realizada de "vou fazer"
  title         text not null check (length(title) between 1 and 200),
  baseline_cents bigint check (baseline_cents is null or abs(baseline_cents) < 100000000000),
  estimate_cents bigint check (estimate_cents is null or abs(estimate_cents) < 100000000000),
  target        jsonb not null default '{"type":"none"}' check (jsonb_typeof(target) = 'object' and length(target::text) <= 2000),
  started_on    date not null,
  created_at    timestamptz not null default now(),
  unique (owner_id, view, key),
  check (status <> 'snoozed' or snoozed_until is not null)
);

-- Dono = quem decidiu (sempre eu); casa preenchida pelo servidor
create or replace function financas_private.set_suggestion_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.owner_id <> old.owner_id or new.household_id <> old.household_id or new.view <> old.view or new.key <> old.key then
      raise exception 'Não é possível trocar o dono ou a sugestão.' using errcode = '42501';
    end if;
    return new;
  end if;
  new.owner_id := auth.uid();
  select m.household_id into new.household_id from financas.household_members m where m.user_id = auth.uid();
  if new.household_id is null then
    raise exception 'É preciso fazer parte de uma casa.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger suggestion_actions_fields before insert or update on financas.suggestion_actions
  for each row execute function financas_private.set_suggestion_fields();

revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;

revoke all on financas.suggestion_actions from anon, authenticated;
grant select, insert, update, delete on financas.suggestion_actions to authenticated;
alter table financas.suggestion_actions enable row level security;

-- Só a própria pessoa (com aal2, se ativou TOTP) decide e vê as próprias decisões
create policy suggestion_actions_select on financas.suggestion_actions for select to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy suggestion_actions_insert on financas.suggestion_actions for insert to authenticated
  with check (owner_id = (select auth.uid()) and financas_private.mfa_ok() and financas_private.is_member_of(household_id));
create policy suggestion_actions_update on financas.suggestion_actions for update to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok())
  with check (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy suggestion_actions_delete on financas.suggestion_actions for delete to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok());
