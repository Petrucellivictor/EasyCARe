-- =====================================================================
-- EasyCARe — Regras de jet ski, lancha e elétricos (DT-035, DT-036)
-- 1. Em jet ski e lancha, current_km guarda HORAS DE MOTOR (horímetro).
-- 2. Inscrição da embarcação no lugar da placa.
-- 3. Limites de leitura na unidade certa. Aparelho e GPS não servem a horímetro.
-- 4. Catálogo por tipo de energia: elétrico não tem óleo do motor nem velas.
-- Nenhum intervalo é criado aqui: isso vem do manual.
-- =====================================================================

-- Troca um trecho de uma função existente. Falha se o trecho não estiver lá (a função mudou e este arquivo precisa ser revisto).
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- ############ Unidade de uso ############
create or replace function public.is_watercraft(p_type public.vehicle_type) returns boolean
language sql immutable set search_path = '' as $$ select p_type in ('jetski','boat') $$;
revoke execute on function public.is_watercraft(public.vehicle_type) from public, anon;
grant execute on function public.is_watercraft(public.vehicle_type) to authenticated, service_role;

-- Mesma ideia de km_plausible, na unidade do veículo. O motor não roda mais horas do que as que passaram no relógio;
-- a folga cobre quem ficou tempo sem registrar. Erro de dígito (120 virar 1.200) é barrado.
create or replace function public.usage_plausible(p_type public.vehicle_type, p_current int, p_since timestamptz, p_new int) returns boolean
language sql stable set search_path = '' as $$
  select case when public.is_watercraft(p_type)
    then p_new - p_current <= 200 + greatest(extract(epoch from (now() - p_since)) / 3600.0, 0)
    else public.km_plausible(p_current, p_since, p_new) end;
$$;
revoke execute on function public.usage_plausible(public.vehicle_type, int, timestamptz, int) from public, anon, authenticated;

-- ############ Inscrição da embarcação ############
alter table public.vehicles add column hull_registration text
  check (hull_registration = upper(btrim(hull_registration)) and char_length(hull_registration) between 3 and 20);
comment on column public.vehicles.current_km is 'Quilometragem; em jet ski e lancha, horas de motor (horímetro).';
comment on column public.vehicles.hull_registration is 'Inscrição da embarcação (TIE/TIEM). Só em jet ski e lancha; texto como está no documento.';
alter table public.vehicles add constraint vehicles_identificacao_por_tipo check (
  case when vehicle_type in ('jetski','boat') then plate is null else hull_registration is null end);
create unique index uq_vehicles_org_hull on public.vehicles(org_id, hull_registration) where hull_registration is not null and archived_at is null;
grant update (hull_registration) on public.vehicles to authenticated;

-- Especificações de elétricos e embarcações
alter table public.vehicle_specifications
  add column battery_capacity_kwh numeric(6,2) check (battery_capacity_kwh > 0),
  add column charge_connector text check (char_length(charge_connector) <= 120),
  add column electric_range_km int check (electric_range_km between 1 and 5000),
  add column propeller_spec text check (char_length(propeller_spec) <= 160);

-- ############ Troca de tipo não pode reinterpretar km como horas ############
create or replace function public.tg_vehicle_usage_unit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and public.is_watercraft(new.vehicle_type) is distinct from public.is_watercraft(old.vehicle_type) and (
       old.current_km > 0
    or (select count(*) from public.vehicle_odometer_readings r where r.vehicle_id = new.id) > 1
    or exists (select 1 from public.maintenance_records r where r.vehicle_id = new.id)
    or exists (select 1 from public.maintenance_intervals i where i.vehicle_id = new.id)
    or exists (select 1 from public.fuel_logs f where f.vehicle_id = new.id)
    or exists (select 1 from public.vehicle_checklists c where c.vehicle_id = new.id)
    or exists (select 1 from public.service_orders s where s.vehicle_id = new.id)
    or exists (select 1 from public.telemetry_sources t where t.vehicle_id = new.id)
    or exists (select 1 from public.vehicle_listings l where l.vehicle_id = new.id)) then
    raise exception 'USAGE_UNIT_LOCKED' using errcode = 'P0001';
  end if;
  if public.is_watercraft(new.vehicle_type) and new.current_km > 100000 then raise exception 'HOURS_TOO_HIGH' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.tg_vehicle_usage_unit() from public, anon, authenticated;
