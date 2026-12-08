-- =====================================================================
-- EasyCARe — 0010 Dados de configuração (NÃO são dados de demonstração)
-- Planos (preços definidos pelo Admin) e catálogo de serviços.
-- O catálogo NÃO traz intervalos: eles dependem do fabricante e devem ser
-- cadastrados com fonte (manual, boletim) ou informados pelo usuário.
-- =====================================================================
insert into public.subscription_plans (code, name, description, min_vehicles, max_vehicles, max_members, storage_quota_mb, price_monthly_cents, price_yearly_cents, trial_days, sort_order, features) values
('free',      'Gratuito',  'Para quem tem até 2 veículos.',              0,  2,    1,   100, 0, 0, 0, 0,
  '{"maintenance_planning":true,"notifications":true,"history":true,"documents":true}'),
('family',    'Família',   'De 3 a 9 veículos, com membros da família.', 3,  9,    10,  1024, 0, 0, 14, 1,
  '{"maintenance_planning":true,"notifications":true,"history":true,"documents":true,"sharing":true,"expense_reports":true,"family_permissions":true}'),
('fleet',     'Frota',     'De 10 a 50 veículos para empresas.',        10, 50,   50,  5120, 0, 0, 14, 2,
  '{"maintenance_planning":true,"notifications":true,"history":true,"documents":true,"sharing":true,"expense_reports":true,"fleet_dashboard":true,"drivers":true,"report_export":true}'),
('fleet_pro', 'Frota Pro', 'A partir de 51 veículos, gestão avançada.',  51, null, null, 20480, 0, 0, 14, 3,
  '{"maintenance_planning":true,"notifications":true,"history":true,"documents":true,"sharing":true,"expense_reports":true,"fleet_dashboard":true,"drivers":true,"report_export":true,"kpis":true,"audit":true,"api":true,"priority_support":true}')
on conflict (code) do nothing;

insert into public.maintenance_catalog (code, system, name, applies_to, conditional_note, is_inspection, sort_order) values
-- Motor
('engine_oil',            'engine', 'Troca de óleo do motor', null, null, false, 10),
('oil_filter',            'engine', 'Filtro de óleo', null, null, false, 11),
('air_filter',            'engine', 'Filtro de ar do motor', null, null, false, 12),
('fuel_filter',           'engine', 'Filtro de combustível', null, null, false, 13),
('spark_plugs',           'engine', 'Velas de ignição', null, 'Motores a combustão por centelha (gasolina, etanol, flex, GNV)', false, 14),
('spark_plug_wires',      'engine', 'Cabos de vela', null, 'Quando aplicável', false, 15),
('timing_belt',           'engine', 'Correia dentada', null, 'Quando o motor utiliza correia', false, 16),
('timing_chain',          'engine', 'Corrente de comando (inspeção)', null, 'Quando o motor utiliza corrente', true, 17),
('valve_clearance',       'engine', 'Verificação de folga de válvulas', null, 'Quando recomendada pelo fabricante', true, 18),
('fuel_system_cleaning',  'engine', 'Limpeza do sistema de alimentação', null, 'Quando recomendada pelo fabricante', false, 19),
('engine_leak_inspection','engine', 'Inspeção de vazamentos', null, null, true, 20),
('motorcycle_chain_kit',  'engine', 'Kit relação (corrente, coroa e pinhão)', '{motorcycle}', 'Motos com transmissão por corrente', false, 21),
('diesel_water_separator','engine', 'Filtro separador de água (diesel)', '{pickup,van,truck,bus,car}', 'Motores diesel', false, 22),
-- Transmissão
('manual_gearbox_oil',    'transmission', 'Óleo de câmbio manual', null, 'Câmbio manual', false, 30),
('automatic_trans_fluid', 'transmission', 'Fluido de câmbio automático', null, 'Câmbio automático, CVT ou automatizado', false, 31),
('differential_oil',      'transmission', 'Óleo de diferencial', '{pickup,van,truck,bus,car}', 'Quando aplicável', false, 32),
('clutch',                'transmission', 'Embreagem', null, 'Inspeção ou substituição conforme desgaste', false, 33),
('transmission_inspection','transmission','Inspeção de componentes da transmissão', null, null, true, 34),
-- Freios
('brake_pads',            'brakes', 'Pastilhas de freio', null, null, false, 40),
('brake_discs',           'brakes', 'Discos de freio', null, null, false, 41),
('brake_fluid',           'brakes', 'Fluido de freio', null, null, false, 42),
('brake_shoes',           'brakes', 'Lonas e sapatas', null, 'Freios a tambor', false, 43),
('brake_hoses',           'brakes', 'Inspeção de mangueiras de freio', null, null, true, 44),
('abs_inspection',        'brakes', 'Inspeção do sistema ABS', null, 'Veículos com ABS', true, 45),
('air_brake_system',      'brakes', 'Sistema de freio a ar (inspeção e drenagem)', '{truck,bus}', 'Veículos com freio pneumático', true, 46),
-- Arrefecimento
('coolant',               'cooling', 'Fluido de arrefecimento', null, 'Motores refrigerados a líquido', false, 50),
('cooling_hoses',         'cooling', 'Inspeção de mangueiras do arrefecimento', null, null, true, 51),
('radiator',              'cooling', 'Radiador', null, null, true, 52),
('thermostat',            'cooling', 'Válvula termostática', null, null, false, 53),
('water_pump',            'cooling', 'Bomba d''água', null, null, false, 54),
-- Suspensão e direção
('shock_absorbers',       'suspension_steering', 'Amortecedores', null, null, false, 60),
('bushings',              'suspension_steering', 'Buchas', null, null, true, 61),
('ball_joints',           'suspension_steering', 'Pivôs', null, null, true, 62),
('tie_rod_ends',          'suspension_steering', 'Terminais de direção', null, null, true, 63),
('wheel_bearings',        'suspension_steering', 'Rolamentos', null, null, true, 64),
('wheel_alignment',       'suspension_steering', 'Alinhamento', null, null, false, 65),
('wheel_balancing',       'suspension_steering', 'Balanceamento', null, null, false, 66),
('power_steering_fluid',  'suspension_steering', 'Fluido da direção hidráulica', null, 'Direção hidráulica', false, 67),
-- Elétrica
('battery',               'electrical', 'Bateria', null, null, false, 70),
('alternator',            'electrical', 'Alternador', null, null, true, 71),
('starter_system',        'electrical', 'Sistema de partida', null, null, true, 72),
('lighting',              'electrical', 'Iluminação', null, null, true, 73),
('electrical_inspection', 'electrical', 'Inspeção elétrica', null, null, true, 74),
-- Pneus
('tire_rotation',         'tires', 'Rodízio de pneus', null, null, false, 80),
('tire_pressure',         'tires', 'Calibragem', null, null, true, 81),
('tire_replacement',      'tires', 'Substituição de pneus', null, null, false, 82),
-- Outros
('air_conditioning',      'other', 'Ar-condicionado (manutenção)', null, 'Veículos com ar-condicionado', false, 90),
('cabin_filter',          'other', 'Filtro de cabine', null, 'Veículos com filtro de cabine', false, 91),
('accessory_belts',       'other', 'Correias auxiliares', null, null, false, 92),
('general_inspection',    'other', 'Revisão / inspeção geral', null, null, true, 93),
('tachograph',            'other', 'Aferição do tacógrafo', '{truck,bus}', 'Quando exigido pela legislação', true, 94)
on conflict (code) do nothing;
