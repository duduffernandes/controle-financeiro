-- =============================================================================
-- Fase 4 — Acerto 50/50 da casa
--   * household_settlements: Pix de acerto (visível aos dois membros).
--   * household_months: fechamento mensal com "foto" calculada NO SERVIDOR
--     (o cliente não consegue gravar números falsos). Depois do fechamento,
--     mudanças viram ajuste; o passado não é reescrito.
-- =============================================================================

create table public.household_settlements (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  from_id      uuid not null references auth.users (id) on delete cascade,
  to_id        uuid not null references auth.users (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents < 100000000000),
  date         date not null,
  note         text check (length(note) <= 200),
  created_by   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  check (from_id <> to_id)
);
create index household_settlements_household on public.household_settlements (household_id, date desc);

create table public.household_months (
  household_id uuid not null references public.households (id) on delete cascade,
  month        text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  -- Preenchidos pelo trigger: quanto cada membro pagou pela casa no mês, e o total
  paid         jsonb not null default '{}'::jsonb,
  total_cents  bigint not null default 0,
  closed_by    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  closed_at    timestamptz not null default now(),
  primary key (household_id, month)
);

create or replace function private.set_settlement_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  select m.household_id into v_household from public.household_members m where m.user_id = new.created_by;
  if v_household is null then
    raise exception 'Você não faz parte de uma casa.' using errcode = '42501';
  end if;
  new.household_id := v_household;
  if (select count(*) from public.household_members m
      where m.household_id = v_household and m.user_id in (new.from_id, new.to_id)) <> 2 then
    raise exception 'O acerto precisa ser entre os membros da casa.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger household_settlements_fields before insert on public.household_settlements
  for each row execute function private.set_settlement_fields();

create or replace function private.snapshot_household_month()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
  v_start date;
begin
  new.closed_by := auth.uid();
  new.closed_at := now();
  select m.household_id into v_household from public.household_members m where m.user_id = new.closed_by;
  if v_household is null then
    raise exception 'Você não faz parte de uma casa.' using errcode = '42501';
  end if;
  new.household_id := v_household;
  v_start := to_date(new.month || '-01', 'YYYY-MM-DD');
  if v_start >= date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date then
    raise exception 'Só dá para fechar um mês que já terminou.' using errcode = '22023';
  end if;
  select
    coalesce((select jsonb_object_agg(p.user_id::text, p.cents) from (
      select m.user_id, coalesce(sum(h.amount_cents), 0)::bigint as cents
      from public.household_members m
      left join public.household_expenses h
        on h.paid_by = m.user_id and h.household_id = v_household
       and h.date >= v_start and h.date < (v_start + interval '1 month')::date
      where m.household_id = v_household
      group by m.user_id) p), '{}'::jsonb),
    coalesce((select sum(h.amount_cents) from public.household_expenses h
      where h.household_id = v_household and h.date >= v_start
        and h.date < (v_start + interval '1 month')::date), 0)
  into new.paid, new.total_cents;
  return new;
end $$;
create trigger household_months_snapshot before insert on public.household_months
  for each row execute function private.snapshot_household_month();

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.my_household_id(), private.mfa_ok(), private.is_member_of(uuid),
  private.is_admin(), private.can_read_user_data(uuid), private.can_edit_user_data(uuid)
to authenticated;

revoke all on public.household_settlements, public.household_months from anon, authenticated;
grant select, insert, delete on public.household_settlements, public.household_months to authenticated;

alter table public.household_settlements enable row level security;
alter table public.household_months      enable row level security;

create policy settlements_select on public.household_settlements for select to authenticated
  using (private.is_member_of(household_id));
create policy settlements_insert on public.household_settlements for insert to authenticated
  with check (created_by = auth.uid() and private.is_member_of(household_id));
-- Desfazer: só quem registrou
create policy settlements_delete on public.household_settlements for delete to authenticated
  using (created_by = auth.uid() and private.is_member_of(household_id));

create policy months_select on public.household_months for select to authenticated
  using (private.is_member_of(household_id));
create policy months_insert on public.household_months for insert to authenticated
  with check (closed_by = auth.uid() and private.is_member_of(household_id));
-- Reabrir só por quem fechou e só nas primeiras 24 horas (desfazer um engano)
create policy months_delete on public.household_months for delete to authenticated
  using (closed_by = auth.uid() and private.is_member_of(household_id) and closed_at > now() - interval '1 day');