create trigger trg_vehicle_usage_unit before insert or update of vehicle_type, current_km on public.vehicles
  for each row execute function public.tg_vehicle_usage_unit();

-- ############ Limites de leitura ############
select pg_temp.patch('public.tg_apply_odometer_reading()', 'declare v_current int; v_updated timestamptz;', 'declare v_current int; v_updated timestamptz; v_type public.vehicle_type;');
select pg_temp.patch('public.tg_apply_odometer_reading()', 'select current_km, current_km_updated_at into v_current, v_updated from', 'select current_km, current_km_updated_at, vehicle_type into v_current, v_updated, v_type from');
select pg_temp.patch('public.tg_apply_odometer_reading()', 'public.km_plausible(v_current, v_updated, new.km)', 'public.usage_plausible(v_type, v_current, v_updated, new.km)');

select pg_temp.patch('public.open_service_order(uuid,uuid,uuid,integer,text)', 'v_km int; v_km_at timestamptz;', 'v_km int; v_km_at timestamptz; v_type public.vehicle_type;');
select pg_temp.patch('public.open_service_order(uuid,uuid,uuid,integer,text)', 'select org_id, current_km, current_km_updated_at into v_org, v_km, v_km_at from', 'select org_id, current_km, current_km_updated_at, vehicle_type into v_org, v_km, v_km_at, v_type from');
select pg_temp.patch('public.open_service_order(uuid,uuid,uuid,integer,text)', 'public.km_plausible(v_km, v_km_at, p_entry_km)', 'public.usage_plausible(v_type, v_km, v_km_at, p_entry_km)');

select pg_temp.patch('public.deliver_service_order(uuid,integer,uuid[],text[])', 'v_km int; v_km_at timestamptz;', 'v_km int; v_km_at timestamptz; v_type public.vehicle_type;');
select pg_temp.patch('public.deliver_service_order(uuid,integer,uuid[],text[])', 'select org_id, current_km, current_km_updated_at into v_org, v_km, v_km_at from', 'select org_id, current_km, current_km_updated_at, vehicle_type into v_org, v_km, v_km_at, v_type from');
select pg_temp.patch('public.deliver_service_order(uuid,integer,uuid[],text[])', 'public.km_plausible(v_km, v_km_at, p_exit_km)', 'public.usage_plausible(v_type, v_km, v_km_at, p_exit_km)');

-- API: integração não tem como confirmar o painel, então a folga é menor (24 h)
select pg_temp.patch('public.api_add_odometer(uuid,uuid,integer,timestamptz)',
  'if p_km - v.current_km > 200 + greatest(extract(epoch from (now() - v.current_km_updated_at)) / 3600.0, 0) * 130 then',
  'if p_km - v.current_km > (case when public.is_watercraft(v.vehicle_type) then 24 + greatest(extract(epoch from (now() - v.current_km_updated_at)) / 3600.0, 0)
       else 200 + greatest(extract(epoch from (now() - v.current_km_updated_at)) / 3600.0, 0) * 130 end) then');

-- ############ Recursos que só valem em km ############
create or replace function public.tg_no_watercraft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.vehicles v where v.id = new.vehicle_id and public.is_watercraft(v.vehicle_type)) then
    raise exception '%', tg_argv[0] using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.tg_no_watercraft() from public, anon, authenticated;
-- aparelho e GPS medem distância, não horas de motor
create trigger trg_telemetry_no_watercraft before insert on public.telemetry_sources
  for each row execute function public.tg_no_watercraft('TELEMETRY_WATERCRAFT');
-- a verificação do anúncio confere placa, Renavam e chassi, que embarcação não tem
create trigger trg_listing_no_watercraft before insert on public.vehicle_listings
  for each row execute function public.tg_no_watercraft('LISTING_WATERCRAFT');

