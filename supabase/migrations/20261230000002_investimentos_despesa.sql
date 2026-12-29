-- Investimento entra como GASTO (o valor investido é acompanhado em outro app).
-- Novo grupo de despesa "Investimentos" na lista padrão e nas casas que já existem. Não apaga nada.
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
      ('Investimentos', 'expense', 125, 'trendingUp', 'green', array[]::text[]),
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

select financas_private.seed_default_categories(id) from financas.households;
