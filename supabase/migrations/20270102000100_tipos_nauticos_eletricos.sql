-- =====================================================================
-- EasyCARe — Jet ski, lancha e sistemas de elétricos e náuticos (DT-035)
-- Só os valores novos: o PostgreSQL não deixa usar um valor de enum na mesma
-- transação em que ele nasce. As regras ficam na migration seguinte.
-- =====================================================================
alter type public.vehicle_type add value if not exists 'jetski' before 'other';
alter type public.vehicle_type add value if not exists 'boat' before 'other';
alter type public.vehicle_system add value if not exists 'high_voltage';
alter type public.vehicle_system add value if not exists 'hull';
alter type public.vehicle_system add value if not exists 'propulsion';
alter type public.deadline_kind add value if not exists 'vessel_registration';
alter type public.deadline_kind add value if not exists 'dpem';