-- Frota: custo por km e km rodados não somam horas de motor
select pg_temp.patch('public.fleet_rows(uuid)', 'greatest(v.current_km - bs.km, 0), bs.since',
  'case when not public.is_watercraft(v.vehicle_type) then greatest(v.current_km - bs.km, 0) end, bs.since');
select pg_temp.patch('public.fleet_rows(uuid)', 'case when bs.since <= public.br_today() - 30 and',
  'case when not public.is_watercraft(v.vehicle_type) and bs.since <= public.br_today() - 30 and');

-- Exclusão de conta também apaga a inscrição
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'update public.vehicles set plate = null,', 'update public.vehicles set plate = null, hull_registration = null,');
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'array[''plate'',', 'array[''plate'',''hull_registration'',');

-- ############ Catálogo ############
alter table public.maintenance_catalog add column energy text check (energy in ('combustion','traction_battery'));
comment on column public.maintenance_catalog.energy is 'combustion: não se aplica a elétrico puro. traction_battery: só elétrico e híbrido. Nulo: todos.';
update public.maintenance_catalog set energy = 'combustion' where code in (
  'engine_oil','oil_filter','air_filter','fuel_filter','spark_plugs','spark_plug_wires','timing_belt','timing_chain','valve_clearance',
  'fuel_system_cleaning','engine_leak_inspection','diesel_water_separator','manual_gearbox_oil','automatic_trans_fluid','clutch',
  'thermostat','alternator','starter_system','accessory_belts');

-- Só existem em veículo terrestre. Só muda a linha que ainda vale para todos, como veio na instalação: ajuste do administrador fica.
update public.maintenance_catalog set applies_to = '{car,motorcycle,pickup,van,truck,bus,other}'
 where applies_to is null and (system in ('brakes','suspension_steering','tires')
    or code in ('manual_gearbox_oil','automatic_trans_fluid','clutch','transmission_inspection','radiator','lighting'));

insert into public.maintenance_catalog (code, system, name, applies_to, conditional_note, is_inspection, sort_order, energy) values
  ('traction_battery_health','high_voltage','Saúde da bateria de tração',null,'Elétricos e híbridos',true,100,'traction_battery'),
  ('high_voltage_cables','high_voltage','Cabos e conectores de alta tensão',null,'Só por profissional habilitado em alta tensão',true,101,'traction_battery'),
  ('charge_port','high_voltage','Tomada e cabo de recarga',null,'Veículos com recarga na tomada',true,102,'traction_battery'),
  ('electric_motor_inspection','high_voltage','Motor elétrico e inversor',null,'Elétricos e híbridos',true,103,'traction_battery'),
  ('battery_cooling','cooling','Arrefecimento da bateria de tração',null,'Baterias com arrefecimento líquido',false,55,'traction_battery'),
  ('reduction_gear_oil','transmission','Óleo da caixa de redução','{car,motorcycle,pickup,van,truck,bus,other}','Quando previsto pelo fabricante',false,35,'traction_battery'),
  ('motorcycle_drive_belt','transmission','Correia de transmissão da moto','{motorcycle}','Motos e scooters com transmissão por correia',false,36,null),
  ('supercharger_inspection','engine','Compressor do motor (supercharger)','{jetski}','Motores com compressor',true,23,'combustion'),
  ('freshwater_flush','cooling','Lavagem do motor com água doce','{jetski,boat}','Após uso em água salgada ou suja, conforme o manual',false,56,'combustion'),
  ('raw_water_impeller','cooling','Rotor da bomba de água externa','{boat}','Motores com bomba de água externa',false,57,'combustion'),
  ('hull_inspection','hull','Inspeção e limpeza do casco','{jetski,boat}',null,true,110,null),
  ('antifouling','hull','Pintura anti-incrustante','{boat}','Embarcações que ficam na água',false,111,null),
  ('sacrificial_anodes','hull','Ânodos de sacrifício','{jetski,boat}','Quando existentes',false,112,null),
  ('bilge_pump','hull','Bomba de porão','{jetski,boat}','Quando existente',true,113,null),
  ('drain_plugs','hull','Bujões e drenos do casco','{jetski,boat}',null,true,114,null),
  ('jet_pump','propulsion','Turbina: rotor e anel de desgaste','{jetski,boat}','Propulsão por jato de água',true,120,null),
  ('propeller','propulsion','Hélice','{boat}','Propulsão por hélice',true,121,null),
  ('propeller_shaft','propulsion','Eixo da hélice e vedação','{boat}','Motor de centro com eixo',true,122,null),
  ('sterndrive_oil','propulsion','Óleo da rabeta','{boat}','Motor de popa ou centro-rabeta',false,123,null),
  ('sterndrive_bellows','propulsion','Coifas da rabeta','{boat}','Centro-rabeta',true,124,null),
  ('steering_throttle_cables','propulsion','Cabos de direção e acelerador','{jetski,boat}',null,true,125,null),
  ('navigation_lights','electrical','Luzes de navegação','{boat}','Embarcações que navegam à noite',true,75,null),
  ('safety_gear','other','Coletes, extintor e material de salvatagem','{jetski,boat}','Conforme a exigência da Marinha para a embarcação',true,95,null),
  ('boat_trailer','other','Carreta de transporte','{jetski,boat}','Quando a embarcação é transportada em carreta',true,96,null)
