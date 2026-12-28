-- =============================================================================
-- Lembretes no celular (Web Push). Sem valores na notificação.
-- push_subscriptions: os aparelhos de cada pessoa (só o dono lê e grava).
-- financas_private.push_config: chaves VAPID e o segredo do agendamento, criados no servidor pela própria
-- função de lembretes; nenhum deles passa pelo navegador, pelo código ou pelo Git.
-- Extensões pg_cron e pg_net: autorizadas pelo Eduardo (projeto compartilhado "Pessoal").
-- =============================================================================

create table financas.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh     text not null check (length(p256dh) between 20 and 200),
  auth       text not null check (length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);

create or replace function financas_private.set_push_owner()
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
  return new;
end $$;

create trigger a_push_subscriptions_owner before insert or update on financas.push_subscriptions
  for each row execute function financas_private.set_push_owner();

revoke all on financas.push_subscriptions from anon, authenticated;
grant select, insert, delete on financas.push_subscriptions to authenticated;
alter table financas.push_subscriptions enable row level security;

create policy push_subscriptions_select on financas.push_subscriptions for select to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy push_subscriptions_insert on financas.push_subscriptions for insert to authenticated
  with check (owner_id = (select auth.uid()) and financas_private.mfa_ok());
create policy push_subscriptions_delete on financas.push_subscriptions for delete to authenticated
  using (owner_id = (select auth.uid()) and financas_private.mfa_ok());

-- Configuração só do servidor (o esquema financas_private não é exposto pela API)
create table financas_private.push_config (
  id            boolean primary key default true check (id),
  vapid_public  text,
  vapid_private text,
  cron_secret   text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into financas_private.push_config default values;
revoke all on financas_private.push_config from public, anon, authenticated;
alter table financas_private.push_config enable row level security;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Agenda a função de lembretes às 8h de Brasília (11h UTC). Chamada uma vez por ambiente, no SQL Editor:
--   select financas_private.schedule_reminders('https://<projeto>.supabase.co/functions/v1/financas-lembretes');
create or replace function financas_private.schedule_reminders(url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/financas-lembretes$' then
    raise exception 'Endereço inválido.' using errcode = '22023';
  end if;
  perform cron.schedule('financas-lembretes', '0 11 * * *', format(
    $job$select net.http_post(url := %L, headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select cron_secret from financas_private.push_config)), body := '{"action":"send"}'::jsonb)$job$, url));
end $$;

-- Funções auxiliares: só as de permissão podem ser chamadas pelo app
revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;
