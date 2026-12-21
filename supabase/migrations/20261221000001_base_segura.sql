-- =============================================================================
-- Fase 1 — Base segura
-- Casa (household), membros, perfis e permissões entre os dois membros.
--
-- Princípios:
--   * RLS ativado em todas as tabelas; sem política = acesso negado.
--   * Nenhuma política de INSERT/DELETE em household_members: ninguém entra na
--     casa pelo cliente. A casa é criada só por private.bootstrap_household(),
--     executada no SQL Editor do painel (papel postgres).
--   * Funções auxiliares ficam no esquema "private", que a API não expõe.
--   * Quem tem segundo fator (TOTP) verificado precisa de sessão aal2.
--   * Ler/editar dados pessoais de OUTRA pessoa exige sempre aal2 e uma
--     permissão explícita em access_grants, que só o administrador altera.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Funções novas não ficam executáveis por qualquer papel por padrão.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon;

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 80),
  created_at  timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null unique references auth.users (id) on delete cascade,
  role         text not null check (role in ('admin', 'member')),
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.profiles (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  household_id  uuid not null references public.households (id) on delete cascade,
  display_name  text not null check (length(display_name) between 1 and 40),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Quem (grantee) pode ver/editar os dados pessoais de quem (owner).
create table public.access_grants (
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id     uuid not null references auth.users (id) on delete cascade,
  grantee_id   uuid not null references auth.users (id) on delete cascade,
  can_read     boolean not null default false,
  can_edit     boolean not null default false,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references auth.users (id) on delete set null,
  primary key (owner_id, grantee_id),
  check (owner_id <> grantee_id),
  check (not can_edit or can_read)
);

-- -----------------------------------------------------------------------------
-- Funções auxiliares (security definer, search_path vazio)
-- -----------------------------------------------------------------------------
create or replace function private.my_household_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_members m where m.user_id = auth.uid()
$$;

-- Se a pessoa ativou o segundo fator, a sessão precisa ser aal2.
create or replace function private.mfa_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      )
$$;

create or replace function private.is_member_of(target_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and private.mfa_ok()
     and exists (
       select 1 from public.household_members m
       where m.user_id = auth.uid() and m.household_id = target_household
     )
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.mfa_ok()
     and exists (
       select 1 from public.household_members m
       where m.user_id = auth.uid() and m.role = 'admin'
     )
$$;

-- Usadas pelas tabelas pessoais (Fase 2 em diante).
create or replace function private.can_read_user_data(owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    (owner = auth.uid() and private.mfa_ok())
    or (
      coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      and exists (
        select 1
        from public.access_grants g
        join public.household_members mo on mo.user_id = g.owner_id   and mo.household_id = g.household_id
        join public.household_members mg on mg.user_id = g.grantee_id and mg.household_id = g.household_id
        where g.owner_id = owner and g.grantee_id = auth.uid() and g.can_read
      )
    )
  )
$$;

create or replace function private.can_edit_user_data(owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    (owner = auth.uid() and private.mfa_ok())
    or (
      coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      and exists (
        select 1
        from public.access_grants g
        join public.household_members mo on mo.user_id = g.owner_id   and mo.household_id = g.household_id
        join public.household_members mg on mg.user_id = g.grantee_id and mg.household_id = g.household_id
        where g.owner_id = owner and g.grantee_id = auth.uid() and g.can_edit
      )
    )
  )
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function
  private.my_household_id(), private.mfa_ok(), private.is_member_of(uuid),
  private.is_admin(), private.can_read_user_data(uuid), private.can_edit_user_data(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios de tabela (defesa em profundidade, além do RLS)
-- -----------------------------------------------------------------------------
revoke all on public.households, public.household_members, public.profiles, public.access_grants
  from anon, authenticated;
grant select on public.households, public.household_members, public.profiles, public.access_grants
  to authenticated;
grant update (display_name) on public.profiles to authenticated;

alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.profiles          enable row level security;
alter table public.access_grants     enable row level security;

-- -----------------------------------------------------------------------------
-- Políticas
-- -----------------------------------------------------------------------------
create policy households_select on public.households
  for select to authenticated using (private.is_member_of(id));

create policy members_select on public.household_members
  for select to authenticated using (private.is_member_of(household_id));

create policy profiles_select on public.profiles
  for select to authenticated using (private.is_member_of(household_id));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (user_id = auth.uid() and private.is_member_of(household_id))
  with check (user_id = auth.uid() and private.is_member_of(household_id));

-- Os dois veem as permissões vigentes (transparência).
create policy grants_select on public.access_grants
  for select to authenticated using (private.is_member_of(household_id));

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- RPC: administrador altera permissões (exige aal2)
-- -----------------------------------------------------------------------------
create or replace function public.set_access_grant(
  p_owner uuid, p_grantee uuid, p_can_read boolean, p_can_edit boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' or not private.is_admin() then
    raise exception 'Somente o administrador, com verificação em duas etapas, altera permissões.'
      using errcode = '42501';
  end if;
  if p_owner = p_grantee then
    raise exception 'Dono e destinatário precisam ser pessoas diferentes.' using errcode = '22023';
  end if;
  v_household := private.my_household_id();
  if (select count(*) from public.household_members m
      where m.household_id = v_household and m.user_id in (p_owner, p_grantee)) <> 2 then
    raise exception 'As duas pessoas precisam ser da sua casa.' using errcode = '42501';
  end if;

  insert into public.access_grants as g
    (household_id, owner_id, grantee_id, can_read, can_edit, updated_at, updated_by)
  values (v_household, p_owner, p_grantee, p_can_read or p_can_edit, p_can_edit, now(), auth.uid())
  on conflict (owner_id, grantee_id) do update
    set can_read = excluded.can_read, can_edit = excluded.can_edit,
        updated_at = now(), updated_by = auth.uid();
end $$;

revoke all on function public.set_access_grant(uuid, uuid, boolean, boolean) from public, anon;
grant execute on function public.set_access_grant(uuid, uuid, boolean, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- RPC: ping para manter o projeto ativo. Não lê nem revela dados.
-- -----------------------------------------------------------------------------
create or replace function public.ping()
returns boolean language sql immutable as $$ select true $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Criação da casa: só pelo SQL Editor (papel postgres). Nunca pelo cliente.
-- Exemplo:
--   select private.bootstrap_household(
--     'Casa Fernandes Wanderley',
--     'email-do-admin@exemplo.com', 'Eduardo',
--     'email-do-membro@exemplo.com', 'Camila');
-- -----------------------------------------------------------------------------
create or replace function private.bootstrap_household(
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

  insert into public.households (name) values (p_name) returning id into v_household;
  insert into public.household_members (household_id, user_id, role) values
    (v_household, v_admin, 'admin'), (v_household, v_member, 'member');
  insert into public.profiles (user_id, household_id, display_name) values
    (v_admin, v_household, p_admin_name), (v_member, v_household, p_member_name);
  -- Padrão combinado: o administrador só VÊ os dados pessoais do membro.
  insert into public.access_grants (household_id, owner_id, grantee_id, can_read, can_edit, updated_by)
    values (v_household, v_member, v_admin, true, false, v_admin);
  return v_household;
end $$;

revoke all on function private.bootstrap_household(text, text, text, text, text)
  from public, anon, authenticated;