on conflict (code) do nothing;

-- "Usado fora do tipo" passa a considerar também a energia: quem já tem óleo registrado num elétrico continua vendo.
select pg_temp.patch('public.catalog_in_use(uuid[])', 'x.vehicle_type, x.model_id', 'x.vehicle_type, x.fuel, x.model_id');
select pg_temp.patch('public.catalog_in_use(uuid[])', 'where cardinality(c.applies_to) > 0 and not v.vehicle_type = any (c.applies_to);',
  'where (cardinality(c.applies_to) > 0 and not v.vehicle_type = any (c.applies_to))
      or (c.energy = ''combustion'' and v.fuel = ''electric'') or (c.energy = ''traction_battery'' and v.fuel is distinct from ''electric'' and v.fuel is distinct from ''hybrid'');');

-- A oficina vê garantia e veículo na unidade certa e acha a embarcação pela inscrição.
drop function public.workshop_warranties(uuid, text);
CREATE OR REPLACE FUNCTION public.workshop_warranties(p_ws uuid, p_q text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, part_name text, manufacturer text, reference text, lot_number text, installed_at date, warranty_until date, km_limit integer, conditions text, service_order_id uuid, so_number integer, customer_name text, make_name text, model_name text, plate text, vehicle_type public.vehicle_type, hull_registration text, km_reached boolean, state text, files integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_today date := (now() at time zone 'America/Sao_Paulo')::date; v_q text := public.fold_text(trim(coalesce(p_q, '')));
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select g.id, g.part_name, g.manufacturer, g.reference, g.lot_number, g.installed_at, g.warranty_until, g.km_limit, g.conditions,
         s.id, s.number, c.name, v.make_name, v.model_name, v.plate, v.vehicle_type, v.hull_registration, k.hit,
         case when g.warranty_until < v_today or k.hit then 'expired' when g.warranty_until <= v_today + 30 then 'expiring' else 'active' end,
         (select count(*)::int from public.warranty_files f where f.warranty_id = g.id)
    from public.warranties g
    join public.vehicles v on v.id = g.vehicle_id
    left join public.service_orders s on s.id = g.service_order_id
    left join public.workshop_customers c on c.id = s.customer_id
    cross join lateral (select coalesce(g.km_limit is not null and public.workshop_has_grant(v.id, 'basic') and v.current_km >= g.km_limit, false) as hit) k
   where g.workshop_id = p_ws
     and (v_q = '' or strpos(public.fold_text(concat_ws(' ', g.part_name, g.manufacturer, g.reference, g.lot_number, c.name, v.make_name, v.model_name, v.plate, v.hull_registration, 'os ' || s.number)), v_q) > 0)
   order by g.warranty_until nulls last, g.created_at desc, g.id;
end $function$;
revoke execute on function public.workshop_warranties(uuid, text) from public, anon;
grant execute on function public.workshop_warranties(uuid, text) to authenticated, service_role;
drop function public.workshop_vehicles(uuid, text, uuid);
CREATE OR REPLACE FUNCTION public.workshop_vehicles(p_ws uuid, p_q text DEFAULT NULL::text, p_vehicle uuid DEFAULT NULL::uuid)
 RETURNS TABLE(vehicle_id uuid, vehicle_type public.vehicle_type, make_name text, model_name text, model_year integer, plate text, hull_registration text, customer_name text, customer_phone text, orders integer, open_orders integer, last_order_id uuid, last_number integer, last_status public.service_order_status, last_at timestamp with time zone, has_access boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_q text := public.fold_text(trim(coalesce(p_q, '')));
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select v.id, v.vehicle_type, v.make_name, v.model_name, v.model_year::int, v.plate, v.hull_registration, c.name, c.phone,
         t.n, t.o, l.id, l.number, l.status, l.created_at, public.workshop_has_grant(v.id, 'basic')
    from (select s.vehicle_id as vid, count(*)::int as n, count(*) filter (where s.status not in ('delivered','canceled'))::int as o
            from public.service_orders s where s.workshop_id = p_ws and (p_vehicle is null or s.vehicle_id = p_vehicle) group by s.vehicle_id) t
    join public.vehicles v on v.id = t.vid
    cross join lateral (select s.id, s.number, s.status, s.created_at, s.customer_id from public.service_orders s
                         where s.workshop_id = p_ws and s.vehicle_id = t.vid order by s.created_at desc limit 1) l
    left join public.workshop_customers c on c.id = l.customer_id
   where v_q = '' or strpos(public.fold_text(concat_ws(' ', v.make_name, v.model_name, v.plate, v.hull_registration, c.name)), v_q) > 0
   order by l.created_at desc, v.id;
end $function$;
revoke execute on function public.workshop_vehicles(uuid, text, uuid) from public, anon;
grant execute on function public.workshop_vehicles(uuid, text, uuid) to authenticated, service_role;

-- Onde a lista mostra a placa, a embarcação mostra a inscrição (p_plate_coalesce).
select pg_temp.patch('public.fleet_rows(uuid)', 'v.model_year, v.plate, v.current_km', 'v.model_year, coalesce(v.plate, v.hull_registration), v.current_km');
select pg_temp.patch('public.fleet_dashboard(uuid)', 'as vehicle, v.plate, c.name as title', 'as vehicle, coalesce(v.plate, v.hull_registration) as plate, v.vehicle_type, c.name as title');
select pg_temp.patch('public.fleet_dashboard(uuid)', 'v.make_name || '' '' || v.model_name, v.plate, d.title', 'v.make_name || '' '' || v.model_name, coalesce(v.plate, v.hull_registration), v.vehicle_type, d.title');
select pg_temp.patch('public.chat_inbox(text,uuid)', 'case when x.ok then v.plate end', 'case when x.ok then coalesce(v.plate, v.hull_registration) end');
select pg_temp.patch('public.org_audit_feed(uuid,text,uuid,date,date,bigint,integer)', 'coalesce('' · '' || v.plate, '''')', 'coalesce('' · '' || coalesce(v.plate, v.hull_registration), '''')');
select pg_temp.patch('public.tg_vehicle_checklist_after()', 'coalesce('' · '' || plate, '''')', 'coalesce('' · '' || coalesce(plate, hull_registration), '''')');

-- CNPJ com letras: a Receita emite desde julho de 2026 (12 posições alfanuméricas e 2 dígitos). O cálculo dos dígitos é conferido no servidor.
alter table public.workshops drop constraint workshops_cnpj_check;
alter table public.workshops add constraint workshops_cnpj_check check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$');
