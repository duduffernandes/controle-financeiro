-- =============================================================================
-- Fase 8 — Categorias em dois níveis (grupo › subcategoria), com ícone e cor.
-- Só toca os schemas financas e financas_private. Nenhum id muda; nada é apagado.
-- =============================================================================

alter table financas.categories
  add column parent_id uuid references financas.categories (id) on delete restrict,
  add column icon  text not null default 'dots',
  add column color text not null default 'slate';

alter table financas.categories
  add constraint categories_icon_check check (icon in (
    'house','cart','utensils','car','heart','sparkles','bag','plane','tv','book','paw',
    'percent','receipt','gift','dots','briefcase','trendingUp','wallet')),
  add constraint categories_color_check check (color in (
    'blue','green','orange','purple','cyan','pink','red','amber','teal','indigo','slate','lime')),
  add constraint categories_not_self check (parent_id is distinct from id);

-- O nome passa a ser único dentro do mesmo pai (sem diferenciar maiúsculas)
alter table financas.categories drop constraint categories_household_id_kind_name_key;
create unique index categories_unique_name on financas.categories
  (household_id, kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index categories_parent on financas.categories (parent_id);

-- Pai da mesma casa e do mesmo tipo; no máximo dois níveis.
create or replace function financas_private.check_category_parent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_parent financas.categories%rowtype;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into v_parent from financas.categories where id = new.parent_id;
  if not found or v_parent.household_id <> new.household_id then
    raise exception 'Grupo inválido para esta categoria.' using errcode = '23514';
  end if;
  if v_parent.kind <> new.kind then
    raise exception 'O grupo precisa ser do mesmo tipo (gasto ou receita).' using errcode = '23514';
  end if;
  if v_parent.parent_id is not null then
    raise exception 'Só existem dois níveis: grupo e subcategoria.' using errcode = '23514';
  end if;
  if exists (select 1 from financas.categories c where c.parent_id = new.id) then
    raise exception 'Um grupo com subcategorias não pode virar subcategoria.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger b_categories_parent before insert or update of parent_id, kind, household_id
  on financas.categories for each row execute function financas_private.check_category_parent();

-- -----------------------------------------------------------------------------
-- Lista padrão. Idempotente: cria só o que falta; nunca renomeia nem apaga.
-- -----------------------------------------------------------------------------
create or replace function financas_private.seed_default_categories(p_household uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g record;
  v_group uuid;
  v_sub text;
begin
  for g in
    select * from (values
      ('Moradia', 'expense', 10, 'house', 'purple',
        array['Aluguel ou financiamento','Condomínio','Energia','Água','Gás','Internet e telefone','Manutenção','Itens para casa']),
      ('Alimentação', 'expense', 20, 'utensils', 'orange', array['Mercado','Restaurantes','Delivery','Padaria e lanches']),
      ('Transporte', 'expense', 30, 'car', 'blue',
        array['Combustível','App e táxi','Transporte público','Estacionamento e pedágio','Manutenção do carro','IPVA e seguro']),
      ('Saúde', 'expense', 40, 'heart', 'red', array['Plano de saúde','Farmácia','Consultas e exames','Academia e esporte']),
      ('Cuidados pessoais', 'expense', 50, 'sparkles', 'pink', array['Beleza','Roupas e acessórios']),
      ('Compras', 'expense', 60, 'bag', 'indigo', array['Eletrônicos','Compras online','Presentes']),
      ('Lazer e viagens', 'expense', 70, 'plane', 'teal', array['Viagens','Cinema e shows','Bares','Hobbies']),
      ('Assinaturas', 'expense', 80, 'tv', 'cyan', array['Streaming','Apps e serviços digitais']),
      ('Educação', 'expense', 90, 'book', 'amber', array['Cursos','Escola','Livros']),
      ('Pets', 'expense', 100, 'paw', 'lime', array['Ração','Veterinário','Banho e tosa']),
      ('Financeiro', 'expense', 110, 'percent', 'slate', array['Tarifas bancárias','Juros e multas','Anuidade','IOF']),
      ('Impostos', 'expense', 120, 'receipt', 'slate', array['Imposto de Renda','IPTU','Outros impostos']),
      ('Doações', 'expense', 130, 'gift', 'pink', array[]::text[]),
      ('Outros', 'expense', 900, 'dots', 'slate', array[]::text[]),
      ('Salário', 'income', 10, 'briefcase', 'green', array[]::text[]),
      ('Renda extra', 'income', 20, 'trendingUp', 'green', array[]::text[]),
      ('Rendimentos', 'income', 30, 'trendingUp', 'teal', array[]::text[]),
      ('Presentes recebidos', 'income', 40, 'gift', 'green', array[]::text[]),
      ('Outras receitas', 'income', 900, 'wallet', 'green', array[]::text[])
    ) as t(name, kind, ord, icon, color, subs)
  loop
    select id into v_group from financas.categories
      where household_id = p_household and kind = g.kind and parent_id is null and lower(name) = lower(g.name);
    if v_group is null then
      insert into financas.categories (household_id, name, kind, sort_order, icon, color)
        values (p_household, g.name, g.kind, g.ord, g.icon, g.color) returning id into v_group;
    end if;
    foreach v_sub in array g.subs loop
      if not exists (select 1 from financas.categories
          where household_id = p_household and kind = g.kind and parent_id = v_group and lower(name) = lower(v_sub)) then
        insert into financas.categories (household_id, name, kind, sort_order, icon, color, parent_id)
          values (p_household, v_sub, g.kind, 100, g.icon, g.color, v_group);
      end if;
    end loop;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Migra uma casa da lista antiga para a nova. Renomeia e move; nunca apaga.
-- Pode rodar várias vezes (não muda nada na segunda).
-- -----------------------------------------------------------------------------
create or replace function financas_private.migrate_categories_v2(p_household uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_parent uuid;
begin
  -- 1) Renomeia (só se o nome novo ainda não existir no mesmo nível)
  for r in select * from (values
      ('Restaurantes e delivery', 'Restaurantes'),
      ('Tarifas e juros', 'Tarifas bancárias'),
      ('Lazer', 'Lazer e viagens')) as t(old_name, new_name)
  loop
    update financas.categories c set name = r.new_name
      where c.household_id = p_household and c.kind = 'expense' and c.parent_id is null and c.name = r.old_name
        and not exists (select 1 from financas.categories d where d.household_id = p_household and d.kind = 'expense'
                          and d.parent_id is null and lower(d.name) = lower(r.new_name));
  end loop;

  -- 2) Garante os grupos que vão receber categorias antigas
  insert into financas.categories (household_id, name, kind, sort_order, icon, color)
    select p_household, t.name, 'expense', t.ord, t.icon, t.color
    from (values ('Alimentação', 20, 'utensils', 'orange'), ('Financeiro', 110, 'percent', 'slate')) as t(name, ord, icon, color)
    where not exists (select 1 from financas.categories c where c.household_id = p_household and c.kind = 'expense'
                        and c.parent_id is null and lower(c.name) = lower(t.name));

  -- 3) Move as antigas (que estão como grupo, sem filhas) para dentro do grupo certo
  for r in select * from (values
      ('Mercado', 'Alimentação'), ('Restaurantes', 'Alimentação'), ('Tarifas bancárias', 'Financeiro')) as t(name, grp)
  loop
    select id into v_parent from financas.categories
      where household_id = p_household and kind = 'expense' and parent_id is null and name = r.grp;
    continue when v_parent is null;
    update financas.categories o set parent_id = v_parent, icon = g.icon, color = g.color
      from financas.categories g
      where g.id = v_parent and o.household_id = p_household and o.kind = 'expense' and o.parent_id is null
        and o.name = r.name
        and not exists (select 1 from financas.categories k where k.parent_id = o.id)
        and not exists (select 1 from financas.categories s where s.parent_id = v_parent and lower(s.name) = lower(r.name));
  end loop;

  -- 3b) Cria o resto da lista padrão que falta
  perform financas_private.seed_default_categories(p_household);

  -- 4) Ícone e cor dos grupos conhecidos que ainda estão no padrão
  update financas.categories c set icon = t.icon, color = t.color
    from (values
      ('Moradia','house','purple'), ('Alimentação','utensils','orange'), ('Transporte','car','blue'),
      ('Saúde','heart','red'), ('Cuidados pessoais','sparkles','pink'), ('Compras','bag','indigo'),
      ('Lazer e viagens','plane','teal'), ('Assinaturas','tv','cyan'), ('Educação','book','amber'),
      ('Pets','paw','lime'), ('Financeiro','percent','slate'), ('Impostos','receipt','slate'),
      ('Doações','gift','pink'), ('Salário','briefcase','green'), ('Outras receitas','wallet','green')
    ) as t(name, icon, color)
    where c.household_id = p_household and c.parent_id is null and c.name = t.name
      and c.icon = 'dots' and c.color = 'slate';
end $$;

select financas_private.migrate_categories_v2(id) from financas.households;

-- Funções auxiliares: só as de permissão podem ser chamadas pelo app
revoke all on all functions in schema financas_private from public, anon, authenticated;
grant execute on function
  financas_private.my_household_id(), financas_private.mfa_ok(), financas_private.is_member_of(uuid),
  financas_private.is_admin(), financas_private.can_read_user_data(uuid), financas_private.can_edit_user_data(uuid),
  financas_private.can_read_scoped(text, uuid, uuid), financas_private.can_edit_scoped(text, uuid, uuid)
to authenticated;
