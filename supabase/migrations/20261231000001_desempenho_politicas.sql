-- Desempenho (avisos do Supabase): auth.uid() dentro de (select ...) é calculado uma vez por consulta, não a cada linha.
-- As regras são exatamente as mesmas; só muda a forma de escrever. Toca só o schema financas.

alter policy profiles_update_own on financas.profiles
  using (user_id = (select auth.uid()) and financas_private.is_member_of(household_id))
  with check (user_id = (select auth.uid()) and financas_private.is_member_of(household_id));

alter policy comments_insert on financas.expense_comments
  with check (author_id = (select auth.uid()) and financas_private.is_member_of(household_id));
alter policy comments_delete on financas.expense_comments
  using (author_id = (select auth.uid()) and financas_private.is_member_of(household_id));

alter policy settlements_insert on financas.household_settlements
  with check (created_by = (select auth.uid()) and financas_private.is_member_of(household_id));
alter policy settlements_delete on financas.household_settlements
  using (created_by = (select auth.uid()) and financas_private.is_member_of(household_id));

alter policy months_insert on financas.household_months
  with check (closed_by = (select auth.uid()) and financas_private.is_member_of(household_id));
alter policy months_delete on financas.household_months
  using (closed_by = (select auth.uid()) and financas_private.is_member_of(household_id) and closed_at > now() - interval '1 day');

-- Índices para as buscas mais comuns: lançamentos por conta, por cartão e por categoria; aportes por meta.
create index if not exists transactions_account_id_idx on financas.transactions (account_id);
create index if not exists transactions_card_id_idx on financas.transactions (card_id);
create index if not exists transactions_category_id_idx on financas.transactions (category_id);
create index if not exists goal_contributions_goal_id_idx on financas.goal_contributions (goal_id);
