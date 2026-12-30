-- =====================================================================
-- EasyCARe — DADOS DE DEMONSTRAÇÃO (somente ambiente local/desenvolvimento)
-- Executado por `supabase db reset`. NÃO é aplicado por `supabase db push`.
-- Tudo aqui é marcado com is_demo = true e aparece com selo "DEMO".
-- Os intervalos abaixo são EXEMPLOS para demonstrar o cálculo, não
-- recomendações de fabricante.
-- Login: demo@easycare.local / Demo12345678
-- =====================================================================
-- marca os registros demo logo após criá-los (gatilho de imutabilidade desligado só aqui)
alter table public.maintenance_records disable trigger trg_records_immutable;

do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_org uuid;
  v_car uuid; v_moto uuid;
  v_oil uuid; v_filter uuid; v_pads uuid; v_chain uuid;
  v_rec uuid;
begin
  if exists (select 1 from auth.users where id = v_user) then return; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'demo@easycare.local',
          crypt('Demo12345678', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
          '{"full_name":"Conta Demonstração","terms_version":"demo"}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_user, v_user::text, jsonb_build_object('sub', v_user::text, 'email', 'demo@easycare.local'), 'email', now(), now(), now());

  update public.profiles set is_demo = true where id = v_user;
  select id into v_org from public.organizations where owner_id = v_user;
  update public.organizations set is_demo = true, name = 'Garagem Demo' where id = v_org;

  select id into v_oil from public.maintenance_catalog where code = 'engine_oil';
  select id into v_filter from public.maintenance_catalog where code = 'oil_filter';
  select id into v_pads from public.maintenance_catalog where code = 'brake_pads';
  select id into v_chain from public.maintenance_catalog where code = 'motorcycle_chain_kit';

  insert into public.vehicles (org_id, created_by, vehicle_type, make_name, model_name, version_name, manufacture_year, model_year,
     engine, fuel, transmission, category, plate, current_km, current_km_updated_at, weekly_km_avg, usage_type, is_demo, notes)
  values (v_org, v_user, 'car', 'Exemplo', 'Hatch Demo', '1.0 Flex', 2021, 2022, '1.0', 'flex', 'manual', 'Hatch', 'DEM0A01',
          48200, now() - interval '3 days', 400, 'mixed', true, 'Veículo fictício para demonstração.')
  returning id into v_car;
  insert into public.vehicles (org_id, created_by, vehicle_type, make_name, model_name, manufacture_year, model_year,
     engine, fuel, transmission, category, plate, current_km, current_km_updated_at, weekly_km_avg, usage_type, is_demo)
  values (v_org, v_user, 'motorcycle', 'Exemplo', 'Moto Demo 160', 2023, 2023, '160 cc', 'flex', 'manual', 'Street', 'DEM0B02',
          15100, now() - interval '1 day', 150, 'urban', true)
  returning id into v_moto;

  -- intervalos de EXEMPLO (escopo do veículo, fonte = usuário)
  insert into public.maintenance_intervals (catalog_id, vehicle_id, km_interval, months_interval, source_type, confidence, technical_notes, created_by) values
    (v_oil,    v_car,  10000, 12, 'user_defined', 'low', 'DEMO: valor ilustrativo, não é recomendação do fabricante', v_user),
    (v_filter, v_car,  10000, 12, 'user_defined', 'low', 'DEMO: valor ilustrativo', v_user),
    (v_pads,   v_car,  30000, null, 'user_defined', 'low', 'DEMO: valor ilustrativo', v_user),
    (v_oil,    v_moto, 3000,  6,  'user_defined', 'low', 'DEMO: valor ilustrativo', v_user),
    (v_chain,  v_moto, 15000, null, 'user_defined', 'low', 'DEMO: valor ilustrativo', v_user);

  perform set_config('request.jwt.claim.sub', v_user::text, true);
  v_rec := public.record_maintenance(v_car, 'Troca de óleo e filtro (demo)', (current_date - 160), 38900, 'workshop',
            array[v_oil, v_filter], 'Oficina Exemplo', 9000, 21000, 'Registro fictício de demonstração.', null,
            '[{"name":"Filtro de óleo","brand":"Marca Exemplo","reference":"EX-001","warranty_months":3}]');
  update public.maintenance_records set is_demo = true where id = v_rec;
  v_rec := public.record_maintenance(v_car, 'Pastilhas dianteiras (demo)', (current_date - 400), 22000, 'workshop',
            array[v_pads], 'Oficina Exemplo', 12000, 18000, null, null, '[]');
  update public.maintenance_records set is_demo = true where id = v_rec;
  v_rec := public.record_maintenance(v_moto, 'Troca de óleo (demo)', (current_date - 70), 12600, 'self',
            array[v_oil], null, 0, 4500, 'Feito em casa.', null, '[]');
  update public.maintenance_records set is_demo = true where id = v_rec;
  -- Oficina de demonstração (aprovada) da própria conta demo, para explorar o módulo Oficina
  insert into public.workshops (id, name, phone, city, state, district, description, specialties, vehicle_types, status, is_demo, created_by)
  values ('22222222-2222-4222-8222-222222222222', 'Oficina Demo (exemplo)', '(11) 0000-0000', 'São Paulo', 'SP', 'Centro',
          'Oficina fictícia para demonstração. Não é um estabelecimento real.', '{mecânica geral,freios,motos}', '{car,motorcycle,pickup}',
          'approved', true, v_user);
  insert into public.workshop_employees (workshop_id, user_id, role) values ('22222222-2222-4222-8222-222222222222', v_user, 'owner');
  insert into public.workshop_services (workshop_id, catalog_id, name, description, duration_minutes) values
    ('22222222-2222-4222-8222-222222222222', v_oil, 'Troca de óleo (demo)', 'Exemplo de serviço; preço sob orçamento.', 45),
    ('22222222-2222-4222-8222-222222222222', v_pads, 'Revisão de freios (demo)', 'Exemplo de serviço; preço sob orçamento.', 90);
  -- Prazos de demonstração (datas fictícias, relativas a hoje)
  insert into public.vehicle_deadlines (vehicle_id, org_id, kind, title, due_on, notes) values
    (v_car, v_org, 'licensing', 'Licenciamento (demo)', current_date + 18, 'Data fictícia de demonstração.'),
    (v_car, v_org, 'insurance', 'Seguro (demo)', current_date + 120, 'Data fictícia de demonstração.'),
    (v_moto, v_org, 'ipva', 'IPVA (demo)', current_date + 5, 'Data fictícia de demonstração.');
  -- Abastecimentos de demonstração (valores fictícios)
  insert into public.fuel_logs (vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents, full_tank, station, notes) values
    (v_car, v_org, current_date - 40, 46900, 'gasoline', 38.000, 22800, true, 'Posto Demo', 'Valores fictícios de demonstração.'),
    (v_car, v_org, current_date - 25, 47380, 'gasoline', 40.000, 24400, true, 'Posto Demo', 'Valores fictícios de demonstração.'),
    (v_car, v_org, current_date - 10, 47860, 'ethanol', 42.500, 18700, true, 'Posto Demo', 'Valores fictícios de demonstração.');
  perform set_config('request.jwt.claim.sub', '', true);
  -- Anúncios de demonstração: publicados só por serem is_demo, sem selo de verificação
  insert into public.vehicle_listings (vehicle_id, org_id, seller_id, title, price_cents, description, condition, city, state,
     contact_name, contact_email, show_maintenance_history, status, published_at, is_demo) values
    (v_car, v_org, v_user, 'Hatch Demo 1.0 Flex 2022 (demonstração)', 5890000,
     'Anúncio fictício para demonstração. Este veículo não existe e não está à venda.', 'good', 'São Paulo', 'SP',
     'Conta Demonstração', 'demo@easycare.local', true, 'published', now() - interval '2 days', true),
    (v_moto, v_org, v_user, 'Moto Demo 160 2023 (demonstração)', 1490000,
     'Anúncio fictício para demonstração. Este veículo não existe e não está à venda.', 'excellent', 'Campinas', 'SP',
     'Conta Demonstração', 'demo@easycare.local', true, 'published', now() - interval '1 day', true);
end $$;

alter table public.maintenance_records enable trigger trg_records_immutable;
-- Após o seed, as previsões são calculadas no primeiro acesso ou pelo job diário
-- (GET /api/cron/maintenance com Authorization: Bearer $CRON_SECRET).
